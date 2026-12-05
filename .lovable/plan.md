# طرح نهایی قابلیت فایل شخصی همکاران — فقط بازبینی

این طرح جایگزین کامل طرح قبلی عکس‌هاست. قاعده قطعی: عکس معتبر `public_listing` برای همه همکاران فعال قابل مشاهده است؛ عکس خصوصی/OCR فقط برای مالک ملک و ادمین است. هیچ SQL، Build، Deploy، commit یا تغییر backend انجام نشده است. متن SQL پایین صرفاً پیشنهاد برای اجرای آینده پس از تطبیق با catalog واقعی VPS است.

## A. اجزای واقعی سورس و migrationهای درگیر

### دیتابیس

- `public.properties`: ساخت اولیه در `supabase/migrations/20260814200108_9e784a6d-8f27-4884-a11b-dd0ae676bdc7.sql`؛ مالکیت/دلال در `20260814204327_2cc7caef-4da4-4112-a391-95146f0c54ab.sql`؛ موقعیت در `20260815210716_60c4ab57-6181-49c7-b01d-68038fe93cc8.sql`؛ نوع مالکیت در `20260823212053_09d2b225-426f-43c9-ac13-a66816840165.sql`؛ نقش‌ها و RLS مالک/ادمین در `20260824023934_82e19a8e-723e-45a5-8397-203972fbb618.sql`؛ `private_photos` در `20260824025113_4a78d157-5cb3-4af9-82cd-0b06ac73f4f2.sql`؛ اطلاعات زمین در `20260825013738_cd98d2f3-93e0-4e32-be08-0bac53743b7d.sql`؛ اطلاعات مالی پیش‌فروش/امتیاز در `20260829071418_b5fe794b-9401-4d84-afc9-2f2abcc5c656.sql`؛ کد فایل و قیمت در `20260911174425_79d3890f-b8e2-4065-a392-dfeafc112324.sql`؛ `deed_status` در `drizzle/migrations/0000_add_property_deed_status.sql`؛ آخرین فعالیت/وضعیت فروشنده در `drizzle/migrations/0001_price_seller_availability_history.sql`؛ `cover_photo` در `20261004070000_add_property_cover_photo.sql`.
- `public.property_price_events` و چهار Policy فعلیِ مبتنی بر `property_price_events.user_id`: `20260911174425_79d3890f-b8e2-4065-a392-dfeafc112324.sql`؛ `seller_status` و RPC در `drizzle/migrations/0001_price_seller_availability_history.sql`.
- `public.photo_visibility`، چهار Policy مبتنی بر `photo_visibility.user_id` و نسخه ساده `photo_is_public_listing`: `20260824025113_4a78d157-5cb3-4af9-82cd-0b06ac73f4f2.sql`.
- `storage.objects`: چهار Policy پوشه کاربر در `20260814200129_af503d8b-3df1-4f54-99f0-42e080bab4a9.sql`؛ SELECT ادمین و SELECT عمومی‌نمای همکاران در `20260824025113_4a78d157-5cb3-4af9-82cd-0b06ac73f4f2.sql`؛ شرط کاربر فعال در `drizzle/migrations/0002_stage0_storage_policy_and_photo_visibility_fix.sql`. همان `0002` دارای هشت مسیر و UPDATE داده است و نباید روی VPS اجرا شود.
- `public.profiles`، `public.user_roles`، `has_role`، `is_admin`، `can_view_shared` و Policyهای پروفایل: `20260824023934_82e19a8e-723e-45a5-8397-203972fbb618.sql`؛ محدودیت EXECUTE در `20260824024002_870b5d11-123a-4add-a2ad-b804f877e2ce.sql` و `20260826214627_a632db2f-fec2-4f6b-b974-1b4949e35d9f.sql`.
- `public.follow_ups`: ساخت و Policyهای `user_id` در `20260819070702_ec75361c-6f63-4ad5-a37e-711e5e143e12.sql`؛ INSERT ادمین در `20260824023934_82e19a8e-723e-45a5-8397-203972fbb618.sql`؛ اتصال مشتری و trigger هدف در `20260824030122_345eae71-fd41-411f-9ec0-01f01a267eb8.sql`؛ یادآور عمومی و نسخه جدید trigger در `20260911174425_79d3890f-b8e2-4065-a392-dfeafc112324.sql`؛ `kind` در `20260830214205_e953d53c-b24f-435a-9982-676e4ea2c8f8.sql`.
- `shared_properties`: نسخه‌های `20260824024002_870b5d11-123a-4add-a2ad-b804f877e2ce.sql`، `20260824025113_4a78d157-5cb3-4af9-82cd-0b06ac73f4f2.sql`، `20260825013738_cd98d2f3-93e0-4e32-be08-0bac53743b7d.sql` و آخرین نسخه سورس در `20260911174425_79d3890f-b8e2-4065-a392-dfeafc112324.sql`؛ REVOKE تکمیلی در `20260911174448_c76791ab-218e-44ec-b739-d93173134d46.sql`.
- `assign_property_file_code` و `release_property_file_code`: `20260911174425_79d3890f-b8e2-4065-a392-dfeafc112324.sql`؛ رفتار آن‌ها حفظ می‌شود.
- `add_property_price_event`: فقط `drizzle/migrations/0001_price_seller_availability_history.sql`؛ امضای ۱۱ آرگومان و `SECURITY INVOKER` حفظ می‌شود. preconditionهای `0001` نباید روی VPS replay شود.

### مسیرهای برنامه

- خواندن/ثبت/ویرایش/حذف/آرشیو و عکس: `src/lib/properties.ts`.
- فرم: `src/components/PropertyForm.tsx`؛ ثبت: `src/routes/listings/new.tsx`؛ ویرایش: `src/routes/listings/$id_.edit.tsx`؛ جزئیات: `src/routes/listings/$id.tsx`؛ فهرست: `src/routes/listings/index.tsx`؛ آرشیو: `src/routes/archive.tsx`؛ ناوبری: `src/components/AppShell.tsx`.
- تاریخچه قیمت: `src/components/PriceHistorySection.tsx` و توابع مربوط در `src/lib/properties.ts`.
- عکس‌ها: `src/components/PhotoGallery.tsx`، `PrivatePhotoSection.tsx`، `CoverSelector.tsx` و `src/lib/default-covers.ts`.
- آپلود/اتصال OCR ادمین: `src/lib/batch-import.ts`، `src/lib/bulk-queue.ts`، `src/lib/bulk-execute.functions.ts`، `src/lib/bulk-worker.server.ts` و `src/lib/ocr-match.ts`.
- Share عمومی token محور: `src/lib/shares.functions.ts`؛ تغییر رفتار token جزو این قابلیت نیست، ولی اعتبارسنجی عکس باید هم‌راستا شود.
- FollowUp: `src/lib/follow-ups.ts`، `src/components/FollowUpSection.tsx`، `TodayFollowUps.tsx`، `src/routes/reminders.tsx`، `reports.tsx`، `index.tsx` و `customers_.$id.tsx`.
- نقش/نام ثبت‌کننده: `src/lib/roles.ts` و نمایش جدید فقط در صفحه جزئیات ادمین.

## B. ماتریس دسترسی نهایی

| منبع | ادمین فعال | همکار مالک (`properties.user_id=auth.uid()`) | همکار دیگر فعال | anon / غیرفعال |
|---|---|---|---|---|
| `properties` مستقیم | SELECT/INSERT خودش/UPDATE/DELETE همه | SELECT/INSERT/UPDATE/DELETE فقط ملک خودش؛ `broker_id IS NULL` | هیچ ردیف مستقیم؛ فقط RPC امن | هیچ |
| `shared_properties()` | قابل اجرا، ولی UI ادمین از جدول کامل استفاده می‌کند | projection عمومی برای فایل دیگران؛ فایل خودش از جدول کامل | فقط ستون‌های صریح بخش E | غیرقابل اجرا/بدون ردیف |
| `property_price_events` | همه رخدادهای همه فایل‌ها | SELECT/INSERT/UPDATE/DELETE رخدادهای فایل خودش | هیچ | هیچ |
| `photo_visibility` | همه | metadata فایل خودش و آپلودهای خودش | هیچ ردیف مستقیم لازم نیست | هیچ |
| `storage.objects` در `property-photos` | همه objectها و همه عملیات | public معتبر همه + private فایل خودش + public موقت خودش؛ مدیریت عکس فایل خودش | فقط SELECT عکس public معتبر | هیچ |
| `profiles` | همه پروفایل‌ها و مدیریت فعلی | فقط پروفایل خودش | فقط پروفایل خودش، نه پروفایل ثبت‌کننده دیگر | هیچ |
| `follow_ups` | SELECT/INSERT/UPDATE/DELETE همه | هیچ، تا تصمیم جداگانه بعد از ممیزی محصول | هیچ | هیچ |

## C. روش قطعی جایگزینی Policyها، RLS و GRANTها

- برای پنج جدول public، تمام Policyهای موجود همان جدول با `pg_policies` و `format('%I', policyname)` حذف و مجموعه کامل زیر بازسازی می‌شود؛ نام حدسی استفاده نمی‌شود. این جدول‌ها کاملاً در scope همین ممیزی‌اند و همه Policyهای لازمشان دوباره ساخته می‌شوند.
- برای `storage.objects` فقط Policyهایی حذف می‌شوند که به `property-photos` اشاره دارند یا بدون محدودیت `bucket_id` روی همه باکت‌ها اثر می‌گذارند. Policy با قید صریح باکت دیگر دست‌نخورده می‌ماند. قبل از اجرا روی VPS باید خروجی کامل `pg_policies` نیز چشمی بازبینی شود؛ تحلیل متن Policy جایگزین catalog واقعی نیست.
- `ENABLE ROW LEVEL SECURITY` idempotent است. `FORCE RLS` روی جدول‌های managed storage اعمال نمی‌شود. GRANT به `anon` داده نمی‌شود؛ `authenticated` فقط از طریق RLS و `service_role` مطابق رفتار فعلی backend دسترسی دارد.
- SQL کامل و یکپارچه در بخش I آمده است و C/D/E/F/H را بدون تکرار پیاده می‌کند.

## D. طراحی Storage و اعتبار اتصال عکس

1. باکت `property-photos` با `public=false` ساخته/تأمین می‌شود؛ هیچ MIME یا size limit جدیدی اضافه نمی‌شود. فرمت‌های فعلی سورس (`image/*` و پسوندهای batch) تغییر نمی‌کنند.
2. public معتبر فقط وقتی خواندنی است که همان path در `properties.photos` باشد، در `private_photos` نباشد، ردیف `photo_visibility` با همان `property_id` وجود داشته و `visibility='public_listing'` باشد. صرف بودن در پوشه `public` یا داشتن visibility کافی نیست.
3. private/OCR فقط وقتی خواندنی است که path در `private_photos` ملک باشد، در `photos` نباشد، metadata با همان ملک و `private_ocr` مطابق باشد و کاربر مالک یا ادمین باشد.
4. public موقتِ هنوز بدون ملک فقط برای آپلودکننده و ادمین خواندنی است؛ برای دیگران نمایش داده نمی‌شود. private/OCR بدون ملک فقط ادمین است.
5. INSERT همکار فقط در `<auth.uid()>/public/...` است؛ بنابراین مخفی‌سازی OCR فقط UI نیست. ادمین می‌تواند مسیرهای public/private را مدیریت کند.
6. UPDATE/DELETE برای ادمین روی همه objectها و برای مالک روی عکس‌های معتبر ملک خودش یا public موقت خودش است. مالک می‌تواند عکس آپلودشده توسط ادمین را پس از اتصال معتبر به ملک خودش مدیریت کند.
7. helper اعتبار آرایه‌ها، تداخل `photos/private_photos`، cover نامعتبر، اتصال path به دو ملک و تصاحب metadata موقت دیگران را رد می‌کند. ردیف legacy بدون metadata حذف نمی‌شود ولی در Storage خواندنی نمی‌شود؛ fail-closed است.
8. ۱۶ تصویر پیش‌فرض در `/opt/sadra/public/property-type-defaults` باقی می‌مانند؛ `src/lib/default-covers.ts` برای deployment مستقل به همین public path نگاشت می‌شود و فایل‌ها به `src/assets` منتقل نمی‌شوند.

## E. Projection نهایی `shared_properties`

ستون‌های مجاز: `id, file_code, title, property_type, ownership_type, transaction_type, status, city, phase, neighborhood, street, land_category, land_zone, plot_number, area, price, deposit, monthly_rent, bedrooms, floor, total_floors, building_age, parking, elevator, storage, description, photos, cover_photo, created_at, updated_at`.

- `price/deposit/monthly_rent` همان مقادیر فعلی فایل‌اند؛ `initial_price`, `verified_price`, `price_verified_at`, `initial_date`, `last_activity_at` و اطلاعات مالی داخلی برگردانده نمی‌شوند. کلاینت shared برای قیمت فروش فقط از `price` استفاده می‌کند.
- `photos` فقط pathهای public معتبر D و `cover_photo` فقط در صورت public معتبر برگردانده می‌شود.
- `owner_name, owner_phone, address, notes, broker_id, user_id, deed_status, private_photos, deposited_amount, company_payable_amount, company_payment_terms, unit_number, payment_plan, payment_terms, seller_status` و هر ستون آینده که صریحاً allowlist نشود، برگردانده نمی‌شود.
- `description` طبق محصول فعلی عمومی است؛ اگر قرار است متن آزاد آن نیز محرمانه شود، این یک تغییر محصول جداگانه است. محل امن یادداشت خصوصی `notes` است.
- DROP/CREATE برای تغییر امضای RPC بدون `CASCADE` است تا dependency پنهان با خطا آشکار شود، نه حذف شود.

## F. رفتار `add_property_price_event`

- امضا، انواع رویداد، اعتبارسنجی مبلغ/تاریخ، `_verify`, `_source`, `_confidence`, منطق جدیدترین قیمت، `initial_price`, `seller_status`, `last_activity_at` و بازگرداندن event id حفظ می‌شود.
- ردیف ملک ابتدا با `FOR UPDATE` قفل می‌شود؛ سپس `is_admin(uid)` یا مالک فعال بودن بررسی می‌شود. `SECURITY INVOKER` و RLS باقی می‌ماند؛ `SET search_path=public` و `auth.uid()` schema-qualified است.
- INSERT رخداد با `user_id=auth.uid()` انجام می‌شود و Policy جدید مالکیت ملک را می‌سنجد، نه مالکیت رخداد قبلی را. UPDATE فایل نیز با RLS مالک/ادمین انجام می‌شود.
- EXECUTE از `PUBLIC`, `anon` و `service_role` گرفته و فقط به `authenticated` داده می‌شود، مطابق نسخه فعلی سورس. backend امتیازدار فعلی از INSERT مستقیم استفاده می‌کند و به این RPC وابسته نیست.

## G. FollowUpSection — fail-closed

ممیزی سورس نشان می‌دهد `FollowUpSection` در جزئیات و مشتری فقط ادمین است؛ `/reminders` و `/reports` با `AdminOnly` محافظت می‌شوند و `TodayFollowUps` فقط با `isAdmin` رندر می‌شود. جدول دارای `follow_ups_target_check`، FK به property/customer/broker و trigger `updated_at` است؛ هیچ RPC عمومی follow-up وجود ندارد.

در این قابلیت، Policyهای `follow_ups` برای SELECT/INSERT/UPDATE/DELETE فقط ادمین می‌شوند و UI همکار چیزی رندر یا query نمی‌کند. ردیف‌ها حذف یا بازنویسی نمی‌شوند. فعال‌سازی مالک همکار به طرح و ممیزی جداگانه‌ای درباره مالکیت reminder، مشتری/دلال لینک‌شده و حریم خصوصی یادداشت‌ها موکول است.

## H. نام ثبت‌کننده فقط برای ادمین

RPC جدید `property_creator_names()` فقط پس از `is_admin(auth.uid())` نتیجه می‌دهد و خروجی آن فقط `(property_id, full_name)` است؛ نه `user_id` و نه email. JOIN از `properties.user_id` به `profiles.id` است. همکار دیگر حتی با CALL مستقیم رد می‌شود. UI ادمین نام را در جزئیات فایل نشان می‌دهد و RPC در shared projection استفاده نمی‌شود. دسترسی فعلی ادمین به `profiles` تغییر نمی‌کند.

## I. پیش‌نویس یک Migration مستقل، data-preserving و idempotent

پیش‌شرط: فقط روی staging ساخته‌شده از snapshot واقعی VPS و پس از تطبیق catalog. هیچ‌یک از migrationهای قدیمی، مخصوصاً `drizzle 0001/0002`، replay نمی‌شود. این متن هیچ INSERT/UPDATE/DELETE روی ردیف‌های properties، price events، photo_visibility یا objects انجام نمی‌دهد؛ تنها تعریف باکت/Policy/function/trigger است.

```sql
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.properties') IS NULL
     OR to_regclass('public.property_price_events') IS NULL
     OR to_regclass('public.photo_visibility') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.follow_ups') IS NULL
     OR to_regclass('storage.objects') IS NULL
     OR to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION 'required application/storage table is missing';
  END IF;
  IF to_regprocedure('public.is_admin(uuid)') IS NULL
     OR to_regprocedure('public.can_view_shared(uuid)') IS NULL THEN
    RAISE EXCEPTION 'required role helpers are missing';
  END IF;
END $$;

INSERT INTO storage.buckets (id, name, public)
VALUES ('property-photos', 'property-photos', false)
ON CONFLICT (id) DO UPDATE SET public = false; -- bucket configuration only; no object/data rewrite

CREATE OR REPLACE FUNCTION public.can_manage_property(_property_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_admin(auth.uid()) OR (
      public.can_view_shared(auth.uid()) AND EXISTS (
        SELECT 1 FROM public.properties p
        WHERE p.id = _property_id AND p.user_id = auth.uid()
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.property_photo_arrays_valid(
  _property_id uuid, _photos text[], _private_photos text[], _cover_photo text
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF _cover_photo IS NOT NULL AND (
    NOT _cover_photo = ANY(COALESCE(_photos, '{}'::text[]))
    OR _cover_photo = ANY(COALESCE(_private_photos, '{}'::text[]))
  ) THEN RETURN false; END IF;
  IF EXISTS (
    SELECT unnest(COALESCE(_photos, '{}'::text[]))
    INTERSECT
    SELECT unnest(COALESCE(_private_photos, '{}'::text[]))
  ) THEN RETURN false; END IF;
  IF EXISTS (
    SELECT 1 FROM public.photo_visibility v
    WHERE v.storage_path = ANY(COALESCE(_photos, '{}'::text[]) || COALESCE(_private_photos, '{}'::text[]))
      AND v.property_id IS NOT NULL AND v.property_id <> _property_id
  ) THEN RETURN false; END IF;
  IF current_user <> 'service_role' AND NOT public.is_admin(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.photo_visibility v
    WHERE v.storage_path = ANY(COALESCE(_photos, '{}'::text[]) || COALESCE(_private_photos, '{}'::text[]))
      AND v.property_id IS NULL
      AND (
        v.user_id <> auth.uid() OR v.visibility <> 'public_listing'
        OR split_part(v.storage_path, '/', 1) <> auth.uid()::text
        OR split_part(v.storage_path, '/', 2) <> 'public'
      )
  ) THEN RETURN false; END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.guard_property_photo_arrays()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.property_photo_arrays_valid(NEW.id, NEW.photos, NEW.private_photos, NEW.cover_photo) THEN
    RAISE EXCEPTION 'invalid property photo linkage' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS properties_guard_photo_arrays ON public.properties;
CREATE TRIGGER properties_guard_photo_arrays
BEFORE INSERT OR UPDATE OF photos, private_photos, cover_photo, user_id, broker_id
ON public.properties FOR EACH ROW EXECUTE FUNCTION public.guard_property_photo_arrays();

CREATE OR REPLACE FUNCTION public.photo_visibility_write_valid(
  _storage_path text, _property_id uuid, _user_id uuid, _visibility text
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
DECLARE p public.properties%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.can_view_shared(auth.uid())) THEN
    RETURN false;
  END IF;
  IF _visibility NOT IN ('public_listing', 'private_ocr') THEN RETURN false; END IF;
  IF NOT public.is_admin(auth.uid()) THEN
    IF _user_id <> auth.uid() OR _visibility <> 'public_listing'
       OR split_part(_storage_path, '/', 1) <> auth.uid()::text
       OR split_part(_storage_path, '/', 2) <> 'public' THEN RETURN false; END IF;
  END IF;
  IF _property_id IS NULL THEN RETURN true; END IF;
  SELECT * INTO p FROM public.properties WHERE id = _property_id;
  IF NOT FOUND OR (NOT public.is_admin(auth.uid()) AND p.user_id <> auth.uid()) THEN RETURN false; END IF;
  IF _visibility = 'public_listing' THEN
    RETURN _storage_path = ANY(p.photos) AND NOT _storage_path = ANY(p.private_photos);
  END IF;
  RETURN _storage_path = ANY(p.private_photos) AND NOT _storage_path = ANY(p.photos);
END $$;

CREATE OR REPLACE FUNCTION public.photo_is_public_listing(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    JOIN public.photo_visibility v ON v.property_id = p.id
    WHERE v.storage_path = _path AND v.visibility = 'public_listing'
      AND _path = ANY(p.photos) AND NOT _path = ANY(p.private_photos)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_property_photo(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN false
    WHEN public.is_admin(auth.uid()) THEN true
    WHEN NOT public.can_view_shared(auth.uid()) THEN false
    WHEN public.photo_is_public_listing(_path) THEN true
    WHEN EXISTS (
      SELECT 1 FROM public.properties p
      JOIN public.photo_visibility v ON v.property_id = p.id
      WHERE p.user_id = auth.uid() AND v.storage_path = _path
        AND v.visibility = 'private_ocr'
        AND _path = ANY(p.private_photos) AND NOT _path = ANY(p.photos)
    ) THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.photo_visibility v
      WHERE v.storage_path = _path AND v.property_id IS NULL
        AND v.user_id = auth.uid() AND v.visibility = 'public_listing'
        AND split_part(v.storage_path, '/', 1) = auth.uid()::text
        AND split_part(v.storage_path, '/', 2) = 'public'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_property_photo(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN false
    WHEN public.is_admin(auth.uid()) THEN true
    WHEN NOT public.can_view_shared(auth.uid()) THEN false
    WHEN EXISTS (
      SELECT 1 FROM public.properties p
      JOIN public.photo_visibility v ON v.property_id = p.id
      WHERE p.user_id = auth.uid() AND v.storage_path = _path
        AND (
          (v.visibility = 'public_listing' AND _path = ANY(p.photos) AND NOT _path = ANY(p.private_photos))
          OR
          (v.visibility = 'private_ocr' AND _path = ANY(p.private_photos) AND NOT _path = ANY(p.photos))
        )
    ) THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.photo_visibility v
      WHERE v.storage_path = _path AND v.property_id IS NULL
        AND v.user_id = auth.uid() AND v.visibility = 'public_listing'
        AND split_part(v.storage_path, '/', 1) = auth.uid()::text
        AND split_part(v.storage_path, '/', 2) = 'public'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.property_creator_names()
RETURNS TABLE(property_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, pr.full_name
  FROM public.properties p LEFT JOIN public.profiles pr ON pr.id = p.user_id
  WHERE public.is_admin(auth.uid());
$$;

DROP FUNCTION IF EXISTS public.shared_properties();
CREATE FUNCTION public.shared_properties()
RETURNS TABLE(
  id uuid, file_code integer, title text, property_type text, ownership_type text,
  transaction_type text, status text, city text, phase text, neighborhood text,
  street text, land_category text, land_zone text, plot_number text, area numeric,
  price bigint, deposit bigint, monthly_rent bigint, bedrooms integer, floor integer,
  total_floors integer, building_age integer, parking boolean, elevator boolean,
  storage boolean, description text, photos text[], cover_photo text,
  created_at timestamptz, updated_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.file_code, p.title, p.property_type, p.ownership_type,
    p.transaction_type, p.status, p.city, p.phase, p.neighborhood, p.street,
    p.land_category, p.land_zone, p.plot_number, p.area,
    p.price, p.deposit, p.monthly_rent, p.bedrooms, p.floor, p.total_floors,
    p.building_age, p.parking, p.elevator, p.storage, p.description,
    ARRAY(
      SELECT path FROM unnest(p.photos) AS path
      WHERE NOT path = ANY(p.private_photos)
        AND EXISTS (
          SELECT 1 FROM public.photo_visibility v颓废
          WHERE v.storage_path = path AND v.property_id = p.id
            AND v.visibility = 'public_listing'
        )
    ) AS photos,
    CASE WHEN p.cover_photo IS NOT NULL
      AND p.cover_photo = ANY(p.photos)
      AND NOT p.cover_photo = ANY(p.private_photos)
      AND EXISTS (
        SELECT 1 FROM public.photo_visibility v
        WHERE v.storage_path = p.cover_photo AND v.property_id = p.id
          AND v.visibility = 'public_listing'
      ) THEN p.cover_photo ELSE NULL END,
    p.created_at, p.updated_at
  FROM public.properties p
  WHERE public.can_view_shared(auth.uid())
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.add_property_price_event(
  _property_id uuid, _kind text, _price bigint DEFAULT NULL,
  _deposit bigint DEFAULT NULL, _monthly_rent bigint DEFAULT NULL,
  _event_at timestamptz DEFAULT NULL, _note text DEFAULT NULL,
  _seller_status text DEFAULT NULL, _verify boolean DEFAULT true,
  _source text DEFAULT 'manual', _confidence text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE
  _uid uuid := auth.uid(); _prop public.properties%ROWTYPE;
  _now timestamptz; _at timestamptz;
  _note_clean text := NULLIF(btrim(_note), '');
  _has_values boolean := (_price IS NOT NULL OR _deposit IS NOT NULL OR _monthly_rent IS NOT NULL OR _seller_status IS NOT NULL);
  _event_id uuid; _new_status text; _do_price boolean; _rows integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF _property_id IS NULL THEN RAISE EXCEPTION 'property id required'; END IF;
  IF _kind IS NULL OR _kind NOT IN ('price','update','note') THEN RAISE EXCEPTION 'invalid kind'; END IF;
  IF _seller_status IS NOT NULL AND _seller_status NOT IN ('available','unavailable') THEN RAISE EXCEPTION 'invalid seller status'; END IF;
  IF NOT _has_values AND _note_clean IS NULL THEN RAISE EXCEPTION 'empty event'; END IF;
  IF _kind = 'note' AND _has_values THEN RAISE EXCEPTION 'note event cannot carry values'; END IF;
  IF (_price IS NOT NULL AND _price < 0) OR (_deposit IS NOT NULL AND _deposit < 0)
     OR (_monthly_rent IS NOT NULL AND _monthly_rent < 0) THEN RAISE EXCEPTION 'negative amount'; END IF;

  SELECT * INTO _prop FROM public.properties WHERE id = _property_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'property not found'; END IF;
  IF NOT public.is_admin(_uid) AND (NOT public.can_view_shared(_uid) OR _prop.user_id <> _uid) THEN
    RAISE EXCEPTION 'property owner or admin only' USING ERRCODE = '42501';
  END IF;

  _now := clock_timestamp(); _at := COALESCE(_event_at, _now);
  IF _at > _now + interval '5 minutes' THEN RAISE EXCEPTION 'event date in the future'; END IF;

  INSERT INTO public.property_price_events
    (property_id, user_id, kind, price, deposit, monthly_rent, event_at, source, confidence, note, seller_status)
  VALUES
    (_property_id, _uid, _kind, _price, _deposit, _monthly_rent, _at,
     COALESCE(_source,'manual'), _confidence, _note_clean, _seller_status)
  RETURNING id INTO _event_id;
  IF NOT _has_values THEN RETURN _event_id; END IF;

  SELECT e.seller_status INTO _new_status FROM public.property_price_events e
  WHERE e.property_id = _property_id AND e.seller_status IS NOT NULL
  ORDER BY e.event_at DESC, e.created_at DESC, e.id DESC LIMIT 1;
  _do_price := COALESCE(_verify, true) AND _price IS NOT NULL
    AND (_prop.price_verified_at IS NULL OR _at >= _prop.price_verified_at);

  UPDATE public.properties SET
    last_activity_at = GREATEST(COALESCE(last_activity_at, _now), _now),
    seller_status = CASE WHEN _seller_status IS NOT NULL THEN _new_status ELSE seller_status END,
    verified_price = CASE WHEN _do_price THEN _price ELSE verified_price END,
    price_verified_at = CASE WHEN _do_price THEN _at ELSE price_verified_at END,
    price = CASE WHEN _do_price THEN _price ELSE price END,
    deposit = CASE WHEN _do_price AND _deposit IS NOT NULL THEN _deposit ELSE deposit END,
    monthly_rent = CASE WHEN _do_price AND _monthly_rent IS NOT NULL THEN _monthly_rent ELSE monthly_rent END,
    initial_price = CASE WHEN _do_price AND initial_price IS NULL THEN _price ELSE initial_price END
  WHERE id = _property_id;
  GET DIAGNOSTICS _rows = ROW_COUNT;
  IF _rows <> 1 THEN RAISE EXCEPTION 'property update affected % rows', _rows; END IF;
  RETURN _event_id;
END $f$;

DO $$
DECLARE r record; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['properties','property_price_events','photo_visibility','profiles','follow_ups'] LOOP
    FOR r IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

CREATE POLICY properties_select ON public.properties FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND user_id = auth.uid()));
CREATE POLICY properties_insert ON public.properties FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid() AND (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND broker_id IS NULL))
);
CREATE POLICY properties_update ON public.properties FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND user_id = auth.uid()))
WITH CHECK (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND user_id = auth.uid() AND broker_id IS NULL));
CREATE POLICY properties_delete ON public.properties FOR DELETE TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND user_id = auth.uid()));

CREATE POLICY price_events_select ON public.property_price_events FOR SELECT TO authenticated
USING (public.can_manage_property(property_id));
CREATE POLICY price_events_insert ON public.property_price_events FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND public.can_manage_property(property_id));
CREATE POLICY price_events_update ON public.property_price_events FOR UPDATE TO authenticated
USING (public.can_manage_property(property_id))
WITH CHECK ((public.is_admin(auth.uid()) OR user_id = auth.uid()) AND public.can_manage_property(property_id));
CREATE POLICY price_events_delete ON public.property_price_events FOR DELETE TO authenticated
USING (public.can_manage_property(property_id));

CREATE POLICY photo_visibility_select ON public.photo_visibility FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND (
  user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND p.user_id = auth.uid())
)));
CREATE POLICY photo_visibility_insert ON public.photo_visibility FOR INSERT TO authenticated
WITH CHECK (public.photo_visibility_write_valid(storage_path, property_id, user_id, visibility));
CREATE POLICY photo_visibility_update ON public.photo_visibility FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND (
  user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND p.user_id = auth.uid())
)))
WITH CHECK (public.photo_visibility_write_valid(storage_path, property_id, user_id, visibility));
CREATE POLICY photo_visibility_delete ON public.photo_visibility FOR DELETE TO authenticated
USING (public.is_admin(auth.uid()) OR (public.can_view_shared(auth.uid()) AND (
  user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND p.user_id = auth.uid())
)));

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated
WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY profiles_delete ON public.profiles FOR DELETE TO authenticated
USING (public.is_admin(auth.uid()) AND id <> auth.uid());

CREATE POLICY follow_ups_select ON public.follow_ups FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()));
CREATE POLICY follow_ups_insert ON public.follow_ups FOR INSERT TO authenticated
WITH CHECK (public.is_admin(auth.uid()) AND user_id = auth.uid());
CREATE POLICY follow_ups_update ON public.follow_ups FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY follow_ups_delete ON public.follow_ups FOR DELETE TO authenticated
USING (public.is_admin(auth.uid()));

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT policyname, qual, with_check FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND (
        position('property-photos' in coalesce(qual,'')) > 0
        OR position('property-photos' in coalesce(with_check,'')) > 0
        OR (position('bucket_id' in coalesce(qual,'')) = 0 AND position('bucket_id' in coalesce(with_check,'')) = 0)
      )
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', r.policyname);
  END LOOP;
END $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE POLICY property_photos_select ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'property-photos' AND public.can_read_property_photo(name));
CREATE POLICY property_photos_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'property-photos' AND (public.is_admin(auth.uid()) OR (
    public.can_view_shared(auth.uid())
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND (storage.foldername(name))[2] = 'public'
  ))
);
CREATE POLICY property_photos_update ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'property-photos' AND public.can_manage_property_photo(name))
WITH CHECK (bucket_id = 'property-photos' AND public.can_manage_property_photo(name));
CREATE POLICY property_photos_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'property-photos' AND public.can_manage_property_photo(name));

REVOKE ALL ON FUNCTION public.can_manage_property(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.property_photo_arrays_valid(uuid,text[],text[],text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.photo_visibility_write_valid(text,uuid,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.photo_is_public_listing(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_property_photo(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_property_photo(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.property_creator_names() FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.shared_properties() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_property_price_event(uuid,text,bigint,bigint,bigint,timestamptz,text,text,boolean,text,text) FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_property(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.property_photo_arrays_valid(uuid,text[],text[],text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.photo_visibility_write_valid(text,uuid,uuid,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.photo_is_public_listing(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_property_photo(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_property_photo(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.property_creator_names() TO authenticated;
GRANT EXECUTE ON FUNCTION public.shared_properties() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_property_price_event(uuid,text,bigint,bigint,bigint,timestamptz,text,text,boolean,text,text) TO authenticated;

COMMIT;
```

نکته پیاده‌سازی: پیش از اعمال روی VPS باید نوع دقیق `price/deposit/monthly_rent` و وجود `cover_photo`, `seller_status`, `last_activity_at` و ستون‌های shared با catalog تطبیق داده شود. اگر VPS با سورس فرق دارد، migration متوقف و نسخه متناسب بازبینی می‌شود؛ حدس یا cast جایگزین نمی‌شود.

## تغییرات فایل‌های برنامه در اجرای آینده

- `src/lib/properties.ts`: گرفتن uid از session به‌جای اعتماد به آرگومان `userId` در create؛ ثبت/به‌روزرسانی `photo_visibility.property_id` برای همه pathهای `photos/private_photos` بعد از create/update؛ `fetchPropertyFor` ابتدا خواندن مستقیم مالک و سپس fallback به shared؛ shared normalization بدون بازگرداندن فیلدهای حساس و استفاده از `price` به‌عنوان قیمت فروش فعلی؛ helper گرفتن creator names؛ حفظ fallback عکس و عدم تغییر file-code.
- `src/components/PropertyForm.tsx`: prop الزامی `isAdmin` بدون مقدار پیش‌فرض؛ broker query و OCR/matching/dialog فقط `isAdmin`؛ `matchExisting` فقط ادمین؛ مقدار `broker_id=null` برای همکار؛ فرم کامل مالک/تماس/توضیحات برای مالک همکار باقی می‌ماند.
- `src/routes/listings/new.tsx`: تعویض `AdminOnly` با `AuthGate` + role آگاه؛ نادیده‌گرفتن broker query برای همکار؛ فرم با `isAdmin` صریح.
- `src/routes/listings/$id_.edit.tsx`: اجازه فقط ادمین یا مالک؛ خواندن full row از RLS؛ عدم دسترسی ویرایش برای همکار دیگر؛ حفظ historyLines ادمین و بدون افزودن منبع/دلال برای همکار.
- `src/routes/listings/$id.tsx`: تفکیک `isCreator` و `canManage = isAdmin || isCreator`؛ مالک و ادمین فیلدهای خصوصی، عکس خصوصی، cover، قیمت/تاریخچه، ویرایش/حذف/آرشیو را دارند؛ ادمین روی فایل هر همکار همه را دارد؛ Share/Matching/FollowUp فقط ادمین؛ creator name فقط از RPC ادمین.
- `src/components/PrivatePhotoSection.tsx` و `CoverSelector.tsx`: متن و قابلیت برای مالک یا ادمین، نه فقط ادمین؛ طبقه‌بندی نامعتبر fail-closed.
- `src/routes/archive.tsx`: دسترسی مالک به آرشیو خودش با query مالک/ادمین؛ شمارش‌ها نباید از SELECT مستقیم بدون RLS برای همکار دیگر استفاده کنند.
- `src/components/AppShell.tsx` و `src/routes/index.tsx`: نمایش «ثبت ملک» و «آرشیو» برای همکار؛ سایر بخش‌های ادمین بدون تغییر.
- `src/components/PropertyCard.tsx`: برای همکار، قیمت فروش فقط از `price` و بدون برچسب داخلی «نیازمند استعلام»/قدمت فایل؛ برای ادمین رفتار فعلی حفظ شود.
- `src/lib/batch-import.ts`: تطبیق با create جدید و sync metadata؛ مسیر OCR فقط ادمین باقی می‌ماند.
- `src/lib/bulk-execute.functions.ts` و `src/lib/bulk-queue.ts`: حفظ admin guard و private_ocr؛ بررسی اینکه attach همیشه `property_id` و آرایه درست را با هم به‌روز کند.
- `src/lib/shares.functions.ts`: استفاده از همان اعتبار public معتبر برای جلوگیری از امضای path یتیم/ناهماهنگ؛ رفتار token و payload عمومی حفظ شود.
- `src/lib/default-covers.ts` و تنظیم static hosting مستقل: استفاده از `/property-type-defaults/...` روی VPS؛ تغییر یا انتقال ۱۶ فایل `/opt/sadra/public/property-type-defaults` ممنوع.
- انواع تولیدشده backend پس از migration نهایی بازتولید می‌شوند؛ فایل generated دستی ویرایش نمی‌شود.

## ترتیب اجرای امن آینده روی سرور ایران

1. فقط read-only catalog کامل VPS: ستون‌ها/نوع‌ها، constraintها، triggerها، function definitions و ACL، GRANTها، RLS/FORCE RLS، همه Policyهای public و storage، migration ledger، bucket و تعداد ردیف‌ها. نتیجه با preflight و SQL تطبیق داده شود.
2. snapshot و restore-test؛ اجرای کامل روی staging با داده آزمایشی Admin/A/B/anon/غیرفعال. هیچ migration تاریخی replay نمی‌شود و migration ledger دستی جعلی ساخته نمی‌شود.
3. ابتدا نسخه سازگار frontend در maintenance window؛ مسیر همکار تا اعمال RLS با خطای امن رد می‌شود. سپس migration یکجا در transaction و بلافاصله تست‌های SQL و UI. در صورت خطا rollback؛ هیچ backfill یا حذف عکس قدیمی انجام نمی‌شود.
4. ۳۴ ردیف `private_ocr` اعلام‌شده و تمام ردیف‌های دیتابیس حفظ می‌شوند. با توجه به خالی بودن objects در گزارش شما، restore عکس قدیمی انجام نمی‌شود؛ این ادعا قبل از اجرا دوباره با catalog/storage واقعی VPS تأیید می‌شود.
5. پس از موفقیت staging، همین ترتیب روی production با نگهداشت snapshot و امکان rollback برنامه/migration جدید؛ سپس بررسی admin روی فایل ادمین و فایل همکار.

## تست‌های لازم

- Admin: مشاهده/ویرایش/قیمت/تاریخچه/حذف/آرشیو فایل A و B؛ دیدن creator full_name بدون نیاز به email؛ مدیریت public/private/OCR آپلودشده توسط A.
- مالک A: ثبت با uid خودش، broker null، بدون OCR/broker UI؛ ویرایش کامل مالک/تماس/notes؛ قیمت و تاریخچه؛ حذف/آرشیو/بازگردانی؛ public/private فایل خودش.
- همکار B: SELECT مستقیم فایل A صفر؛ RPC فقط allowlist؛ public معتبر A قابل مشاهده؛ private/OCR A و metadata/creator name/follow-up غیرقابل دسترس.
- جعل: INSERT/UPDATE با `user_id` دیگر یا `broker_id` غیرNULL برای A رد؛ اتصال metadata/path به ملک دیگر رد؛ قرار دادن path در هر دو آرایه یا cover خصوصی رد.
- عکس موقت: public بدون ملک فقط A/ادمین؛ private_ocr بدون ملک فقط ادمین؛ public یتیم برای B غیرقابل خواندن؛ بعد از attach معتبر برای B خواندنی.
- کاربر غیرفعال و anon: همه RPCها و Storage و جدول‌های خصوصی رد.
- قیمت: رویداد note بدون تغییر قیمت، قیمت منفی/تاریخ آینده رد، مالک و ادمین موفق، B رد، event با user_id جعلی رد و قفل ردیف دو درخواست هم‌زمان بررسی شود.
- FollowUp: CALL مستقیم SELECT/INSERT/UPDATE/DELETE توسط A/B رد و ردیف‌های موجود بدون تغییر تعداد.
- رابط: دکمه‌های مالک/ادمین درست، fallback تصویر پیش‌فرض، ۱۶ default cover از مسیر VPS، OCR/batch و رفتار admin regression-free.

## J. مواردی که repository نمی‌تواند درباره VPS ثابت کند

- schema زنده و نسخه PostgreSQL واقعی، ستون/نوع/constraint/trigger دقیق، مالک جدول‌ها، RLS/FORCE RLS، GRANTها، تمام Policyها، تعریف و ACL توابع و migration ledger واقعی.
- وجود/خصوصی بودن bucket، grants واقعی storage، خالی بودن objects و تعداد/محتوای ۳۴ ردیف `private_ocr`؛ این اعداد فقط گزارش شما هستند و در این درخواست هیچ کوئری برای تأییدشان اجرا نشده است.
- وجود و محتوای `/opt/sadra/public/property-type-defaults`، static hosting، متغیرهای محیطی، service-role backend، reverse proxy و رفتار Node/VPS.
- dependency احتمالی DB روی `shared_properties` یا Policyهای بدون قید متنی bucket؛ به همین دلیل DROP بدون CASCADE و بازبینی کامل `pg_policies`/`pg_depend` پیش از اجرا اجباری است.
- سازگاری migration با وضعیت واقعی VPS تا زمانی که catalog staging گرفته و preflight/testها موفق نشوند، تأییدشده نیست.
