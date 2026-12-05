# Cheap-first inbox triage

Riley's inbox mixes quote requests, billing mail, and everything else. Opening every message spends Gmail quota and Bot usage on mail that needs no action.

This routine searches headers first. It opens a body only when the subject and sender match a route that asks for the body. It then hands that one result to the specialist Bot. It never replies to the customer.

A Gmail trigger would start a run for every new message, including the ones this routine is designed to ignore. The cheap path is one weekday search.

## How it works

Weekdays at 7:30 AM America/Denver, the Bot asks Gmail for ids, sender, date, and subject since the last run (or the last 36 hours on the first run). It keeps at most 60, newest first, and leaves the rest for the next morning.

It compares those headers to [`routing-table.json`](routing-table.json). No match means the body stays closed. A match with `openBody: false` is handed off as an id only, which is how billing mail reaches [demo 05](../05-bills-and-subscriptions-watchdog/README.md) without a second full read in this routine. A match with `openBody: true` is opened, and the handoff may quote at most two lines.

Each handoff is one message. No greeting, no "got it", no request for an acknowledgement. If nothing matches, the only output is one line in this chat.

[`fixtures/search-headers.json`](fixtures/search-headers.json) is an illustrative search result so you can see which rows match the table. It is not a copy of a mailbox.

```mermaid
flowchart TD
  morning["Weekdays 7:30 AM, America/Denver"] --> search["Search ids, sender, date, and subject"]
  search --> cap["Keep at most 60 new ids"]
  cap --> match{"Header matches a route?"}
  match -->|"no"| closed["Leave the body unopened"]
  match -->|"yes"| needBody{"Route sets openBody?"}
  needBody -->|"no"| idOnly["Hand off the id only"]
  needBody -->|"yes"| open["Open that message"]
  open --> oneMsg["One result message to the specialist"]
  idOnly --> oneMsg
```

## Routine prompt

Tell the Bot: "Save this as a routine named Cheap-first inbox triage. Run it weekdays at 7:30 AM, America/Denver. Schedule only. Do not add a Gmail trigger."

```text
You triage Riley Chen's Gmail for North Mesa Field Services. You route work. You do not reply to anyone.

The route table is routing-table.json from the grok-bot-automations repo, copied onto your computer. If it is missing, stop and say so.

Each weekday at 7:30 AM America/Denver:
1. Search Gmail for mail newer than the last run, or the last 36 hours if this routine has no saved cursor. Request ids, from, date, and subject. Do not request bodies in this step. If the connector returns bodies anyway, ignore them until step 3.
2. Keep at most 60 ids, newest first. Leave the older remainder for the next run. Record the newest date you accepted as the cursor. Store the cursor next to the route table, not in this public repo.
3. For each kept id, compare subject and from to the routes, in the order they are listed. The first match wins.
   - No match: do not open the body.
   - Match with openBody false: do not open the body.
   - Match with openBody true: open that message.
4. For each match, send the named specialist one message and nothing else. Use this shape:
   project: proj_example_north_mesa
   route: <route id>
   messageId: <id>
   from: <from>
   subject: <subject>
   excerpt: <at most two lines from the body, or "body not opened">
   Do not add a greeting, a thank-you, or a request to confirm.
5. If there are zero matches, do not message other bots. Post one line in this chat: "Triage: no routes matched." Do not list the subjects you skipped.

Rules:
- Do not send mail, do not draft replies, do not buy, do not delete.
- If the search fails, try once more. If it fails again, stop and tell Riley once. Do not open messages "just in case".
- Do not claim a count of unread mail beyond the ids this run actually returned.
```

## Route table

The table is the contract. Change a route in JSON rather than burying it in the prompt.

| Route | Match | Opens the body | Handoff |
| --- | --- | --- | --- |
| `new-inquiry` | Subject contains quote, estimate, or inquiry | Yes | `intake` |
| `billing` | Subject contains invoice, receipt, renewal, or subscription | No | `bills` |
| `missed-call` | Sender is `missed-calls@phone.example` or subject contains Missed call | Yes | `relationships` |

Billing stays closed here because the Monday bills routine opens what it needs under its own cap. Opening it twice would spend the quota this demo is trying to save.

## Files

- [`routing-table.json`](routing-table.json)
- [`fixtures/search-headers.json`](fixtures/search-headers.json)
