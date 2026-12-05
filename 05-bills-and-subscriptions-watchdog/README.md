# Bills and subscriptions watchdog

Renewals and price changes show up as ordinary mail, and then they charge. Riley wants a Monday list of what is about to renew and which vendor changed a price, plus a cancellation draft only for vendors already marked for cancellation.

The routine does not pay, does not click cancel, and does not send the draft.

Gmail reads are paced so one run cannot walk the whole mailbox. The pace is code in [`src/pacing.ts`](src/pacing.ts), with tests. The module does not call Gmail. When the routine runs on Grok Bot, the connector opens each batch and this policy decides how many, how far apart, and when to stop.

## How it works

Monday at 8:00 AM America/Denver:

1. Load the reviewed-id file. The shape is [`reviewed-message-ids.example.json`](reviewed-message-ids.example.json). Ids in that file are not opened again.
2. Search headers for invoice, receipt, renewal, subscription, and billing. Take ids that are not in the reviewed file, newest first.
3. Open at most **60** new messages, in batches of **10**, with about **20 seconds** between batches.
4. A quota error retries that batch **once**. If the retry fails, the run stops. The failed ids stay unreviewed so a later Monday can try them. Other errors count toward the same two-failure stop. The owner is told once.
5. A flag is a renewal dated within 45 days, or a price that is higher than a price already written in [`vendor-notes.example.json`](vendor-notes.example.json) for that vendor. If no prior price is on file, the note says the price is not comparable. The routine does not call that a hike.
6. A cancellation draft is created only when that vendor's note says `cancelIfRenewing: true`. In the example, Cinder Mail qualifies and BrightLedger does not. Drafts stay unsent.

```mermaid
flowchart TD
  monday["Monday 8:00 AM, America/Denver"] --> state["Load reviewed message ids"]
  state --> headers["Search billing headers"]
  headers --> cap["At most 60 ids not yet reviewed"]
  cap --> batch["Open 10"]
  batch -->|"quota error"| retry["Retry that batch once"]
  retry -->|"fails again"| notify["Stop and tell Riley once"]
  batch --> gap["Wait about 20 seconds"]
  gap --> more{"Another batch under the cap?"}
  more -->|"yes"| batch
  more -->|"no"| flags["Flag renewals and comparable price changes"]
  flags --> draft["Draft a cancellation only if the vendor note says so"]
  draft --> save["Add opened ids to the reviewed file"]
```

## Routine prompt

Tell the Bot: "Save this as a routine named Bills watchdog. Run it every Monday at 8:00 AM, America/Denver. Schedule only."

```text
You watch billing mail for Riley Chen at North Mesa Field Services. You flag renewals and price changes. You do not pay, cancel, or send.

Working files on your computer, started from the examples in 05-bills-and-subscriptions-watchdog:
- reviewed-message-ids.json
- vendor-notes.json

Pacing, from src/pacing.ts in that folder:
- Open at most 60 new messages per run.
- Open them in batches of 10.
- Wait about 20 seconds between batches.
- On a quota error, retry that batch once. If the retry fails, stop.
- Any other failed step: retry once, and stop after the second failure.
- When you stop, tell Riley once in this chat. Name the step. Do not keep opening mail.

Each Monday at 8:00 AM America/Denver:
1. Load the reviewed ids. If the file is missing, start from an empty list and say that you did. If it is unreadable twice, stop.
2. Search Gmail for newer billing mail: subject or sender that looks like an invoice, receipt, renewal, subscription, or billing notice. Headers and ids first. Skip ids already reviewed.
3. Open bodies only through the pacing above. Mark an id reviewed only after its batch opens.
4. For each opened message, record the vendor, the date, and any amount and renewal date that are actually printed. If an amount is not in the message, write "amount not in the message".
5. Flag "renewal" when a renewal date falls within 45 days of the run. Flag "price higher than notes" only when vendor-notes.json has a prior amount for that vendor and the new amount is greater. Otherwise write "price not comparable". Do not infer a hike from tone or from a single number.
6. Draft a cancellation email only when that vendor has cancelIfRenewing true. Leave it unsent. Subject: "Cancellation request". Do not click a cancel link. Do not enter a card. For .example addresses, add "Demonstration address. Do not send."
7. In chat, list vendor, message id, and flag. No flag and no draft is a finished run. Say "No billing flags."

Rules:
- Do not send, pay, cancel, or delete mail.
- Do not open more than the cap, even if the search returned more.
- The example vendors Cinder Mail and BrightLedger are fictional.
```

## Pacing code

[`src/pacing.ts`](src/pacing.ts) is the policy above as a function, `reviewNewMessages`. Tests in [`test/pacing.test.ts`](test/pacing.test.ts) use a fake opener. They check the batch size, the gap, the cap, the reviewed-id file, one quota retry, and a single notification when the run stops.

```bash
cd 05-bills-and-subscriptions-watchdog
npm install
npm test
npm run typecheck
```

## Files

- [`src/pacing.ts`](src/pacing.ts) — batching, cap, retry, notify-once
- [`test/pacing.test.ts`](test/pacing.test.ts)
- [`reviewed-message-ids.example.json`](reviewed-message-ids.example.json)
- [`vendor-notes.example.json`](vendor-notes.example.json)
