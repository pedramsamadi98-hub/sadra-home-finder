import { z } from "zod";

export const OCR_MODEL = "google/gemini-3.8-flash" as const;
export const OCR_MAX_BODY_BYTES = 14 * 1024 * 1024;
export const OCR_MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export class OcrProxyError extends Error {
  constructor(public readonly code: string, public readonly status: number, public readonly retryAfter?: number) {
    super(`OCR: ${code}`);
    this.name = "OcrProxyError";
  }
}

export function validateOcrImage(image: string): string {
  if (image.length > OCR_MAX_BODY_BYTES) throw new OcrProxyError("image_too_large", 413);
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match?.[1] || !match[2] || match[2].length % 4 !== 0) throw new OcrProxyError("invalid_image", 400);
  const encoded = match[2];
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  const size = encoded.length / 4 * 3 - padding;
  if (size > OCR_MAX_IMAGE_BYTES) throw new OcrProxyError("image_too_large", 413);
  if (size < 12) throw new OcrProxyError("invalid_image", 400);
  let head: string;
  try { head = atob(encoded.slice(0, 16)); } catch { throw new OcrProxyError("invalid_image", 400); }
  const valid = match[1] === "image/jpeg"
    ? head.charCodeAt(0) === 255 && head.charCodeAt(1) === 216 && head.charCodeAt(2) === 255
    : match[1] === "image/png"
      ? head.slice(0, 8) === "\x89PNG\r\n\x1a\n"
      : head.slice(0, 4) === "RIFF" && head.slice(8, 12) === "WEBP";
  if (!valid) throw new OcrProxyError("invalid_image", 400);
  return image;
}

export const ocrInputSchema = z.object({
  image: z.string().transform(validateOcrImage),
}).strict();

const text = z.string().max(20000).nullable().default(null);
const number = z.number().finite().nonnegative().nullable().default(null);
const boolean = z.boolean().nullable().default(null);
export const ocrOutputSchema = z.object({
  title: text, property_type: z.enum(["apartment", "villa", "land", "commercial"]).nullable().default(null),
  transaction_type: z.enum(["sale", "rent", "mortgage"]).nullable().default(null),
  city: text, phase: text, neighborhood: text, street: text, address: text,
  land_text: text, land_category: text, land_zone: text, plot_number: text,
  file_code: number, area: number, price: number, deposit: number, monthly_rent: number,
  bedrooms: number, floor: number, total_floors: number, building_age: number,
  parking: boolean, elevator: boolean, storage: boolean,
  owner_name: text, owner_phone: text, description: text, notes: text,
  price_events: z.array(z.object({ date: text, price: number, note: text })).max(200).nullable().default(null),
}).strip();