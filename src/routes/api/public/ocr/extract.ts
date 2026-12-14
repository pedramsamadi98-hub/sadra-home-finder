import { createFileRoute } from "@tanstack/react-router";

async function handle(request: Request) {
  const { createOcrProxyHandler } = await import("@/lib/ocr-proxy-handler.server");
  const { extractWithGateway, checkOcrGateway } = await import("@/lib/ocr-gateway.server");
  return createOcrProxyHandler({
    secret: () => process.env["OCR_PROXY_SECRET"],
    extract: extractWithGateway,
    checkGateway: checkOcrGateway,
  })(request);
}

export const Route = createFileRoute("/api/public/ocr/extract")({
  server: { handlers: {
    POST: ({ request }) => handle(request),
    GET: ({ request }) => handle(request),
  } },
});