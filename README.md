# Grok Bot automations

Public demos of small-business routines for [Grok Bot](https://docs.grok.com/grok-bot/skills-routines-and-automations), the xAI agent that runs on its own computer. A routine is a saved prompt plus a trigger: a schedule, or an event from a connector, a webhook, or a watched app. The Bot can use connected apps and a browser. Work that sends, buys, or deletes waits for a person.

This repository is a portfolio for John Mierzwa's application to [Grok for Builders](https://grok.com/builders). It is not an official xAI project.

Grok Bot routines only. There is no Grok API client here, and this is not a Grok Build project.

The company, people, inboxes, and phone numbers are fictional. Addresses use reserved example domains. Nothing in this repo is a client deliverable, and it states no measured results.

## Demos

| | Demo | Business problem | Trigger | Held for a person |
| --- | --- | --- | --- | --- |
| 01 | [Website inquiry to CRM](01-website-inquiry-to-crm/README.md) | A form post should become one lead, and the owner should hear about it | Webhook | The reply to the person who wrote in |
| 02 | [Past-customer re-engagement](02-past-customer-reengagement/README.md) | Customers who have gone quiet never get a check-in | Tuesdays, 9:00 AM | Every check-in draft |
| 03 | [Missed-call text-back](03-missed-call-text-back/README.md) | Missed calls and finished visits get no follow-up | Gmail, plus a separate weekday schedule | The text and the review request |
| 04 | [Cheap-first inbox triage](04-inbox-triage/README.md) | Reading every message spends the quota on mail that needs nothing | Weekday search | No customer mail is sent |
| 05 | [Bills and subscriptions](05-bills-and-subscriptions-watchdog/README.md) | Renewals and price changes hide in billing mail | Mondays, 8:00 AM | Cancellation drafts only. Nothing is paid or cancelled |
| 06 | [Multi-bot coordinator](06-multi-bot-coordinator/README.md) | Several bots repeat work and talk past each other | Tuesday check-in | Customer messages stay in the specialist routines |

Each folder has the business problem, how the routine runs, a flow diagram, the prompt to save in Grok Bot, and any supporting file. The fictional company throughout is North Mesa Field Services in Albuquerque. The customer file is [`shared/north-mesa-crm.example.json`](shared/north-mesa-crm.example.json).

## How Grok Bot routines work

A routine belongs to one Bot. You describe it in chat. The Bot saves an instruction and a trigger, and the run happens in the cloud while the laptop is closed. On desktop, open the Bot's name, then Details, and read **Instruction** and **When to run** before you trust a new routine. Use **Test** with fictional input when the routine offers it. A test does real work on connected apps.

Two ways a run starts:

- **Schedule.** Say it in plain language ("Tuesdays at 9:00 AM"). The clock uses the time zone under Settings → Bot → Timezone. For these demos, set that zone to `America/Denver` so the times match Albuquerque. A new schedule waits for the next time. It does not run at the moment you create it. Scheduled runs must be at least five minutes apart.
- **Event.** A webhook POST, new Gmail, or another connected event starts the run. You narrow it in the same conversation ("only mail whose subject contains Missed call"). A Gmail trigger has to be that routine's only trigger, which is why the missed-call demo uses two routines. A webhook routine shows its URL and bearer key in the routine; the key stays in the Bot and in the Worker secret store, not in this repo.

Connectors (Gmail, a calendar, a CRM) are installed from **Connect apps**. The prompt names the one it needs. If that connector is missing, the routine stops and says so.

Outgoing email that a routine creates waits as a draft until a person presses Send. Purchases, deletes, and other consequential actions stop on an approval card. A card raised by a routine expires after 30 minutes if nobody answers, and the action does not happen.

Product reference: [Skills and routines](https://docs.grok.com/grok-bot/skills-routines-and-automations), [Routine triggers](https://docs.grok.com/grok-bot/routine-triggers), [Approvals, security, and privacy](https://docs.grok.com/grok-bot/approvals-security-and-privacy).

## Design principles

These four rules are repeated inside every routine prompt so a copied prompt still carries them.

1. **A person approves every outgoing message, purchase, or delete.** The Bot drafts, files, and reports. It does not press Send, pay, cancel, or delete. Routine email stays a draft. Texts are written in chat for the owner to copy.
2. **No secrets in the repo.** Webhook keys, form secrets, and account ids are environment placeholders (`FORM_SHARED_SECRET`, `GROK_BOT_WEBHOOK_TOKEN`). Example files use reserved domains and `555` numbers.
3. **Spend tokens and quota on purpose.** Search headers and ids before opening a message. Cap each run. Batch Gmail reads. Prefer a scheduled search over a trigger that fires on every new mail when most of that mail needs nothing.
4. **Stop after two failures, and notify once.** Retry a failed step once. If it fails again, stop the run. Tell the owner one time, in the Bot chat, which step failed. Do not keep going, do not retry in a loop, and do not tell the customer about the failure.

Bots on one account share one computer. Demo 06 uses that shared disk as a project registry. The file coordinates work. It is not a security boundary between bots.

## Check the diagrams and the code

Node.js 22 or newer.

```bash
npm install
npm install --prefix 01-website-inquiry-to-crm/webhook
npm install --prefix 05-bills-and-subscriptions-watchdog
npm test
npm run typecheck
```

`npm test` parses every Mermaid diagram, runs the webhook tests, and runs the billing-pacing tests. The pacing module does not call Gmail. The webhook tests use a fake `fetch`.

## About

John Mierzwa is in Albuquerque, New Mexico. He builds websites, custom web apps, and CRM automation for small businesses with [Sunny Skies Consulting](https://sunnyskiesconsulting.com), and he previously founded Ingenuity Software Labs.

- LinkedIn: [linkedin.com/in/johnmierzwa](https://www.linkedin.com/in/johnmierzwa)
- GitHub: [github.com/JohnMierzwa](https://github.com/JohnMierzwa)

## License

[MIT](LICENSE) © 2026 John Mierzwa
