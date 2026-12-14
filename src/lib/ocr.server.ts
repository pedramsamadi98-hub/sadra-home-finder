import type { OcrResult } from "@/lib/ocr.functions";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OcrProxyError, parseOcrDataUrl, parseRetryAfter } from "@/lib/ocr-contract";

type OcrRuntimeDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      ocr_runtime_state: {
        Row: {
          id: string;
          billing_paused: boolean;
          pause_reason: string | null;
          paused_at: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          billing_paused?: boolean;
          pause_reason?: string | null;
          paused_at?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          billing_paused?: boolean;
          pause_reason?: string | null;
          paused_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
  };
};
let billingPaused = false;

async function getRuntimeState() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient<OcrRuntimeDatabase>;

  const { data, error } = await db
    .from("ocr_runtime_state")
    .select("billing_paused")
    .eq("id", "global")
    .maybeSingle();

  if (error || !data) {
    billingPaused = true;
    throw new OcrProxyError(
      "proxy_unavailable",
      "وضعیت سرویس OCR از دیتابیس قابل دریافت نیست پردازش متوقف شد",
      503,
    );
  }

  billingPaused = data.billing_paused === true;
  return billingPaused;
}

export async function isOcrBillingPaused(): Promise<boolean> {
  return getRuntimeState();
}

async function persistBillingPause(): Promise<void> {
  billingPaused = true;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient<OcrRuntimeDatabase>;

  const { data, error } = await db
    .from("ocr_runtime_state")
    .update({
      billing_paused: true,
      pause_reason: "billing_unavailable",
      paused_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", "global")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("[OCR] Failed to persist billing pause:", error?.message);
    throw new OcrProxyError(
      "proxy_unavailable",
      "ثبت توقف سرویس OCR در دیتابیس ناموفق بود پردازش متوقف شد",
      503,
    );
  }
}

export async function resetOcrBillingPause(): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient<OcrRuntimeDatabase>;

  const { data, error } = await db
    .from("ocr_runtime_state")
    .update({
      billing_paused: false,
      pause_reason: null,
      paused_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", "global")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error(`Could not resume OCR: ${error?.message ?? "Runtime state row not found"}`);
  }

  billingPaused = false;
}

export async function extractFromImageDataUrl(image: string): Promise<OcrResult> {
  if (await isOcrBillingPaused()) {
    throw new OcrProxyError(
      "billing_unavailable",
      "پردازش OCR به دلیل اعتبار ناکافی متوقف شده است",
      402,
    );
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
    await persistBillingPause();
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
    throw new OcrProxyError("proxy_unavailable", "واسط OCR پاسخ موفق نداد", response.status);
  }

  let payload: unknown;
  try {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing response body");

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

    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new OcrProxyError("invalid_model_output", "پاسخ واسط OCR معتبر نیست", 502);
  }

  if (!payload || typeof payload !== "object" || !("result" in payload)) {
    throw new OcrProxyError("invalid_model_output", "ساختار پاسخ واسط OCR معتبر نیست", 502);
  }

  return (payload as { result: OcrResult }).result;
}
