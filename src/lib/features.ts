/**
 * كتالوج مميزات الباقات.
 *
 * كل ميزة ليها مفتاح ثابت بيتخزن في الباقة (featureKeys)، واسم ووصف بلغة العميل،
 * ومكان التنفيذ: 'server' يعني الحجب بيتم على السيرفر/الداتابيز فعلاً،
 * و'ui' يعني الحجب في الواجهة بس (الميزة أصلاً بتتحسب أو تتنفذ في المتصفح).
 *
 * المميزات الأساسية (CORE_FEATURES) مش بتتحط في الباقات ومش بتتقفل أبداً،
 * لأن من غيرها النظام مش هينفع.
 */

export type FeatureKey =
  | 'extra_brands'
  | 'team'
  | 'audit_log'
  | 'shipping_companies'
  | 'expenses'
  | 'smart_import'
  | 'affiliates'
  | 'profit_reports'
  | 'exports'
  | 'print_labels'
  | 'multi_currency';

export type FeatureDefinition = {
  key: FeatureKey;
  label: string;
  description: string;
  enforced: 'server' | 'ui';
};

export const FEATURES: FeatureDefinition[] = [
  {
    key: 'extra_brands',
    label: 'براندات إضافية',
    description: 'يضيف أكتر من براند على نفس الحساب، وكل براند بمنتجاته وأوردراته.',
    enforced: 'server',
  },
  {
    key: 'team',
    label: 'الفريق والصلاحيات',
    description: 'يضيف مستخدمين بصلاحيات محددة (مودريتور، تصنيع ومخزن، شحن).',
    enforced: 'server',
  },
  {
    key: 'audit_log',
    label: 'سجل الحركات',
    description: 'يشوف كل حركة في النظام: مين عمل إيه وامتى.',
    enforced: 'server',
  },
  {
    key: 'shipping_companies',
    label: 'شركات الشحن',
    description: 'يسجّل شركات الشحن المتعاقد معاها وبيانات التعاقد.',
    enforced: 'server',
  },
  {
    key: 'expenses',
    label: 'المصروفات',
    description: 'يسجّل المصروفات ويوزّعها على البراندات.',
    enforced: 'server',
  },
  {
    key: 'smart_import',
    label: 'الاستيراد الذكي',
    description: 'يحوّل نص الأوردر المكتوب تلقائياً لبيانات أوردر منظمة.',
    enforced: 'server',
  },
  {
    key: 'affiliates',
    label: 'المسوّقين بالعمولة',
    description: 'يضيف مسوّق بنسبة عمولة على الأصناف ويحسب عمولته.',
    enforced: 'server',
  },
  {
    key: 'profit_reports',
    label: 'تقارير الأرباح والتكاليف',
    description: 'أرقام الإيراد والخامات والتصنيع والشحن وصافي الربح لكل براند.',
    enforced: 'ui',
  },
  {
    key: 'exports',
    label: 'تصدير Excel و CSV',
    description: 'تصدير الأوردرات لملف إكسل أو CSV.',
    enforced: 'ui',
  },
  {
    key: 'print_labels',
    label: 'طباعة البوالص والمانيفست',
    description: 'طباعة بوليصة الشحن ومانيفست التسليم.',
    enforced: 'ui',
  },
  {
    key: 'multi_currency',
    label: 'العملات المتعددة',
    description: 'يشتغل بأكتر من عملة (جنيه، ريال، درهم، دولار، يورو) بأسعار تحويل.',
    enforced: 'ui',
  },
];

export const FEATURE_KEYS = FEATURES.map((feature) => feature.key);

export function featureDefinition(key: FeatureKey): FeatureDefinition | undefined {
  return FEATURES.find((feature) => feature.key === key);
}

/** المميزات اللي بتفضل في كل باقة مهما كانت — مش بتظهر في المحرر ومش بتتقفل */
export const CORE_FEATURES: Array<{ label: string; description: string }> = [
  { label: 'الأوردرات ومتابعة الحالت', description: 'إنشاء الأوردر وتعديله ومتابعته من التصنيع للتسليم أو المرتجع.' },
  { label: 'المنتجات والمخزون', description: 'كتالوج المنتجات بمتغيراتها والكميات المتاحة.' },
  { label: 'براند أساسي', description: 'البراند الأساسي صاحب الحساب.' },
  { label: 'تسجيل الدخول والأمان', description: 'دخول الحساب وتغيير كلمة المرور.' },
];

export type PlanLimits = {
  maxBrands?: number | null;
  maxUsers?: number | null;
  maxProducts?: number | null;
  maxOrdersPerMonth?: number | null;
};

export const LIMIT_FIELDS: Array<{ key: keyof PlanLimits; label: string; hint: string }> = [
  { key: 'maxBrands', label: 'أقصى عدد براندات', hint: 'سيبه فاضي = غير محدود' },
  { key: 'maxUsers', label: 'أقصى عدد مستخدمين', hint: 'غير شامل صاحب الحساب' },
  { key: 'maxProducts', label: 'أقصى عدد منتجات', hint: 'سيبه فاضي = غير محدود' },
  { key: 'maxOrdersPerMonth', label: 'أقصى أوردرات في الشهر', hint: 'سيبه فاضي = غير محدود' },
];

// ===== التحكم في الوصول داخل الواجهة =====
// المصدر الحقيقي للحجب هو السيرفر (my_feature_keys / feature_enabled في قاعدة البيانات).
// الدوال دي بتعمل نفس الحساب في المتصفح عشان نخفي أو نقفل العنصر قبل ما المستخدم يحاول.

let ACTIVE_KEYS: Set<string> | null = null;

/** null = كل المميزات مفتوحة (من غير باقة أو حساب مالك/أدمن/مسوّق) */
export function setActiveFeatureKeys(keys: string[] | null) {
  ACTIVE_KEYS = keys ? new Set(keys) : null;
}

export function canUse(key: FeatureKey): boolean {
  return ACTIVE_KEYS === null || ACTIVE_KEYS.has(key);
}

export const FEATURE_LOCKED_EVENT = 'brandflow:feature-locked';

export function requestUpgrade(key: FeatureKey) {
  window.dispatchEvent(new CustomEvent(FEATURE_LOCKED_EVENT, { detail: { key } }));
}

type PlanLike = { id: string; featureKeys?: FeatureKey[]; limits?: PlanLimits };

/** يحسب مميزات المستخدم: المالك/الأدمن/المسوّق = باقة الحساب، وغيره باقته ثم باقة الحساب */
export function resolveFeatureKeys(
  user: { role: string; isOwner?: boolean; subscriptionPlanId?: string | null } | null,
  users: Array<{ isOwner?: boolean; subscriptionPlanId?: string | null }>,
  plans: PlanLike[]
): { keys: FeatureKey[] | null; plan: PlanLike | null; limits: PlanLimits } {
  const ownerPlanId = users.find((u) => u.isOwner)?.subscriptionPlanId || null;
  if (!user) return { keys: null, plan: null, limits: {} };
  const privileged = Boolean(user.isOwner) || user.role === 'admin' || user.role === 'affiliate';
  const planId = privileged ? ownerPlanId : (user.subscriptionPlanId || ownerPlanId);
  if (!planId) return { keys: null, plan: null, limits: {} };
  const plan = plans.find((p) => p.id === planId) || null;
  if (!plan) return { keys: null, plan: null, limits: {} };
  return { keys: plan.featureKeys || [], plan, limits: plan.limits || {} };
}
