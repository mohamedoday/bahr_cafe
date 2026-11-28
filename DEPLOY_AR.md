# دليل نشر BAHR — خطوات سريعة

## أولاً: قاعدة البيانات
1. افتح: https://supabase.com/dashboard/project/xkkshdbanqcnjejxgpjn/sql/new
2. افتح `supabase/seed.sql` من ملفات المشروع.
3. انسخ الملف كله إلى SQL Editor واضغط Run.
4. نفّذ هذا الاستعلام للتأكد من الاستيراد:

```sql
select
  (select count(*) from public.categories) as categories,
  (select count(*) from public.products) as products,
  (select count(*) from public.product_variants) as variants;
```

المتوقع: 14 تصنيفاً و115 منتجاً، وعدد الأحجام حسب المنيو.

## ثانياً: Edge Function
من مجلد المشروع على جهازك نفّذ:

```bash
supabase login
supabase link --project-ref xkkshdbanqcnjejxgpjn
supabase functions deploy public-cafe-api --project-ref xkkshdbanqcnjejxgpjn
```

## ثالثاً: GitHub وVercel
- ارفع كل محتويات المشروع إلى جذر `mohamedoday/bahr_cafe` على `main`، وليس مجلد `public` وحده.
- Vercel: Root Directory `.`، وOutput Directory `public`، ولا يوجد Build Command.
- اضغط Deploy بعد اكتمال رفع الملفات.

## رابعاً: اختبار نهائي
جرّب طلباً نقدياً وحجزاً بتاريخ مستقبلي، ثم افحص جدولي `orders` و`reservations` في Supabase. لا تستخدم الدفع الإلكتروني قبل دمج بوابة دفع حقيقية.
