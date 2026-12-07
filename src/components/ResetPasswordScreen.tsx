import React, { useState } from 'react';
import { BrandLogo, BrandName, BrandSubtitle } from '../lib/branding';
import { Lock, Eye, EyeOff, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { updatePassword } from '../lib/supabase';

interface ResetPasswordScreenProps {
  onDone: () => void;
}

/**
 * شاشة تظهر بعد ما المستخدم يفتح لينك استعادة كلمة المرور من الإيميل.
 * الجلسة بتكون مفتوحة مؤقتاً بصلاحية الاستعادة، وهنا بيحدد باسورد جديد.
 */
export const ResetPasswordScreen: React.FC<ResetPasswordScreenProps> = ({ onDone }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('كلمة المرور لازم تكون 8 حروف أو أرقام على الأقل');
      return;
    }
    if (password !== confirm) {
      setError('كلمتا المرور غير متطابقتين');
      return;
    }

    setBusy(true);
    const { error: updateError } = await updatePassword(password);
    setBusy(false);

    if (updateError) {
      setError(
        updateError.includes('should be different')
          ? 'كلمة المرور الجديدة لازم تكون مختلفة عن القديمة'
          : updateError
      );
      return;
    }
    setDone(true);
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 font-sans antialiased text-slate-900"
    >
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <BrandLogo size="lg" className="mx-auto" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              <BrandName /> <span className="text-indigo-600 font-mono text-lg"><BrandSubtitle /></span>
            </h1>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">تعيين كلمة مرور جديدة</h2>
              <p className="text-xs text-slate-500">اختر كلمة مرور جديدة لحسابك</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
          </div>

          {done ? (
            <div className="space-y-4">
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>تم تغيير كلمة المرور. تقدر تدخل بيها من دلوقتي.</span>
              </div>
              <button
                type="button"
                onClick={onDone}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-colors"
              >
                الدخول إلى النظام
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">كلمة المرور الجديدة</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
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

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">تأكيد كلمة المرور</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full pr-10 pl-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500">8 حروف أو أرقام على الأقل.</p>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                <Lock className="w-4 h-4" />
                <span>{busy ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
