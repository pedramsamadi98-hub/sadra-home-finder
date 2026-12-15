import { createHash, timingSafeEqual } from "node:crypto";
import { OcrProxyError, OCR_MAX_BODY_BYTES, ocrInputSchema, ocrOutputSchema } from "./ocr-contract";

type Dependencies = {
  secret: () => string | undefined;
  extract: (image: string) => Promise<unknown>;
  checkGateway: () => Promise<{ available: boolean }>;
};

function json(body: unknown, status = 200, retryAfter?: number): Response {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (retryAfter !== undefined) headers.set("Retry-After", String(retryAfter));
  return new Response(JSON.stringify(body), { status, headers });
}

async function limitedJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length"));
  if (length > OCR_MAX_BODY_BYTES) throw new OcrProxyError("request_too_large", 413);
  if (!request.body) throw new OcrProxyError("invalid_request", 400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > OCR_MAX_BODY_BYTES) {
        await reader.cancel();
        throw new OcrProxyError("request_too_large", 413);
      }
      text += decoder.decode(next.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof OcrProxyError) throw error;
    throw new OcrProxyError("invalid_request", 400);
  } finally { reader.releaseLock(); }
}

/** Only this fixed property-extraction contract is exposed, never generic model calls. */
export function createOcrProxyHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const expected = deps.secret();
    if (!expected) return json({ error: "proxy_not_configured" }, 503);
    const header = request.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token || token.length > 4096 || !timingSafeEqual(
      createHash("sha256").update(token).digest(), createHash("sha256").update(expected).digest(),
    )) return json({ error: "unauthorized" }, 401);
    try {
      if (request.method === "GET") {
        const gateway = await deps.checkGateway();
        return json({ route: "ready", authentication: "accepted", gateway: gateway.available ? "model_available" : "model_unavailable" }, gateway.available ? 200 : 503);
      }
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return json({ error: "unsupported_content_type" }, 415);
      const parsed = ocrInputSchema.safeParse(await limitedJson(request));
      if (!parsed.success) return json({ error: "invalid_request" }, 400);
      const result = ocrOutputSchema.safeParse(await deps.extract(parsed.data.image));
      if (!result.success) throw new OcrProxyError("invalid_output", 502);
      return json({ result: result.data });
    } catch (error) {
      if (error instanceof OcrProxyError) return json({ error: error.code }, error.status, error.retryAfter);
      // Never serialize provider errors, bodies, headers, images or secrets.
      return json({ error: "ocr_unavailable" }, 502);
    }
  };
}