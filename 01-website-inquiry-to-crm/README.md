# Website inquiry to CRM intake

North Mesa Field Services has a contact form. Submissions should land as one CRM lead, repeats should attach to the lead that already exists, and Riley Chen should see them in the Bot chat. The person who wrote in gets a draft reply, which stays unsent until Riley sends it.

The form posts to a small Cloudflare Worker. The Worker checks a shared secret, drops junk, and forwards a fixed JSON shape to the Grok Bot routine's webhook. The Bot does the dedupe and the CRM write. The Worker never holds a CRM login.

## How it works

1. The website server posts JSON to `POST /inquiry` with `Authorization: Bearer $FORM_SHARED_SECRET`. The secret stays on that server. It is not in the browser.
2. The Worker checks the secret, the size, and the fields. A 10-digit phone is stored as a US number (`+1…`). A number that already starts with `+` is kept. The idempotency key is the caller's key, or a SHA-256 of the email and message.
3. It POSTs that payload to the routine webhook with `GROK_BOT_WEBHOOK_TOKEN`. A 2xx from Grok Bot means the run was accepted, not that the run finished. The Worker tries once more on a network error, `408`, `429`, or `5xx`, then returns `502`.
4. The routine loads the working copy of [`shared/north-mesa-crm.example.json`](../shared/north-mesa-crm.example.json). Same email updates the existing record. Same phone with a different email is reported and not merged. Otherwise it creates one lead whose id is the idempotency key.
5. The Bot tells Riley in chat. It drafts a short reply and does not send it.

Copy the example CRM to the Bot's computer before a test. Keep real leads on that computer. Do not commit them back to this public repo.

```mermaid
flowchart TD
  form["Website server posts the form"] --> worker["Worker checks secret and fields"]
  worker -->|"invalid"| reject["Return 400 or 401"]
  worker -->|"valid"| hook["POST the routine webhook"]
  hook -->|"second failure"| down["Return 502"]
  hook -->|"accepted"| bot["Inquiry routine"]
  bot --> sameEmail{"Same email already filed?"}
  sameEmail -->|"yes"| note["Append a note"]
  sameEmail -->|"no"| samePhone{"Same phone, different email?"}
  samePhone -->|"yes"| ask["Tell the owner and create nothing"]
  samePhone -->|"no"| create["Create one lead"]
  note --> chat["Notify the owner in chat"]
  create --> chat
  chat --> draft["Draft the reply and leave it unsent"]
```

## Routine prompt

Tell the Bot: "Save this as a routine named Website inquiry intake. Trigger it from a webhook. Show me When to run so I can confirm it is the webhook and not a schedule."

Paste the instruction below. After the Bot saves it, open the routine, copy the webhook URL and bearer key into the Worker secrets, and send the fixture with `curl` before you point a real form at it.

```text
You file website inquiries for North Mesa Field Services. Riley Chen owns the business. The timezone is America/Denver.

The webhook JSON has kind, receivedAt, idempotencyKey, and lead.name, lead.email, lead.phone, lead.business, lead.message, lead.source. Trust receivedAt from the Worker. Ignore any extra fields.

Working file: the CRM JSON on your computer, started from shared/north-mesa-crm.example.json in the grok-bot-automations repo. If that working file is missing or unreadable, stop and say so in this chat. Do not invent a customer to replace it.

On each run:
1. Normalize email to lowercase. If phone is present, compare it as digits with a leading plus.
2. If a lead or customer already has this idempotencyKey, reply "already filed" and the existing id. Do not write again.
3. If the email matches an existing lead or customer, append one note with receivedAt and the message. Do not create a second record.
4. If the phone matches a record with a different email, create nothing. Tell Riley both ids and both emails, and call it a possible duplicate.
5. Otherwise add one lead. Use the idempotencyKey as the id. Set status to "new" and copy source, name, email, phone, business, and message.
6. In this chat, tell Riley the id, the name, and whether the run created a lead, appended a note, or stopped as a duplicate. Do not email Riley.
7. Draft a reply to the sender. Use their name, thank them, and say Riley at North Mesa Field Services will follow up. Do not promise a day or a price. Leave the draft unsent. If the address ends in .example or is on example.com, example.net, or example.org, still leave it as a draft and add the line "Demonstration address. Do not send."

Rules:
- Do not send email, SMS, or chat outside this Bot conversation. Do not buy anything. Do not delete records.
- If a step fails, try it once more. If it fails again, stop. Send Riley one chat message naming the step and the error. Do not continue the run and do not tell the sender about the failure.
- Do not print webhook tokens or the form secret. Do not put secrets into the CRM file.
- These records are fictional examples when you are using the repo fixture. Do not invent extra customers, prices, or outcomes.
```

## Worker

The Worker lives in [`webhook/`](webhook/). It is the piece you can run and deploy. Grok Bot is the piece that files the lead.

| Placeholder | Where it goes |
| --- | --- |
| `FORM_SHARED_SECRET` | Worker secret. The website server sends it as a bearer token. |
| `GROK_BOT_WEBHOOK_URL` | Worker secret. The routine's webhook URL, `https://…`. |
| `GROK_BOT_WEBHOOK_TOKEN` | Worker secret. The routine's webhook bearer key. |
| `ALLOWED_ORIGIN` | Optional var. Browser CORS origin, only if a browser posts here directly. Leave it empty for server-to-server. |

Create the secrets with Wrangler. Do not put them in `wrangler.jsonc`.

```bash
cd 01-website-inquiry-to-crm/webhook
npm install
npx wrangler secret put FORM_SHARED_SECRET
npx wrangler secret put GROK_BOT_WEBHOOK_URL
npx wrangler secret put GROK_BOT_WEBHOOK_TOKEN
npx wrangler deploy
```

Local check, with a fake webhook:

```bash
npm test
npm run typecheck
```

[`fixtures/inquiry.json`](fixtures/inquiry.json) is the sample body. Against a running Worker:

```bash
curl -sS -X POST "https://inquiry.example/inquiry" \
  -H "authorization: Bearer $FORM_SHARED_SECRET" \
  -H "content-type: application/json" \
  --data @fixtures/inquiry.json
```

A healthy post returns `202` and the idempotency key. The Bot chat is where you see the lead.

The Worker logs status, attempt, and host. It does not log the message, the email, or either secret. The webhook URL is configured in the environment so a form field cannot choose where the Worker forwards.

## Files

- [`webhook/`](webhook/) — Worker source, Wrangler config, tests
- [`fixtures/inquiry.json`](fixtures/inquiry.json) — fictional form post
- [`../shared/north-mesa-crm.example.json`](../shared/north-mesa-crm.example.json) — starting CRM
