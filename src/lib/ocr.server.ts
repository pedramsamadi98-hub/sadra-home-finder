import type { OcrResult } from "@/lib/ocr.functions";
import { OcrProxyError, parseOcrDataUrl, parseRetryAfter } from "@/lib/ocr-contract";

let billingPaused = false;

export function isOcrBillingPaused(): boolean {
  return billingPaused;
}

export function resetOcrBillingPause(): void {
  billingPaused = false;
}

export async function extractFromImageDataUrl(image: string): Promise<OcrResult> {
  if (billingPaused) {
    throw new OcrProxyError("billing_unavailable", "پردازش OCR به‌دلیل اعتبار ناکافی متوقف شده است", 402);
  }
  parseOcrDataUrl(image);

  const endpoint = process.env["OCR_PROXY_URL"];
  const secret = process.env["OCR_PROXY_SECRET"];
  if (!endpoint || !secret) {
    throw new OcrProxyError("not_configured", "واسط امن OCR روی سرور تنظیم نشده است", 503);
  }

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new OcrProxyError("not_configured", "نشانی واسط OCR معتبر نیست", 503);
  }
  if (url.protocol !== "https:") {
    throw new OcrProxyError("not_configured", "واسط OCR باید از HTTPS استفاده کند", 503);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ image }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new OcrProxyError("proxy_unavailable", "ارتباط با سرویس OCR برقرار نشد", 502);
  }

  if (response.status === 402) {
    billingPaused = true;
    throw new OcrProxyError("billing_unavailable", "اعتبار سرویس OCR کافی نیست", 402);
  }
  if (response.status === 429) {
    const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
    throw new OcrProxyError("rate_limited", "محدودیت نرخ درخواست OCR فعال شده است", 429, retryAfter);
  }
  if (!response.ok) {
    throw new OcrProxyError("proxy_unavailable", "واسط OCR پاسخ موفق نداد", response.status);
  }

  let payload: unknown;
  try {
    const reader = response.body?.getReader();

    if (!reader) {
      throw new Error("Missing response body");
    }

    const maxBytes = 2 * 1024 * 1024;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        totalBytes += value.byteLength;

        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancellation errors.
          }

          throw new Error("Response too large");
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder().decode(bytes);
    payload = JSON.parse(text);
  } catch {
    throw new OcrProxyError("invalid_model_output", "پاسخ واسط OCR معتبر نیست", 502);
  }
  if (!payload || typeof payload !== "object" || !("result" in payload)) {
    throw new OcrProxyError("invalid_model_output", "ساختار پاسخ واسط OCR معتبر نیست", 502);
  }
  return (payload as { result: OcrResult }).result;
}
