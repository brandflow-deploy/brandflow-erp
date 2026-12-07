import React, { useState } from 'react';
import { AlertTriangle, Lock, MessageCircle, RefreshCw, Loader2, CheckCircle2, Eye } from 'lucide-react';
import { AccessInfo, SubscriptionSettings, formatArabicDate } from '../lib/subscriptions';
import { User } from '../types';

interface ExpiredProps {
  user: User;
  access: AccessInfo;
  settings: SubscriptionSettings;
  ordersCount: number;
  productsCount: number;
  onRequestRenewal: () => Promise<{ ok: boolean; error?: string }>;
  onDismiss: () => void;
}

const whatsappLink = (number: string, text: string) => {
  const digits = number.replace(/[^\d]/g, '');
  if (!digits) return null;
  const withCountry = digits.startsWith('20') ? digits : `20${digits.replace(/^0/, '')}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`;
};

export const SubscriptionExpiredModal: React.FC<ExpiredProps> = ({
  user,
  access,
  settings,
  ordersCount,
  productsCount,
  onRequestRenewal,
  onDismiss,
}) => {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wa = whatsappLink(settings.supportWhatsapp || settings.vodafoneCashNumber, `مرحباً، عايز أجدّد اشتراك حساب ${user.name}`);

  const requestRenewal = async () => {
    setSending(true);
    setError(null);
    const res = await onRequestRenewal();
    setSending(false);
    if (res.ok) setSent(true);
    else setError(res.error || 'تعذر إرسال الطلب');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="bg-gradient-to-l from-amber-500 to-amber-600 px-5 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
            <Lock className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-white font-bold text-sm">حسابك محتاج تجديد</h2>
            <p className="text-white/85 text-[11px] mt-0.5">بياناتك كلها محفوظة زي ما هي</p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <p className="text-sm font-bold text-slate-900">{user.name}</p>
            <p className="text-[11px] text-slate-500">{access.label}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-xl font-black text-slate-900 font-mono">{ordersCount}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">أوردر محفوظ</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-xl font-black text-slate-900 font-mono">{productsCount}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">منتج محفوظ</p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            تقدر تفتح بياناتك وتشوفها في أي وقت، لكن الإضافة والتعديل بيتوقفوا لحد التجديد.
          </p>

          {settings.vodafoneCashNumber && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
              <p className="text-[11px] font-bold text-indigo-900">التجديد على فودافون كاش</p>
              <p className="text-sm font-black text-indigo-700 font-mono mt-1" dir="ltr">
                {settings.vodafoneCashNumber}
              </p>
              {settings.vodafoneCashName && (
                <p className="text-[11px] text-indigo-800 mt-0.5">باسم: {settings.vodafoneCashName}</p>
              )}
              <p className="text-[10px] text-indigo-700/80 mt-1">ابعت التحويل وكلّمنا على واتساب وهنفعّل الاشتراك على طول.</p>
            </div>
          )}

          {error && (
            <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              {error}
            </p>
          )}

          {sent ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <p className="text-[11px] font-bold text-emerald-800">طلب التجديد وصل للإدارة — هنتواصل معاك في أقرب وقت.</p>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={requestRenewal}
                disabled={sending}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span>طلبت التجديد</span>
              </button>
              {wa ? (
                <a
                  href={wa}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>كلّمنا واتساب</span>
                </a>
              ) : (
                <span className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold">
                  <MessageCircle className="w-4 h-4" />
                  <span>واتساب الإدارة</span>
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onDismiss}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-slate-600 hover:text-slate-900 text-xs font-bold"
          >
            <Eye className="w-4 h-4" />
            <span>تصفّح بياناتي للقراءة فقط</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ReadOnlyBanner: React.FC<{ access: AccessInfo; onOpen: () => void }> = ({ access, onOpen }) => (
  <div className="bg-amber-50 border-b border-amber-200 px-3 py-2 flex items-center justify-between gap-3" dir="rtl">
    <div className="flex items-center gap-2 min-w-0">
      <Lock className="w-4 h-4 text-amber-600 shrink-0" />
      <p className="text-[11px] font-bold text-amber-900 truncate">
        وضع العرض فقط — {access.endsAt ? `انتهى الاشتراك في ${formatArabicDate(access.endsAt)}` : 'لا يوجد اشتراك مفعّل'}
      </p>
    </div>
    <button
      type="button"
      onClick={onOpen}
      className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
    >
      تجديد الاشتراك
    </button>
  </div>
);
