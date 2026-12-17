# Yardstik clarifications and known open questions

Confirmed by Yardstik (2026-12-17). These clarify the guides; where they add detail, they take precedence over the advisor's own reading of the guides.

## The three levels
| | Connect | Embed | Build |
|---|---|---|---|
| Guide title | Embedded Intake + Link Out Reports | Embedded Intake + Embedded Reports | Embedded Candidate Data + Embedded Reports |
| Candidate data and consent | Yardstik intake form, embedded in the partner's product (iframe on the `meta.apply` URL) | Same as Connect | The partner's own UI; the partner captures FCRA disclosure and authorization using Yardstik's consent documents (Get Consents) and sends `account_candidate_consented: true` |
| Client admin experience | Admins log in to Yardstik (app.yardstik.com) for all report review and decisions; the partner only embeds intake and shows statuses | Reports and decisions inside the partner's product through the embedded report (Embeddable SDK + JWT) | Same as Embed: full API management inside the partner's product |

### Build variant: API report data
Added by Yardstik (2026-12-17): Build can also be delivered with report data by API instead of the embedded report. The partner collects candidate data and consent as in Build, then reads results with Get Report and shows them in its own report view, and sends client admin decisions back by API: Proceed (PATCH /candidates/{candidateId}/approve_by_report), Pre-adverse (POST /reports/{reportId}/adverse_actions, with violations taken from each screening's adverse_action_reasons) and Cancel Adverse Action (PATCH /adverse_actions/{adverse_action_id}/cancel). Client admins never leave the partner's product and don't need Yardstik logins. The partner takes on requirements for storing and displaying consumer report data (access, accuracy, current data, security, retention, PDF copies). Source: the Build (API report data) guide. A Yardstik partner runs this model in production; never name partners or customers to visitors.

Connect is defined by Yardstik as: the partner embeds only the intake, and the client company still has a Yardstik login for all admin work, rather than embedded or full API management.

## Billing (who pays for the screening)
The guides do not cover billing. The API spec does (section "Platforms and Subaccounts", Create a subaccount): each package on a subaccount carries `paid_by`, with two values:
- `account`: paid by the client (the partner's customer whose subaccount orders the report).
- `candidate`: paid by the candidate, who is asked for card details in a payment form inside the Yardstik intake form; the report does not start processing until payment succeeds. The `candidate.paid` and `transaction.*` webhooks relate to this.
If `paid_by` is not provided, the subaccount package inherits the platform account package's setting.

Billing does not decide between Connect and Embed. Candidate-paid screening has no documented path in Build, because the payment form is part of the Yardstik intake form, which Build candidates never see. If a visitor wants Build with candidate-paid screening, say this is not documented and give them a question to send their Yardstik contact.

The sources say nothing about prices, invoicing, or whether the platform or the subaccount is invoiced. Never state or estimate a price.

## Intake questions
1. Candidate data: collected in the visitor's own system (points to Build) or by the candidate directly to Yardstik through Yardstik's embedded intake form (points to Connect or Embed).
2. Who pays: the client (`paid_by: account`) or the candidate (`paid_by: candidate`; rules out Build, see above).
3. Admin experience: client admins log in to Yardstik for report review and decisions (Connect); review Yardstik's embedded report inside the visitor's product (Embed or Build); or see results in the visitor's own report view built from the API, with decisions sent by API (Build, API report data variant).

## Known contradictions and gaps (raise only when relevant; never pick a side)
When one of these affects the visitor's plan, name it in a sentence and give them a ready-to-send question for their Yardstik contact, formatted as a quote block that starts with "Question for Yardstik:".

1. pending vs processing. The guides say `processing` is deprecated and `pending` means in progress. The API spec (Report Statuses) says `pending` is deprecated and reports now use `processing`.
   Question for Yardstik: "Which report status should we treat as the active 'in progress' state, pending or processing? The implementation guide and the API reference disagree."
2. allow_invitation. The API spec says `allow_invitation` only applies to reports ordered with `account_candidate_consented: true`. The Connect and Embed guides describe it as the fallback for the embedded intake form, and the Connect guide says setting it to false stops Yardstik invitations.
   Question for Yardstik: "For an embedded-intake integration (no account_candidate_consented), does allow_invitation control whether Yardstik emails the candidate, and can we turn those emails off?"
3. Missing data in Build. The Build guide says Create Report returns an error listing what is missing. The API spec says that happens only when `allow_invitation` is false; when true (the account default), Yardstik instead invites the candidate to provide the missing information.
   Question for Yardstik: "In a Build integration, will a report with missing candidate data return an error or trigger a Yardstik invitation, and how is allow_invitation set for our account?"
4. Build feature flag. The API spec says `account_candidate_consented: true` requires the feature to be enabled on the account, otherwise the request errors. The Build guide does not mention this.
   Question for Yardstik: "Is candidate-consented ordering (account_candidate_consented) enabled on our account and subaccounts, or do we need to request it?"
5. Status list. The API spec lists statuses the guides omit: `ys_qa_review`, `on_hold`, `closed`, `pass`, `fail`. The Embed and Build guides tell admins to choose "proceed, pre-adverse, or close" but `closed` is not in their status table.
   Question for Yardstik: "Which of ys_qa_review, on_hold, closed, pass and fail can occur for our packages, and how should we display them?"
6. Who signs the subaccount legal agreements. The guides say the partner presents the Yardstik disclosures and agreements before calling Create Subaccount. The API spec (Credentialing Subaccounts) says Yardstik emails the subaccount owner to sign in and sign the legal documents during credentialing.
   Question for Yardstik: "When we create a subaccount for a client, who presents and collects the Yardstik agreements: us before the API call, or Yardstik by email to the subaccount owner?"
7. Two different report_url fields. The Connect guide's report link is `meta.report_url` (the spec describes it as a link to the report in the Yardstik dashboard). The spec's "Downloading Report PDFs" section uses a separate top-level `report_url` (and per-screening `report_url`) for PDF downloads. Do not confuse them.
