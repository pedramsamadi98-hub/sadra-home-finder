/** Shared server-side client used by both the existing OCR form and bulk worker.
 * VPS sets OCR_PROXY_URL to the published cloud route. The managed AI key is
 * accessed only by the cloud gateway module, never by this client or browser.
 */
import { getRequest } from "@tanstack/react-start/server";
import type { OcrResult } from "./ocr.functions";
import { OcrProxyError, ocrOutputSchema, validateOcrImage } from "./ocr-contract";

export async function extractFromImageDataUrl(image: string): Promise<OcrResult> {
  validateOcrImage(image);
  const secret = process.env["OCR_PROXY_SECRET"];
  if (!secret) throw new OcrProxyError("proxy_not_configured", 503);
  const configured = process.env["OCR_PROXY_URL"];
  let url: URL;
  try {
    url = configured ? new URL(configured) : new URL("/api/public/ocr/extract", getRequest().url);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const knownHost = ["sadra-home-finder.lovable.app", "id-preview--bb057dd4-7fe0-4915-ba09-b1b56462bd04.lovable.app", "project--bb057dd4-7fe0-4915-ba09-b1b56462bd04.lovable.app"].includes(url.hostname);
    if (!configured && !local && !knownHost) throw new Error();
    if ((url.protocol !== "https:" && !(!configured && local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash || url.pathname !== "/api/public/ocr/extract") throw new Error();
  } catch { throw new OcrProxyError("invalid_proxy_url", 503); }
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST", redirect: "error",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ image }),
    });
  } catch { throw new OcrProxyError("proxy_transport_failed", 502); }
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : undefined;
    const code = response.status === 402 ? "billing_unavailable" : response.status === 429 ? "rate_limited" : "proxy_request_failed";
    throw new OcrProxyError(code, response.status, seconds);
  }
  let raw: unknown;
  try { raw = await response.json(); } catch { throw new OcrProxyError("invalid_output", 502); }
  if (!raw || typeof raw !== "object" || !("result" in raw)) throw new OcrProxyError("invalid_output", 502);
  const result = ocrOutputSchema.safeParse((raw as { result: unknown }).result);
  if (!result.success) throw new OcrProxyError("invalid_output", 502);
  return result.data;
}
