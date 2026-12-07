import React, { useEffect, useRef, useState } from 'react';
import { Palette, Upload, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { DEFAULT_BRANDING, useBranding } from '../lib/branding';

const MAX_LOGO_BYTES = 200 * 1024;

export const BrandingSettingsCard: React.FC = () => {
  const { branding, refresh } = useBranding();
  const [name, setName] = useState(branding.appName);
  const [subtitle, setSubtitle] = useState(branding.appSubtitle);
  const [logo, setLogo] = useState<string | null>(branding.appLogo);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(branding.appName);
    setSubtitle(branding.appSubtitle);
    setLogo(branding.appLogo);
  }, [branding]);

  const handlePickLogo = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage({ ok: false, text: 'الملف لازم يكون صورة (PNG أو JPG أو SVG)' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setMessage({ ok: false, text: 'المتصفح مش قادر يقرأ الصورة' });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > MAX_LOGO_BYTES) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        if (dataUrl.length > MAX_LOGO_BYTES) {
          setMessage({ ok: false, text: 'الصورة كبيرة — استخدمي صورة أبسط أو أصغر' });
          return;
        }
        setLogo(dataUrl);
        setMessage(null);
      };
      img.onerror = () => setMessage({ ok: false, text: 'مش قادر أقرأ الصورة — جرّبي صورة PNG' });
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!supabase) {
      setMessage({ ok: false, text: 'قاعدة البيانات غير مضبوطة' });
      return;
    }
    setSaving(true);
    setMessage(null);
    const rows = [
      { key: 'app_name', value: name.trim() || DEFAULT_BRANDING.appName },
      { key: 'app_subtitle', value: subtitle.trim() },
      { key: 'app_logo', value: logo || '' },
    ];
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSaving(false);
    if (error) {
      setMessage({ ok: false, text: `تعذّر الحفظ: ${error.message}` });
      return;
    }
    await refresh();
    setMessage({ ok: true, text: 'تم الحفظ — الاسم واللوجو بيتطبقوا على النظام لكل المستخدمين' });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
        <Palette className="w-4 h-4 text-indigo-600" />
        <span>اسم النظام واللوجو</span>
      </h2>
      <p className="text-[11px] text-slate-500">
        الاسم واللوجو بيظهروا في الشريط العلوي، شاشة الدخول، شاشة الطباعة، وشاشة تنزيل التطبيق.
      </p>

      <div className="flex items-center gap-4 flex-wrap">
        {logo ? (
          <img
            src={logo}
            alt={name}
            className="w-16 h-16 rounded-xl object-cover bg-white border border-slate-200"
          />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-indigo-600 text-white font-bold text-xl flex items-center justify-center">
            BF
          </div>
        )}
        <div className="space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-2 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع لوجو جديد</span>
            </button>
            {logo && (
              <button
                type="button"
                onClick={() => setLogo(null)}
                className="px-3 py-2 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>إزالة</span>
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-400">PNG أو JPG أو SVG · مربّع أفضل · أقل من 200 كيلوبايت</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handlePickLogo(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">اسم النظام:</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder={DEFAULT_BRANDING.appName}
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">الاسم الإنجليزي (اختياري):</label>
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder={DEFAULT_BRANDING.appSubtitle}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl transition-colors"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ الاسم واللوجو'}
        </button>
        {message && (
          <span
            className={`text-[11px] font-semibold flex items-center gap-1 ${
              message.ok ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {message.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            <span>{message.text}</span>
          </span>
        )}
      </div>
    </div>
  );
};
