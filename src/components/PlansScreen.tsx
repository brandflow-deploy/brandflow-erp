import React, { useEffect, useMemo, useState } from 'react';
import { BrandLogo, BrandName, BrandSubtitle } from '../lib/branding';
import { ArrowRight, Check, Sparkles, Tag } from 'lucide-react';
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  PLAN_PERIOD_LABEL,
  SubscriptionPlan,
  SubscriptionSettings,
  loadSubscriptionConfig,
  publicPlans,
} from '../lib/subscriptions';

interface PlansScreenProps {
  onBackToLogin: () => void;
  /** planId = '' يعني إنه دخل التسجيل من غير باقة محددة */
  onSelectPlan: (planId: string) => void;
}

/**
 * صفحة الباقات العامة: كروت جنب بعض، كل كارت فيه الاسم والسعر والمميزات وزرار "اختار".
 * الباقات بتيجي من تابة الاشتراكات في الأدمن. لو مفيش باقات متاحة للجمهور
 * الصفحة بتفضل شغالة برسالة واضحة وزرار تسجيل، مش بتطلع فاضية ولا مكسورة.
 */
export const PlansScreen: React.FC<PlansScreenProps> = ({ onBackToLogin, onSelectPlan }) => {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [settings, setSettings] = useState<SubscriptionSettings>(DEFAULT_SUBSCRIPTION_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSubscriptionConfig()
      .then((cfg) => {
        setPlans(cfg.plans);
        setSettings(cfg.settings);
      })
      .finally(() => setLoading(false));
  }, []);

  const shown = useMemo(() => publicPlans(plans, settings), [plans, settings]);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-100 py-10 px-4 font-sans antialiased text-slate-900">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <BrandLogo size="lg" className="mx-auto" />
          <h1 className="text-2xl font-bold tracking-tight">
            <BrandName /> <span className="text-indigo-600 font-mono text-lg"><BrandSubtitle /></span>
          </h1>
          <p className="text-sm text-slate-600 font-bold">اختار الباقة اللي تناسبك وابدأ على طول</p>
          {settings.trialDays > 0 && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              أول {settings.trialDays} أيام مجاناً على أي باقة
            </p>
          )}
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500 font-bold">
            بنجيب الباقات...
          </div>
        ) : shown.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <Tag className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold">الباقات لسه مش منشورة</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                الإدارة بتظبط الأسعار دلوقتي. تقدر تعمل حسابك وتدخل على طول، وهنبلغك بالباقات أول ما تنزل.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectPlan('')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              إنشاء حساب
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((plan) => (
              <div
                key={plan.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4"
              >
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{plan.name}</h3>
                  <div className="mt-2 flex items-end gap-1.5">
                    <span className="text-3xl font-black text-indigo-700 font-mono">
                      {plan.priceEgp.toLocaleString('ar-EG')}
                    </span>
                    <span className="text-xs font-bold text-slate-500 mb-1">ج.م</span>
                    <span className="text-xs font-bold text-slate-400 mb-1">/ {PLAN_PERIOD_LABEL[plan.period]}</span>
                  </div>
                </div>

                {plan.features.length > 0 && (
                  <ul className="space-y-2 flex-1">
                    {plan.features.map((feature, index) => (
                      <li key={`${plan.id}-${index}`} className="flex items-start gap-2 text-xs text-slate-700">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => onSelectPlan(plan.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  اختار
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onSelectPlan('')}
            className="text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            إنشاء حساب من غير باقة
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            رجوع لتسجيل الدخول
          </button>
        </div>
      </div>
    </div>
  );
};
