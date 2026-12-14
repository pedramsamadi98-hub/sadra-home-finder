export type OcrErrorCode =
  | "billing_unavailable"
  | "rate_limited"
  | "invalid_image"
  | "invalid_model_output"
  | "proxy_unavailable"
  | "not_configured";

export class OcrProxyError extends Error {
  readonly code: OcrErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(
    code: OcrErrorCode,
    message: string,
    status: number,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "OcrProxyError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const OCR_MAX_DATA_URL_BYTES = 14 * 1024 * 1024;
export const OCR_MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export function parseOcrDataUrl(value: string): { mime: string; bytes: Uint8Array } {
  if (typeof value !== "string" || value.length > OCR_MAX_DATA_URL_BYTES) {
    throw new OcrProxyError("invalid_image", "حجم تصویر بیش از حد مجاز است", 413);
  }

  const match = DATA_URL.exec(value);
  if (!match) {
    throw new OcrProxyError("invalid_image", "فرمت تصویر پشتیبانی نمی‌شود", 415);
  }

  const mime = match[1]!;
  const encoded = match[2]!;
  if (encoded.length % 4 !== 0) {
    throw new OcrProxyError("invalid_image", "داده تصویر معتبر نیست", 400);
  }

  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    throw new OcrProxyError("invalid_image", "داده تصویر معتبر نیست", 400);
  }
  if (btoa(binary) !== encoded) {
    throw new OcrProxyError("invalid_image", "کدگذاری تصویر معتبر نیست", 400);
  }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (!bytes.length || bytes.length > OCR_MAX_IMAGE_BYTES) {
    throw new OcrProxyError("invalid_image", "حجم تصویر بیش از حد مجاز است", 413);
  }

  const isPng =
    mime === "image/png" &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isJpeg =
    mime === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const isWebp =
    mime === "image/webp" &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  if (!isPng && !isJpeg && !isWebp) {
    throw new OcrProxyError("invalid_image", "محتوای تصویر با نوع اعلام‌شده مطابقت ندارد", 415);
  }

  return { mime, bytes };
}

export function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  const millis = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(value) - Date.now();
  if (!Number.isFinite(millis) || millis < 0 || millis > 30 * 60 * 1000) return null;
  return Math.ceil(millis / 1000);
}
