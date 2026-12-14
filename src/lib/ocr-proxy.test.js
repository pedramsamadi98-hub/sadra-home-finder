import { describe, expect, test } from "bun:test";
import { PaymentRequiredError, RateLimitError, AuthenticationError } from "@lovable.dev/ai-gateway";
import { createOcrProxyHandler } from "./ocr-proxy-handler.server";
import { safeGatewayError } from "./ocr-gateway.server";
import { ocrOutputSchema, OCR_MAX_BODY_BYTES } from "./ocr-contract";

// Synthetic credentials only; no image is submitted and no live inference is called.
const credential = "synthetic-test-credential";
function setup(secret = credential, failure) {
  let inferenceCalls = 0;
  let catalogCalls = 0;
  const handler = createOcrProxyHandler({
    secret: () => secret,
    extract: async () => { inferenceCalls++; throw new Error("must not run without image"); },
    checkGateway: async () => { catalogCalls++; if (failure) throw failure; return { available: true }; },
  });
  return { handler, calls: () => ({ inferenceCalls, catalogCalls }) };
}
function request(method, authorization, body = "{}", headers = {}) {
  return new Request("https://test.invalid/api/public/ocr/extract", {
    method, headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}), ...headers },
    ...(method === "POST" ? { body } : {}),
  });
}
describe("OCR proxy without images", () => {
  test("missing configuration denies all work", async () => {
    const s = setup(null);
    expect((await s.handler(request("POST"))).status).toBe(503);
    expect(s.calls()).toEqual({ inferenceCalls: 0, catalogCalls: 0 });
  });
  for (const auth of [undefined, "Bearer wrong-test-value", "Basic invalid"]) {
    test(`rejects authentication case ${auth ? auth.split(" ")[0] : "absent"}`, async () => {
      const s = setup();
      expect((await s.handler(request("POST", auth, "not JSON"))).status).toBe(401);
      expect(s.calls()).toEqual({ inferenceCalls: 0, catalogCalls: 0 });
    });
  }
  test("valid authentication but no image rejects without billing", async () => {
    const s = setup();
    expect((await s.handler(request("POST", `Bearer ${credential}`))).status).toBe(400);
    expect(s.calls()).toEqual({ inferenceCalls: 0, catalogCalls: 0 });
  });
  test("authenticated status checks catalog only", async () => {
    const s = setup();
    const response = await s.handler(request("GET", `Bearer ${credential}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ route: "ready", authentication: "accepted", gateway: "model_available" });
    expect(s.calls()).toEqual({ inferenceCalls: 0, catalogCalls: 1 });
  });
  test("unauthenticated GET never checks gateway", async () => {
    const s = setup();
    expect((await s.handler(request("GET"))).status).toBe(401);
    expect(s.calls().catalogCalls).toBe(0);
  });
  test("rejects invalid content type", async () => {
    const s = setup();
    expect((await s.handler(request("POST", `Bearer ${credential}`, "{}", { "content-type": "text/plain" }))).status).toBe(415);
  });
  test("rejects declared oversized body", async () => {
    const s = setup();
    expect((await s.handler(request("POST", `Bearer ${credential}`, "{}", { "content-length": String(OCR_MAX_BODY_BYTES + 1) }))).status).toBe(413);
    expect(s.calls().inferenceCalls).toBe(0);
  });
  for (const image of ["https://private.invalid/image.jpg", "data:image/gif;base64,AAAA", "data:image/jpeg;base64,AAAAAAAAAAAAAAAA"]) {
    test("rejects unsupported or mismatched image without inference", async () => {
      const s = setup();
      expect((await s.handler(request("POST", `Bearer ${credential}`, JSON.stringify({ image })))).status).toBe(400);
      expect(s.calls().inferenceCalls).toBe(0);
    });
  }
  test("does not expose unexpected exception details", async () => {
    const s = setup(credential, new Error("sensitive diagnostic"));
    const r = await s.handler(request("GET", `Bearer ${credential}`));
    expect(r.status).toBe(502);
    expect(await r.text()).toBe('{"error":"ocr_unavailable"}');
  });
  test("402 is returned without a second catalog call", async () => {
    const s = setup(credential, safeGatewayError(new PaymentRequiredError("private upstream detail")));
    const r = await s.handler(request("GET", `Bearer ${credential}`));
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ error: "billing_unavailable" });
    expect(s.calls().catalogCalls).toBe(1);
  });
  test("429 retains Retry-After without retrying", async () => {
    const s = setup(credential, safeGatewayError(new RateLimitError("private upstream detail", { retryAfter: 12 })));
    const r = await s.handler(request("GET", `Bearer ${credential}`));
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("12");
    expect(s.calls().catalogCalls).toBe(1);
  });
  test("gateway credential failure is sanitized", () => {
    const e = safeGatewayError(new AuthenticationError("private upstream detail"));
    expect(e.status).toBe(503);
    expect(e.code).toBe("gateway_not_configured");
    expect(e.message).not.toContain("private upstream detail");
  });
  test("output schema strips unapproved fields and rejects incorrect amounts", () => {
    expect(ocrOutputSchema.parse({ title: "ملک", unsafe: "discard" })).not.toHaveProperty("unsafe");
    expect(ocrOutputSchema.safeParse({ price: "invalid" }).success).toBe(false);
    expect(ocrOutputSchema.safeParse({ property_type: "invalid" }).success).toBe(false);
  });
});