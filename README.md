# BAHR Coffee House — Vercel + Supabase

نسخة واجهة BAHR النهائية الجاهزة للرفع على GitHub ثم النشر من Vercel. لا يوجد خادم محلي أو تخزين JSON للطلبات.

## المحتويات

- `public/`: واجهة الموقع العربية/الإنجليزية وملف المنيو (115 منتجاً مع صور المصدر).
- `supabase/seed.sql`: إدخال التصنيفات والمنتجات والأحجام والأسعار والإعدادات إلى قاعدة البيانات. قابل لإعادة التشغيل.
- `supabase/functions/public-cafe-api/index.ts`: Edge Function لمعالجة الطلبات والحجوزات والتحقق من الأسعار من قاعدة البيانات.
- `supabase/config.toml`: إعداد نشر الدالة العامة.
- `vercel.json`: إعداد نشر مجلد `public` كموقع ثابت.

## 1) تهيئة قاعدة البيانات

قاعدة بيانات المشروع تحتوي مسبقاً على الجداول والسياسات الأساسية. افتح [Supabase SQL Editor](https://supabase.com/dashboard/project/xkkshdbanqcnjejxgpjn/sql/new)، ثم افتح `supabase/seed.sql` وانسخ محتواه وشغّله مرة واحدة. سيضيف 115 منتجاً مع الصور والأسعار والأحجام. يمكن إعادة تشغيله لتحديث بيانات المنيو.

## 2) نشر Edge Function

من جذر هذا المشروع، بعد تثبيت Supabase CLI وتسجيل الدخول:

```bash
supabase link --project-ref xkkshdbanqcnjejxgpjn
supabase functions deploy public-cafe-api --project-ref xkkshdbanqcnjejxgpjn
```

تأكد من أن Secret الافتراضي `SUPABASE_SERVICE_ROLE_KEY` متاح للدالة من إعدادات Supabase. هذا المفتاح يبقى داخل بيئة الخادم فقط؛ لا تضفه إلى `public/` أو Vercel client variables أو GitHub. لا تحتاج إلى إضافة مفاتيح سرية إلى هذا المستودع.

## 3) النشر على Vercel

1. ارفع محتويات هذا المجلد إلى جذر المستودع `mohamedoday/bahr_cafe` على فرع `main`.
2. افتح مشروع Vercel المرتبط بالمستودع `bahr_cafe`.
3. تأكد أن Root Directory هو `.` وأن إعدادات البناء تستخدم `vercel.json` (Output Directory: `public`). لا تحتاج Build Command أو Install Command.
4. اضغط Deploy.

## 4) فحص ما بعد النشر

- افتح الموقع على الهاتف وتأكد من ظهور المنتجات والصور والتصنيفات.
- اختبر إضافة منتج بحجم صغير/وسط/كبير إلى السلة.
- اختبر طلباً نقدياً تجريبياً وتأكد من ظهور سجل في `orders` و`order_items`.
- اختبر حجزاً مستقبلياً وتأكد من ظهوره في `reservations`.
- لا تفعّل الدفع الإلكتروني قبل ربط بوابة دفع حقيقية واختبار webhooks والتحقق من الدفع.

## ملاحظات تشغيل وأمان

- واجهة الطلب ترسل `product_slug` و`variant_key`؛ الدالة تستخرج السعر من قاعدة البيانات ولا تثق بسعر المتصفح.
- الدفع الإلكتروني مرفوض من الخادم حالياً، وخيار الواجهة معطّل.
- `service_role` لا يظهر في ملفات الواجهة. المفتاح `sb_publishable_...` الموجود في `public/app.js` مفتاح نشر عام مخصص للمتصفح.
- الدالة عامة لأن العملاء يرسلون الطلبات دون تسجيل دخول. قبل الإعلان التجاري الواسع، أضف حماية إساءة الاستخدام مثل Cloudflare Turnstile أو rate limiting على مستوى الخادم، وراقب سجلات الدالة.
- لوحة الإدارة وتسجيل دخول الموظفين غير مشمولين بهذه النسخة؛ لم يتم ترك خادم الإدارة القديم أو ملفات JSON في مسار الإنتاج.
- الصور تستعمل روابط CDN الموجودة في بيانات المنيو الأصلية؛ استمرار عرضها يعتمد على بقاء المصدر متاحاً.

## Reservation status tracking (added 2026-11-28)

- New reservations receive a 10-character reference code.
- The public site includes a reservation lookup form at the reservation section.
- Lookup requires both the reference code and the exact phone number used at booking.
- Public lookup returns only reservation status, requested/alternative time, party size and reference; it does not return the customer's phone or name.
- Admins can set `pending`, `confirmed`, `rejected`, `postponed`, `completed`, or `cancelled`.
- When postponing, the admin must enter an alternative date and time; these are shown to the customer.
- The deployed Supabase Edge Function `public-cafe-api` is already updated to version 2. Its source is included in `supabase/functions/public-cafe-api/index.ts`.
- Product images in `public/menu.json` are local, generated BAHR-style generic imagery. The former third-party menu image URLs have been removed. Story image is local too.

To publish these frontend changes, upload the contents of this project to the GitHub repository connected to Vercel and let Vercel build the new deployment. No service-role key belongs in the browser.
