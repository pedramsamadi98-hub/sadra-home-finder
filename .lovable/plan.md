# طرح اجرایی OCR از VPS از طریق واسط امن Lovable

## وضعیت تأییدشده و مسیر پشتیبانی‌شده

- در سورس فعلی، `src/lib/ocr.server.ts` مستقیماً با `LOVABLE_API_KEY` به Gateway درخواست می‌زند؛ OCR تکی (`src/lib/ocr.functions.ts`) و bulk worker (`src/lib/bulk-worker.server.ts`) هر دو همین تابع را صدا می‌زنند.
- ورکر فعلی برای همه خطاها تا سه تلاش برنامه‌ریزی می‌کند و حالت ویژه 402/429 یا توقف billing ندارد. ورودی تصویر فعلاً فقط `min(32)` دارد و محدودیت واقعی حجم/MIME یا اعتبارسنجی Zod برای خروجی وجود ندارد.
- OCR در UI ادمین است، اما server function فعلی فقط ورود کاربر را لازم دارد و `assertAdmin` ندارد؛ این شکاف در همان تغییر بسته می‌شود.
- مسیر پیشنهادی و پشتیبانی‌شده: **TanStack Start server route روی deployment منتشرشده Lovable**، نه Supabase Edge Function جدید و نه پراکسی عمومی مدل:
  - `POST /api/public/ocr/extract`
  - آدرس پایدار deployment: `https://project--bb057dd4-7fe0-4915-ba09-b1b56462bd04.lovable.app/api/public/ocr/extract`
  - فقط عملیات ثابت OCR با prompt و مدل ثابت پذیرفته می‌شود؛ مدل، prompt، پیام‌ها یا آدرس تصویر دلخواه از caller پذیرفته نمی‌شود.
- `LOVABLE_API_KEY` فقط در محیط سروری Lovable و از طریق SDK خوانده می‌شود. پراکسی به دیتابیس، Storage، service role یا RLS نیاز ندارد. در این بررسی هیچ Secret خوانده یا بررسی نشده است.

```text
Browser → VPS authenticated/admin OCR server function ─┐
                                                       ├→ VPS ocr.server.ts → HTTPS + OCR_PROXY_SECRET
VPS scheduler/admin → bulk-worker.server.ts ───────────┘          ↓
                                         Lovable POST /api/public/ocr/extract
                                                       ↓
                                         Lovable AI Gateway (کلید فقط در Lovable)
```

## تغییرات دقیق فایل‌ها در اجرای آینده

1. **`src/lib/ocr-contract.ts` (جدید، بدون Secret و server-safe):**
   - انتقال نوع‌های `OcrResult` و `OcrPriceEvent` به این فایل و re-export از `ocr.functions.ts` برای حفظ importهای فعلی.
   - Schema مشترک Zod برای خروجی، parser ورودی data URL و خطاهای تایپ‌شده `billing_unavailable`, `rate_limited`, `invalid_image`, `invalid_model_output`, `proxy_unavailable`, `not_configured`.
2. **`src/lib/ocr-gateway.server.ts` (جدید، فقط اجرای سمت Lovable):**
   - انتقال بدون تغییر معنایی prompt فارسی، `JSON_SHAPE`، aliasها و normalization از `ocr.server.ts`.
   - استفاده از `@lovable.dev/ai-gateway` به‌جای HTTP دستی؛ مدل فعلی `google/gemini-3.6-flash` و surface فعلی `chat-completions` حفظ می‌شود. قبل از پیاده‌سازی، نسخه SDK و حضور همین مدل/surface با `listModels()` بررسی و typeهای لازم generate می‌شوند؛ نبود مدل مساوی توقف است، نه تعویض مدل یا fallback پولی.
   - مصرف کامل `streamChatCompletion`، تجمیع حداکثر ۱ MiB متن، حذف fence فعلی، `JSON.parse`، normalization و اعتبارسنجی نهایی. هیچ timeout/Abort یا retry دستی اضافه نمی‌شود؛ `maxRetries: 0` می‌شود تا 429 فقط طبق سیاست پایین کنترل شود.
3. **`src/routes/api/public/ocr/extract.ts` (جدید):**
   - فقط POST؛ بدون CORS مرورگر. بررسی Bearer secret با مقایسه timing-safe روی hashها، سپس خواندن body.
   - اجرای gateway module، بازگرداندن فقط `OcrResult` معتبر و `Cache-Control: no-store`. عدم ثبت base64، تصویر، prompt، پاسخ مدل، Secret یا بدنه خام خطا در لاگ؛ فقط request id تصادفی، status و code ثبت می‌شود.
4. **`src/lib/ocr.server.ts`:**
   - تبدیل به client همان واسط با حفظ امضای `extractFromImageDataUrl(image): Promise<OcrResult>`؛ بنابراین هر دو مسیر فعلی از واسط عبور می‌کنند.
   - خواندن `OCR_PROXY_URL` و `OCR_PROXY_SECRET` فقط داخل handler، HTTPS اجباری، اعتبارسنجی پاسخ و تبدیل خطاها به نوع مشترک. هیچ خواندن `LOVABLE_API_KEY` یا fallback مستقیم باقی نمی‌ماند.
   - flag توقف billing در حافظه VPS نیز بعد از 402 فعال می‌شود تا همان process قبل از pause ماندگار، درخواست پولی دیگری نفرستد.
5. **`src/lib/ocr.functions.ts`:**
   - حفظ خروجی و auth فعلی، افزودن `assertAdmin` مانند worker؛ بدون تغییر فرم، matching یا schema ملک.
6. **`src/lib/bulk-worker.server.ts`:**
   - افزودن `paused` و `pauseReason` به `WorkerReport`، کنترل pause قبل از Claim و قبل از OCR هر آیتم، و catch جدا برای 402/429/خطاهای نامشخص OCR.
   - منطق storage، Claim/fencing، matching، ثبت نتیجه و سایر retryهای غیر-OCR دست‌نخورده می‌ماند.
7. **`src/lib/bulk-worker.functions.ts` و `src/routes/listings/batch.tsx`:**
   - نمایش «OCR به‌دلیل اتمام اعتبار متوقف شده است» بر اساس `report.paused`؛ scheduler نیز پاسخ pause را بدون throw دریافت می‌کند تا scheduler خارجی retry نکند.
   - یک action جدید admin-only برای «ازسرگیری پس از شارژ» که فقط pauseهای دارای code مشخص را فعال می‌کند؛ ازسرگیری خودکار یا fallback به مسیر پولی دیگر ممنوع است. پیام فعلی پیشنهاد استفاده از پردازش دستگاه برای خطای billing نمایش داده نمی‌شود.
8. **`package.json` / `bun.lock` و `src/generated/ai-gateway/`:** فقط افزودن SDK و typeهای generateشده؛ بدون dependency پردازش تصویر native.
9. **آزمون‌ها:** `src/lib/ocr-proxy.test.js` و `src/lib/bulk-worker-ocr.test.js` با الگوی `bun:test` پروژه و mock کامل SDK/fetch/Supabase.

هیچ تغییری در `PropertyForm`، `ocr-match*`, `batch-import.ts`, `bulk-execute.functions.ts`، دیتابیس، migration، RLS، Storage یا تنظیمات احراز هویت لازم نیست.

## قرارداد ورودی و خروجی

- Body فقط `{ "image": "data:image/...;base64,..." }` با object سخت‌گیرانه و `Content-Type: application/json` است.
- حداکثر body/data URL برابر **14 MiB** و حداکثر تصویر decodeشده **10 MiB**؛ `Content-Length` و طول واقعی هر دو بررسی می‌شوند. خروج base64 فقط با الگوی canonical و طول مضرب چهار انجام می‌شود.
- MIME مجاز: `image/jpeg`, `image/png`, `image/webp`. علاوه بر MIME، magic bytes بررسی می‌شود؛ JPG/PNG/WebP جعلی یا خالی رد می‌شود. GIF/BMP/HEIC که UI فعلی ممکن است بپذیرد، در OCR جدید پشتیبانی نمی‌شوند و با خطای مشخص رد می‌شوند؛ این محدودیت امنیتی است، نه تغییر فرم ملک.
- خروجی باید JSON object معتبر و مطابق همه فیلدهای فعلی `OcrResult` باشد؛ کلیدهای ناشناخته حذف، enumهای نوع ملک/معامله، booleanها، اعداد finite و مثبت و آرایه price events اعتبارسنجی می‌شوند. مبالغ و file code باید safe integer باشند؛ حداکثر ۱۰۰ price event و ۱ MiB متن مدل. خروجی نامعتبر خطای `invalid_model_output` است و retry ندارد؛ منطق normalization و تطبیق بعدی تغییر نمی‌کند.

## رفتار دقیق خطاها و توقف صف

| رویداد | رفتار واسط | رفتار VPS / bulk |
|---|---|---|
| 402 / `PaymentRequiredError` | هیچ retry؛ پاسخ 402 با `billing_unavailable` | توقف فوری OCR، عدم fallback؛ ثبت pause ماندگار و آزادسازی lease آیتم‌های Claimشده به `pending` بدون افزایش retry |
| 429 / `RateLimitError` | هیچ retry داخل Lovable؛ فقط انتقال `Retry-After` معتبر | بدون sleep داخل request؛ فقط با header معتبر و حداکثر ۱۸۰۰ ثانیه، `error_retry` در همان زمان؛ سه تلاش کلی حداکثر. نبود/نامعتبر بودن header یعنی خطای پایانی و بدون retry |
| Network/timeout/5xx یا outcome نامشخص | بدون replay خودکار | آیتم OCR به `error` می‌رود و نیازمند تصمیم admin است؛ retry خودکار به‌دلیل احتمال تکمیل و bill شدن درخواست انجام نمی‌شود |
| 400/413/415 یا JSON نامعتبر | رد پیش از Gateway | بدون retry و بدون ارسال مجدد |

**Pause بدون migration:** روی 402، batchهای فعال متاثر با ستون‌های موجود به `status='paused'` و `error_message='OCR_BILLING_UNAVAILABLE'` می‌روند. قبل از هر Claim وجود این marker بررسی می‌شود، زیرا تابع Claim فعلی وضعیت batch را نمی‌سنجد. آیتم‌ها pending می‌مانند و هیچ ردیف/فیلد جدیدی ساخته نمی‌شود. Resume فقط با action ادمین و پس از تأیید شارژ است.

## Secretها و استقرار کنترل‌شده بعدی

- **Lovable:** `LOVABLE_API_KEY` موجودِ managed بدون کپی به جای دیگر؛ `OCR_PROXY_SECRET` جدید.
- **VPS:** `OCR_PROXY_URL` با آدرس پایدار production بالا و همان `OCR_PROXY_SECRET`؛ هیچ `LOVABLE_API_KEY` اضافه نمی‌شود.
- استفاده از `BULK_IMPORT_SCHEDULER_SECRET` از نظر فنی ممکن است، اما انتخاب نمی‌شود: آن Secret فقط مجوز اجرای scheduler را نگه می‌دارد و Secret جدید جداسازی دسترسی و rotation را ممکن می‌کند. Secret اشتراکی بعداً توسط کاربر با مقدار تصادفی قوی ساخته و در هر دو محیط تنظیم می‌شود؛ مقدار در کد، Git، مرورگر یا لاگ نمی‌رود.
- ترتیب rollout: آزمون mock و typecheck → publish route روی Lovable → تنظیم Secretها بدون نمایش مقدار → تست auth و خطا با mock → استقرار همان commit روی VPS → تست کنترل‌شده اختیاری فقط با تصویر synthetic و تأیید جداگانه کاربر. هیچ عکس/داده واقعی یا live inference در آزمون پیاده‌سازی انجام نمی‌شود.
- Rollback: غیرفعال‌کردن scheduler و حذف `OCR_PROXY_URL/SECRET` از VPS؛ سپس بازگشت commit VPS و unpublish/redeploy نسخه قبلی Lovable در صورت نیاز. rollback نیازی به تغییر داده یا دیتابیس ندارد و آیتم‌های pending باقی می‌مانند.

## آزمون‌های لازم

- 401 بدون/با Secret اشتباه، 405 برای non-POST، 413 برای body بزرگ، 415 برای MIME، رد base64 و magic-byte جعلی؛ ثابت شود Gateway صدا زده نمی‌شود.
- صحت JSON، aliasها، enumها، price events و رد خروجی مخرب/نامعتبر؛ نبود Secret و داده تصویر در پاسخ و لاگ.
- 402: صفر retry، توقف Claim بعدی، pending ماندن و lease آزاد، pause ماندگار، عدم fallback و resume فقط توسط admin.
- 429: retry فقط با `Retry-After`، سقف زمان و سه تلاش؛ بدون header صفر retry. Network/5xx و invalid output نیز replay خودکار ندارند.
- OCR تکی و worker هر دو دقیقاً همان URL را صدا می‌زنند؛ non-admin به server function دسترسی ندارد؛ matching/registration/price/photo هیچ فراخوانی اضافه‌ای ندارند.
- Build/typecheck و آزمون browser فقط با fetch/mock و fixture synthetic؛ بدون ارسال واقعی به Gateway.

## ریسک‌ها و محدودیت‌های واقعی

- pause مبتنی بر marker دیتابیس موجود، بین restartها ماندگار است، اما Claim فعلی batch paused را فیلتر نمی‌کند؛ guard پیش از Claim اجباری است. در اجرای چند replica/worker هم‌زمان، race بین بررسی pause و یک OCR درپروازش بدون قفل توزیع‌شده یا تغییر RPC قابل حذف کامل نیست. rollout باید تک‌worker باشد؛ غیر از آن توقف سراسری مطلق بدون تغییر جداگانه backend قابل ادعا نیست.
- سورس روی `bulk_import_batches.status` محدودیت CHECK نشان نمی‌دهد، ولی live VPS باید پیش از rollout تأیید کند `paused` را می‌پذیرد؛ در غیر این صورت pause ماندگار بدون migration ممکن نیست و rollout متوقف می‌شود.
- محدودیت حجم بر اساس body و magic bytes است؛ pixel dimensions/decompression bomb بدون decoder امن جداگانه کامل کنترل نمی‌شود. محدودیت نرخ توزیع‌شده و idempotency ماندگار نیز بدون store جدید وجود ندارد؛ به همین دلیل retry عمومی حذف می‌شود.
- Secret مشترک به VPS اجازه مصرف billing را می‌دهد؛ لو رفتن آن یعنی سوءاستفاده مالی تا زمان rotation. HTTPS، نگهداری فقط در process manager و rotation فوری الزامی است.
- آدرس production Lovable باید منتشر و از ایران قابل دسترس باشد؛ preview URL مناسب VPS نیست. قطعی Lovable یا مشکلات شبکه ایران OCR را متوقف می‌کند و fallback پولی وجود ندارد.
- در این مرحله هیچ فایل، Secret، migration، دیتابیس یا deployment تغییر نکرده و وجود/مقدار هیچ Secretی بررسی یا نمایش داده نشده است.
