/**
 * Server-only Lovable AI Gateway OCR implementation.
 * This module is imported only by the authenticated internal proxy route.
 */
import type { OcrResult } from "@/lib/ocr.functions";
import { OcrProxyError, parseOcrDataUrl, parseRetryAfter } from "@/lib/ocr-contract";

const MODEL = "google/gemini-3.8-flash";
const SYSTEM_PROMPT = `تو یک دستیار استخراج اطلاعات فایل‌های ملکی فارسی هستی.
از تصویر (دست‌نویس یا تایپی) اطلاعات ملک را استخراج کن و فقط JSON برگردان.
قواعد:
- اعداد فارسی را به عدد لاتین تبدیل کن.
- مبالغ را به تومان و به صورت عدد کامل بنویس (مثال: «۶ میلیارد» => 6000000000، «۵۰ م» => 50000000).
- اگر مقداری در تصویر نیست یا با اطمینان خوانده نمی‌شود، آن فیلد را null بگذار. هرگز حدس نزن.
- property_type فقط یکی از: apartment, villa, land, commercial
- transaction_type فقط یکی از: sale (فروش), rent (اجاره), mortgage (رهن و اجاره)
- parking/elevator/storage مقدار boolean یا null.
- متن‌های فارسی را همان‌گونه که نوشته شده برگردان.
- land_text: اگر در برگه نام دسته یا محدوده زمین آمده (مثل «باغشهر پردیس»، «زمین البرز ۳»، «زون»، «نیروانتظامی فاز ۲») همان عبارت را عیناً بنویس، در غیر این صورت null.
- file_code: اگر روی برگه «کد فایل» یا شماره فایل نوشته شده، همان عدد را بنویس، در غیر این صورت null.
- price_events: اگر چند تاریخ و قیمت روی برگه هست (مثل «۱۴۰۵/۰۴/۰۶ — ۱۸.۵ میلیارد» و پایین‌تر «۱۴۰۵/۰۶/۱۷ مالک ۲۰»)، همه را به ترتیب در آرایه بنویس: [{"date":"1405/04/06","price":18500000000,"note":null}]. قیمت‌های قبلی را حذف نکن. اگر فقط یک قیمت هست، آرایه یک عضوی بنویس.
- price: جدیدترین قیمت خوانده‌شده.
- plot_number: اگر «پلاک» نوشته شده، مقدار آن را به صورت متن بنویس (مثل «۲۲» یا «۲۲/الف» یا «۱۳۲ فرعی»)، در غیر این صورت null.`;
const JSON_SHAPE = `{"title":string|null,"property_type":string|null,"transaction_type":string|null,"city":string|null,"phase":string|null,"neighborhood":string|null,"street":string|null,"address":string|null,"land_text":string|null,"plot_number":string|null,"area":number|null,"price":number|null,"deposit":number|null,"monthly_rent":number|null,"bedrooms":number|null,"floor":number|null,"file_code":number|null,"price_events":[{"date":string|null,"price":number|null,"note":string|null}]|null,"total_floors":number|null,"building_age":number|null,"parking":boolean|null,"elevator":boolean|null,"storage":boolean|null,"owner_name":string|null,"owner_phone":string|null,"description":string|null,"notes":string|null}`;

const ALIASES: Record<string, keyof OcrResult> = {
  area_sqm: "area",
  area_m2: "area",
  size: "area",
  phone: "owner_phone",
  phone_number: "owner_phone",
  owner_phone_number: "owner_phone",
  owner: "owner_name",
  rent: "monthly_rent",
  rent_amount: "monthly_rent",
  mortgage: "deposit",
  mortgage_amount: "deposit",
  internal_notes: "notes",
  district: "neighborhood",
  plot: "plot_number",
  plaque: "plot_number",
  plaque_number: "plot_number",
  land_category_text: "land_text",
  zone: "land_text",
};

const NUMBER_KEYS = new Set([
  "file_code",
  "area",
  "price",
  "deposit",
  "monthly_rent",
  "bedrooms",
  "floor",
  "total_floors",
  "building_age",
]);
const BOOL_KEYS = new Set(["parking", "elevator", "storage"]);

function toAsciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function numericValue(value: unknown): number {
  const normalized = toAsciiDigits(String(value))
    .replace(/[٬،,]/g, "")
    .replace(/٫/g, ".")
    .replace(/[^\d.-]/g, "");

  return Number(normalized);
}

function normalize(raw: Record<string, unknown>): OcrResult {
  const out: Record<string, unknown> = {};

  for (const [rawKey, value] of Object.entries(raw)) {
    const key = (ALIASES[rawKey] ?? rawKey) as string;

    if (value === null || value === undefined || value === "") continue;

    if (key === "price_events") {
      if (Array.isArray(value)) {
        const events = value
          .map((item) => {
            const row = (item ?? {}) as Record<string, unknown>;
            const price = numericValue(row["price"] ?? "");

            return {
              date: typeof row["date"] === "string" ? row["date"] : null,
              price: Number.isFinite(price) && price > 0 ? price : null,
              note: typeof row["note"] === "string" ? row["note"] : null,
            };
          })
          .filter((item) => item.price !== null);

        if (events.length) out[key] = events;
      }
    } else if (NUMBER_KEYS.has(key)) {
      const n = numericValue(value);
      const zeroAllowed = ["bedrooms", "floor", "building_age"].includes(key);

      if (Number.isFinite(n) && (n > 0 || (zeroAllowed && n === 0))) {
        out[key] = n;
      }
    } else if (BOOL_KEYS.has(key)) {
      if (value === true || value === "true" || value === "دارد") out[key] = true;
      else if (value === false || value === "false" || value === "ندارد") out[key] = false;
    } else {
      out[key] = typeof value === "string" ? value.trim() : value;
    }
  }

  return out as OcrResult;
}

function parseModelJson(content: string): Record<string, unknown> {
  if (content.length > 1024 * 1024) {
    throw new OcrProxyError("invalid_model_output", "پاسخ مدل بیش از حد مجاز است", 502);
  }
  const cleaned = content
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new OcrProxyError("invalid_model_output", "پاسخ مدل JSON معتبر نیست", 502);
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      throw new OcrProxyError("invalid_model_output", "پاسخ مدل JSON معتبر نیست", 502);
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new OcrProxyError("invalid_model_output", "ساختار پاسخ مدل معتبر نیست", 502);
  }
  return parsed as Record<string, unknown>;
}

export async function runLovableOcr(image: string): Promise<OcrResult> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new OcrProxyError("not_configured", "سرویس OCR تنظیم نشده است", 503);

  parseOcrDataUrl(image);
  let response: Response;
  try {
    response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `اطلاعات این فایل ملکی را استخراج کن. فقط JSON با این ساختار: ${JSON_SHAPE}`,
              },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new OcrProxyError("proxy_unavailable", "ارتباط با درگاه هوش مصنوعی برقرار نشد", 502);
  }

  if (response.status === 402) {
    throw new OcrProxyError("billing_unavailable", "اعتبار سرویس OCR کافی نیست", 402);
  }
  if (response.status === 429) {
    const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
    throw new OcrProxyError(
      "rate_limited",
      "محدودیت نرخ درخواست OCR فعال شده است",
      429,
      retryAfter,
    );
  }
  if (!response.ok) {
    throw new OcrProxyError("proxy_unavailable", "درگاه هوش مصنوعی پاسخ موفق نداد", 502);
  }

  let payload: unknown;
  try {
    const reader = response.body?.getReader();

    if (!reader) {
      throw new Error("Response body is unavailable");
    }

    const decoder = new TextDecoder();
    let raw = "";
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("response too large");
      }

      raw += decoder.decode(value, { stream: true });
    }

    raw += decoder.decode();
    payload = JSON.parse(raw);
  } catch {
    throw new OcrProxyError("invalid_model_output", "پاسخ درگاه معتبر نیست", 502);
  }
  const rawContent = (
    payload as {
      choices?: { message?: { content?: unknown } }[];
    }
  ).choices?.[0]?.message?.content;

  const content =
    typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent
            .map((part: unknown) => {
              if (typeof part === "string") return part;
              if (
                part &&
                typeof part === "object" &&
                "text" in part &&
                typeof part.text === "string"
              ) {
                return part.text;
              }
              return "";
            })
            .join("")
        : "";

  if (!content.trim()) {
    throw new OcrProxyError("invalid_model_output", "Model returned no readable text", 502);
  }
  const normalized = normalize(parseModelJson(content));
  return validateOcrResult(normalized);
}

function validateOcrResult(value: OcrResult): OcrResult {
  const allowedKeys = new Set([
    "file_code",
    "price_events",
    "title",
    "property_type",
    "transaction_type",
    "city",
    "phase",
    "neighborhood",
    "street",
    "address",
    "land_text",
    "land_category",
    "land_zone",
    "plot_number",
    "area",
    "price",
    "deposit",
    "monthly_rent",
    "bedrooms",
    "floor",
    "total_floors",
    "building_age",
    "parking",
    "elevator",
    "storage",
    "owner_name",
    "owner_phone",
    "description",
    "notes",
  ]);
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) delete (value as unknown as Record<string, unknown>)[key];
  }

  const allowedPropertyTypes = new Set(["apartment", "villa", "land", "commercial"]);
  const allowedTransactions = new Set(["sale", "rent", "mortgage"]);
  if (value.property_type != null && !allowedPropertyTypes.has(value.property_type)) {
    delete value.property_type;
  }
  if (value.transaction_type != null && !allowedTransactions.has(value.transaction_type)) {
    delete value.transaction_type;
  }

  const numberFields = [
    "file_code",
    "area",
    "price",
    "deposit",
    "monthly_rent",
    "bedrooms",
    "floor",
    "total_floors",
    "building_age",
  ] as const;

  for (const key of numberFields) {
    const field = value[key];
    const allowsZero = key === "bedrooms" || key === "floor" || key === "building_age";

    if (field != null && (!Number.isFinite(field) || (allowsZero ? field < 0 : field <= 0))) {
      delete value[key];
    }
  }

  for (const key of [
    "file_code",
    "price",
    "deposit",
    "monthly_rent",
    "bedrooms",
    "floor",
    "total_floors",
    "building_age",
  ] as const) {
    const field = value[key];
    if (
      field != null &&
      (!Number.isSafeInteger(field) ||
        field < 0 ||
        (field === 0 && key !== "bedrooms" && key !== "floor" && key !== "building_age"))
    ) {
      delete value[key];
    }
  }

  if (value.price_events) {
    value.price_events = value.price_events
      .filter(
        (event) =>
          event && (event.price == null || (Number.isFinite(event.price) && event.price > 0)),
      )
      .slice(0, 100);
    if (!value.price_events.length) delete value.price_events;
  }
  return value;
}
