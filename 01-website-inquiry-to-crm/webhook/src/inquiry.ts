/** Contact-form receiver. Secrets come from the Worker environment, never from the repo. */

export const MAX_BODY_BYTES = 16 * 1024;

export interface Env {
  FORM_SHARED_SECRET: string;
  GROK_BOT_WEBHOOK_URL: string;
  GROK_BOT_WEBHOOK_TOKEN: string;
  ALLOWED_ORIGIN?: string;
}

export interface NormalizedLead {
  name: string;
  email: string;
  phone: string | null;
  business: string | null;
  message: string;
  source: string;
}

export interface InquiryPayload {
  kind: "website_inquiry";
  receivedAt: string;
  idempotencyKey: string;
  lead: NormalizedLead;
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const FIELD_NAMES = new Set([
  "name",
  "email",
  "phone",
  "business",
  "message",
  "source",
  "idempotencyKey",
  "website",
]);

function equalDigests(left: ArrayBuffer, right: ArrayBuffer): boolean {
  const subtle = crypto.subtle as {
    timingSafeEqual?: (a: ArrayBuffer, b: ArrayBuffer) => boolean;
  };
  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(left, right);
  }
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export async function secretsMatch(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return equalDigests(providedHash, expectedHash);
}

export async function idempotencyKeyFor(email: string, message: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${email}\n${message}`),
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(status: number, body: Record<string, unknown>, extra?: Headers): Response {
  const headers = extra ?? new Headers();
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

function corsHeaders(env: Env, request: Request): Headers {
  const headers = new Headers();
  const allowed = env.ALLOWED_ORIGIN ?? "";
  const origin = request.headers.get("origin");
  if (allowed.length > 0 && origin === allowed) {
    headers.set("access-control-allow-origin", allowed);
    headers.set("vary", "origin");
    headers.set("access-control-allow-headers", "authorization, content-type");
    headers.set("access-control-allow-methods", "POST, OPTIONS");
  }
  return headers;
}

function log(level: "info" | "error", fields: Record<string, unknown>): void {
  const line = JSON.stringify({ message: "inquiry_webhook", ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function hostOf(value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return "invalid-url";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textField(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0 || trimmed.length > max) return null;
  if (/[\r\n]/.test(value)) return null;
  return trimmed;
}

/** 10-digit numbers are treated as US, which matches this Albuquerque demo. A leading + is kept as dialed. */
function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  const hasPlus = value.trim().startsWith("+");
  const numeric = !hasPlus && digits.length === 10 ? `1${digits}` : digits;
  if (numeric.length < 10 || numeric.length > 15) return null;
  return `+${numeric}`;
}

async function readBody(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) {
    throw new Error("payload_too_large");
  }
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) throw new Error("payload_too_large");
  try {
    return JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    throw new Error("invalid_json");
  }
}

async function normalize(body: unknown, now: Date): Promise<InquiryPayload> {
  const record = asRecord(body);
  if (!record) throw new Error("invalid_body");
  for (const key of Object.keys(record)) {
    if (!FIELD_NAMES.has(key)) throw new Error("unexpected_field");
  }
  if (typeof record.website === "string" && record.website.trim() !== "") {
    throw new Error("rejected");
  }
  const name = textField(record.name, 120);
  const emailRaw = textField(record.email, 254);
  const message = textField(record.message, 4000);
  if (!name || !emailRaw || !message) throw new Error("invalid_field");
  const email = emailRaw.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid_email");
  let phone: string | null = null;
  if (record.phone !== undefined && record.phone !== null && record.phone !== "") {
    const phoneText = textField(record.phone, 40);
    if (!phoneText) throw new Error("invalid_phone");
    phone = normalizePhone(phoneText);
    if (!phone) throw new Error("invalid_phone");
  }
  let business: string | null = null;
  if (record.business !== undefined && record.business !== null && record.business !== "") {
    business = textField(record.business, 160);
    if (!business) throw new Error("invalid_field");
  }
  const source = record.source === undefined ? "website" : textField(record.source, 200);
  if (!source) throw new Error("invalid_field");
  let idempotencyKey: string;
  if (typeof record.idempotencyKey === "string" && record.idempotencyKey.length > 0) {
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(record.idempotencyKey)) throw new Error("invalid_idempotency_key");
    idempotencyKey = record.idempotencyKey;
  } else {
    idempotencyKey = await idempotencyKeyFor(email, message);
  }
  return {
    kind: "website_inquiry",
    receivedAt: now.toISOString(),
    idempotencyKey,
    lead: { name, email, phone, business, message, source },
  };
}

function retryable(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

async function forward(
  env: Env,
  payload: InquiryPayload,
  fetchImpl: FetchLike,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let lastStatus = 0;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetchImpl(env.GROK_BOT_WEBHOOK_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.GROK_BOT_WEBHOOK_TOKEN}`,
          "content-type": "application/json",
          "user-agent": "northmesa-inquiry-webhook/1.0",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      lastStatus = response.status;
      log("info", {
        outcome: response.ok ? "webhook_accepted" : "webhook_status",
        attempt,
        status: response.status,
        host: hostOf(env.GROK_BOT_WEBHOOK_URL),
      });
      if (response.ok) return { ok: true };
      if (!retryable(response.status)) return { ok: false, error: "webhook_rejected" };
    } catch (error) {
      log("error", {
        outcome: "webhook_error",
        attempt,
        host: hostOf(env.GROK_BOT_WEBHOOK_URL),
        error: error instanceof Error ? error.name : "Error",
      });
      lastStatus = 0;
    }
  }
  log("error", { outcome: "webhook_failed", attempts: 2, status: lastStatus });
  return { ok: false, error: "webhook_unavailable" };
}

export async function handleInquiry(
  request: Request,
  env: Env,
  deps?: { fetch?: FetchLike; now?: () => Date },
): Promise<Response> {
  const fetchImpl = deps?.fetch ?? fetch;
  const now = deps?.now ?? (() => new Date());
  const headers = corsHeaders(env, request);
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    if ((env.ALLOWED_ORIGIN ?? "").length === 0 || !headers.has("access-control-allow-origin")) {
      return new Response(null, { status: 404 });
    }
    return new Response(null, { status: 204, headers });
  }

  if (request.method === "GET" && url.pathname === "/health") {
    return json(200, { ok: true }, headers);
  }

  if (request.method !== "POST" || url.pathname !== "/inquiry") {
    return json(404, { ok: false, error: "not_found" }, headers);
  }

  if (!env.FORM_SHARED_SECRET || !isHttps(env.GROK_BOT_WEBHOOK_URL) || !env.GROK_BOT_WEBHOOK_TOKEN) {
    log("error", { outcome: "misconfigured" });
    return json(500, { ok: false, error: "server_misconfigured" }, headers);
  }

  const provided = bearer(request);
  if (provided === null || !(await secretsMatch(provided, env.FORM_SHARED_SECRET))) {
    return json(401, { ok: false, error: "unauthorized" }, headers);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json(415, { ok: false, error: "unsupported_media_type" }, headers);
  }

  let payload: InquiryPayload;
  try {
    payload = await normalize(await readBody(request), now());
  } catch (error) {
    const code = error instanceof Error ? error.message : "invalid_body";
    const status = code === "payload_too_large" ? 413 : 400;
    return json(status, { ok: false, error: code }, headers);
  }

  const result = await forward(env, payload, fetchImpl);
  if (!result.ok) return json(502, { ok: false, error: result.error }, headers);
  return json(202, { ok: true, idempotencyKey: payload.idempotencyKey }, headers);
}
