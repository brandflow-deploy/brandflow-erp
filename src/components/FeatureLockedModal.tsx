import React from 'react';
import { Lock, X } from 'lucide-react';
import { FeatureKey, featureDefinition } from '../lib/features';
import { SubscriptionPlan, PLAN_PERIOD_LABEL } from '../lib/subscriptions';

interface FeatureLockedModalProps {
  feature: FeatureKey | null;
  plans: SubscriptionPlan[];
  supportWhatsapp?: string;
  onClose: () => void;
}

/** رسالة واضحة لما المستخدم يحاول يستخدم ميزة مش في باقته */
export const FeatureLockedModal: React.FC<FeatureLockedModalProps> = ({ feature, plans, supportWhatsapp, onClose }) => {
  if (!feature) return null;
  const def = featureDefinition(feature);
  const visible = plans.filter((p) => p.isPublic);
  const wa = String(supportWhatsapp || '').replace(/\D/g, '');

  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-center justify-center p-4" dir="rtl" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">{def?.label || 'ميزة مدفوعة'}</p>
              <p className="text-[11px] text-slate-500">الميزة دي مش ضمن الباقة الحالية</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
          {def?.description}
          <br />
          لو محتاجها، رقّي الباقة وهتتفتح على طول.
        </p>

        <div className="space-y-2">
          {visible.length === 0 && (
            <p className="text-[11px] text-slate-500 text-center py-2">مفيش باقات معروضة دلوقتي — كلّمنا على واتساب.</p>
          )}
          {visible.map((p) => {
            const has = (p.featureKeys || []).includes(feature);
            return (
              <div key={p.id} className={`flex items-center justify-between rounded-lg px-3 py-2 border ${has ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200'}`}>
                <div>
                  <p className="text-xs font-bold text-slate-800">{p.name} <span className="text-[10px] font-normal text-slate-500">({PLAN_PERIOD_LABEL[p.period]})</span></p>
                  <p className={`text-[10px] ${has ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                    {has ? '✓ الميزة دي مفتوحة فيها' : 'مش متضمنة'}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-indigo-600">{p.priceEgp.toLocaleString('en-US')} ج.م</span>
              </div>
            );
          })}
        </div>

        {wa && (
          <a
            href={`https://wa.me/${wa}`}
            target="_blank"
            rel="noreferrer"
            className="block text-center w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            كلّمنا على واتساب للترقية
          </a>
        )}
        <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
          تمام
        </button>
      </div>
    </div>
  );
};
