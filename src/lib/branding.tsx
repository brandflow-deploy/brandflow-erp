import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';

export interface BrandingConfig {
  appName: string;
  appSubtitle: string;
  appLogo: string | null;
}

export const DEFAULT_BRANDING: BrandingConfig = {
  appName: 'براند فلو',
  appSubtitle: 'BrandFlow ERP',
  appLogo: null,
};

const CACHE_KEY = 'brandflow:branding:v1';

interface BrandingContextValue {
  branding: BrandingConfig;
  refresh: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  refresh: async () => {},
});

export const useBranding = () => useContext(BrandingContext);

function readCache(): BrandingConfig {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw);
    return {
      appName: typeof parsed?.appName === 'string' && parsed.appName.trim() ? parsed.appName : DEFAULT_BRANDING.appName,
      appSubtitle:
        typeof parsed?.appSubtitle === 'string' && parsed.appSubtitle.trim()
          ? parsed.appSubtitle
          : DEFAULT_BRANDING.appSubtitle,
      appLogo: typeof parsed?.appLogo === 'string' && parsed.appLogo ? parsed.appLogo : null,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBranding] = useState<BrandingConfig>(() => readCache());

  const refresh = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('key,value')
        .in('key', ['app_name', 'app_subtitle', 'app_logo']);
      if (error || !Array.isArray(data) || data.length === 0) return;
      const map = new Map<string, string>(data.map((row: any) => [row.key, String(row.value ?? '')]));
      const next: BrandingConfig = {
        appName: (map.get('app_name') || '').trim() || DEFAULT_BRANDING.appName,
        appSubtitle: (map.get('app_subtitle') || '').trim() || DEFAULT_BRANDING.appSubtitle,
        appLogo: (map.get('app_logo') || '').trim() || null,
      };
      setBranding(next);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      } catch {
        /* التخزين المحلي غير متاح */
      }
    } catch {
      /* تجاهل أخطاء الشبكة — نكمل بالافتراضي */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    document.title = `${branding.appName} | ${branding.appSubtitle} — إدارة الأوردرات والتصنيع والبراندات`;
  }, [branding]);

  return <BrandingContext.Provider value={{ branding, refresh }}>{children}</BrandingContext.Provider>;
};

export const BrandLogo: React.FC<{ size?: 'sm' | 'lg'; className?: string }> = ({
  size = 'sm',
  className = '',
}) => {
  const { branding } = useBranding();
  const dims = size === 'lg' ? 'w-12 h-12 rounded-xl text-xl' : 'w-9 h-9 rounded-xl text-base';
  if (branding.appLogo) {
    return (
      <img
        src={branding.appLogo}
        alt={branding.appName}
        className={`${dims} object-cover bg-white border border-slate-700 ${className}`}
      />
    );
  }
  const look = size === 'lg' ? 'bg-slate-900 border border-slate-800 shadow-sm' : 'bg-indigo-600';
  return (
    <div className={`${dims} ${look} text-white font-bold flex items-center justify-center ${className}`}>
      BF
    </div>
  );
};

export const BrandName: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { branding } = useBranding();
  return <span className={className}>{branding.appName}</span>;
};

export const BrandSubtitle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { branding } = useBranding();
  return <span className={className}>{branding.appSubtitle}</span>;
};
