import assert from "node:assert/strict";
import { test } from "node:test";
import { handleInquiry, idempotencyKeyFor, type Env, type InquiryPayload } from "../src/inquiry.ts";

const env: Env = {
  FORM_SHARED_SECRET: "test-form-secret",
  GROK_BOT_WEBHOOK_URL: "https://example.com/grok-bot-routine-webhook",
  GROK_BOT_WEBHOOK_TOKEN: "test-webhook-token",
};

const lead = {
  name: "Alex Rivera",
  email: "Alex.Rivera@example.com",
  phone: "(505) 555-0114",
  business: "Rivera Studio",
  message: "We would like a quote for spring cleanup.",
  source: "https://northmesa.example/contact",
  website: "",
};

function post(body: unknown, token = env.FORM_SHARED_SECRET): Request {
  return new Request("https://inquiry.example/inquiry", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("rejects a missing or wrong token", async () => {
  const missing = await handleInquiry(post(lead, ""), env, {
    fetch: async () => {
      throw new Error("should not forward");
    },
  });
  assert.equal(missing.status, 401);

  const wrong = await handleInquiry(post(lead, "not-the-secret"), env, {
    fetch: async () => {
      throw new Error("should not forward");
    },
  });
  assert.equal(wrong.status, 401);
});

test("forwards a normalized lead and does not leak secrets", async () => {
  let forwarded: InquiryPayload | null = null;
  let sawToken = false;
  const logs: string[] = [];
  const original = console.log;
  console.log = (line?: unknown) => {
    logs.push(String(line));
  };
  try {
    const response = await handleInquiry(post(lead), env, {
      now: () => new Date("2026-12-05T16:00:00.000Z"),
      fetch: async (_url, init) => {
        const headers = new Headers(init?.headers);
        sawToken = headers.get("authorization") === "Bearer test-webhook-token";
        forwarded = JSON.parse(String(init?.body)) as InquiryPayload;
        return new Response("{}", { status: 200 });
      },
    });
    assert.equal(response.status, 202);
    assert.equal(sawToken, true);
    assert.ok(forwarded);
    const payload = forwarded as InquiryPayload;
    assert.equal(payload.kind, "website_inquiry");
    assert.equal(payload.lead.email, "alex.rivera@example.com");
    assert.equal(payload.lead.phone, "+15055550114");
    assert.equal(payload.receivedAt, "2026-12-05T16:00:00.000Z");
    const body = (await response.json()) as { idempotencyKey: string };
    assert.equal(body.idempotencyKey, payload.idempotencyKey);
    assert.equal(logs.some((line) => line.includes("test-webhook-token")), false);
    assert.equal(logs.some((line) => line.includes("test-form-secret")), false);
    assert.equal(logs.some((line) => line.includes("spring cleanup")), false);
  } finally {
    console.log = original;
  }
});

test("same email and message produce the same idempotency key", async () => {
  const first = await idempotencyKeyFor("alex.rivera@example.com", "Hello");
  const second = await idempotencyKeyFor("alex.rivera@example.com", "Hello");
  const third = await idempotencyKeyFor("alex.rivera@example.com", "Different");
  assert.equal(first, second);
  assert.notEqual(first, third);
});

test("rejects a honeypot, a bad email, and an unknown field", async () => {
  const honeypot = await handleInquiry(post({ ...lead, website: "https://spam.example" }), env);
  assert.equal(honeypot.status, 400);
  assert.equal(((await honeypot.json()) as { error: string }).error, "rejected");

  const email = await handleInquiry(post({ ...lead, email: "not-an-email" }), env);
  assert.equal(((await email.json()) as { error: string }).error, "invalid_email");

  const extra = await handleInquiry(post({ ...lead, extra: "not-a-field" }), env);
  assert.equal(((await extra.json()) as { error: string }).error, "unexpected_field");
});

test("retries a 503 once and does not retry a 400", async () => {
  let calls = 0;
  const unavailable = await handleInquiry(post(lead), env, {
    fetch: async () => {
      calls += 1;
      return new Response("nope", { status: 503 });
    },
  });
  assert.equal(unavailable.status, 502);
  assert.equal(calls, 2);

  calls = 0;
  const rejected = await handleInquiry(post(lead), env, {
    fetch: async () => {
      calls += 1;
      return new Response("nope", { status: 400 });
    },
  });
  assert.equal(rejected.status, 502);
  assert.equal(calls, 1);
  assert.equal(((await rejected.json()) as { error: string }).error, "webhook_rejected");
});

test("fails closed when the webhook URL is not https", async () => {
  const response = await handleInquiry(post(lead), {
    ...env,
    GROK_BOT_WEBHOOK_URL: "http://example.com/hook",
  });
  assert.equal(response.status, 500);
});

test("health check does not require the form secret", async () => {
  const response = await handleInquiry(new Request("https://inquiry.example/health"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});
