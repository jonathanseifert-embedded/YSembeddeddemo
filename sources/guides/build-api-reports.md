# BUILD (API REPORT DATA) implementation guide
Original title: "Platform Partner <> Yardstik Solution Overview — BUILD (Embedded Candidate Data + API Report Data)"
(Neutral version of a partner solution overview written by Yardstik, last updated Dec 2, 2026. Partner-specific details removed. Keep in step with the original.)

## Overview
The Platform Partner builds background screening into its platform so clients and candidates stay entirely within the partner's product.

The Platform Partner collects candidate information and FCRA disclosure and authorization in its own flow and sends everything to Yardstik through the API. Candidates never interact with Yardstik before a report runs.

The Platform Partner also builds its own report experience. It pulls report statuses and results from the Yardstik API, displays them in the partner's product, and sends client admin decisions (Proceed, Pre-adverse and Cancel Adverse Action) back to Yardstik through the API. Client admins never leave the Platform Partner to review a report.

## Platform Onboarding to Yardstik
### Creating an Account
The Yardstik team creates a parent account for the Platform Partner.

Required information:

  - Legal business info
  - Account owner contact info
  - Desired screenings and packages. Permissible purpose is set at the package level.

### Creating API Keys
Once the account is created, the Platform Partner creates API keys for staging and production. These keys are used to create subaccounts through the API.

### Configure Webhooks
The Platform Partner generates a webhook signature key. Yardstik sends webhook events for all subaccounts to the Platform Partner's single webhook URL, signed with that key. The Platform Partner does not need a separate webhook per subaccount.

After validating the signature, the Platform Partner uses the account_id field in the payload to match the event to the right client.

### Get Package IDs
Before creating a subaccount, the Platform Partner retrieves its platform-level packages with the [List all packages](https://developer.yardstik.com/tag/Packages#operation/getPackages) endpoint, authenticated with the **parent-level** API key.

**Important:** use the id field, not package_id.

## Client Onboarding to Yardstik
### Creating a Subaccount
When a client enables background checks in the partner's product, the Platform Partner presents the Yardstik disclosures and agreements. Once the client accepts, the Platform Partner calls the [Create Subaccount](https://developer.yardstik.com/tag/Subaccounts#operation/createSubaccount) endpoint.

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| account_name | string, *API required* | **Required**: the client's name, as it appears in candidate communications |
| account_packages | array of objects | **Required** |
| ↳ id | string (UUID) | **Required**: carries the package's permissible purpose |
| address | object | **Required** |
| ↳ line1 | string | **Required**: street number and name |
| ↳ line2 | string | Optional: suite or unit |
| ↳ city | string | **Required** |
| ↳ state | string (≤2 chars) | **Required** |
| ↳ zip_code | string (≤5 chars) | **Required** |
| company_phone_number | string (E.164) | **Required** |
| create_api_key | boolean | **Required**: set to true so the subaccount's API key is returned in the response |
| ein | string | **Required**: the client's primary EIN |
| email_address | string, *API required* | **Required**: Yardstik admin |
| first_name | string, *API required* | **Required**: Yardstik admin |
| last_name | string, *API required* | **Required**: Yardstik admin |
| legal_business_name | string | **Required** |
| legal_entity_type | string | Optional |
| state_of_incorporation | string | Optional |
| support_email_address | string | **Required**: a monitored shared inbox; appears in every candidate email and the adverse impact notice |
| support_phone | string (E.164) | **Required** |
| url | string | **Required**: company URL |

  

The subaccount API key is returned in the response but isn't active until the subaccount is credentialed. The Platform Partner stores it securely with the client record. In this flow the subaccount API key is also what the Platform Partner uses to read reports and submit client admin decisions, so it should be stored and used server-side only.

**Branding:** set each subaccount's logo with POST /accounts/{accountId}/logo, authenticated as the subaccount. Candidate emails are co-branded with this logo; without one, emails send with no company branding.

### Credentialing
Yardstik's onboarding team reviews the business and account information the Platform Partner submitted and marks the subaccount as credentialed (FCRA requirement) which activates the subaccount API key.

When the subaccount is active, Yardstik sends the [sub_account.active](https://developer.yardstik.com/#section/Using-Webhooks) webhook. The Platform Partner then lets the client start ordering reports.

**Subaccount package IDs:** once the subaccount is active, the Platform Partner calls [List all packages](https://developer.yardstik.com/tag/Packages#operation/getPackages) with the subaccount API key and stores each package's id. Get Consents and Create Report take these subaccount package IDs as account_package_id, not the parent package IDs used in Create Subaccount. The same response lists each package's intake_fields, the candidate fields that package requires (see Create a Candidate).

### Report Access in the Partner's Product
The Platform Partner reads reports and submits decisions with the subaccount API key.

**Who sees full reports:** the Platform Partner controls this with its own permissions. If a client wants only client admins to see report contents, the Platform Partner limits the report detail view and decision actions to those admins. Other managers can get status-level notifications from the Platform Partner (see Report Processing).

**Optional:** if a client admin also needs to sign in to the Yardstik app directly, the Platform Partner can add them with [Create an Account User](https://developer.yardstik.com/tag/Account-Users#operation/createAccountUser) (POST /accounts/{accountId}/users) using the subaccount's id as accountId. This isn't needed for the Platform Partner's report view.

## Ordering Reports
**How reports get ordered:**

  - **Automatic:** the Platform Partner's own workflow (for example, a new hire starting onboarding) triggers the package.
  - **Manual, client admin-initiated:** The client admin orders a check on demand for a candidate or current employee.

### Retrieving Applicable Disclosures
Required disclosures vary by package and by the candidate's location. Before presenting disclosures in its onboarding flow, the Platform Partner calls the [Get Consents](https://developer.yardstik.com/tag/Consents#operation/getConsents) endpoint to retrieve the documents that apply.

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| account_package_id | string | **Required**: the account package the candidate is being screened under (the subaccount package id; see Credentialing) |
| candidate_location\\[state\\] | string | **Required**: the candidate's two-letter state abbreviation |
| candidate_location\\[city\\] | string | Optional |
| candidate_location\\[country\\] | string | Optional; defaults to US |

  

The response returns an array of consent objects (id, name, title, url, text). The Platform Partner presents these to the candidate as the disclosure language to sign before the report is created. Calling Get Consents for each new candidate means the Platform Partner always presents Yardstik's current disclosure language.

### Candidate Consent
The Platform Partner captures FCRA disclosure and authorization in its own onboarding flow before creating the report.

Yardstik doesn't require proof of consent in the API request, but it does require an explicit flag confirming consent was obtained. The Platform Partner sets account_candidate_consented: true on Create Report.

*The Platform Partner keeps its own audit trail of consent (timestamp, method of capture and the disclosure versions presented) as part of its compliance record keeping.*

### Create a Candidate
The Platform Partner collects the candidate's information in its onboarding flow and calls [Create Candidate](https://developer.yardstik.com/tag/Candidates#operation/createCandidate), authenticated with the client's subaccount API key. The response includes a candidate id used in later calls, including Proceed.

**Required fields:** the candidate fields Yardstik needs depend on the package. Before collecting candidate information, the Platform Partner calls [List all packages](https://developer.yardstik.com/tag/Packages#operation/getPackages) with the subaccount API key and reads intake_fields for the package being ordered. Each intake field has a name, type, label and required flag.

  - **Package level:** the package's intake_fields lists candidate fields the whole package needs, such as first_name and last_name.
  - **Screening level:** each entry in the package's screenings array has its own intake_fields. An MVR screening, for example, requires driver_license_number.

The Platform Partner collects every field marked required at either level. The table below lists the most common fields, but intake_fields is the source of truth for each package. If a required field is still missing at Create Report, Yardstik returns an error naming it (see Create a Report).

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| first_name | string | **Required** |
| middle_name | string | Recommended: helps SSN trace validation |
| last_name | string | **Required** |
| email | string | **Required** |
| phone | string | **Required** |
| ssn | string | **Required** |
| date_of_birth | date | **Required** |
| address | object (nested, under the addresses array) | **Required** |
| ↳ line1 | string | **Required** |
| ↳ line2 | string | Optional |
| ↳ city | string | **Required** |
| ↳ state | string | **Required** |
| ↳ zip_code | string | **Required** |
| driver_license_number | string | **Conditional**: required only if the package includes MVR |
| driver_license_state | string | **Conditional**: required only if the package includes MVR |
| external_id | string | Optional: the Platform Partner's own person ID, if useful. Use a separate value from the order ID, since one candidate can have several reports. |

### Create a Report
The Platform Partner creates the report with [Create Report](https://developer.yardstik.com/tag/Reports#operation/postReport) once consent is captured.

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| account_package_id | string | **Required**: the subaccount package id (see Credentialing) |
| candidate_id | string | **Required** |
| account_candidate_consented | boolean | **Required**: must be true |
| external_id | string | **Recommended**: the Platform Partner's order ID. Returned in Get Report and every report webhook, and available in the billing usage report for reconciliation. |

  

**Billing note:** reports created with account_candidate_consented: true count as submitted at creation and are billable once they reach a final status.

Report creation doesn't require resubmitting candidate data. The report references the candidate by ID, and Yardstik uses the information already on file.

If required information is missing, Yardstik returns an error naming what's missing. To fix it, call [Update Candidate](https://developer.yardstik.com/tag/Candidates#operation/patchCandidateById) with the missing information, then call Create Report again.

**Duplicate reports:** Yardstik won't create a second report for a candidate while one for the same package is still active in the same subaccount, so the client isn't billed twice for the same report. The Platform Partner should handle that error by showing "Candidate is already in an active screening." Once the first report is complete, a new report can be ordered (for example, for re-screening). Because each client has its own subaccount, a candidate working for two different clients is not blocked.

Once the report is created, the Platform Partner stores the report id and candidate id and listens for report.updated webhooks to track status.

## Report Processing
Yardstik sends [webhooks](https://developer.yardstik.com/#section/Using-Webhooks) when a report's status changes so the Platform Partner can show the current status in its dashboard and send its own notifications.

**Recommended approach:** treat webhooks as change notifications. On each report.updated, call [Get Report](https://developer.yardstik.com/tag/Reports/#operation/getReportById) for the current state and refresh what the Platform Partner displays (see Retrieving Report Results).

  

|  |  |  |  |
| :-: | :-: | :-: | :-: |
| Group | Status | Description | Suggested Action |
| **Not Started** | created | Report is created | N/A in BUILD: reports are submitted at creation and no invitation is sent |
| **Moving Along** | pending | Screening in process | Display **IN PROGRESS** |
|   | queued | Next screening is waiting to start | Display **IN PROGRESS**: applies to sequential packages |
|   | approved_to_process | Guardian consent provided | Display **IN PROGRESS** |
|   | pre_adverse | Admin started pre-adverse action; the candidate is in the waiting period | Display **IN ADVERSE ACTION**: watch for a dispute or the end of the waiting period. Show **Cancel Adverse Action** to the client admin. |
|   | processing *(deprecated; don't build logic on it)* | Screening running | Display **IN PROGRESS** |
| **Paused** | info_requested | Progress is blocked and needs candidate input | Display **PAUSED** until the information is provided |
|   | pending_approval | Waiting for guardian consent | Display **PAUSED**: applies when the candidate is a minor |
|   | exception | A data issue is blocking the report | Display **PAUSED**: Yardstik contacts the candidate |
|   | dispute | Candidate disputed the findings | Display **PAUSED**: see Dispute Handling |
| **Needs Attention** | consider | Something was flagged and needs review | Display **NEEDS ATTENTION**: the client admin reviews the findings in the partner's product and chooses **Proceed** or **Pre-adverse** |
| **Done** | clear | No disqualifying records found | Display **REPORT COMPLETE** |
|   | proceed | The client admin chose to move forward after Consider or Pre-adverse | Display **REPORT COMPLETE** |
|   | final_adverse | Adverse action finalized after the waiting period | Display **REPORT COMPLETE**: adverse |
|   | canceled | Report was canceled before completion | Display **REPORT CANCELED** |

### Partner Notifications
The Platform Partner sends its own event notifications from these webhooks.

  - **Client admins:** notified on status changes, with access to the full report in the partner's product.
  - **Other managers**: notified at the status level only, for example "Clear" or "Consider: consult with the client admin." No report details or findings.

### Info Requests
If Yardstik needs more information from a candidate after the report is running, for example because information that was submitted is incorrect, the report moves to info_requested. The Platform Partner receives a report.updated webhook with that status, but the request details (what's needed, when it expires and whether a response was enough) are handled in Yardstik's internal process and aren't available in the API. 

Yardstik emails the candidate to collect the information, and the Platform Partner displays PAUSED until the report moves forward. 

### Dispute Handling
A dispute is an operational step, not a final status. Candidates dispute directly with Yardstik, not through the client. Once a candidate disputes:

  - If the dispute is **upheld** and disqualifying records remain, the status returns to consider.
  - If the dispute is **upheld** and no disqualifying records remain, the status moves to clear.
  - If the dispute is **not upheld**, the status returns to pre_adverse, and the adverse action waiting period continues toward final_adverse.

A dispute can change the findings, so the Platform Partner should replace what it displays with the latest Get Report response after every status change.

### Webhook Reliability
  - **Retries:** up to 7 attempts over about 32 hours if a delivery fails.
  - **Respond fast:** return a 2xx right away and process events asynchronously.
  - **Order and duplicates:** events can arrive out of order or more than once, so deduplicate on the event id.
  - **Current data:** fetch the current report from resource_url.
  - **Signature:** every webhook is signed in the x-yardstik-webhook-signature header.

## Retrieving Report Results
The Platform Partner retrieves results with [Get Report](https://developer.yardstik.com/tag/Reports/#operation/getReportById) (GET /reports/{reportId}), authenticated with the client's subaccount API key, and displays them in its own report view. Yardstik stays the system of record: the Platform Partner refreshes from Get Report on every report.updated webhook rather than editing or building on results it stored earlier.

### Report Fields
Get Report returns the report's status, package and candidate, plus a report_screenings array with one entry per screening in the package. These are the fields the Platform Partner needs for its report view and for client admin decisions.

  

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | How the Platform Partner Uses It |
| id | string (UUID) | The report id, used in every later report call |
| external_id | string | the Platform Partner's order ID, to match the report to the Platform Partner's order |
| candidate_id | string (UUID) | **Required for Proceed** (see Taking Action on a Report) |
| status | string | Drives the status the Platform Partner displays (see Report Processing) |
| package_name | string | Display: the package the candidate was screened under.  |
| submitted_at, completed_at | string (timestamp) | Display: report timeline. completed_at stays null until the report reaches a final status |
| candidate | object | Display: full_name, full_address, email, phone, ssn_masked and date_of_birth_masked.  |
| report_url | string | Signed PDF link that expires within an hour. Get a fresh one from Get Report each time; don't store it. Null until results are ready. |
| report_screenings | array of objects | One entry per screening in the package |
| ↳ name, label | string | Display: screening name |
| ↳ status | string | Display: status of that screening |
| ↳ records | array of objects | Display: the screening's findings, each with category, messages and violations (description, disposition, disposition_date).  |
| ↳ adverse_action_reasons | array of objects | The findings the client admin can select for pre-adverse action (description, date). Null while the screening is running and an empty array when there's nothing to select |
| ↳ report_url | string | PDF for this screening |
| adverse_action_id | string (UUID) | Set once pre-adverse action starts. **Required to cancel adverse action.** Returns to null after a cancel. |
| adverse_action_settings | object |   |
| ↳ mandatory_selection_of_violations | boolean | When true, the client admin must select at least one finding to start pre-adverse action |
| adjudication | string or null | Records the client admin's decision (blank until a decision is made). |
| adverse_action | object | Present only while an adverse action is active: id, status, expires_at and violations. Use for the waiting-period view. |
| adverse_actions | array of objects | Every adverse action on the report, including canceled ones, with status and violations. Use for the Platform Partner's decision history. |
| comments | array of objects | Yardstik's log of decisions (for example Pre adverse and Canceled). |

  

### Report Documents
Documents attached to a report, such as a driver's license image or proof of employment, are listed with GET /reports/{report_id}/documents. Each document has a url and a document_type. The Platform Partner only needs this if its packages include screenings that collect documents.

### Storing and Displaying Report Data
Because the Platform Partner stores and displays consumer report information in its own UI, its report view should meet these requirements:

  - **Access:** show report contents only to users with a permissible purpose, normally the client admins who make hiring decisions. Other managers see status only.
  - **Accuracy:** show findings as Yardstik returns them and link to the report PDF. Don't filter, summarize or reword results.
  - **Current data:** refresh from Get Report on every report.updated, since disputes and corrections can change results.
  - **Security:** encrypt stored report data and candidate identifiers, and show only masked SSN, date of birth and license numbers.
  - **Retention:** set a retention period for stored report data.
  - **PDF copies:** the Platform Partner can download the PDF from report_url and store it. It must download it again after every report.updated, replace the old copy and never show an older version, since Yardstik regenerates the PDF when a decision is made.

## Taking Action on a Report
When findings may disqualify a candidate, the report moves to consider, and the client admin reviews it in the partner's product. The Platform Partner sends the decision to Yardstik through the API:

  - If the results don't disqualify the candidate, the client admin chooses **Proceed**.
  - If they do, the client admin chooses **Pre-adverse** and selects the findings that factored into the decision. This moves the report to pre_adverse and starts the FCRA adverse action process, which Yardstik runs, including state and local notices and the waiting period.
  - During the waiting period, the client admin can choose **Cancel Adverse Action** if the decision needs to be reversed.

Adverse action never starts without a client decision.

### Proceed
The Platform Partner calls [Proceed a Candidate Report](https://developer.yardstik.com/tag/Candidates#operation/proceedACandidateReport) (PATCH /candidates/{candidateId}/approve_by_report). The report must be in consider. It moves to proceed, and Yardstik sends a report.updated webhook.

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| candidateId *(path)* | string (UUID) | **Required**: the candidate_id from Get Report |
| report_id | string (UUID) | **Required**: the report the client admin is moving forward |

### Start Pre-adverse Action
The Platform Partner shows the client admin the adverse_action_reasons from each screening and lets the client admin select the ones that factored into the decision. The Platform Partner then calls [Create an Adverse Action](https://developer.yardstik.com/tag/Adverse-Actions#operation/createAAReportById) (POST /reports/{reportId}/adverse_actions). The report moves to pre_adverse, and Yardstik sends the pre-adverse notice to the candidate.

|  |  |  |
| :-: | :-: | :-: |
| Field | Type | Solution Requirement |
| reportId *(path)* | string (UUID) | **Required** |
| violations | array of objects | **Required**: the findings the client admin selected. At least one must be selected when mandatory_selection_of_violations is true. |
| ↳ description | string | **Required**: copied from the selected adverse_action_reasons entry |

  

Build the violations list from adverse_action_reasons, not from records[].violations. The response includes the adverse action's id and expires_at, the end of the waiting period, which the Platform Partner can show the client admin. The waiting period ends at the end of the day, 7 days after the adverse action is created (as configured for this partner; the waiting period is an account setting).

### Cancel Adverse Action
During the waiting period, the Platform Partner calls [Cancel an Adverse Action](https://developer.yardstik.com/tag/Adverse-Actions#operation/cancelAAReportById) (PATCH /adverse_actions/{adverse_action_id}/cancel) with the adverse_action_id from Get Report. Yardstik sends the candidate a cancellation notice, and the Platform Partner shows the new status from the next report.updated. The report then returns to consider, adverse_action_id goes back to null, and the client admin can start pre-adverse action again. The canceled adverse action stays in the adverse_actions history.

### Settings and Decision Record
**Adverse action customization:** some settings are adjustable today, including CC/BCC recipients, state notices and the waiting period.

**Decision record:** each decision changes the report's status and sends a report.updated webhook with the status, a timestamp and the Platform Partner's external_id. Storing these webhooks gives the Platform Partner a timestamped log of every decision. Because the Platform Partner calls the API with the subaccount key, Yardstik doesn't know which user made a decision, so the Platform Partner should also log the user, the decision and the time in the partner's product. Staging testing confirmed this: Yardstik's comment log credits the subaccount admin for every decision the Platform Partner sends through the API.

## Candidate Communications
Yardstik's invitation, invitation reminders and "we're processing your report" emails are not sent in this workflow. The Platform Partner should tell candidates in onboarding that they may receive emails from Yardstik, the client's consumer reporting agency.

**Sent by Yardstik as the CRA:**

  - **Adverse impact notice:** when a report moves to consider, the FCRA requires Yardstik to notify the candidate at the same time as, or before, the client.
  - **Copy of the completed report:** sent to every candidate.
  - **Info requests:** sent when Yardstik needs more information from the candidate to finish the report (see Info Requests).
  - **Adverse action notices:** pre-adverse, final adverse and cancellation, after the client admin starts the process in the partner's product.
  - **Disputes:** handled by Yardstik.
  - **Other required emails:** one-time sign-in codes to view reports, and guardian consent requests if minors are screened.

Emails come from support@yardstik.com, display as "Yardstik," reference the client's name in the subject line and are co-branded with the subaccount's logo. The subaccount's support email appears in every candidate email footer. Candidates contact Yardstik with questions about their report or a dispute, and the client's support email for questions about the job or hiring decision.

## Testing in Staging
Staging works like production with test data, with a few differences to plan for:

  - **Test configuration:** after the Platform Partner creates a staging subaccount through the API, Yardstik sets it up to return test results as well as credentialing it. Without the test settings for each screening in the package, reports stay in queued or processing.
  - **Test SSNs:** 111-22-3333 returns clear and 333-22-1111 returns consider, usually within a few minutes.
  - **Other statuses:** info_requested, dispute and final_adverse have no test SSN. Yardstik moves a report into those statuses by hand on request.
