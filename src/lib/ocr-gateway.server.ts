/**
 * Server-only OCR engine.
 *
 * The prompt, JSON shape and normalisation used to live inside the
 * `extractPropertyFromImage` server function handler. They moved here unchanged
 * so both callers share one engine: the interactive server function and the
 * bulk-import worker. No new OCR behaviour.
 */

import type { OcrResult } from "@/lib/ocr.functions";
import { GatewayError, listModels, streamChatCompletion } from "@lovable.dev/ai-gateway";
import { OCR_MODEL, OcrProxyError, ocrOutputSchema, validateOcrImage } from "./ocr-contract";
import { z } from "zod";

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
            const price = Number(String(row["price"] ?? "").replace(/[^\d.]/g, ""));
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
      const n = Number(String(value).replace(/[^\d.]/g, ""));
      if (Number.isFinite(n) && n > 0) out[key] = n;
    } else if (BOOL_KEYS.has(key)) {
      out[key] = value === true || value === "true" || value === "دارد";
    } else {
      out[key] = typeof value === "string" ? value.trim() : value;
    }
  }
  return out as OcrResult;
}

/** Fixed OCR engine; SDK owns server-only managed-key access. */
export async function extractWithGateway(image: string): Promise<OcrResult> {
  validateOcrImage(image);
  try {
    const stream = await streamChatCompletion({
      model: OCR_MODEL,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: [
          { type: "text", text: `اطلاعات این فایل ملکی را استخراج کن. فقط JSON با این ساختار: ${JSON_SHAPE}` },
          { type: "image_url", image_url: { url: image } },
        ] },
      ],
    }, { maxRetries: 0 });
    let content = "";
    let invalid = false;
    for await (const event of stream) {
      if ("error" in event) { invalid = true; continue; }
      for (const choice of event.choices) {
        if (choice.delta.refusal || ["error", "content_filter", "length"].includes(choice.finish_reason ?? "")) invalid = true;
        if (!invalid) {
          content += choice.delta.content ?? "";
          if (content.length > 1024 * 1024) { invalid = true; content = ""; }
        }
      }
    }
    if (invalid || !content.trim()) throw new OcrProxyError("invalid_output", 502);
    const cleaned = content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    let parsed: unknown;
    try { parsed = JSON.parse(cleaned); } catch { throw new OcrProxyError("invalid_output", 502); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new OcrProxyError("invalid_output", 502);
    const validated = ocrOutputSchema.safeParse(normalize(parsed as Record<string, unknown>));
    if (!validated.success) throw new OcrProxyError("invalid_output", 502);
    return validated.data;
  } catch (error) { throw safeGatewayError(error); }
}

export function safeGatewayError(error: unknown): OcrProxyError {
  if (error instanceof OcrProxyError) return error;
  if (error instanceof GatewayError) {
    if (error.code === "payment_required") return new OcrProxyError("billing_unavailable", 402);
    if (error.code === "rate_limited") {
      const retry = error.retryAfter;
      return new OcrProxyError("rate_limited", 429, retry !== undefined && Number.isFinite(retry) && retry >= 0 ? Math.ceil(retry) : undefined);
    }
    if (error.code === "configuration_error" || error.code === "authentication_error") return new OcrProxyError("gateway_not_configured", 503);
    if (error.code === "permission_denied") return new OcrProxyError("gateway_access_denied", 503);
  }
  return new OcrProxyError("ocr_unavailable", 502);
}

/** Authenticated, non-inference check: sends no image or property data. */
export async function checkOcrGateway(): Promise<{ available: boolean }> {
  try {
    const result = await listModels();
    const model = result.data.find((item) => item.id === OCR_MODEL);
    const modalities = z.object({ input: z.array(z.string()) }).safeParse(model?.["modalities"]);
    return { available: result.workspace_models === "included" && !!model?.supported_surfaces.includes("chat-completions") && modalities.success && modalities.data.input.includes("image") };
  } catch (error) { throw safeGatewayError(error); }
}
