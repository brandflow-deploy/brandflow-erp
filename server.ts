import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { buildProjectZipBuffer } from './server/projectZip.ts';
import { buildExpiryEmail, type ExpiryEmailSettings } from './server/expiryEmail.ts';

dotenv.config();

const __filename = import.meta.url ? fileURLToPath(import.meta.url) : '/app/server.js';
const __dirname = path.dirname(__filename);

const app = express();
export default app;
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ==============================================================================
// إعداد المصادقة عبر Supabase (التحقق من توكن المستخدمين يتم على السيرفر)
// ==============================================================================
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
// مفتاح سري للسيرفر فقط - لا يوضع أبداً في متغيرات VITE_ الخاصة بالمتصفح
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

const supabaseAuth: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const supabaseService: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    : null;

// وضع التطوير المحلي: دخول بدون Supabase وتخزين db.json - لا يعمل في الإنتاج إلا بطلب صريح
const ALLOW_DEV_AUTH = process.env.ALLOW_DEV_AUTH === 'true' && !isProd;
const DEV_TOKEN = 'dev-local-token';
const devStorageEnabled = !isProd || process.env.ENABLE_LOCAL_STORAGE === 'true';

const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
if (devStorageEnabled && !fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

interface AuthContext {
  id: string;
  email?: string;
  role: string;
  isDev?: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = String(req.headers.authorization || '');
  const token = header.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return res.status(401).json({ error: 'مطلوب تسجيل الدخول' });
  }

  if (ALLOW_DEV_AUTH && token === DEV_TOKEN) {
    req.auth = { id: 'dev-admin', role: 'admin', isDev: true };
    return next();
  }

  if (!supabaseAuth) {
    return res.status(503).json({ error: 'المصادقة غير مضبوطة على السيرفر' });
  }

  const { data, error } = await supabaseAuth.auth.getUser(token);
  if (error || !data?.user) {
    return res.status(401).json({ error: 'الجلسة غير صالحة، سجّل الدخول من جديد' });
  }

  // جلب الدور من الملف التعريفي (خدمة القراءة عبر مفتاح الخدمة إن توفر لتجاوز RLS)
  const reader = supabaseService || supabaseAuth;
  const { data: profile } = await reader
    .from('team_users')
    .select('id, role, is_active, brands_access')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile || profile.is_active === false) {
    return res.status(403).json({ error: 'هذا الحساب غير مفعّل في النظام' });
  }

  req.auth = { id: data.user.id, email: data.user.email, role: profile.role };
  next();
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (req.auth?.role !== 'admin') {
    return res.status(403).json({ error: 'هذه العملية متاحة للمدير العام فقط' });
  }
  next();
}

// ==============================================================================
// Server-side Gemini AI setup (اختياري - يعمل المحلل المحلي بدونه)
// ==============================================================================
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;
if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// حسابي: المستخدم يعدّل بياناته بنفسه (الاسم ومزامنة الإيميل مع جدول الفريق)
// تغيير الإيميل وكلمة السر نفسها يتم من المتصفح عبر جلسة Supabase الآمنة (مع لينك تأكيد للإيميل الجديد)
app.patch('/api/account', requireAuth, async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({ error: 'خدمة الحسابات غير متاحة حالياً' });
  }
  const { name, email } = req.body || {};
  const wantsName = typeof name === 'string' && name.trim().length > 0;
  const wantsEmail = typeof email === 'string' && email.trim().length > 0;
  if (!wantsName && !wantsEmail) {
    return res.status(400).json({ error: 'لا توجد تغييرات مرسلة' });
  }
  try {
    if (wantsName) {
      const { error } = await supabaseService.from('team_users').update({ name: name.trim() }).eq('id', req.auth!.id);
      if (error) throw error;
    }
    if (wantsEmail) {
      const newEmail = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return res.status(400).json({ error: 'صيغة البريد الإلكتروني غير صحيحة' });
      }
      const { error } = await supabaseService.from('team_users').update({ email: newEmail }).eq('id', req.auth!.id);
      if (error) throw error;
    }
    return res.json({ ok: true });
  } catch (e: any) {
    console.error('Account sync error:', e);
    return res.status(500).json({ error: 'فشل حفظ بيانات الحساب' });
  }
});

// API: Health check
// إعدادات عامة آمنة للمتصفح وقت التشغيل (مفتاح anon مخصص للمتصفح أصلاً وتحميه سياسات RLS)
app.get('/api/public-config', (_req, res) => {
  res.json({
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_ANON_KEY,
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    hasGemini: !!ai,
    supabaseConfigured: Boolean(supabaseAuth),
    devAuthEnabled: ALLOW_DEV_AUTH,
    devStorageEnabled,
    timestamp: new Date().toISOString(),
  });
});

/** قراءة إعدادات الاشتراك (مدة التجربة، فودافون كاش، واتساب الدعم) */
async function getSubscriptionSettings(): Promise<ExpiryEmailSettings & { trialDays: number }> {
  const fallback = { trialDays: 7, vodafoneCashNumber: '', vodafoneCashName: '', supportWhatsapp: '' };
  try {
    const { data } = await supabaseService!
      .from('app_settings')
      .select('value')
      .eq('key', 'subscription_settings')
      .maybeSingle();
    const parsed = data?.value ? JSON.parse(String(data.value)) : {};
    const days = Number(parsed?.trialDays);
    return {
      trialDays: Number.isFinite(days) ? Math.max(0, days) : 7,
      vodafoneCashNumber: String(parsed?.vodafoneCashNumber || '').trim(),
      vodafoneCashName: String(parsed?.vodafoneCashName || '').trim(),
      supportWhatsapp: String(parsed?.supportWhatsapp || '').trim(),
    };
  } catch {
    return fallback;
  }
}

/**
 * إرسال بريد تنبيه بانتهاء الاشتراك.
 * الترتيب: SMTP مباشر من الـWorker (SMTP_USER + SMTP_PASS) → Resend (RESEND_API_KEY + MAIL_FROM) → لا قناة.
 * بيرجع حالة نصية تتسجل في audit_logs.
 */
async function sendExpiryEmail(user: any, daysLeft: number, endMs: number): Promise<string> {
  if (!user?.email) return 'no_email';
  const settings = await getSubscriptionSettings();
  const { subject, text } = buildExpiryEmail(user, daysLeft, endMs, settings);

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (smtpUser && smtpPass) {
    try {
      const { sendSmtpMail } = await import('./workers/smtp.ts');
      const result = await sendSmtpMail({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT) || 465,
        user: smtpUser,
        pass: smtpPass,
        from: process.env.SMTP_FROM || smtpUser,
        fromName: 'براند فلو ERP',
        to: String(user.email),
        subject,
        text,
      });
      return result.ok ? 'sent_smtp' : `failed_smtp: ${String(result.error || '').slice(0, 120)}`;
    } catch (error) {
      return `failed_smtp: ${String(error instanceof Error ? error.message : error).slice(0, 120)}`;
    }
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (apiKey && from) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject,
          html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">${text
            .split('\n')
            .map((line) => (line ? `<p>${line}</p>` : ''))
            .join('')}</div>`,
        }),
      });
      return res.ok ? 'sent_resend' : `failed_resend_${res.status}`;
    } catch {
      return 'failed_resend';
    }
  }

  return 'no_channel';
}

/**
 * إرسال بريد عادي: SMTP مباشر (SMTP_USER + SMTP_PASS) → Resend → لا قناة.
 */
async function sendPlainMail(to: string, subject: string, text: string): Promise<string> {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (smtpUser && smtpPass) {
    try {
      const { sendSmtpMail } = await import('./workers/smtp.ts');
      const result = await sendSmtpMail({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT) || 465,
        user: smtpUser,
        pass: smtpPass,
        from: process.env.SMTP_FROM || smtpUser,
        fromName: 'براند فلو ERP',
        to,
        subject,
        text,
      });
      return result.ok ? 'sent_smtp' : `failed_smtp: ${String(result.error || '').slice(0, 120)}`;
    } catch (error) {
      return `failed_smtp: ${String(error instanceof Error ? error.message : error).slice(0, 120)}`;
    }
  }
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (apiKey && from) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">${text
            .split('\n')
            .map((line) => (line ? `<p>${line}</p>` : ''))
            .join('')}</div>`,
        }),
      });
      return res.ok ? 'sent_resend' : `failed_resend_${res.status}`;
    } catch {
      return 'failed_resend';
    }
  }
  return 'no_channel';
}

/** إشعار إيميل صاحب الحساب بطلب تسجيل جديد — الفشل هنا مبيأثرش على الطلب */
async function notifyAdminNewSignup(info: {
  name: string;
  email: string;
  phone: string;
  brandName: string;
  accountType: string;
  planId?: string;
}): Promise<string> {
  let adminEmail = '';
  let status = 'unknown';
  try {
    if (!supabaseService) {
      status = 'no_service';
    } else {
      const { data, error } = await supabaseService.from('team_users').select('email').eq('is_owner', true).limit(1);
      if (error) status = `owner_lookup_failed: ${String(error.message || '').slice(0, 80)}`;
      adminEmail = String((data && data[0] && data[0].email) || '').trim();
      if (!adminEmail && status === 'unknown') status = 'no_admin_email';
    }

    if (adminEmail && status === 'unknown') {
      const cairo = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
      const subject = `طلب حساب جديد: ${info.name} — ${info.email}`;
      const text = [
        'وصل طلب حساب جديد على براند فلو ومحتاج مراجعة.',
        '',
        `الاسم: ${info.name}`,
        `الإيميل: ${info.email}`,
        `الموبايل: ${info.phone || '— بدون رقم —'}`,
        `البراند: ${info.brandName}`,
        `نوع الحساب: ${info.accountType === 'affiliate' ? 'مسوّق بالعمولة' : 'براند'}`,
        info.planId ? `الباقة المختارة: ${info.planId}` : '',
        `وقت الطلب: ${cairo} (توقيت القاهرة)`,
        '',
        'الطلب متسجل بالفعل في قائمة المستخدمين بحالة «غير مفعّل»، وتقدر تراجعه وتفعّله من تابة الإعدادات والفريق.',
        '',
        'براند فلو ERP',
      ].filter(Boolean).join('\n');
      status = await sendPlainMail(adminEmail, subject, text);
    }
  } catch (error) {
    status = `failed: ${String(error instanceof Error ? error.message : error).slice(0, 120)}`;
  }

  try {
    if (supabaseService) {
      await supabaseService.from('audit_logs').insert({
        id: `signup-notify-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user_id: 'system',
        user_name: 'النظام',
        user_role: 'system',
        action: 'إشعار طلب حساب جديد',
        details: `إشعار لـ ${adminEmail || '(بدون عنوان)'} — ${status}`,
      });
    }
  } catch {
    /* تسجيل الحالة اختياري */
  }
  return status;
}

app.post('/api/signup', async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({ error: 'التسجيل غير متاح حالياً، حاول لاحقاً' });
  }
  const { name, email, password, brandName, phone, accountType } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanBrand = String(brandName || '').trim();
  const pw = String(password || '');

  if (!cleanName || !cleanBrand) {
    return res.status(400).json({ error: 'الاسم واسم البراند مطلوبان' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'البريد الإلكتروني غير صالح' });
  }
  if (pw.length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف' });
  }

  try {
    const { data: created, error: createErr } = await supabaseService.auth.admin.createUser({
      email: cleanEmail,
      password: pw,
      email_confirm: true,
      user_metadata: { name: cleanName, planId: String(req.body?.planId || '') },
    });
    if (createErr) {
      const msg = createErr.message || '';
      if (/already|registered|exists/i.test(msg)) {
        return res.status(400).json({ error: 'هذا البريد مسجل بالفعل — جرّب تسجيل الدخول' });
      }
      return res.status(400).json({ error: msg });
    }
    const uid = created.user?.id;
    if (!uid) {
      return res.status(500).json({ error: 'تعذر إنشاء الحساب' });
    }

    const brandId = `brand-${Date.now()}`;
    const brandCode = (cleanBrand.replace(/\s+/g, '-').slice(0, 20) || 'BRAND').toUpperCase();
    const { error: brandErr } = await supabaseService.from('brands').insert({
      id: brandId,
      name: cleanBrand,
      code: brandCode,
    });
    if (brandErr) {
      await supabaseService.auth.admin.deleteUser(uid);
      return res.status(400).json({ error: brandErr.message });
    }

    const { error: userErr } = await supabaseService.from('team_users').insert({
      id: uid,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || null,
      role: accountType === 'affiliate' ? 'affiliate' : 'subscriber',
      is_active: false,
      is_owner: false,
      brands_access: [brandId],
      subscription_plan_id: String(req.body?.planId || '').trim() || null,
    });
    if (userErr) {
      await supabaseService.from('brands').delete().eq('id', brandId);
      await supabaseService.auth.admin.deleteUser(uid);
      return res.status(400).json({ error: userErr.message });
    }

    // إشعار الإدارة بالإيميل — لو فشل أو اتأخر، الطلب متسجل خلاص ومش بيتأثر
    try {
      const status = await Promise.race([
        notifyAdminNewSignup({
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          brandName: cleanBrand,
          accountType: String(accountType || 'brand'),
          planId: String(req.body?.planId || ''),
        }).catch(() => 'failed'),
        new Promise<string>((resolve) => setTimeout(() => resolve('timeout'), 10000)),
      ]);
      console.log('signup admin notify:', status);
    } catch {
      console.log('signup admin notify: failed');
    }

    return res.json({ success: true });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

// API: Parse Orders via Gemini AI or structured fallback (محمي بتسجيل الدخول)
app.post('/api/parse-orders', requireAuth, async (req, res) => {
  try {
    // حجب الاستيراد الذكي على السيرفر حسب باقة المستخدم (مش في الشاشة بس)
    const callerId = (req as any).auth?.id;
    if (callerId && !(req as any).auth?.isDev && supabaseService) {
      const { data: allowed, error: featureErr } = await supabaseService.rpc('feature_enabled_for', {
        p_user: callerId,
        p_key: 'smart_import',
      });
      if (!featureErr && allowed === false) {
        return res.status(403).json({
          error: 'الاستيراد الذكي مش في باقتك — ترقّي الباقة عشان تستخدمه.',
          feature: 'smart_import',
        });
      }
    }
    const { rawText, availableBrands = [], catalogProducts = [] } = req.body;

    if (!rawText || typeof rawText !== 'string') {
      return res.status(400).json({ error: 'نص الأوردر مطلوب' });
    }

    if (!ai) {
      // Return flag so frontend knows to use its built-in rule-based parser
      return res.json({
        success: false,
        useLocalFallback: true,
        message: 'سيتم استخدام المحلل الذكي المحلي المدمج',
      });
    }

    const brandsListStr = availableBrands.map((b: any) => `البراند: "${b.name}" (كود المعرف: "${b.id}")`).join('\n');
    const catalogListStr = catalogProducts.slice(0, 40).map((p: any) =>
      `المنتج: "${p.name}" (سعر بيع: ${p.defaultSellingPrice}, تكلفة خام: ${p.rawMaterialCost}, تكلفة تصنيع: ${p.manufacturingCost}, براند: "${p.brandId}")`
    ).join('\n');

    const prompt = `
أنت خبير محترف ومحلل ذكي لأوردرات المتاجر والبراندات في مصر والعالم العربي.
المطلوب استخراج بيانات الأوردرات من هذا النص المكتوب (قد يحتوي على أوردر واحد أو عدة أوردرات منسقة أو غير منسقة من واتساب/فيسبوك):

النص المدخل:
"""
${rawText}
"""

قائمة البراندات المسجلة في النظام:
${brandsListStr}

كتالوج المنتجات المسجلة وتكاليف تصنيعها الثابتة:
${catalogListStr}

القواعد الأساسية:
1. استخرج اسم العميل، رقم الهاتف (01xxxxxxxxx أو صيغة دولية)، العنوان، والمدينة/المحافظة.
2. حدد البراند بدقة من قائمة البراندات المتاحة، إذا لم يذكر صراحة خمن الأقرب بناء على أسماء المنتجات.
3. طابق المنتجات المذكورة مع كتالوج المنتجات المسجلة لاستخراج تكلفة الخام قبل التصنيع (rawMaterialCost) وتكلفة التصنيع الثابتة (manufacturingCost).
4. استخرج سعر الشحن المحصل من العميل ومبلغ الأوردر.
5. استخرج حالة الأوردر:
   - "manufacturing" لو بيتصنع أو تفصيل أو غير مشحون
   - "ready_to_ship" لو جاهز للتسليم لشركة الشحن
   - "shipped" لو تم الشحن أو مع المندوب
   - "delivered" لو تم التسليم
6. استخرج أي ملاحظات.
7. أرجع مصفوفة من الأوردرات المستخرجة.
`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          description: 'قائمة الأوردرات المستخرجة',
          items: {
            type: Type.OBJECT,
            properties: {
              customerName: { type: Type.STRING },
              customerPhone: { type: Type.STRING },
              customerAddress: { type: Type.STRING },
              city: { type: Type.STRING },
              brandId: { type: Type.STRING },
              brandName: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productName: { type: Type.STRING },
                    quantity: { type: Type.INTEGER },
                    unitPrice: { type: Type.NUMBER },
                    rawMaterialCost: { type: Type.NUMBER },
                    manufacturingCost: { type: Type.NUMBER },
                  },
                  required: ['productName', 'quantity', 'unitPrice'],
                },
              },
              customerShipping: { type: Type.NUMBER },
              actualShippingCost: { type: Type.NUMBER },
              status: { type: Type.STRING },
              notes: { type: Type.STRING },
            },
            required: ['customerName', 'customerPhone', 'customerAddress', 'items'],
          },
        },
      },
    });

    const parsedJson = JSON.parse(response.text || '[]');
    return res.json({
      success: true,
      orders: parsedJson,
    });
  } catch (error: any) {
    console.error('Error in parse-orders API:', error);
    return res.json({
      success: false,
      useLocalFallback: true,
      error: error.message || 'حدث خطأ أثناء المعالجة بالذكاء الاصطناعي',
    });
  }
});

// API: إدارة المستخدمين (للمدير العام فقط) - إنشاء حسابات دخول حقيقية عبر Supabase Auth
app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({
      error: 'إدارة المستخدمين تحتاج ضبط SUPABASE_SERVICE_ROLE_KEY على السيرفر',
    });
  }
  const { email, password, name, role, brandsAccess } = req.body || {};
  if (!email || !password || !name || !role) {
    return res.status(400).json({ error: 'الاسم والبريد وكلمة المرور والدور مطلوبة' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف' });
  }
  try {
    const { data: created, error: createErr } = await supabaseService.auth.admin.createUser({
      email: String(email).trim().toLowerCase(),
      password: String(password),
      email_confirm: true,
    });
    if (createErr || !created.user) {
      return res.status(400).json({ error: createErr?.message || 'فشل إنشاء حساب الدخول' });
    }
    const profile = {
      id: created.user.id,
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      phone: String(req.body?.phone || '').trim() || null,
      role,
      is_active: true,
      is_owner: false,
      brands_access: Array.isArray(brandsAccess) && brandsAccess.length > 0 ? brandsAccess : ['all'],
      created_at: new Date().toISOString(),
    };
    const { error: profileErr } = await supabaseService.from('team_users').insert(profile);
    if (profileErr) {
      await supabaseService.auth.admin.deleteUser(created.user.id);
      return res.status(400).json({ error: profileErr.message });
    }
    return res.json({ success: true, user: profile });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({
      error: 'إدارة المستخدمين تحتاج ضبط SUPABASE_SERVICE_ROLE_KEY على السيرفر',
    });
  }
  const { id } = req.params;
  const { name, role, isActive, brandsAccess, password, subscriptionEndsAt, phone, trialEndsAt } = req.body || {};
  try {
    const updates: Record<string, any> = {};
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof role === 'string') updates.role = role;
    if (typeof isActive === 'boolean') updates.is_active = isActive;
    if (Array.isArray(brandsAccess) && brandsAccess.length > 0) updates.brands_access = brandsAccess;
    if (typeof phone === 'string') updates.phone = phone.trim() || null;
    if (trialEndsAt === null) updates.trial_ends_at = null;
    else if (typeof trialEndsAt === 'string' && trialEndsAt.trim()) {
      const td = new Date(trialEndsAt);
      if (isNaN(td.getTime())) return res.status(400).json({ error: 'تاريخ التجربة غير صالح' });
      updates.trial_ends_at = td.toISOString();
    }
    if (subscriptionEndsAt === null) updates.subscription_ends_at = null;
    else if (typeof subscriptionEndsAt === 'string' && subscriptionEndsAt.trim()) {
      const d = new Date(subscriptionEndsAt);
      if (isNaN(d.getTime())) return res.status(400).json({ error: 'تاريخ انتهاء الاشتراك غير صالح' });
      updates.subscription_ends_at = d.toISOString();
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await supabaseService.from('team_users').update(updates).eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
    }
    // تفعيل حساب براند جديد: تبدأ فترة التجربة المجانية من لحظة التفعيل
    if (updates.is_active === true) {
      const { data: current } = await supabaseService
        .from('team_users')
        .select('role, trial_ends_at, subscription_ends_at')
        .eq('id', id)
        .maybeSingle();
      if (
        current &&
        current.role === 'subscriber' &&
        !current.trial_ends_at &&
        !current.subscription_ends_at &&
        !updates.trial_ends_at
      ) {
        const trialDays = (await getSubscriptionSettings()).trialDays;
        if (trialDays > 0) {
          updates.trial_ends_at = new Date(Date.now() + trialDays * 86_400_000).toISOString();
        }
      }
    }

    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 8) {
        return res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف' });
      }
      const { error } = await supabaseService.auth.admin.updateUserById(id, { password });
      if (error) return res.status(400).json({ error: error.message });
    }
    return res.json({ success: true });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({
      error: 'إدارة المستخدمين تحتاج ضبط SUPABASE_SERVICE_ROLE_KEY على السيرفر',
    });
  }
  const { id } = req.params;
  if (id === req.auth?.id) {
    return res.status(400).json({ error: 'لا يمكنك حذف حسابك الشخصي' });
  }
  try {
    // لو المستخدم مسوّق معلّق (لم يُفعّل بعد)، نحذف برانده الفارغ معه عند الرفض
    const { data: targetUser } = await supabaseService
      .from('team_users')
      .select('role, is_active, brands_access')
      .eq('id', id)
      .maybeSingle();
    if (
      targetUser &&
      targetUser.role === 'affiliate' &&
      targetUser.is_active === false &&
      Array.isArray(targetUser.brands_access)
    ) {
      for (const bId of targetUser.brands_access) {
        if (typeof bId !== 'string' || bId === 'all') continue;
        const [{ count: ordersCount }, { count: productsCount }] = await Promise.all([
          supabaseService.from('orders').select('id', { count: 'exact', head: true }).eq('brand_id', bId),
          supabaseService.from('products').select('id', { count: 'exact', head: true }).eq('brand_id', bId),
        ]);
        if (!ordersCount && !productsCount) {
          await supabaseService.from('brands').delete().eq('id', bId);
        }
      }
    }
    await supabaseService.from('team_users').delete().eq('id', id);
    const { error } = await supabaseService.auth.admin.deleteUser(id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

// ==============================================================================
// Webhook عام: استقبال أوردرات من المواقع/المتاجر المربوطة (مفتاح API لكل حساب)
// ==============================================================================
app.post('/api/webhook/orders', async (req, res) => {
  if (!supabaseService) {
    return res.status(503).json({ error: 'خدمة الربط غير مضبوطة على السيرفر' });
  }
  const apiKey = String(req.headers['x-api-key'] || '').trim();
  if (!apiKey) {
    return res.status(401).json({ error: 'مفتاح الربط مطلوب في ترويسة x-api-key' });
  }
  try {
    const { data: conn, error: connErr } = await supabaseService
      .from('website_connections')
      .select('*')
      .eq('api_key', apiKey)
      .eq('is_active', true)
      .maybeSingle();
    if (connErr) return res.status(500).json({ error: connErr.message });
    if (!conn) return res.status(401).json({ error: 'مفتاح ربط غير صالح أو موقوف' });

    const body = req.body || {};
    const customerName = String(body.customerName || body.customer_name || '').trim();
    const customerPhone = String(body.customerPhone || body.customer_phone || '').trim();
    const customerAddress = String(body.customerAddress || body.customer_address || '').trim();
    const city = String(body.city || '').trim();
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (!customerName || !customerPhone || !customerAddress || !city) {
      return res.status(400).json({
        error: 'بيانات ناقصة: customerName و customerPhone و customerAddress و city مطلوبة',
      });
    }
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'items مطلوبة ولا يمكن أن تكون فارغة' });
    }
    const items = rawItems.map((it: any, idx: number) => {
      const qty = Math.max(1, Number(it.quantity ?? it.qty ?? 1) || 1);
      const unitPrice = Math.max(0, Number(it.unitPrice ?? it.price ?? 0) || 0);
      return {
        id: `web-item-${Date.now()}-${idx}`,
        productName: String(it.productName || it.name || `صنف ${idx + 1}`).trim(),
        size: it.size ? String(it.size) : undefined,
        color: it.color ? String(it.color) : undefined,
        quantity: qty,
        unitPrice,
        rawMaterialCost: 0,
        manufacturingCost: 0,
        totalSellingPrice: unitPrice * qty,
      };
    });
    const itemsSubtotal = items.reduce((sum: number, it: any) => sum + it.totalSellingPrice, 0);

    const { data: brand } = await supabaseService
      .from('brands')
      .select('id, name, default_customer_shipping, default_actual_shipping')
      .eq('id', conn.brand_id)
      .maybeSingle();
    if (!brand) return res.status(400).json({ error: 'البراند المربوط لم يعد موجوداً' });

    const customerShipping = Math.max(
      0,
      Number(body.customerShipping ?? body.shipping ?? brand.default_customer_shipping ?? 0) || 0
    );
    const totalAmount = itemsSubtotal + customerShipping;
    const now = new Date().toISOString();
    const notesParts = ['أوردر وارد من الموقع تلقائياً'];
    if (body.notes) notesParts.push(String(body.notes));

    // رقم الأوردر عالمي وفريد: نحسب التالي ونعيد المحاولة عند أي تعارض
    const computeNext = async (): Promise<string> => {
      const { data: rows } = await supabaseService.from('orders').select('order_number');
      let max = 1000;
      (rows || []).forEach((r: any) => {
        const m = String(r.order_number || '').match(/\d+/);
        if (m) {
          const n = parseInt(m[0], 10);
          if (n > max) max = n;
        }
      });
      return `ORD-${max + 1}`;
    };

    let orderNumber = await computeNext();
    let inserted: any = null;
    let lastError: string | null = null;
    for (let attempt = 0; attempt < 6 && !inserted; attempt++) {
      const row = {
        id: `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        order_number: orderNumber,
        brand_id: brand.id,
        brand_name: brand.name,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_phone_2: body.customerPhone2 ? String(body.customerPhone2) : null,
        customer_address: customerAddress,
        city,
        items,
        items_subtotal: itemsSubtotal,
        customer_shipping: customerShipping,
        total_amount: totalAmount,
        actual_shipping_cost: Number(brand.default_actual_shipping ?? 0) || 0,
        extra_expenses: 0,
        total_raw_cost: 0,
        total_manufacturing_cost: 0,
        total_cost: Number(brand.default_actual_shipping ?? 0) || 0,
        net_profit: totalAmount - (Number(brand.default_actual_shipping ?? 0) || 0),
        profit_margin: totalAmount > 0 ? ((totalAmount - (Number(brand.default_actual_shipping ?? 0) || 0)) / totalAmount) * 100 : 0,
        status: 'manufacturing',
        inventory_deducted: false,
        notes: notesParts.join(' — '),
        created_by: conn.label ? `موقع ${conn.label}` : 'الموقع (webhook)',
        created_at: now,
        updated_at: now,
      };
      const { data, error } = await supabaseService.from('orders').insert(row).select().single();
      if (!error) {
        inserted = data;
      } else if (/duplicate|unique|order_number/i.test(error.message || '')) {
        orderNumber = `ORD-${parseInt(orderNumber.replace(/\D+/g, ''), 10) + 1}`;
        lastError = error.message;
      } else {
        return res.status(500).json({ error: error.message });
      }
    }
    if (!inserted) {
      return res.status(500).json({ error: lastError || 'تعذر تسجيل الأوردر' });
    }
    return res.json({ success: true, orderNumber: inserted.order_number, orderId: inserted.id });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

// API: التخزين المحلي للتطوير فقط (db.json) - معطل في الإنتاج افتراضياً
// تنبيهات انتهاء الاشتراك: تُنادى مرة يومياً (cron) قبل الانتهاء بـ7 أيام ثم 3 أيام
app.post('/api/internal/expiry-reminders', async (req, res) => {
  const expected = process.env.CRON_SECRET || '';
  const provided = String(req.headers['x-cron-secret'] || '');
  if (!expected || provided !== expected) return res.status(401).json({ error: 'unauthorized' });
  if (!supabaseService) return res.status(503).json({ error: 'service role غير مضبوط' });

  const now = Date.now();
  try {
    const { data: users, error } = await supabaseService
      .from('team_users')
      .select('id,name,email,phone,role,is_active,trial_ends_at,subscription_ends_at,brands_access')
      .eq('role', 'subscriber')
      .eq('is_active', true);
    if (error) return res.status(500).json({ error: error.message });

    // أسماء البراندات عشان رسالة التنبيه تنادي العميل باسم برانده
    const brandIds = Array.from(
      new Set((users || []).flatMap((u: any) => (Array.isArray(u.brands_access) ? u.brands_access : [])))
    ).filter(Boolean);
    const brandNames = new Map<string, string>();
    if (brandIds.length > 0) {
      const { data: brands } = await supabaseService.from('brands').select('id,name').in('id', brandIds);
      (brands || []).forEach((b: any) => brandNames.set(String(b.id), String(b.name || '')));
    }

    const results: any[] = [];
    for (const u of users || []) {
      const ends = [u.subscription_ends_at, u.trial_ends_at]
        .filter(Boolean)
        .map((v: string) => new Date(v).getTime())
        .filter((t) => t > now);
      if (ends.length === 0) continue;
      const endMs = Math.min(...ends);
      const daysLeft = Math.ceil((endMs - now) / 86_400_000);
      if (daysLeft !== 7 && daysLeft !== 3) continue;

      const action = `تنبيه انتهاء اشتراك (${daysLeft} أيام)`;
      const since = new Date(now - 20 * 3_600_000).toISOString();
      const { data: existing } = await supabaseService
        .from('audit_logs')
        .select('id')
        .eq('user_id', u.id)
        .eq('action', action)
        .gte('timestamp', since)
        .limit(1);
      if (existing && existing.length > 0) {
        results.push({ user: u.id, daysLeft, status: 'already_sent' });
        continue;
      }

      const firstBrand = Array.isArray((u as any).brands_access) ? (u as any).brands_access[0] : '';
      const emailStatus = await sendExpiryEmail(
        { ...u, brandName: firstBrand ? brandNames.get(String(firstBrand)) || '' : '' },
        daysLeft,
        endMs
      );
      const phoneStatus = u.phone ? 'queued_no_channel' : 'no_phone';
      await supabaseService.from('audit_logs').insert({
        id: `log-${now}-${String(u.id).slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        user_id: u.id,
        user_name: u.name || '',
        user_role: 'subscriber',
        action,
        details: `تنبيه تلقائي قبل انتهاء الاشتراك بـ${daysLeft} أيام — البريد: ${emailStatus} | الموبايل (${u.phone || 'لا يوجد'}): ${phoneStatus}`,
      });
      results.push({ user: u.id, daysLeft, emailStatus, phoneStatus });
    }
    return res.json({ ok: true, checked: (users || []).length, sent: results.length, results });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'خطأ غير متوقع' });
  }
});

if (devStorageEnabled) {
  app.get('/api/storage', requireAuth, (req, res) => {
    if (fs.existsSync(DB_FILE)) {
      try {
        const data = fs.readFileSync(DB_FILE, 'utf-8');
        return res.json(JSON.parse(data));
      } catch (e) {
        return res.status(500).json({ error: 'فشل قراءة ملف البيانات' });
      }
    }
    return res.json(null);
  });

  app.post('/api/storage', requireAuth, (req, res) => {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(req.body, null, 2), 'utf-8');
      return res.json({ success: true, savedAt: new Date().toISOString() });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });
}

// API: تنزيل كود المشروع كاملاً (للمدير العام فقط)
app.get('/api/download-project-zip', requireAuth, requireAdmin, (_req, res) => {
  try {
    const zipBuffer = buildProjectZipBuffer(__dirname, 'brandflow-erp');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="brandflow-erp-project.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuffer);
  } catch (e: any) {
    console.error('Error building project ZIP:', e);
    return res.status(500).json({ error: e.message || 'فشل تجهيز ملف المشروع' });
  }
});

// Setup Vite or Static File Serving
async function startServer() {
  if (!isProd) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BrandFlow server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL && !process.env.CLOUDFLARE_WORKER) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
