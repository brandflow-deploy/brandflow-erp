import React, { useEffect, useMemo, useState } from 'react';
import { BrandLogo, BrandName, BrandSubtitle } from '../lib/branding';
import { Lock, Mail, Eye, EyeOff, LogIn, ShieldCheck, AlertCircle, Wrench, KeyRound, Sparkles } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { isSupabaseConfigured, signInWithPassword, requestPasswordReset } from '../lib/supabase';
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  PLAN_PERIOD_LABEL,
  SubscriptionPlan,
  SubscriptionSettings,
  loadSubscriptionConfig,
  publicPlans,
} from '../lib/subscriptions';

interface LoginScreenProps {
  devAuthEnabled: boolean;
  onDevLogin: (rememberMe: boolean) => void;
  onOpenSignup?: () => void;
  onOpenPlans?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ devAuthEnabled, onDevLogin, onOpenSignup, onOpenPlans }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // نسيت كلمة المرور
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetLimited, setResetLimited] = useState(false);

  const supabaseReady = isSupabaseConfigured();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subSettings, setSubSettings] = useState<SubscriptionSettings>(DEFAULT_SUBSCRIPTION_SETTINGS);

  useEffect(() => {
    loadSubscriptionConfig().then((cfg) => {
      setPlans(cfg.plans);
      setSubSettings(cfg.settings);
    });
  }, []);

  const shownPlans = useMemo(() => publicPlans(plans, subSettings), [plans, subSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور');
      return;
    }

    setBusy(true);
    const { error: signInError } = await signInWithPassword(normalizedEmail, password);
    setBusy(false);

    if (signInError) {
      setError(
        signInError.includes('Invalid login')
          ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة'
          : signInError
      );
    }
    // عند النجاح يلتقط التطبيق الجلسة تلقائياً ويحمّل الملف التعريفي
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = resetEmail.trim().toLowerCase();
    if (!normalizedEmail) return;
    setResetBusy(true);
    const { error: resetError } = await requestPasswordReset(normalizedEmail);
    setResetBusy(false);
    // نفس الرد سواء الإيميل مسجّل أو لأ (ماينفعش حد يعرف مين عنده حساب).
    // بنفرّق بس لو المشكلة تشغيلية زي حد الإرسال، وده مايكشفش حاجة عن الحساب.
    setResetLimited(Boolean(resetError && /rate|limit|too many|exceed/i.test(resetError)));
    setResetSent(true);
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 font-sans antialiased text-slate-900"
    >
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <BrandLogo size="lg" className="mx-auto" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              <BrandName /> <span className="text-indigo-600 font-mono text-lg"><BrandSubtitle /></span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              نظام إدارة الأوردرات والتصنيع والمخزون والعمل الجماعي
            </p>
          </div>
        </div>

        {/* شارة الاشتراك — تظهر فقط لو الإدارة فتحت الأسعار للجمهور */}
        {shownPlans.length > 0 && (
          <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-3">
            <p className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              النظام باشتراك
              {subSettings.trialDays > 0 && (
                <span className="text-emerald-700 font-bold">— أول {subSettings.trialDays} أيام مجاناً</span>
              )}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {shownPlans.map((pl) => (
                <span key={pl.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-[10px] font-bold text-indigo-800">
                  {pl.name}: <span className="font-mono">{pl.priceEgp.toLocaleString('ar-EG')} ج.م</span> / {PLAN_PERIOD_LABEL[pl.period]}
                </span>
              ))}
            </div>
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="mt-2 w-full text-center px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
              >
                شوف الباقات كاملة واختار
              </button>
            )}
          </div>
        )}

        {/* Login Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">تسجيل الدخول للنظام</h2>
              <p className="text-xs text-slate-500">أدخل بيانات حسابك للوصول لصلاحياتك</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
          </div>

          {!supabaseReady && !devAuthEnabled && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-bold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                قاعدة البيانات السحابية غير مضبوطة بعد. اضبط متغيرات VITE_SUPABASE_URL و
                VITE_SUPABASE_ANON_KEY ثم أعد تشغيل النظام. راجع ملف README لخطوات الإعداد.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {supabaseReady && mode === 'login' && (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">البريد الإلكتروني</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@brandflow.com"
                    dir="ltr"
                    className="w-full pr-10 pl-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">كلمة المرور</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full pr-10 pl-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute left-3 top-2.5 text-slate-400 hover:text-slate-700"
                    title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 font-medium select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>حفظ بيانات الدخول على هذا الجهاز</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? 'جارٍ تسجيل الدخول...' : 'دخول إلى لوحة التحكم'}</span>
              </button>

              {import.meta.env.VITE_ENABLE_PASSWORD_RESET === 'true' && (
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setError(null); setResetEmail(email); setResetSent(false); setResetLimited(false); }}
                  className="w-full text-center text-[11px] font-bold text-slate-500 hover:text-indigo-700 transition-colors flex items-center justify-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>نسيت كلمة المرور؟</span>
                </button>
              )}
            </form>
          )}

          {supabaseReady && mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-1">استعادة كلمة المرور</h3>
                <p className="text-[11px] text-slate-500">اكتب البريد الإلكتروني المسجّل في النظام، وهيوصلك لينك تغيّر منه كلمة المرور.</p>
              </div>

              {resetSent ? (
                <div className="space-y-2">
                  <div className="p-3 bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-xl text-xs font-bold leading-6">
                    لو البريد ده مسجّل عندنا، هيوصلك خلال دقايق لينك لتغيير كلمة المرور. راجع صندوق الوارد والـSpam.
                  </div>
                  {resetLimited && (
                    <p className="text-[11px] text-amber-700">لو جربت أكتر من مرة في وقت قصير، استنى شوية قبل ما تحاول تاني.</p>
                  )}
                </div>
              ) : (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">البريد الإلكتروني</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="name@brandflow.com"
                        dir="ltr"
                        className="w-full pr-10 pl-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{resetBusy ? 'جارٍ الإرسال...' : 'ابعت لينك تغيير كلمة المرور'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => { setMode('login'); setResetSent(false); setResetLimited(false); }}
                className="w-full text-center text-[11px] font-bold text-slate-500 hover:text-slate-800 transition-colors"
              >
                رجوع لتسجيل الدخول
              </button>
            </form>
          )}

          {devAuthEnabled && (
            <button
              type="button"
              onClick={() => onDevLogin(rememberMe)}
              className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
            >
              <Wrench className="w-4 h-4" />
              <span>دخول وضع التطوير المحلي (بدون Supabase)</span>
            </button>
          )}

          {onOpenSignup && supabaseReady && (
            <button
              type="button"
              onClick={onOpenSignup}
              className="w-full text-center text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
            >
              حساب جديد؟ اعمل حسابك من هنا
            </button>
          )}

          <PWAInstallButton variant="card" />
        </div>
      </div>
    </div>
  );
};
