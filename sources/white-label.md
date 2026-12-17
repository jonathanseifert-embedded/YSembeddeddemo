# White-labeling and Yardstik's role as the consumer reporting agency (CRA)

Status: provided by Yardstik on 2026-12-17, assembled from internal compliance pages and product, UX and CRA working notes, several of them drafts. Not yet confirmed by Yardstik compliance. Every answer that uses this section must say that it is subject to confirmation with the visitor's Yardstik contact.

The line drawn here: a partner can own most of the experience, but not the points where Yardstik must act, or be named, as the consumer reporting agency (CRA).

## Can be white-labeled or partner-owned today
| Item | How |
|---|---|
| Candidate invitation and reminders | Can be suppressed: either by the partner collecting candidate consent itself (the Build approach), or by Yardstik not sending invitations while the partner delivers the intake link to the candidate itself. Ask the Yardstik contact how this is configured for the account. |
| "We're processing your report" email | Suppressed automatically when the account collected consent itself. |
| Information request emails | Information requests can be set to account-managed with Yardstik's notifications turned off; the partner then notifies the candidate itself, driven by the report.updated webhook. |
| Logo and colours | Account and subaccount branding applies to candidate emails, the candidate profile app and the dashboard. The logo can be set by API when the subaccount is created. |
| Disclosure and authorization presentation | The partner can collect consent in its own UI and certify it ("candidate consented"). Yardstik compliance wants Yardstik's consent documents used, matched to the subaccount's permissible purpose. |
| Status and results | The partner can show these in its own UI from the API and webhooks. |

## Cannot be white-labeled
| Item | Why |
|---|---|
| "Consider" email to the candidate | One of Yardstik's own obligations as the CRA; always sent. |
| "Clear" email when the candidate ticked "send me a copy of my report" | Never suppressed if the box is checked. |
| CRA identity in adverse action notices | The notice must give the CRA's name, address and toll-free number, and say the CRA did not make the decision. |
| Summary of Rights, state notices and an unredacted report copy at pre-adverse | Required content; the partner cannot reword or drop it. |
| Disputes | Yardstik must run the dispute process as the CRA. |
| One-time passcodes and payment receipts | Always sent by Yardstik when the candidate uses the Yardstik intake form or pays. |
| Guardian consent for minors | Required to process the report; avoidable only by not screening candidates under 18. |
| The final report | Yardstik's working position is that it must carry Yardstik's name as the CRA. |

## Conditional or not available today (do not present these as offered)
- Adverse action emails: Yardstik sends them today. An account-level opt-out (partner runs its own process) and a customizable section in the emails are planned, not available. The required content above applies whoever sends.
- "Clear" email when the copy box is not checked: no opt-out today.
- Sending email from the partner's own domain: discussed, no decision.
- Partner-level branding (as opposed to per-subaccount branding): under review.
- Suppressing the subaccount owner "welcome" and "join" emails: not available today.
