import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";

import { OcrProxyError, OCR_MAX_DATA_URL_BYTES } from "@/lib/ocr-contract";

function json(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

function authorized(header: string | null, expected: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const configured = Buffer.from(expected);
  return supplied.length === configured.length && timingSafeEqual(supplied, configured);
}

export const Route = createFileRoute("/api/public/ocr/extract")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["OCR_PROXY_SECRET"];
        if (!secret) return json({ error: "not_configured" }, 503);
        if (!authorized(request.headers.get("authorization"), secret)) {
          return json({ error: "unauthorized" }, 401);
        }

        const contentType = request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().startsWith("application/json")) {
          return json({ error: "invalid_content_type" }, 415);
        }

        const contentLength = Number(request.headers.get("content-length") ?? "0");
        if (Number.isFinite(contentLength) && contentLength > OCR_MAX_DATA_URL_BYTES + 1024) {
          return json({ error: "request_too_large" }, 413);
        }

    const maxBodyBytes = OCR_MAX_DATA_URL_BYTES + 1024;
    const reader = request.body?.getReader();

    if (!reader) {
      return json({ error: "invalid_body" }, 400);
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        totalBytes += value.byteLength;

        if (totalBytes > maxBodyBytes) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancellation errors.
          }

          return json({ error: "request_too_large" }, 413);
        }

        chunks.push(value);
      }
    } catch {
      return json({ error: "invalid_body" }, 400);
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const raw = new TextDecoder().decode(bytes);

        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return json({ error: "invalid_json" }, 400);
        }
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).length !== 1 ||
          typeof (body as { image?: unknown }).image !== "string"
        ) {
          return json({ error: "invalid_request" }, 400);
        }

        try {
          const { runLovableOcr } = await import("@/lib/ocr-gateway.server");
          const result = await runLovableOcr((body as { image: string }).image);
          return json({ result });
        } catch (error) {
          if (error instanceof OcrProxyError) {
            const headers = error.retryAfterSeconds
              ? { "retry-after": String(error.retryAfterSeconds) }
              : undefined;
            return json({ error: error.code }, error.status, headers);
          }
          // Do not log prompts, image data, secrets, provider response bodies or raw errors.
          return json({ error: "proxy_unavailable" }, 502);
        }
      },
    },
  },
});
