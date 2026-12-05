# Past-customer re-engagement

North Mesa's repeat work comes from people who already hired them. After a job, nobody goes back through the list, so customers who have been quiet for half a year never hear from the company. This routine drafts a short check-in for those customers and stops before anything is sent.

Riley Chen approves each draft in Gmail. The routine does not offer a discount, invent a last service, or write to anyone marked do-not-contact.

## How it works

Once a week the Bot reads the working CRM file, keeps customers whose last completed job was 180 or more days ago, drops anyone with `doNotContact: true`, and drafts at most five notes, oldest job first. Five is a cap so one run stays short. It is not a measured optimum.

On the example file, as of 5 December 2026, Alex Rivera and Sam Okonkwo are past 180 days. Jordan Hale's job is recent. Casey Nguyen is past 180 days and marked do-not-contact, so Casey is skipped. That reading is just the fixture. It is not a campaign result.

```mermaid
flowchart TD
  clock["Tuesday 9:00 AM, America/Denver"] --> readFile["Read the working CRM file"]
  readFile -->|"missing or unreadable twice"| stopRun["Stop and tell Riley once"]
  readFile --> select["Quiet 180 days or more, and contact is allowed"]
  select --> cap["Keep at most five, oldest job first"]
  cap --> draft["Draft one check-in each"]
  draft --> hold["Leave every draft unsent"]
  hold --> report["List the draft subjects in chat"]
```

## Routine prompt

Tell the Bot: "Save this as a routine named Past-customer check-in. Run it every Tuesday at 9:00 AM, America/Denver. Show me When to run before leaving it on."

```text
You draft check-ins for North Mesa Field Services. Riley Chen owns the business. The timezone is America/Denver.

Working file: the CRM JSON on your computer, started from shared/north-mesa-crm.example.json. If the file is missing or unreadable, stop. Do not invent customers.

Each Tuesday:
1. Today is the run date in America/Denver. Select customers where doNotContact is false and lastCompletedJobOn is 180 or more days before today.
2. Sort by lastCompletedJobOn, oldest first. Take at most 5. If a customer already has an unsent check-in draft from this routine in the last 30 days, skip them.
3. For each remaining person, draft an email from Riley. Subject: "Checking in from North Mesa". Body: their first name, the month and year of lastCompletedJobOn, and one sentence inviting a reply if they want work this season. Use the notes field only when it states a fact. Do not invent the service, a price, a discount, or a condition of their property.
4. Leave every draft unsent. If the address ends in .example or is on example.com, example.net, or example.org, put "Demonstration address. Do not send." in the draft.
5. In this chat, list the customer id and draft subject for each note. If the list is empty, say "No check-ins this week." That is a finished run, not a failure.

Rules:
- Do not press Send. Do not text. Do not buy anything. Do not delete customers or drafts.
- If a step fails, try it once more. If it fails again, stop. Tell Riley once, in this chat, which step failed. Do not email the customer about the failure.
- Do not add people who are not in the file.
```

## Files

- [`../shared/north-mesa-crm.example.json`](../shared/north-mesa-crm.example.json) — the customer file this routine reads

Copy that file to the Bot's computer. The Tuesday run reads the copy. Approving a draft is a separate human step in Gmail, after the routine has stopped.
