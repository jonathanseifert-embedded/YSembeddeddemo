# EMBED implementation guide
Original title: "Platform Partner <> Yardstik Solution Overview — Embedded Intake + Embedded Reports"
(Transcribed from sources/originals/embed.pdf. The PDF is the original; keep this file in step with it.)

## Overview
[The guide's overview is a placeholder: "update w/relevant partner info and solution goals".]

## Platform Onboarding to Yardstik

### Creating an Account
Yardstik team will assist in creating a parent account for Platform Partner.

Required Information:
- Legal Business Info
- Account Owner Contact Info
- Desired Screenings / Packages
  - Permissible Purpose is set at the package level

### Creating API Keys
Once the account is created, Platform Partner can create an API key for staging and production. These keys will be used to create subaccounts via API.

### Configure Webhooks
Platform Partner will also generate a webhook signature key. Yardstik will send webhook events for all subaccounts to Platform Partner's one single webhook URL, verified by Platform Partner's webhook signature key.

After validation, Platform Partner will parse the payload to figure out which client it belongs to using the account_id field.

### Get Package IDs
Before creating a subaccount, Platform Partner retrieves its available platform-level packages by calling the List all packages endpoint, authenticated with the **parent-level** API key.

**Important:** use the `id` field — not `package_id`.

## Client Onboarding to Yardstik

### Creating a Subaccount
When a client opts in to using Yardstik within the Platform Partner platform, Platform Partner will present the Yardstik disclosures and agreements. Upon agreeing to the terms, Platform Partner will call the CreateSubAccount API.

| Field | Type | Solution Requirement |
|---|---|---|
| account_name | string, API required | Required — name of the client, as it appears in candidate communication |
| account_packages | array of objects | Required — see below |
| ↳ id | string (UUID) | Required — carries the package's Permissible Purpose |
| address | object | Required |
| ↳ line1 | string | Required — street number & name |
| ↳ line2 | string | Optional — suite/unit |
| ↳ city | string | Required |
| ↳ state | string (≤2 chars) | Required |
| ↳ zip_code | string (≤5 chars) | Required |
| company_phone_number | string (E.164) | Required |
| ein | string | Required |
| email_address | string, API required | Required — Yardstik Admin |
| first_name | string, API required | Required — Yardstik Admin |
| last_name | string, API required | Required — Yardstik Admin |
| legal_business_name | string | Required |
| legal_entity_type | string | Optional |
| state_of_incorporation | string | Optional |
| support_email_address | string | Required |
| support_phone | string (E.164) | Required |
| url | string | Required — company URL |

### Credentialing
Yardstik's onboarding team reviews business/account info submitted by Platform Partner and marks the subaccount as credentialed — this is the status that activates the subaccount API key and unlocks the account.

When the account is credentialed and active, Yardstik will send the sub_account.active webhook to Platform Partner. Platform Partner will enable the ability for the subaccount to begin ordering reports.

### Create Account Users
Once the subaccount is credentialed, Platform Partner will call the Create an Account User endpoint (POST /accounts/{accountId}/users), using the subaccount's id as accountId.

Platform Partner should store this email alongside the subaccount ID. It's the `user_email` required each time Platform Partner requests a JWT to display a report.

| Field | Type | Solution Requirement |
|---|---|---|
| accountId (path) | string (UUID) | Required: the subaccount id returned in the CreateSubAccount response |
| email_address | string (email), API required | Required: the client admin's email |
| first_name | string, API required | Required |
| last_name | string, API required | Required |

## Ordering Reports

### Create a Candidate
Platform Partner will call the Create Candidate endpoint with basic candidate information. The response payload will include a candidate id that will be needed in subsequent API calls.

| Field | Type | Solution Requirement |
|---|---|---|
| first_name | string | Required |
| last_name | string | Required |
| email | string | Required |
| phone | string | Optional — will pre-fill field if provided by Platform |

### Create a Report
Clients within Platform Partner can run reports on any created candidates by calling the Create Report endpoint.

| Field | Type | Solution Requirement |
|---|---|---|
| account_package_id | string | Required |
| candidate_id | string | Required |

The response includes a meta.apply URL — this is the candidate intake form Platform Partner embeds per the section below.

### Embedding the Intake Form
Platform Partner embeds the candidate intake form directly within its own product using the apply URL returned in the Create Report response, so the candidate can enter their information and provide consent without leaving Platform Partner's product. Platform Partner can embed it in a standard iframe pointed at the apply URL.

**Fallback via allow_invitation:** If the candidate doesn't complete the embedded intake form, Yardstik will automatically generate its own invitation and reach out to the candidate directly by email to collect the missing information — Platform Partner does not need to build any follow-up or reminder logic itself.

## Report Processing
There are many different statuses a candidate's report can be in. Yardstik sends webhooks when report statuses change so Platform Partner can display statuses accordingly.

**Recommended approach:** Use webhooks as a signal to call the Get Report endpoint.

| Group | Status | Description | Suggested Action |
|---|---|---|---|
| Not Started | created | Report created; candidate has not yet completed the intake form or invitation | Display AWAITING CANDIDATE — candidate has not yet completed the embedded form or Yardstik-sent invitation |
| | expired | Candidate did not complete the intake form or invitation before it expired | Display EXPIRED — a new invitation must be issued to proceed |
| Moving Along | pending | Screening in process | Display IN PROGRESS — process has kicked off |
| | queued | Next screening is waiting to start | Display IN PROGRESS — only applies in sequential screening |
| | approved_to_process | Guardian consent provided | Display IN PROGRESS — guardian consent provided to process a report for a minor |
| | pre_adverse | Admin has initiated pre-adverse action; candidate is in the waiting/response period | Display IN ADVERSE ACTION — report is not final; admin should monitor for dispute or expiration of the waiting period |
| | processing (deprecated — avoid building logic around this status) | Screening actively running | Display IN PROGRESS — no distinct treatment needed from pending |
| Paused | info_requested | Something is blocking progress and needs candidate input | Display PAUSED — report is blocked until missing information is provided |
| | pending_approval | Waiting for guardian consent | Display PAUSED — guardian consent required if candidate is a minor |
| | exception | Data issue blocking report | Display PAUSED — Yardstik will contact candidate for info |
| | dispute | Candidate has disputed findings | Display PAUSED — see dispute handling below |
| Needs attention | consider | Something was flagged and needs human review | Display NEEDS ATTENTION — admin must decide: proceed, pre-adverse, or close |
| Done | clear | No disqualifying events found | Display REPORT COMPLETE |
| | proceed | Acct chose to move forward after a Consider or Pre-Adverse decision | Display REPORT COMPLETE |
| | final_adverse | Adverse action finalized after pre-adverse period | Display REPORT COMPLETED — adverse |
| | canceled | Report was canceled before completion | Display REPORT CANCELED |

### Dispute Handling
Dispute is a distinct operational step, not a terminal state. Once a candidate disputes:
- If the dispute is **upheld** and disqualifying records remain → status returns to consider
- If the dispute is **upheld** and no disqualifying records remain → status moves to clear
- If the dispute is **not upheld** → status returns to pre_adverse, and the adverse action clock continues toward final_adverse

## Retrieving Reports
Platform Partner will use the Yardstik Embeddable SDK (`@yardstik/embeddable-sdk`) to embed the candidate report directly within their platform, rather than linking out to a separate Yardstik-hosted page.

### Setup
1. **Install the SDK** — `npm i @yardstik/embeddable-sdk`
2. **Obtain a JWT** — Platform Partner's backend posts to the relevant Yardstik API route, authenticated with their API token, to generate a JWT.
3. **Create the report iframe instance**, passing:
   - token — the JWT from step 2
   - reportId — the report to display (returned in CreateReport payload response)
   - container — the HTML element on Platform Partner's page the iframe attaches to
   - domain — the Yardstik domain to call
   - Optional: width, height, fullScreen

### Handling iFrame Events
- **loaded** — fires once the embedded report has fully rendered. Platform Partner should use this to reveal the iframe (e.g., toggle visibility) and hide a loading state.
- **expiration** — fires when the JWT expires. Platform Partner's frontend should request a fresh JWT from their backend and refresh the session when this event fires.

### Cleanup
- Call `.destroy()` on the iframe instance to remove it from the page (e.g., when an admin navigates away from the report view).

## Taking Action on a Report
When findings include results that may disqualify the candidate, the report status moves to consider. This gives the organization the opportunity to review the report and decide whether the candidate will proceed in your process.

While a report is in consider status, Yardstik exposes two actions within the report iframe: proceed and pre_adverse.
- If the results do not disqualify the candidate, choose proceed.
- If the candidate is disqualified, choose pre_adverse and specify which findings factored into the decision. This moves the report to pre_adverse and initiates the FCRA-required Adverse Action process.

During the adverse action window, a **Cancel Adverse Action** option is available in the report iframe if the decision needs to be reversed.
