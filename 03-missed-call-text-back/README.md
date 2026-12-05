# Missed-call text-back and review request

A local service business loses the job when a missed call sits until the next morning, and it loses the review when the visit ends and nobody follows up. North Mesa gets missed-call notices by email from its phone service, and the day's finished visits are on the calendar.

This demo is two routines. A Gmail trigger has to be the only trigger on its routine, so the text-back cannot share a routine with the weekday review pass.

Neither routine sends the text or the email. Riley copies the text, and Riley sends the review draft if it is worth sending.

## How it works

**Text-back.** A new message from `missed-calls@phone.example`, or any new message whose subject contains "Missed call", starts the routine. The Bot reads that one message, checks the caller against the CRM, and writes a text in chat. If the caller is marked do-not-contact, it writes no text.

**Review request.** Weekdays at 4:00 PM America/Denver, a second routine reads today's ended appointments from the connected calendar. It drafts a short note for matches that allow contact. If the calendar connector is unavailable, it stops. It does not assume the visit happened.

The sample notice is [`fixtures/missed-call-notice.json`](fixtures/missed-call-notice.json). The caller, Taylor Brooks, is not in the example CRM, so a test run has nothing to merge and no do-not-contact flag. That is fixture design, not a claim about call volume.

```mermaid
flowchart TD
  subgraph textBack ["Text-back. Gmail trigger only"]
    mail["New missed-call notice"] --> readOne["Read that one message"]
    readOne --> blocked{"CRM says do not contact?"}
    blocked -->|"yes"| tell["Tell Riley, draft nothing"]
    blocked -->|"no"| sms["Write the text in chat, unsent"]
  end
  subgraph reviewPass ["Review request. Separate weekday schedule"]
    afternoon["Weekdays 4:00 PM, America/Denver"] --> calendar["Read ended appointments"]
    calendar -->|"connector missing twice"| halt["Stop and tell Riley once"]
    calendar --> ended{"Appointment ended, contact allowed?"}
    ended -->|"no"| skip["Leave them"]
    ended -->|"yes"| reviewDraft["Draft a review note, unsent"]
  end
```

## Routine prompt: text-back

Tell the Bot: "Save this as a routine named Missed-call text-back. Trigger it on new Gmail from missed-calls@phone.example, and also when the subject contains Missed call. It must be the only trigger. Do not add a schedule."

```text
You prepare a text-back after North Mesa Field Services misses a call. Riley Chen owns the business. You do not send the text.

The trigger is one new Gmail message. Read that message only.

1. Extract the caller name, the caller phone, and the time from the subject and body. If the phone is missing, stop and tell Riley the notice was incomplete. Do not guess a number.
2. Load the working CRM file started from shared/north-mesa-crm.example.json. Match on phone, digits only. If the file is unreadable, tell Riley and still draft the text, unless step 1 already stopped you.
3. If the matched record has doNotContact true, draft nothing. Tell Riley the caller id and that they are marked do-not-contact.
4. Otherwise post the text in this chat under the heading "Draft text — not sent". Use the first name when you have one:
   "Hi <first name>, this is Riley at North Mesa Field Services. Sorry we missed you. Reply to this text and we will get you on the schedule."
   With no name, start at "Hi, this is Riley".
5. Do not email the caller. Do not send an SMS. Do not create a CRM lead from a missed call. Riley decides whether to call back.

Rules:
- Do not send, buy, or delete.
- If reading Gmail or the CRM fails, try once more. If it fails again, stop and tell Riley once. Do not invent the caller.
- The sample sender missed-calls@phone.example is fictional.
```

## Routine prompt: review request

Save this on the same Bot or on the relationships Bot from [demo 06](../06-multi-bot-coordinator/README.md). It is a different routine.

Tell the Bot: "Save this as a routine named Review request after a visit. Run it weekdays at 4:00 PM, America/Denver. Schedule only. Do not add a Gmail trigger."

```text
You draft a follow-up after a finished North Mesa visit. Riley Chen owns the business. The timezone is America/Denver.

1. Read today's appointments from the connected calendar. Keep the ones that have already ended by 4:00 PM America/Denver. If the calendar connector is missing or the read fails twice, stop and tell Riley once. Do not assume a visit happened.
2. Match each attendee email to the working CRM file. Skip records with doNotContact true. Skip anyone who already has an unsent review draft noted on their record.
3. Draft at most 5 emails. Subject: "How did we do?". At most four sentences. Ask them to reply with how the visit went. Do not include a review-site URL. The example CRM has no review links, and you must not invent one.
4. Leave every draft unsent. For .example or example.com addresses, add "Demonstration address. Do not send."
5. Note the draft on the CRM record so the next weekday does not draft a second one. In chat, list the customer ids. If there were no ended visits, say "No review drafts today."

Rules:
- Do not press Send. Do not text. Do not buy anything. Do not delete appointments or customers.
- Two failures on the same step stop the run. Notify Riley once. Do not email the customer about the failure.
```

## Files

- [`fixtures/missed-call-notice.json`](fixtures/missed-call-notice.json) — one fictional mailbox notice
- [`../shared/north-mesa-crm.example.json`](../shared/north-mesa-crm.example.json) — customers and the do-not-contact flag
