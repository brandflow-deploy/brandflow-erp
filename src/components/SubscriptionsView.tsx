import React, { useEffect, useMemo, useState } from 'react';
import {
  CreditCard,
  Eye,
  EyeOff,
  Plus,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  PLAN_PERIOD_LABEL,
  PlanPeriod,
  SubscriptionPlan,
  SubscriptionSettings,
  normalizePlan,
  publicPlans,
} from '../lib/subscriptions';
import { FEATURES, LIMIT_FIELDS, FeatureKey } from '../lib/features';

interface SubscriptionsViewProps {
  plans: SubscriptionPlan[];
  settings: SubscriptionSettings;
  onSave: (plans: SubscriptionPlan[], settings: SubscriptionSettings) => Promise<{ ok: boolean; error?: string }>;
}

const emptyPlan = (index: number): SubscriptionPlan =>
  normalizePlan({
    id: `plan-${Date.now()}-${index}`,
    name: index === 0 ? 'الباقة الشهرية' : 'باقة جديدة',
    priceEgp: 0,
    period: index === 0 ? 'monthly' : 'yearly',
    features: [],
    isPublic: true,
    sortOrder: index,
  });

export const SubscriptionsView: React.FC<SubscriptionsViewProps> = ({ plans: plansProp, settings: settingsProp, onSave }) => {
  const [plans, setPlans] = useState<SubscriptionPlan[]>(plansProp);
  const [settings, setSettings] = useState<SubscriptionSettings>(settingsProp);
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => setPlans(plansProp), [plansProp]);
  useEffect(() => setSettings(settingsProp), [settingsProp]);

  const visible = useMemo(() => publicPlans(plans, settings), [plans, settings]);

  const updatePlan = (id: string, patch: Partial<SubscriptionPlan>) =>
    setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const toggleFeature = (id: string, key: FeatureKey) =>
    setPlans((prev) =>
      prev.map((plan) =>
        plan.id === id
          ? {
              ...plan,
              featureKeys: plan.featureKeys.includes(key)
                ? plan.featureKeys.filter((k) => k !== key)
                : [...plan.featureKeys, key],
            }
          : plan
      )
    );

  const handleSave = async () => {
    setSaving(true);
    setFlash(null);
    const res = await onSave(plans, settings);
    setSaving(false);
    setFlash(res.ok ? { kind: 'ok', text: 'تم حفظ إعدادات الاشتراك' } : { kind: 'err', text: res.error || 'تعذر الحفظ' });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-indigo-600" />
          <h2 className="font-bold text-slate-900 text-sm">الاشتراكات والتحصيل</h2>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          حدّدي أسعار الاشتراك، وإمتى الأسعار تظهر للناس على شاشة الدخول والتسجيل. السعر مش لازم يكون نهائي — تقدري تغيّريه أو تخفيه في أي وقت.
        </p>
      </div>

      {flash && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-bold border ${
            flash.kind === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {flash.kind === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{flash.text}</span>
        </div>
      )}

      {/* الظهور للجمهور */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">الأسعار تظهر للجمهور</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              لو مقفولة: أي حد يفتح شاشة الدخول أو التسجيل مش هيشوف أي سعر. لو مفتوحة: بتظهر الباقات اللي عليها علامة «تظهر للجمهور» بس.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, publicPricingEnabled: !s.publicPricingEnabled }))}
            className={`shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
              settings.publicPricingEnabled
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {settings.publicPricingEnabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{settings.publicPricingEnabled ? 'ظاهرة للجمهور' : 'مخفية عن الجمهور'}</span>
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">أيام التجربة المجانية:</label>
            <input
              type="number"
              min={0}
              value={settings.trialDays}
              onChange={(e) => setSettings((s) => ({ ...s, trialDays: Math.max(0, Number(e.target.value) || 0) }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900"
            />
            <p className="text-[10px] text-slate-400 mt-1">بتتطبق على أي حساب براند جديد</p>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">رقم واتساب الدعم:</label>
            <input
              type="tel"
              dir="ltr"
              value={settings.supportWhatsapp}
              onChange={(e) => setSettings((s) => ({ ...s, supportWhatsapp: e.target.value }))}
              placeholder="01xxxxxxxxx"
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900"
            />
            <p className="text-[10px] text-slate-400 mt-1">بيظهر في رسائل التنبيه للأعضاء (سيبه فاضي لو مش عايزة)</p>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">رقم فودافون كاش:</label>
            <input
              type="tel"
              dir="ltr"
              value={settings.vodafoneCashNumber}
              onChange={(e) => setSettings((s) => ({ ...s, vodafoneCashNumber: e.target.value }))}
              placeholder="010xxxxxxxx"
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">الاسم المسجّل على المحفظة:</label>
            <input
              type="text"
              value={settings.vodafoneCashName}
              onChange={(e) => setSettings((s) => ({ ...s, vodafoneCashName: e.target.value }))}
              placeholder="الاسم زي ما هو على فودافون كاش"
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
            />
          </div>
        </div>
      </div>

      {/* الباقات */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">الباقات</h3>
            <p className="text-xs text-slate-500 mt-1">كل باقة ليها سعر ومدة، وتقدري تخفي باقة لوحدها من غير ما تقفلي كل الأسعار.</p>
          </div>
          <button
            type="button"
            onClick={() => setPlans((prev) => [...prev, emptyPlan(prev.length)])}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة باقة</span>
          </button>
        </div>

        {plans.length === 0 ? (
          <div className="text-center py-8 border border-dashed border-slate-200 rounded-xl">
            <Sparkles className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs text-slate-500 mt-2">مفيش باقات لسه. أضيفي باقة شهرية وباقة سنوية وحددي السعر.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {plans.map((plan) => (
              <div key={plan.id} className="border border-slate-200 rounded-xl p-3 space-y-3 bg-slate-50/40">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">اسم الباقة:</label>
                    <input
                      type="text"
                      value={plan.name}
                      onChange={(e) => updatePlan(plan.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">السعر (ج.م):</label>
                    <input
                      type="number"
                      min={0}
                      value={plan.priceEgp}
                      onChange={(e) => updatePlan(plan.id, { priceEgp: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">المدة:</label>
                    <select
                      value={plan.period}
                      onChange={(e) => updatePlan(plan.id, { period: e.target.value as PlanPeriod })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 font-semibold"
                    >
                      <option value="monthly">شهري</option>
                      <option value="quarterly">ربع سنوي</option>
                      <option value="yearly">سنوي</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">المميزات المكتوبة على كارت الباقة (كل ميزة في سطر):</label>
                  <textarea
                    rows={4}
                    value={plan.features.join('\n')}
                    onChange={(e) => updatePlan(plan.id, { features: e.target.value.split('\n') })}
                    placeholder={'أوردرات غير محدودة\nتقارير أرباح\nدعم على واتساب'}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs leading-relaxed"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold text-slate-700">المميزات المفتوحة في الباقة</p>
                    <span className="text-[10px] font-bold text-slate-500">
                      {plan.featureKeys.length} من {FEATURES.length} مفتوحة
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    اللي عليه علامة ✓ بيتفتح لصاحب الباقة، والباقي بيظهر له مقفول برسالة إنه يرقّي.
                    الأوردرات والمنتجات والبراند الأساسي والدخول مفتوحين في كل الباقات دايماً.
                  </p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {FEATURES.map((feature) => {
                      const on = plan.featureKeys.includes(feature.key);
                      return (
                        <label
                          key={feature.key}
                          className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer transition-colors ${
                            on ? 'bg-white border-emerald-300' : 'bg-white border-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleFeature(plan.id, feature.key)}
                            className="mt-0.5 w-3.5 h-3.5 accent-emerald-600"
                          />
                          <span className="min-w-0">
                            <span className="block text-[11px] font-bold text-slate-800">
                              {feature.label}
                              {feature.enforced === 'ui' && (
                                <span className="text-[9px] font-bold text-amber-600"> (واجهة)</span>
                              )}
                            </span>
                            <span className="block text-[10px] text-slate-500 leading-snug">{feature.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-4">
                  {LIMIT_FIELDS.map((field) => (
                    <div key={field.key}>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">{field.label}:</label>
                      <input
                        type="number"
                        min={0}
                        value={plan.limits[field.key] ?? ''}
                        placeholder="غير محدود"
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            limits: {
                              ...plan.limits,
                              [field.key]:
                                e.target.value === '' ? null : Math.max(1, Number(e.target.value) || 1),
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-slate-900"
                      />
                      <p className="text-[9px] text-slate-400 mt-0.5">{field.hint}</p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => updatePlan(plan.id, { isPublic: !plan.isPublic })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                      plan.isPublic ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {plan.isPublic ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{plan.isPublic ? 'تظهر للجمهور' : 'مخفية'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlans((prev) => prev.filter((p) => p.id !== plan.id))}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف الباقة</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <p className="text-[11px] text-slate-500">
            {settings.publicPricingEnabled
              ? visible.length > 0
                ? `هيظهر للجمهور ${visible.length} باقة`
                : 'الأسعار مفتوحة للجمهور بس مفيش باقة معلّمة «تظهر للجمهور»'
              : 'الأسعار مخفية عن الجمهور دلوقتي'}
          </p>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>حفظ الإعدادات</span>
          </button>
        </div>
      </div>

      {/* معاينة ما يراه الجمهور */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
        <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-indigo-600" />
          ده اللي هيظهر للي جاي يسجّل دلوقتي
        </h3>
        {visible.length === 0 ? (
          <p className="text-xs text-slate-500 mt-2">
            مفيش حاجة ظاهرة. شاشة التسجيل هتظهر من غير أي كلام عن الأسعار.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {visible.map((p) => (
              <div key={p.id} className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
                <p className="text-xs font-bold text-indigo-900">{p.name}</p>
                <p className="text-lg font-black text-indigo-700 font-mono mt-1">
                  {p.priceEgp.toLocaleString('ar-EG')} <span className="text-[11px] font-bold">ج.م / {PLAN_PERIOD_LABEL[p.period]}</span>
                </p>
                {p.features.filter(Boolean).length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {p.features.filter(Boolean).slice(0, 3).map((f, i) => (
                      <li key={i} className="text-[10px] text-indigo-800">
                        • {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
        {settings.publicPricingEnabled && settings.trialDays > 0 && (
          <p className="text-[11px] text-emerald-700 mt-2 font-bold">
            + أول {settings.trialDays} أيام تجربة مجانية لأي حساب جديد
          </p>
        )}
      </div>
    </div>
  );
};
