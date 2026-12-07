# خطة (ب): إعادة تعيين كلمة المرور من داخل النظام (بدون إيميل)

الحالة: **جاهزة للتنفيذ، غير منفّذة**. لا تغيير على Supabase، لا نشر، لا تغيير في قاعدة البيانات.

## الفكرة
الآدمن يولّد باسورد مؤقت لمستخدم من شاشة إعدادات الفريق، يشوفه مرة واحدة وينسخه ويبعته له، والنظام يجبر المستخدم على تغييره أول دخول.

## ما هو موجود أصلاً (بدون أي كود)
- `PATCH /api/admin/users/:id` في `server.ts` بيقبل `password` وبينادي `supabaseService.auth.admin.updateUserById(id, { password })`.
- شاشة `TeamSettingsView.tsx` فيها خانة "كلمة مرور جديدة" عند تعديل مستخدم (سطر 458) وبتبعت `password` في الـPATCH.
- الـWorker عليه `SUPABASE_SERVICE_ROLE_KEY` كـsecret (اتأكدت من `wrangler secret list`).
- المسار شغّال على النسخة الحيّة: `PATCH /api/admin/users/<uuid>` من غير توكن بيرجّع 401.
=> يعني "الآدمن يحط باسورد" ممكن يتم النهاردة يدوي، الناقص بس: توليد + عرض مرة واحدة + إجبار التغيير.

## الملفات اللي هتتغير
1. `server.ts`
   - توسيع `PATCH /api/admin/users/:id`: يقبل `generateTempPassword: true`.
   - يولّد باسورد عشوائي (12 حرف: حروف كبيرة/صغيرة + أرقام، بدون حروف متشابهة زي O/0 وI/l).
   - `supabaseService.auth.admin.updateUserById(id, { password: temp, user_metadata: { force_password_change: true } })`.
   - يرجّع `{ success: true, tempPassword: temp }` مرة واحدة في الرد (مش بيتخزن في الداتابيز ولا في اللوج).
   - (اختياري) `POST /api/admin/users/:id/reset-password` كمسار أوضح بدل ما نوسّع PATCH.

2. `src/lib/supabase.ts`
   - `mustChangePassword(): boolean` — يقرا `session.user.user_metadata.force_password_change`.
   - تعديل `updatePassword()` لتشيل العلامة بعد التغيير: `supabase.auth.updateUser({ password, data: { force_password_change: false } })`.
   - `fetchCurrentProfile()` تفضل زي ما هي (الملف التعريفي في `team_users` مش بيتغير).

3. `src/App.tsx`
   - حالة `mustChangePassword` تتظبط بعد `loadProfile()`.
   - بوابة قبل الواجهة (جنب بوابة `passwordRecovery` في سطر 921): لو العلامة true → `<ResetPasswordScreen forced onDone=... />`.

4. `src/components/ResetPasswordScreen.tsx`
   - props جديدة اختيارية: `forced?: boolean`, `title?`, `subtitle?` — عشان نفس الشاشة تخدم "نسيت الباسورد" و"لازم تغيّر الباسورد".
   - رسالة مختلفة لو `forced` ("لازم تحدد كلمة مرور جديدة قبل ما تكمل").

5. `src/components/TeamSettingsView.tsx`
   - زرار "إعادة تعيين كلمة المرور" في صف المستخدم (أو جوّه فورم التعديل).
   - بينادي الـPATCH بـ`generateTempPassword: true`.
   - مودال بيعرض الباسورد المؤقت مرة واحدة + زرار نسخ + تنبيه "ابعتها للمستخدم، ومش هتظهر تاني".

6. `RELEASE.md` + `package.json` — نسخة `2.2.0`.

## الخطوات بالترتيب
1. رفع النسخة لـ2.2.0.
2. تنفيذ تعديلات `server.ts` (الأهم: توليد الباسورد + العلامة).
3. تنفيذ `supabase.ts` + `ResetPasswordScreen` + بوابة `App.tsx`.
4. تنفيذ زرار ومودال `TeamSettingsView`.
5. `npm run build` (بدون `VITE_ENABLE_PASSWORD_RESET` — مسار الإيميل يفضل مقفول).
6. نشر بـwrangler على نفس الـWorker، والتأكد من شارة النسخة `v2.2.0`.
7. اختبار السلسلة على **مستخدم اختباري** (مش بياناتها): إنشاء مستخدم تجريبي → إعادة تعيين → دخول بالباسورد المؤقت → شاشة التغيير الإجباري → تغيير → دخول عادي → حذف المستخدم التجريبي.

## قرارات مفتوحة (محتاجة كلمتها)
- الاختبار محتاج إنشاء مستخدم تجريبي (كتابة في Supabase Auth) ثم حذفه — موافقة؟
- هل العلامة تتطبق على أي مستخدم جديد كمان، ولا بس على إعادة التعيين؟
- أقل طول للباسورد: 8 (نفس القاعدة الحالية) ولا 10؟

## الوقت
- تطوير: ~ساعة ونص.
- اختبار + نشر: ~15–20 دقيقة.
- ينفع النهاردة.

## المخاطر
- الباسورد المؤقت بيمر في رسالة واتساب من الآدمن للمستخدم (خطر عادي، وبيتقفل بتغيير أول دخول).
- لو المستخدم ما دخلش، الباسورد المؤقت يفضل صالح — نقدر نضيف انتهاء صلاحية لاحقاً لو حبت.
- لو الآدمن نفسه قافل نفسه بره، الخطة دي مش هتنقذه (محتاج Supabase dashboard).
