# BrandFlow ERP — Release 2.1.0-password-reset

- **Version:** 2.1.0-password-reset
- **Date:** 2026-12-01
- **Base:** 2.0.0-phase1 (نفس شغل المرحلة الأولى) + شاشة "نسيت كلمة المرور"
- **الحالة:** الكود مبني (`npm run build` ناجح). النشر مستني إعدادين على Supabase مش متاحين لصلاحية الـDeveloper.

## الجديد
1. شاشة "نسيت كلمة المرور؟" على صفحة الدخول: المستخدم يكتب إيميله، والنظام يطلب لينك استعادة من Supabase Auth.
   - الرد واحد سواء الإيميل مسجّل أو لأ ("لو البريد ده مسجّل عندنا، هيوصلك...").
2. شاشة "تعيين كلمة مرور جديدة" (`ResetPasswordScreen.tsx`) تظهر لما المستخدم يفتح لينك الاستعادة: باسورد جديد + تأكيد، 8 حروف على الأقل، وبتستخدم `supabase.auth.updateUser`.
3. دوال مساعدة في `src/lib/supabase.ts`: `requestPasswordReset`, `updatePassword`, `onPasswordRecovery`.
4. عنوان الرجوع بيتحسب من الصفحة نفسها (`origin + pathname`)، فيشتغل على workers.dev وعلى GitHub Pages من غير تعديل.

## المطلوب على Supabase قبل ما الخاصية تشتغل
1. Authentication → URL Configuration:
   - Site URL: `https://brandflow-erp.u9hkxp.workers.dev`
   - Redirect URLs: `https://brandflow-erp.u9hkxp.workers.dev/**` و `https://brandflow-deploy.github.io/brandflow-erp/**`
   (دلوقتي Site URL = http://localhost:3000 ومفيش Redirect URLs خالص، فأي لينك استعادة هيروح على localhost.)
2. Authentication → SMTP: لازم مزوّد إيميل. الإرسال الافتراضي في Supabase بيبعت لأعضاء فريق المشروع بس، وبحد أقصى رسالتين في الساعة.

## خطوات النشر
1. `npm ci`
2. `npm run build`
3. `npx wrangler deploy` (محتاج `CLOUDFLARE_API_TOKEN` بصلاحية Workers Scripts: Edit)

## 2.0.2 — 2026-12-01 (منشور)
**Worker:** brandflow-erp — Version ID `ec4ecadc-9753-4a68-9e82-56d5a6ef6d77` — bundle `index-DcS5-TOf.js`

1. شاشة الأرباح تفتح افتراضيًا على "آخر 30 يوم" بدل "الشهر ده" (كانت بتطلع أصفار في أول الشهر).
2. تنبيه "مفيش أوردرات في الفترة دي" + زرارين تبديل سريع (آخر 30 يوم / الشهر اللي فات) لما عدد الأوردرات = 0.
3. رقم النسخة ظاهر في الهيدر (`v2.0.2`) — للتأكد إن المتصفح على آخر نسخة (الـPWA service worker كان بيخدم كاش قديم).
4. شاشة "نسيت كلمة المرور" مخفية خلف `VITE_ENABLE_PASSWORD_RESET=true` لحد ما Supabase URL Configuration + SMTP يتظبطوا.

### ملاحظة تشغيل
الـPWA service worker بيسيرف الباندل القديم من الكاش بعد النشر. الحل للمستخدم: Clear site data أو إعادة تثبيت الـPWA. التحقق: رقم النسخة في الهيدر.
