import { supabase } from './supabase';
import { User } from '../types';
import { FEATURE_KEYS, FeatureKey, PlanLimits } from './features';

export type PlanPeriod = 'monthly' | 'quarterly' | 'yearly';

export interface SubscriptionPlan {
  id: string;
  name: string;
  priceEgp: number;
  period: PlanPeriod;
  features: string[];
  /** مفاتيح المميزات المفتوحة في الباقة — اللي مش موجود منها بيبقى مقفول */
  featureKeys: FeatureKey[];
  /** حدود رقمية اختيارية — null يعني غير محدود */
  limits: PlanLimits;
  isPublic: boolean;
  sortOrder: number;
}

export interface SubscriptionSettings {
  trialDays: number;
  vodafoneCashNumber: string;
  vodafoneCashName: string;
  publicPricingEnabled: boolean;
  supportWhatsapp: string;
}

export const DEFAULT_SUBSCRIPTION_SETTINGS: SubscriptionSettings = {
  trialDays: 7,
  vodafoneCashNumber: '',
  vodafoneCashName: '',
  publicPricingEnabled: false,
  supportWhatsapp: '',
};

const PLANS_CACHE = 'brandflow:sub-plans:v1';
const SETTINGS_CACHE = 'brandflow:sub-settings:v1';

export const PLAN_PERIOD_LABEL: Record<PlanPeriod, string> = {
  monthly: 'شهري',
  quarterly: 'ربع سنوي',
  yearly: 'سنوي',
};

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function normalizePlan(p: any): SubscriptionPlan {
  return {
    id: String(p?.id || `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    name: String(p?.name || 'باقة'),
    priceEgp: Number(p?.priceEgp ?? p?.price ?? 0) || 0,
    period: p?.period === 'yearly' ? 'yearly' : p?.period === 'quarterly' ? 'quarterly' : 'monthly',
    features: Array.isArray(p?.features) ? p.features.map((f: any) => String(f)).filter(Boolean) : [],
    // الباقات القديمة اللي اتعملت قبل نظام المميزات بتفتح كل حاجة افتراضياً
    featureKeys: Array.isArray(p?.featureKeys)
      ? (p.featureKeys as any[]).map((k) => String(k)).filter((k): k is FeatureKey => (FEATURE_KEYS as string[]).includes(k))
      : [...FEATURE_KEYS],
    limits: {
      maxBrands: Number(p?.limits?.maxBrands) > 0 ? Number(p.limits.maxBrands) : null,
      maxUsers: Number(p?.limits?.maxUsers) > 0 ? Number(p.limits.maxUsers) : null,
      maxProducts: Number(p?.limits?.maxProducts) > 0 ? Number(p.limits.maxProducts) : null,
      maxOrdersPerMonth: Number(p?.limits?.maxOrdersPerMonth) > 0 ? Number(p.limits.maxOrdersPerMonth) : null,
    },
    isPublic: p?.isPublic !== false,
    sortOrder: Number(p?.sortOrder ?? 0) || 0,
  };
}

export function normalizeSettings(s: any): SubscriptionSettings {
  return {
    trialDays: Number.isFinite(Number(s?.trialDays)) ? Math.max(0, Number(s.trialDays)) : DEFAULT_SUBSCRIPTION_SETTINGS.trialDays,
    vodafoneCashNumber: String(s?.vodafoneCashNumber || '').trim(),
    vodafoneCashName: String(s?.vodafoneCashName || '').trim(),
    publicPricingEnabled: Boolean(s?.publicPricingEnabled),
    supportWhatsapp: String(s?.supportWhatsapp || '').trim(),
  };
}

export function readCachedPlans(): SubscriptionPlan[] {
  const parsed = safeParse<any[]>(localStorage.getItem(PLANS_CACHE));
  return Array.isArray(parsed) ? parsed.map(normalizePlan) : [];
}

export function readCachedSettings(): SubscriptionSettings {
  return normalizeSettings(safeParse<any>(localStorage.getItem(SETTINGS_CACHE)));
}

function cacheConfig(plans: SubscriptionPlan[], settings: SubscriptionSettings) {
  try {
    localStorage.setItem(PLANS_CACHE, JSON.stringify(plans));
    localStorage.setItem(SETTINGS_CACHE, JSON.stringify(settings));
  } catch {
    /* التخزين المحلي غير متاح */
  }
}

export async function loadSubscriptionConfig(): Promise<{
  plans: SubscriptionPlan[];
  settings: SubscriptionSettings;
}> {
  if (!supabase) {
    return { plans: readCachedPlans(), settings: readCachedSettings() };
  }
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('key,value')
      .in('key', ['subscription_plans', 'subscription_settings']);
    if (error || !Array.isArray(data)) {
      return { plans: readCachedPlans(), settings: readCachedSettings() };
    }
    const map = new Map<string, string>(data.map((row: any) => [row.key, String(row.value ?? '')]));
    const plans = (safeParse<any[]>(map.get('subscription_plans') || '[]') || []).map(normalizePlan);
    const settings = normalizeSettings(safeParse<any>(map.get('subscription_settings') || '{}'));
    cacheConfig(plans, settings);
    return { plans, settings };
  } catch {
    return { plans: readCachedPlans(), settings: readCachedSettings() };
  }
}

export async function saveSubscriptionConfig(
  plans: SubscriptionPlan[],
  settings: SubscriptionSettings
): Promise<{ ok: boolean; error?: string }> {
  cacheConfig(plans, settings);
  if (!supabase) return { ok: false, error: 'قاعدة البيانات غير متصلة' };
  const rows = [
    { key: 'subscription_plans', value: JSON.stringify(plans) },
    { key: 'subscription_settings', value: JSON.stringify(settings) },
  ];
  const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message || 'تعذر حفظ إعدادات الاشتراك' };
  return { ok: true };
}

/** الباقات التي يجوز عرضها للجمهور: لازم المفتاح العام مفتوح والباقة معلمة «تظهر للجمهور» */
export function publicPlans(plans: SubscriptionPlan[], settings: SubscriptionSettings): SubscriptionPlan[] {
  if (!settings.publicPricingEnabled) return [];
  return plans
    .filter((p) => p.isPublic)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.priceEgp - b.priceEgp);
}

export type AccessState = 'admin' | 'staff' | 'free' | 'trial' | 'active' | 'readonly';

export interface AccessInfo {
  state: AccessState;
  label: string;
  endsAt: string | null;
  daysLeft: number | null;
  isReadOnly: boolean;
  /** هل هذا الحساب من نوع «عميل مشترك» أي يخضع للاشتراك؟ */
  isSubscriberAccount: boolean;
}

const DAY_MS = 86_400_000;

function toDate(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function daysLeftUntil(value?: string | null): number | null {
  const d = toDate(value);
  if (!d) return null;
  return Math.ceil((d.getTime() - Date.now()) / DAY_MS);
}

export function formatArabicDate(value?: string | null): string {
  const d = toDate(value);
  if (!d) return '';
  try {
    return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * حساب حالة الوصول للحساب:
 * - المدير العام وفريق العمل: وصول كامل بدون اشتراك أبداً.
 * - المسوّق: مجاني دائماً.
 * - العميل المشترك: تجربة مجانية ثم اشتراك، وبعد الانتهاء عرض فقط بدون أي إضافة أو تعديل.
 */
export function getAccess(u: User): AccessInfo {
  const role = u.role;
  if (role === 'admin' || u.isOwner) {
    return { state: 'admin', label: 'مدير عام — وصول كامل', endsAt: null, daysLeft: null, isReadOnly: false, isSubscriberAccount: false };
  }
  if (role === 'moderator' || role === 'production' || role === 'shipping') {
    return { state: 'staff', label: 'فريق العمل — وصول كامل', endsAt: null, daysLeft: null, isReadOnly: false, isSubscriberAccount: false };
  }
  if (role === 'affiliate') {
    return { state: 'free', label: 'مسوّق — مجاني', endsAt: null, daysLeft: null, isReadOnly: false, isSubscriberAccount: false };
  }

  // عميل مشترك
  const trialDaysLeft = daysLeftUntil(u.trialEndsAt);
  if (trialDaysLeft !== null && trialDaysLeft > 0) {
    return {
      state: 'trial',
      label: `تجربة مجانية — باقي ${trialDaysLeft} ${trialDaysLeft === 1 ? 'يوم' : 'أيام'}`,
      endsAt: u.trialEndsAt || null,
      daysLeft: trialDaysLeft,
      isReadOnly: false,
      isSubscriberAccount: true,
    };
  }

  const subDaysLeft = daysLeftUntil(u.subscriptionEndsAt);
  if (subDaysLeft !== null && subDaysLeft > 0) {
    return {
      state: 'active',
      label: `اشتراك مفعّل — باقي ${subDaysLeft} ${subDaysLeft === 1 ? 'يوم' : 'أيام'}`,
      endsAt: u.subscriptionEndsAt || null,
      daysLeft: subDaysLeft,
      isReadOnly: false,
      isSubscriberAccount: true,
    };
  }

  const lastEnd = toDate(u.subscriptionEndsAt) || toDate(u.trialEndsAt);
  return {
    state: 'readonly',
    label: lastEnd ? `انتهى الاشتراك في ${formatArabicDate(lastEnd.toISOString())}` : 'لا يوجد اشتراك مفعّل',
    endsAt: lastEnd ? lastEnd.toISOString() : null,
    daysLeft: 0,
    isReadOnly: true,
    isSubscriberAccount: true,
  };
}

/** الأيام المتبقية على أي مصدر وصول (تجربة أو اشتراك) — تُستخدم للتنبيهات */
export function accessDaysLeft(u: User): number | null {
  const trial = daysLeftUntil(u.trialEndsAt);
  if (trial !== null && trial > 0) return trial;
  const sub = daysLeftUntil(u.subscriptionEndsAt);
  if (sub !== null && sub > 0) return sub;
  return null;
}
