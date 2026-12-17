/**
 * Assembles an implementation document for the options a visitor picks.
 * All wording comes from sources/guides/*.md, sources/decisions.md, sources/white-label.md
 * and the API spec (via lib/generated/builder-data.json). Keep it in step with those files.
 */
import data from "../generated/builder-data.json";
import type { Block, BuiltDocument, Section, Selection } from "./types";

const DOCS = "https://developer.yardstik.com";
const STAGING = (data.servers.find((s: { url: string }) => /staging/.test(s.url)) ?? { url: "" }).url;
const PRODUCTION = (data.servers.find((s: { url: string }) => !/staging/.test(s.url)) ?? { url: "" }).url;

/** Docs link for an operationId, checked against the API spec. */
function op(id: string): string {
  const url = (data.operations as Record<string, string>)[id];
  if (!url) throw new Error(`Unknown operationId ${id}`);
  return url;
}
/** Docs link for a long-form section id, checked against the API spec. */
function sec(id: string): string {
  const url = (data.sections as Record<string, string>)[id];
  if (!url) throw new Error(`Unknown doc section ${id}`);
  return url;
}

export const OPTION_TEXT = {
  intake: {
    yardstik_form: "Candidates enter their information in Yardstik's intake form, embedded in your product",
    api: "You collect candidate information in your own UI and send it by API",
  },
  reportView: {
    link_out: "Client admins open reports in the Yardstik app (link out, Yardstik login)",
    embedded: "Reports are shown inside your product (embedded report)",
    api_data: "Report results come from the API and are shown in your own report view",
  },
  billing: {
    client: "Billed to the client (paid_by: account)",
    candidate: "Paid by the candidate (paid_by: candidate)",
  },
} as const;

export function levelFor(s: Pick<Selection, "intake" | "reportView">): "Connect" | "Embed" | "Build" | null {
  if (s.intake === "yardstik_form" && s.reportView === "link_out") return "Connect";
  if (s.intake === "yardstik_form" && s.reportView === "embedded") return "Embed";
  if (s.intake === "api" && (s.reportView === "embedded" || s.reportView === "api_data")) return "Build";
  return null;
}

export const LEVEL_TITLES = {
  Connect: "Embedded Intake + Link Out Reports",
  Embed: "Embedded Intake + Embedded Reports",
  Build: "Embedded Candidate Data + Embedded Reports",
} as const;
export const API_DATA_TITLE = "Embedded Candidate Data + API Report Data";

/** Display name for a selection's level, including the Build API-report-data variant. */
export function levelLabel(s: Pick<Selection, "intake" | "reportView">): string | null {
  const level = levelFor(s);
  if (!level) return null;
  return level === "Build" && s.reportView === "api_data" ? "Build (API report data)" : level;
}

/** Why a combination cannot be generated, or null if it can. */
export function unsupportedReason(s: Selection): string | null {
  if (levelFor(s) === null) {
    if (s.reportView === "api_data") {
      return "Reading report results by API pairs with collecting candidate data in your own UI (Build, API report data). Pairing it with Yardstik's intake form isn't documented. Choose your own UI for candidate information, or ask your Yardstik contact whether this combination is supported.";
    }
    return "Collecting candidate data in your own UI while client admins view reports in the Yardstik app isn't one of the documented integration levels. The Build guides pair API candidate input with embedded reports or with report results by API. Choose one of those, or ask your Yardstik contact whether this combination is supported.";
  }
  return null;
}

const json = (v: unknown) => JSON.stringify(v, null, 2);
function request(method: string, path: string, body?: unknown, note?: string): string {
  const lines: string[] = [];
  if (note) lines.push(`# ${note}`);
  lines.push(`${method} ${STAGING}${path}`, "Authorization: Account <API_KEY>");
  if (body !== undefined) lines.push("Content-Type: application/json", "", json(body));
  return lines.join("\n");
}

export function buildDocument(s: Selection, today = new Date()): BuiltDocument {
  const level = levelFor(s);
  if (!level) throw new Error(unsupportedReason(s) ?? "Unsupported selection");
  const apiData = s.reportView === "api_data";
  const label = apiData ? "Build (API report data)" : level;
  const G = `${label} guide`;
  const intakeForm = s.intake === "yardstik_form";
  const linkOut = s.reportView === "link_out";
  const isBuild = level === "Build";
  const candidatePays = s.billing === "candidate";
  const paidBy = candidatePays ? "candidate" : "account";

  const warnings: BuiltDocument["warnings"] = [];
  if (isBuild && candidatePays) {
    warnings.push({
      title: "Candidate-paid screening has no documented path in Build",
      text: "When a package is set to paid_by: candidate, the candidate pays in a payment form inside the Yardstik intake form, and the report doesn't start until payment succeeds. Build candidates never see that form. Confirm with your Yardstik contact before planning this combination.",
    });
  }

  const sections: Section[] = [];

  // ---------- Overview ----------
  sections.push({
    id: "overview",
    title: "Overview",
    source: `${G} (title) and Yardstik clarifications`,
    blocks: [
      {
        type: "p",
        text: apiData
          ? `These choices match the **Build** integration level with **API report data**, documented in Yardstik's "${API_DATA_TITLE}" implementation guide: you collect candidate data and consent yourself, read report results from the API, show them in your own report view, and send client admin decisions back by API.`
          : `These choices match the **${level}** integration level, documented in Yardstik's "${LEVEL_TITLES[level]}" implementation guide.`,
      },
      {
        type: "table",
        head: ["", "What happens"],
        widths: [28, 72],
        rows: [
          [
            "Candidate",
            intakeForm
              ? "Enters their information and provides consent in Yardstik's intake form, embedded in your product, without leaving it. If they don't finish, Yardstik can follow up by email."
              : "Enters everything in your product. The candidate doesn't interact with Yardstik before a report is run; you capture consent (FCRA disclosure and authorization) yourself.",
          ],
          [
            "Your client's admins",
            linkOut
              ? "See report statuses in your product, then follow a link to the Yardstik application, log in, view the full report and make decisions there."
              : apiData
                ? "Review results in your own report view and make decisions there (proceed, pre-adverse, cancel adverse action); your product sends each decision to Yardstik by API. They never leave your product and don't need Yardstik logins."
                : "View the full report inside your product (Yardstik's embedded report) and make decisions (proceed or pre-adverse action) there.",
          ],
          [
            "Billing",
            candidatePays
              ? "The candidate pays by card in a payment form inside the Yardstik intake form; the report starts processing once payment succeeds."
              : "Reports are paid for by the client account that orders them.",
          ],
          ["Your platform", "Onboards each client as a Yardstik subaccount, orders reports by API, and tracks status with webhooks."],
        ],
      },
    ],
  });

  // ---------- Platform onboarding ----------
  sections.push({
    id: "platform",
    title: "1. Platform onboarding to Yardstik",
    source: `${G} › Platform Onboarding to Yardstik`,
    blocks: [
      { type: "h3", text: "Creating an account" },
      {
        type: "p",
        text: "Yardstik team will assist in creating a parent account for your platform. Required information:",
      },
      {
        type: "bullets",
        items: [
          "Legal Business Info",
          "Account Owner Contact Info",
          "Desired Screenings / Packages (Permissible Purpose is set at the package level)",
        ],
      },
      { type: "h3", text: "Creating API keys" },
      {
        type: "p",
        text: `Once the account is created, you can create an API key for staging and production. These keys will be used to create subaccounts via API. Requests authenticate with the header \`Authorization: Account <API_KEY>\` ([Authenticate With Yardstik](${sec("Getting-Started/Authenticate-With-Yardstik")})). Base URLs: staging \`${STAGING}\`, production \`${PRODUCTION}\`.`,
      },
      { type: "h3", text: "Configure webhooks" },
      {
        type: "p",
        text: `Generate a webhook signature key. Yardstik will send webhook events for all subaccounts to your one single webhook URL, verified by your webhook signature key. After validation, parse the payload to figure out which client it belongs to using the \`account_id\` field. The API reference explains signing (an API key named \`WEBHOOK_SIGNATURE\`, an HMAC-SHA256 hex digest in the \`x-yardstik-webhook-signature\` header): [Webhook Signing](${sec("Using-Webhooks/Webhook-Signing")}).`,
      },
      { type: "h3", text: "Get package IDs" },
      {
        type: "p",
        text: `Before creating a subaccount, retrieve your available platform-level packages by calling [List all packages](${op("getPackages")}), authenticated with the **parent-level** API key. **Important:** use the \`id\` field, not \`package_id\`.`,
      },
    ],
  });

  // ---------- Client onboarding ----------
  const subRows: string[][] = [
    ["account_name", "string, API required", "Required — name of the client, as it appears in candidate communication"],
    ["account_packages", "array of objects", "Required"],
    ["↳ id", "string (UUID)", "Required — carries the package's Permissible Purpose"],
    ["↳ paid_by", "string", `Who pays: \`account\` or \`candidate\` (from the API reference). Your choice: \`${paidBy}\``],
    ["address", "object", "Required"],
    ["↳ line1", "string", "Required — street number & name"],
    ["↳ line2", "string", "Optional — suite/unit"],
    ["↳ city", "string", "Required"],
    ["↳ state", "string (≤2 chars)", "Required"],
    ["↳ zip_code", "string (≤5 chars)", "Required"],
    ["company_phone_number", "string (E.164)", "Required"],
    ...(isBuild
      ? [["create_api_key", "boolean", "Required — set to true so the subaccount's API key is returned in the response payload"]]
      : []),
    ["ein", "string", "Required"],
    ["email_address", "string, API required", "Required — Yardstik Admin"],
    ["first_name", "string, API required", "Required — Yardstik Admin"],
    ["last_name", "string, API required", "Required — Yardstik Admin"],
    ["legal_business_name", "string", "Required"],
    ["legal_entity_type", "string", "Optional"],
    ["state_of_incorporation", "string", "Optional"],
    ["support_email_address", "string", "Required"],
    ["support_phone", "string (E.164)", "Required"],
    ["url", "string", "Required — company URL"],
  ];
  const userText = linkOut
    ? "Each client admin who needs to view or act on reports must have a Yardstik account user. This is the login they use when they follow a report link out to the Yardstik application. Store each user's email alongside the subaccount ID."
    : isBuild
      ? "Store this email alongside the subaccount ID. It's the `user_email` required each time you request a JWT to display a report for the given subaccount. **Important:** account users do not need to set up a Yardstik account. Creating an account user associated with the subaccount allows report access for that subaccount."
      : "Store this email alongside the subaccount ID. It's the `user_email` required each time you request a JWT to display a report.";
  sections.push({
    id: "client",
    title: "2. Client onboarding (one subaccount per client)",
    source: `${G} › Client Onboarding to Yardstik; billing: API reference › Platforms and Subaccounts`,
    blocks: [
      { type: "h3", text: "Creating a subaccount" },
      {
        type: "p",
        text: `When a client opts in to using Yardstik within your platform, present the Yardstik disclosures and agreements. Upon agreeing to the terms, call [Create a subaccount](${op("createSubaccount")}).`,
      },
      { type: "table", head: ["Field", "Type", "Solution requirement"], widths: [26, 22, 52], rows: subRows },
      ...(isBuild
        ? [{ type: "p", text: "The subaccount API key is returned in the Create Subaccount response, but it won't be active until the subaccount is credentialed." } as Block]
        : []),
      ...(apiData
        ? [
            {
              type: "p",
              text: "Store the subaccount API key securely with the client record. In this flow it's also the key you use to read reports and submit client admin decisions, so keep it server-side only.",
            } as Block,
            {
              type: "p",
              text: `**Branding:** set each subaccount's logo with [Update the account logo](${op("updateAccountLogo")}) (\`POST /accounts/{accountId}/logo\`), authenticated as the subaccount. Candidate emails are co-branded with this logo; without one, emails send with no company branding.`,
            } as Block,
          ]
        : []),
      {
        type: "callout",
        tone: "info",
        title: candidatePays ? "Billing: paid by the candidate" : "Billing: billed to the client",
        text: candidatePays
          ? "Set `paid_by: \"candidate\"` on each package in `account_packages`. The candidate will be asked for card details in a payment form when they fill out the intake form, and their report won't start processing until payment is received. The `candidate.paid` webhook fires when a candidate completes payment. If `paid_by` is omitted, the subaccount package inherits the platform package's setting."
          : "Set `paid_by: \"account\"` on each package in `account_packages`, so the client's account pays for its reports. If `paid_by` is omitted, the subaccount package inherits the platform package's setting.",
      },
      { type: "h3", text: "Credentialing" },
      {
        type: "p",
        text: "Yardstik's onboarding team reviews the business/account info you submitted and marks the subaccount as credentialed — this is the status that activates the subaccount API key and unlocks the account. When the account is credentialed and active, Yardstik sends the `sub_account.active` webhook. Then enable the subaccount to begin ordering reports.",
      },
      ...(apiData
        ? [
            {
              type: "p",
              text: `**Subaccount package IDs:** once the subaccount is active, call [List all packages](${op("getPackages")}) with the subaccount API key and store each package's \`id\`. Get Consents and Create Report take these subaccount package IDs as \`account_package_id\`, not the parent package IDs used in Create Subaccount. The same response lists each package's \`intake_fields\`, the candidate fields that package requires.`,
            } as Block,
            { type: "h3", text: "Report access in your product" } as Block,
            {
              type: "p",
              text: "You read reports and submit decisions with the subaccount API key. **Who sees full reports** is controlled by your own permissions: if a client wants only client admins to see report contents, limit the report detail view and decision actions to those admins; other managers can get status-level notifications from you.",
            } as Block,
            {
              type: "p",
              text: `**Optional:** if a client admin also needs to sign in to the Yardstik app directly, add them with [Create an account user](${op("createAccountUser")}) (\`POST /accounts/{accountId}/users\`), using the subaccount's \`id\` as \`accountId\`. This isn't needed for your report view.`,
            } as Block,
          ]
        : [
            { type: "h3", text: "Create account users" } as Block,
            {
              type: "p",
              text: `Once the subaccount is credentialed, call [Create an account user](${op("createAccountUser")}) (\`POST /accounts/{accountId}/users\`), using the subaccount's \`id\` as \`accountId\`, with the client admin's \`email_address\`, \`first_name\` and \`last_name\` (all required). ${userText}`,
            } as Block,
          ]),
    ],
  });

  // ---------- Ordering reports ----------
  const candRows: string[][] = intakeForm
    ? [
        ["first_name", "string", "Required"],
        ["last_name", "string", "Required"],
        ["email", "string", "Required"],
        ["phone", "string", "Optional — will pre-fill field if provided by Platform"],
      ]
    : [
        ["first_name", "string", "Required"],
        ["middle_name", "string", "Recommended — helps SSN trace validation"],
        ["last_name", "string", "Required"],
        ["email", "string", "Required"],
        ["phone", "string", "Required"],
        ["ssn", "string", "Required"],
        ["date_of_birth", "date", "Required"],
        ["address (under addresses array)", "object", "Required"],
        ["↳ line1", "string", "Required"],
        ["↳ line2", "string", "Optional"],
        ["↳ city", "string", "Required"],
        ["↳ state", "string", "Required"],
        ["↳ zip_code", "string", "Required"],
        ...(s.mvr
          ? [
              ["driver_license_number", "string", "Required — your packages include MVR"],
              ["driver_license_state", "string", "Required — your packages include MVR"],
            ]
          : [["driver_license_number / driver_license_state", "string", "Conditional — required only if the selected package includes MVR"]]),
        ...(apiData
          ? [["external_id", "string", "Optional — your own person ID. Use a separate value from the order ID, since one candidate can have several reports."]]
          : []),
      ];
  const reportRows: string[][] = [
    ["account_package_id", "string", "Required"],
    ["candidate_id", "string", "Required"],
    ...(level === "Connect" ? [["allow_invitation", "boolean", "Optional"]] : []),
    ...(isBuild ? [["account_candidate_consented", "boolean", "Required — must be true"]] : []),
    ...(apiData ? [["external_id", "string", "Recommended — your order ID. Returned in Get Report and every report webhook, and in the billing usage report for reconciliation."]] : []),
  ];
  const ordering: Block[] = [
    { type: "h3", text: "Create a candidate" },
    {
      type: "p",
      text: intakeForm
        ? `Call [Create a candidate](${op("createCandidate")}) with basic candidate information. The response includes a candidate \`id\` needed in later calls.`
        : `Collect all candidate information within your own platform and call [Create a candidate](${op("createCandidate")}) with all required information. The response includes a candidate \`id\` needed in later calls.`,
    },
    { type: "table", head: ["Field", "Type", "Solution requirement"], widths: [34, 16, 50], rows: candRows },
    ...(apiData
      ? [
          {
            type: "p",
            text: "**Required fields depend on the package.** Before collecting candidate information, call List all packages with the subaccount API key and read `intake_fields` for the package being ordered: the package-level list, plus each screening's own `intake_fields` (an MVR screening, for example, requires `driver_license_number`). Collect every field marked required at either level; `intake_fields` is the source of truth, and the table above lists the most common fields.",
          } as Block,
        ]
      : []),
  ];
  if (isBuild) {
    ordering.push(
      { type: "h3", text: "Candidate consent" },
      {
        type: "p",
        text: "Because you embed the candidate experience entirely within your own platform, the candidate doesn't interact with Yardstik before a report is run. You are responsible for capturing candidate consent (FCRA disclosure and authorization) on your own platform, prior to report creation. Yardstik does not require proof of consent in the payload, but does require an explicit flag confirming it was obtained: `account_candidate_consented: true` on Create Report.",
      },
      { type: "h3", text: "Retrieving applicable consents" },
      {
        type: "p",
        text: `Because required legal disclosures can vary by candidate location, call [Get Consents](${op("getConsents")}) to retrieve the consent documents for a package and the candidate's location before presenting disclosures in your own consent-capture flow. Parameters: \`account_package_id\` (required), \`candidate_location[state]\` (required, two-letter state), \`candidate_location[city]\` (optional), \`candidate_location[country]\` (optional, defaults to US). The response is an array of consent objects (id, name, title, url, text) to show the candidate as the disclosure language to be signed before the report is created.`,
      },
      {
        type: "callout",
        tone: "info",
        title: "Keep your own consent audit trail",
        text: "Maintain your own audit trail of consent (timestamp, method of capture, etc.) as part of your compliance recordkeeping.",
      },
    );
  }
  ordering.push(
    { type: "h3", text: "Create a report" },
    { type: "p", text: `Clients within your platform can run reports on any created candidate by calling [Create a report](${op("postReport")}).` },
    { type: "table", head: ["Field", "Type", "Solution requirement"], widths: [34, 16, 50], rows: reportRows },
  );
  if (intakeForm) {
    ordering.push(
      { type: "p", text: "The response includes a `meta.apply` URL — the candidate intake form you embed." },
      { type: "h3", text: "Embedding the intake form" },
      {
        type: "p",
        text: "Embed the candidate intake form directly within your product using the `apply` URL returned in the Create Report response, so the candidate can enter their information and provide consent without leaving your product. You can embed it in a standard iframe pointed at the `apply` URL.",
      },
      {
        type: "p",
        text:
          "**Fallback via allow_invitation:** if the candidate doesn't complete the embedded intake form, Yardstik will automatically generate its own invitation and reach out to the candidate directly by email to collect the missing information — you do not need to build any follow-up or reminder logic." +
          (level === "Connect" ? " This can be set to false to avoid Yardstik-generated invitations." : ""),
      },
    );
  } else {
    ordering.push(
      {
        type: "p",
        text: `Report creation does not require re-submitting candidate data: the report references the candidate record by ID, and Yardstik pulls whatever it needs from the candidate on file. If information is missing, Yardstik returns an error message saying what is missing. To fix it, call [Update a candidate](${op("patchCandidateById")}) with the missing information and then call Create Report again.`,
      },
      ...(apiData
        ? [
            {
              type: "p",
              text: "**Billing note:** reports created with `account_candidate_consented: true` count as submitted at creation and are billable once they reach a final status.",
            } as Block,
            {
              type: "p",
              text: "**Duplicate reports:** Yardstik won't create a second report for a candidate while one for the same package is still active in the same subaccount, so the client isn't billed twice. Handle that error with a message such as \"Candidate is already in an active screening.\" Once the first report is complete, a new one can be ordered. Because each client has its own subaccount, a candidate working for two different clients is not blocked.",
            } as Block,
          ]
        : []),
      { type: "p", text: apiData ? "Once a report is created, store the report `id` and candidate `id` and listen for `report.updated` webhooks to track status." : "Once a report is created, store the report `id` and listen for `report.updated` webhooks to track status." },
    );
  }
  sections.push({ id: "ordering", title: "3. Ordering reports", source: `${G} › Ordering Reports`, blocks: ordering });

  // ---------- Report processing ----------
  const considerAction = apiData
    ? "Display NEEDS ATTENTION — the client admin reviews the findings in your product and chooses Proceed or Pre-adverse"
    : level === "Connect"
      ? "Display NEEDS ATTENTION — admin must decide in Yardstik application"
      : level === "Embed"
        ? "Display NEEDS ATTENTION — admin must decide: proceed, pre-adverse, or close"
        : "Display NEEDS ATTENTION — admin must decide in the embedded report: proceed, pre-adverse, or close";
  const statusRows: string[][] = [
    ...(apiData
      ? [["Not Started", "created", "Report is created", "N/A in Build: reports are submitted at creation and no invitation is sent"]]
      : isBuild
      ? [
          ["Not Started", "created", "Report is created", "N/A for admin-initiated reports — no invitation flow is triggered"],
          ["", "expired", "A created report has expired", "N/A for admin-initiated reports — no invitation flow is triggered"],
        ]
      : [
          ["Not Started", "created", "Report created; candidate has not yet completed the intake form or invitation", "Display AWAITING CANDIDATE"],
          ["", "expired", "Candidate did not complete the intake form or invitation before it expired", "Display EXPIRED — a new invitation must be issued to proceed"],
        ]),
    ["Moving Along", "pending", "Screening in process", "Display IN PROGRESS"],
    ["", "queued", "Next screening is waiting to start", "Display IN PROGRESS — only applies in sequential screening"],
    ["", "approved_to_process", "Guardian consent provided", "Display IN PROGRESS — guardian consent provided to process a report for a minor"],
    ["", "pre_adverse", "Admin has initiated pre-adverse action; candidate is in the waiting/response period", apiData ? "Display IN ADVERSE ACTION — watch for a dispute or the end of the waiting period; show Cancel Adverse Action to the client admin" : "Display IN ADVERSE ACTION — report is not final"],
    ["", "processing", "Screening actively running (marked deprecated in the guide; see Questions for Yardstik)", "Display IN PROGRESS"],
    ["Paused", "info_requested", "Something is blocking progress and needs candidate input", "Display PAUSED — blocked until missing information is provided"],
    ["", "pending_approval", "Waiting for guardian consent", "Display PAUSED — guardian consent required if candidate is a minor"],
    ["", "exception", "Data issue blocking report", "Display PAUSED — Yardstik will contact candidate for info"],
    ["", "dispute", "Candidate has disputed findings", "Display PAUSED — see dispute handling"],
    ["Needs attention", "consider", "Something was flagged and needs human review", considerAction],
    ["Done", "clear", "No disqualifying events found", "Display REPORT COMPLETE"],
    ["", "proceed", "Account chose to move forward after a Consider or Pre-Adverse decision", "Display REPORT COMPLETE"],
    ["", "final_adverse", "Adverse action finalized after pre-adverse period", "Display REPORT COMPLETED — adverse"],
    ["", "canceled", "Report was canceled before completion", "Display REPORT CANCELED"],
  ];
  sections.push({
    id: "processing",
    title: "4. Tracking report status",
    source: `${G} › Report Processing`,
    blocks: [
      {
        type: "p",
        text: `Yardstik sends webhooks when report statuses change so you can display statuses in your product. **Recommended approach:** use webhooks as a signal to call [Get a report](${op("getReportById")}).`,
      },
      ...(s.includeStatuses
        ? [
            { type: "table", head: ["Group", "Status", "Description", "Suggested action"], widths: [15, 19, 33, 33], rows: statusRows } as Block,
            { type: "h3", text: "Dispute handling" } as Block,
            {
              type: "bullets",
              items: [
                "Dispute is a distinct operational step, not a terminal state.",
                "Dispute upheld and disqualifying records remain → status returns to consider.",
                "Dispute upheld and no disqualifying records remain → status moves to clear.",
                "Dispute not upheld → status returns to pre_adverse, and the adverse action clock continues toward final_adverse.",
              ],
            } as Block,
          ]
        : [{ type: "p", text: `Full status list: [Report Statuses](${sec("Report-Lifecycle/Report-Statuses")}).` } as Block]),
      ...(apiData
        ? ([
            { type: "p", text: "A dispute can change the findings, so replace what you display with the latest Get Report response after every status change." },
            { type: "h3", text: "Your own notifications" },
            {
              type: "bullets",
              items: [
                "**Client admins:** notified on status changes, with access to the full report in your product.",
                "**Other managers:** notified at the status level only (for example \"Clear\" or \"Consider: consult with the client admin\"), with no report details or findings.",
              ],
            },
            { type: "h3", text: "Info requests" },
            {
              type: "p",
              text: "If Yardstik needs more information from a candidate after the report is running, the report moves to `info_requested` and you receive a `report.updated` webhook. The request details (what's needed, when it expires) are handled in Yardstik's process and aren't available in the API. Yardstik emails the candidate; display PAUSED until the report moves forward.",
            },
            { type: "h3", text: "Webhook reliability" },
            {
              type: "bullets",
              items: [
                "**Retries:** up to 7 attempts over about 32 hours if a delivery fails.",
                "**Respond fast:** return a 2xx right away and process events asynchronously.",
                "**Order and duplicates:** events can arrive out of order or more than once, so deduplicate on the event `id`.",
                "**Current data:** fetch the current report from `resource_url`.",
                "**Signature:** every webhook is signed in the `x-yardstik-webhook-signature` header.",
              ],
            },
          ] as Block[])
        : []),
    ],
  });

  // ---------- Viewing reports ----------
  const viewing: Block[] = linkOut
    ? [
        {
          type: "p",
          text: "Link out to the candidate report within the Yardstik application, where the client admin views the full report and takes any action on it. Your product shows each report's status using the mapping above; the report itself is not rendered in your product.",
        },
        { type: "h3", text: "Getting the report link" },
        {
          type: "p",
          text: `When a status webhook arrives, call [Get a report](${op("getReportById")}) with the report id stored from Create Report. The link is in \`meta.report_url\`.`,
        },
        { type: "h3", text: "Linking out" },
        {
          type: "bullets",
          items: [
            "Display the report link when there are results to review (consider, clear, proceed, pre_adverse, final_adverse).",
            "When the link is opened, the admin is prompted to log in to the Yardstik application. Only users on that client's subaccount can view the report.",
            "Status changes the admin makes within Yardstik (proceed, pre-adverse, cancel adverse action) come back to you as report status webhooks, so your displayed status stays in sync without extra logic.",
          ],
        },
        { type: "h3", text: "Taking action on a report" },
        {
          type: "p",
          text: "When findings include results that may disqualify the candidate, the report status moves to consider. This gives the organization the opportunity to review the report and decide whether the candidate will proceed. Decisioning takes place within the Yardstik application.",
        },
      ]
    : apiData
      ? [
          {
            type: "p",
            text: `Retrieve results with [Get a report](${op("getReportById")}) (\`GET /reports/{reportId}\`), authenticated with the client's subaccount API key, and display them in your own report view. Yardstik stays the system of record: refresh from Get Report on every \`report.updated\` webhook rather than editing or building on results you stored earlier.`,
          },
          { type: "h3", text: "Report fields" },
          {
            type: "table",
            head: ["Field", "Type", "How you use it"],
            widths: [28, 18, 54],
            rows: [
              ["id", "string (UUID)", "The report id, used in every later report call"],
              ["external_id", "string", "Your order ID, to match the report to your order"],
              ["candidate_id", "string (UUID)", "**Required for Proceed**"],
              ["status", "string", "Drives the status you display"],
              ["package_name", "string", "Display: the package the candidate was screened under"],
              ["submitted_at, completed_at", "string (timestamp)", "Display: report timeline; completed_at stays null until a final status"],
              ["candidate", "object", "Display: name, address, contact details, and masked SSN and date of birth"],
              ["report_url", "string", "Signed PDF link that expires within an hour. Get a fresh one from Get Report each time; don't store it. Null until results are ready."],
              ["report_screenings", "array of objects", "One entry per screening in the package"],
              ["↳ name, label", "string", "Display: screening name"],
              ["↳ status", "string", "Display: status of that screening"],
              ["↳ records", "array of objects", "Display: the screening's findings (category, messages). The API reference marks records as deprecated; see Questions for Yardstik."],
              ["↳ adverse_action_reasons", "array of objects", "The findings the client admin can select for pre-adverse action (description, date). Null while the screening runs; empty when there's nothing to select."],
              ["↳ report_url", "string", "PDF for this screening"],
              ["adverse_action_id", "string (UUID)", "Set once pre-adverse action starts. **Required to cancel adverse action.** Returns to null after a cancel."],
              ["adverse_action_settings ↳ mandatory_selection_of_violations", "boolean", "When true, the client admin must select at least one finding to start pre-adverse action"],
              ["adjudication", "string or null", "Records the client admin's decision (blank until a decision is made)"],
              ["adverse_action", "object", "Present only while an adverse action is active: id, status, expires_at and violations. Use for the waiting-period view."],
              ["adverse_actions", "array of objects", "Every adverse action on the report, including canceled ones. Use for your decision history."],
              ["comments", "array of objects", "Yardstik's log of decisions (for example Pre adverse and Canceled)"],
            ],
          },
          { type: "h3", text: "Report documents" },
          {
            type: "p",
            text: `Documents attached to a report, such as a driver's license image or proof of employment, are listed with [List report documents](${op("getReportDocuments")}) (\`GET /reports/{report_id}/documents\`). Each has a \`url\` and a \`document_type\`. You only need this if your packages include screenings that collect documents.`,
          },
          { type: "h3", text: "Storing and displaying report data" },
          { type: "p", text: "Because you store and display consumer report information in your own UI, your report view should meet these requirements:" },
          {
            type: "bullets",
            items: [
              "**Access:** show report contents only to users with a permissible purpose, normally the client admins who make hiring decisions. Other managers see status only.",
              "**Accuracy:** show findings as Yardstik returns them and link to the report PDF. Don't filter, summarize or reword results.",
              "**Current data:** refresh from Get Report on every `report.updated`, since disputes and corrections can change results.",
              "**Security:** encrypt stored report data and candidate identifiers, and show only masked SSN, date of birth and license numbers.",
              "**Retention:** set a retention period for stored report data.",
              "**PDF copies:** you can download the PDF from `report_url` and store it. Download it again after every `report.updated`, replace the old copy and never show an older version, since Yardstik regenerates the PDF when a decision is made.",
            ],
          },
          { type: "h3", text: "Taking action on a report" },
          {
            type: "p",
            text: "When findings may disqualify a candidate, the report moves to consider and the client admin reviews it in your product. You send the decision to Yardstik through the API. Adverse action never starts without a client decision.",
          },
          {
            type: "table",
            head: ["Decision", "Call", "What happens"],
            widths: [20, 36, 44],
            rows: [
              [
                "**Proceed** (results don't disqualify)",
                `[Proceed a report](${op("proceedACandidateReport")}): \`PATCH /candidates/{candidateId}/approve_by_report\` with \`report_id\` in the body (both required; \`candidateId\` is the \`candidate_id\` from Get Report)`,
                "The report must be in consider. It moves to proceed, and Yardstik sends a `report.updated` webhook.",
              ],
              [
                "**Pre-adverse** (results disqualify)",
                `[Create an Adverse Action](${op("createAAReportById")}): \`POST /reports/{reportId}/adverse_actions\` with \`violations\`: the findings the client admin selected, each with a required \`description\` copied from \`adverse_action_reasons\``,
                "Build the violations list from `adverse_action_reasons`, not from `records[].violations`. The report moves to pre_adverse and Yardstik sends the pre-adverse notice to the candidate. The response includes the adverse action's `id` and `expires_at`, the end of the waiting period, which you can show the client admin.",
              ],
              [
                "**Cancel adverse action** (decision reversed during the waiting period)",
                `[Cancel an Adverse Action](${op("cancelAAReportById")}): \`PATCH /adverse_actions/{adverse_action_id}/cancel\` with the \`adverse_action_id\` from Get Report`,
                "Yardstik sends the candidate a cancellation notice. The report returns to consider, `adverse_action_id` goes back to null, and the client admin can start pre-adverse action again. The canceled action stays in `adverse_actions`.",
              ],
            ],
          },
          {
            type: "p",
            text: `The waiting period is an account setting; the API reference notes the FCRA minimum is 7 days and that Yardstik runs the adverse action process, including the candidate notices ([Adverse Action](${sec("Report-Lifecycle/Adverse-Action")})). Some adverse action settings are adjustable today, including CC/BCC recipients, state notices and the waiting period.`,
          },
          {
            type: "callout",
            tone: "info",
            title: "Keep your own decision record",
            text: "Each decision changes the report's status and sends a `report.updated` webhook with the status, a timestamp and your `external_id`; storing these gives you a timestamped log. Because you call the API with the subaccount key, Yardstik doesn't know which of your users made a decision (its comment log credits the subaccount admin), so also log the user, the decision and the time in your product.",
          },
        ]
      : [
        {
          type: "p",
          text: `Use the Yardstik Embeddable SDK (\`@yardstik/embeddable-sdk\`) to embed the candidate report directly within your platform, rather than linking out to the Yardstik application ([Embeddable Views](${sec("Embeddable-Views")})).`,
        },
        { type: "h3", text: "Setup" },
        {
          type: "steps",
          items: [
            "**Install the SDK** — `npm i @yardstik/embeddable-sdk`",
            `**Obtain a JWT** — your backend posts to [Get a JWT](${op("getWebToken")}) (\`POST /web_tokens\`), authenticated with your API token, with the account user's email as \`user_email\`.`,
            "**Create the report iframe instance**, passing `token` (the JWT), `reportId` (from the Create Report response), `container` (the HTML element the iframe attaches to) and `domain` (the Yardstik domain to call); optional `width`, `height`, `fullScreen`.",
          ],
        },
        { type: "h3", text: "Handling iframe events" },
        {
          type: "bullets",
          items: [
            "**loaded** — fires once the embedded report has fully rendered. Use it to reveal the iframe and hide a loading state.",
            "**expiration** — fires when the JWT expires. Your frontend should request a fresh JWT from your backend and refresh the session.",
            "**Cleanup** — call `.destroy()` on the iframe instance to remove it from the page (e.g. when an admin navigates away).",
          ],
        },
        { type: "h3", text: "Taking action on a report" },
        {
          type: "p",
          text: "When findings include results that may disqualify the candidate, the report status moves to consider. While a report is in consider status, Yardstik exposes two actions within the report iframe: proceed and pre_adverse.",
        },
        {
          type: "bullets",
          items: [
            "If the results do not disqualify the candidate, choose proceed.",
            "If the candidate is disqualified, choose pre_adverse and specify which findings factored into the decision. This moves the report to pre_adverse and initiates the FCRA-required Adverse Action process.",
            "During the adverse action window, a **Cancel Adverse Action** option is available in the report iframe if the decision needs to be reversed.",
          ],
        },
      ];
  sections.push({
    id: "viewing",
    title: linkOut
      ? "5. Viewing reports: link out to Yardstik"
      : apiData
        ? "5. Report results by API, in your own report view"
        : "5. Viewing reports: embedded in your product",
    source: apiData ? `${G} › Retrieving Report Results; Taking Action on a Report` : `${G} › Retrieving Reports; Taking Action on a Report`,
    blocks: viewing,
  });

  // ---------- API call sequence ----------
  type Call = [string, string, string, string];
  const calls: Call[] = [
    ["Once", "GET /packages", "List platform packages (parent-level key). Use `id`, not `package_id`.", op("getPackages")],
    ["Once", "Webhook URL + signing", "One webhook URL for all subaccounts; register event types (`sub_account.active`, report status events).", sec("Using-Webhooks")],
    ["Per client", "POST /sub_accounts", `Create the client's subaccount; \`paid_by: "${paidBy}"\` on each package${isBuild ? "; `create_api_key: true`" : ""}.`, op("createSubaccount")],
    ["Per client", "webhook: sub_account.active", "Subaccount credentialed; enable ordering.", sec("Platforms-and-Subaccounts/Credentialing-Subaccounts")],
    ...(apiData
      ? ([
          ["Per client", "POST /accounts/{accountId}/logo", "Set the subaccount's logo (authenticated as the subaccount); candidate emails are co-branded with it.", op("updateAccountLogo")],
          ["Per client", "GET /packages (subaccount key)", "Store the subaccount's own package ids and their `intake_fields`.", op("getPackages")],
          ["Optional", "POST /accounts/{accountId}/users", "Only if a client admin also needs to sign in to the Yardstik app.", op("createAccountUser")],
        ] as Call[])
      : ([["Per client", "POST /accounts/{accountId}/users", linkOut ? "One account user per client admin (their Yardstik login)." : "Account user whose email is the JWT `user_email`.", op("createAccountUser")]] as Call[])),
    ["Per candidate", "POST /candidates", intakeForm ? "Basic candidate info (name, email, optional phone)." : "All candidate info collected in your UI.", op("createCandidate")],
    ...(isBuild
      ? ([["Per candidate", "GET /consents", "Consent documents for the package and candidate location; capture consent in your UI.", op("getConsents")]] as Call[])
      : []),
    ["Per candidate", "POST /reports", isBuild ? "Order the report with `account_candidate_consented: true`." : "Order the report; embed `meta.apply` in an iframe.", op("postReport")],
    ...(isBuild
      ? ([["If data is missing", "PATCH /candidates/{candidate_id}", "Add the missing information, then Create Report again.", op("patchCandidateById")]] as Call[])
      : []),
    ["On each status webhook", "GET /reports/{reportId}", linkOut ? "Refresh status; show `meta.report_url` link when there are results to review." : apiData ? "Refresh status, findings and the PDF link in your own report view." : "Refresh status shown in your product.", op("getReportById")],
    ...(apiData
      ? ([
          ["If packages collect documents", "GET /reports/{report_id}/documents", "Documents attached to the report (url, document_type).", op("getReportDocuments")],
          ["Client admin: Proceed", "PATCH /candidates/{candidateId}/approve_by_report", "Report in consider moves to proceed.", op("proceedACandidateReport")],
          ["Client admin: Pre-adverse", "POST /reports/{reportId}/adverse_actions", "Start adverse action with the selected `adverse_action_reasons` as `violations`.", op("createAAReportById")],
          ["Client admin: Cancel", "PATCH /adverse_actions/{adverse_action_id}/cancel", "Reverse the decision during the waiting period; report returns to consider.", op("cancelAAReportById")],
        ] as Call[])
      : !linkOut
        ? ([["When an admin opens a report", "POST /web_tokens", "Get a JWT for the account user's email; render the report with the Embeddable SDK.", op("getWebToken")]] as Call[])
        : []),
  ];
  const apiBlocks: Block[] = [
    {
      type: "table",
      head: ["When", "Call", "Purpose", "Docs"],
      widths: [16, 26, 40, 18],
      rows: calls.map(([when, call, purpose, url]) => [when, `\`${call}\``, purpose, `[Reference](${url})`]),
    },
    {
      type: "p",
      text: apiData
        ? "Per-client calls (packages, candidates, consents, reports and decisions) use the client's subaccount API key, server-side only."
        : "Which API key to use for each per-client call (platform key or the subaccount's key) isn't spelled out in the guides; see Questions for Yardstik.",
    },
  ];
  if (s.includeRequests) {
    const addr = { line1: "<street number & name>", line2: "<suite/unit, optional>", city: "<city>", state: "<2-letter state>", zip_code: "<5-digit zip>" };
    apiBlocks.push(
      { type: "h3", text: "Sample requests (staging; placeholders in angle brackets)" },
      { type: "code", title: "List all packages", text: request("GET", "/packages", undefined, "parent-level API key") },
      {
        type: "code",
        title: "Create a subaccount",
        text: request("POST", "/sub_accounts", {
          account_name: "<client name, as it appears in candidate communication>",
          account_packages: [{ id: "<package id from GET /packages>", paid_by: paidBy }],
          address: addr,
          company_phone_number: "<E.164, e.g. +14155552671>",
          ...(isBuild ? { create_api_key: true } : {}),
          ein: "<EIN>",
          email_address: "<Yardstik admin email>",
          first_name: "<Yardstik admin first name>",
          last_name: "<Yardstik admin last name>",
          legal_business_name: "<legal business name>",
          legal_entity_type: "<optional>",
          state_of_incorporation: "<optional>",
          support_email_address: "<support email>",
          support_phone: "<E.164>",
          url: "<company URL>",
        }),
      },
      ...(apiData
        ? [
            {
              type: "code",
              title: "List the subaccount's packages (subaccount key)",
              text: request("GET", "/packages", undefined, "subaccount API key: store each package id and its intake_fields"),
            } as Block,
          ]
        : []),
      {
        type: "code",
        title: apiData ? "Create an account user (optional)" : "Create an account user",
        text: request("POST", "/accounts/<subaccount id>/users", {
          email_address: "<client admin email>",
          first_name: "<first name>",
          last_name: "<last name>",
        }),
      },
      {
        type: "code",
        title: "Create a candidate",
        text: request(
          "POST",
          "/candidates",
          intakeForm
            ? { first_name: "<first name>", last_name: "<last name>", email: "<email>", phone: "<optional, pre-fills the form>" }
            : {
                first_name: "<first name>",
                middle_name: "<recommended>",
                last_name: "<last name>",
                email: "<email>",
                phone: "<phone>",
                ssn: "<SSN>",
                date_of_birth: "<date of birth>",
                addresses: [{ line1: "<street>", line2: "<optional>", city: "<city>", state: "<state>", zip_code: "<zip>" }],
                ...(s.mvr ? { driver_license_number: "<licence number>", driver_license_state: "<2-letter state>" } : {}),
              },
        ),
      },
      ...(isBuild
        ? [
            {
              type: "code",
              title: "Get consents",
              text: `GET ${STAGING}/consents?account_package_id=<account package id>&candidate_location[state]=<2-letter state>\nAuthorization: Account <API_KEY>`,
            } as Block,
          ]
        : []),
      {
        type: "code",
        title: "Create a report",
        text: request("POST", "/reports", {
          account_package_id: "<account package id>",
          candidate_id: "<candidate id>",
          ...(level === "Connect" ? { allow_invitation: true } : {}),
          ...(isBuild ? { account_candidate_consented: true } : {}),
          ...(apiData ? { external_id: "<your order id>" } : {}),
        }),
      },
      { type: "code", title: "Get a report", text: request("GET", "/reports/<report id>") },
      ...(apiData
        ? [
            {
              type: "code",
              title: "Proceed (client admin decision)",
              text: request("PATCH", "/candidates/<candidate id>/approve_by_report", { report_id: "<report id>" }),
            } as Block,
            {
              type: "code",
              title: "Start pre-adverse action (client admin decision)",
              text: request("POST", "/reports/<report id>/adverse_actions", {
                violations: [{ description: "<description copied from the selected adverse_action_reasons entry>" }],
              }),
            } as Block,
            {
              type: "code",
              title: "Cancel adverse action (during the waiting period)",
              text: request("PATCH", "/adverse_actions/<adverse_action_id from Get Report>/cancel"),
            } as Block,
          ]
        : []),
      ...(!linkOut && !apiData
        ? [
            { type: "code", title: "Get a JWT (from your backend)", text: request("POST", "/web_tokens", { user_email: "<account user email>" }) } as Block,
            {
              type: "code",
              title: "Embed the report (your frontend)",
              text: [
                "import { Yardstik } from '@yardstik/embeddable-sdk';",
                "",
                "const yardstikReport = new Yardstik.CandidateReportIframe({",
                "  token: myToken,          // JWT from POST /web_tokens",
                "  reportId: myReportId,    // from the Create Report response",
                "  container: containerRef.current,",
                "  domain: myDomain,        // the Yardstik domain to call",
                "});",
                "yardstikReport.on('loaded', () => setIframeReady(true));",
                "yardstikReport.on('expiration', () => setTokenExpired(true)); // fetch a fresh JWT",
                "// yardstikReport.destroy() when the admin leaves the page",
              ].join("\n"),
            } as Block,
          ]
        : []),
    );
  }
  sections.push({
    id: "api",
    title: "6. API calls in order",
    source: `${G}; API reference (${data.swagger_title} ${data.swagger_version})`,
    blocks: apiBlocks,
  });

  // ---------- Webhook list ----------
  if (s.includeWebhookList) {
    sections.push({
      id: "webhooks",
      title: "7. Webhook event types",
      source: "API reference › Using Webhooks › Listen for Webhook Events",
      blocks: [
        {
          type: "p",
          text: `The guide relies on \`sub_account.active\` and report status webhooks${isBuild ? " (`report.updated`)" : ""}${candidatePays ? "; with candidate-paid packages, `candidate.paid` fires when payment succeeds" : ""}. Full list:`,
        },
        {
          type: "table",
          head: ["Event", "Published when"],
          widths: [30, 70],
          rows: (data.webhooks as string[][]).map(([name, what]) => [`\`${name}\``, what]),
        },
      ],
    });
  }

  // ---------- Candidate communications & staging (API report data) ----------
  if (apiData) {
    sections.push({
      id: "comms",
      title: "Candidate communications in this workflow",
      source: `${G} › Candidate Communications`,
      blocks: [
        {
          type: "p",
          text: "Yardstik's invitation, invitation reminders and \"we're processing your report\" emails are not sent in this workflow. Tell candidates in your onboarding that they may receive emails from Yardstik, the client's consumer reporting agency.",
        },
        { type: "h3", text: "Sent by Yardstik as the CRA" },
        {
          type: "bullets",
          items: [
            "**Adverse impact notice:** when a report moves to consider, Yardstik notifies the candidate at the same time as, or before, the client.",
            "**Copy of the completed report:** sent to every candidate.",
            "**Info requests:** when Yardstik needs more information from the candidate to finish the report.",
            "**Adverse action notices:** pre-adverse, final adverse and cancellation, after the client admin starts the process in your product.",
            "**Disputes:** handled by Yardstik.",
            "**Other required emails:** one-time sign-in codes to view reports, and guardian consent requests if minors are screened.",
          ],
        },
        {
          type: "p",
          text: "Emails come from support@yardstik.com, display as \"Yardstik,\" reference the client's name in the subject line and are co-branded with the subaccount's logo. The subaccount's support email appears in every candidate email footer. Candidates contact Yardstik about their report or a dispute, and the client's support email about the job or hiring decision.",
        },
      ],
    });
    sections.push({
      id: "staging",
      title: "Testing in staging",
      source: `${G} › Testing in Staging`,
      blocks: [
        {
          type: "bullets",
          items: [
            "**Test configuration:** after you create a staging subaccount through the API, Yardstik sets it up to return test results as well as credentialing it. Without the test settings for each screening in the package, reports stay in queued or processing.",
            "**Test SSNs:** `111-22-3333` returns clear and `333-22-1111` returns consider, usually within a few minutes.",
            "**Other statuses:** info_requested, dispute and final_adverse have no test SSN; Yardstik moves a report into those statuses by hand on request.",
          ],
        },
      ],
    });
  }

  // ---------- Responsibilities & white-labeling ----------
  sections.push({
    id: "whitelabel",
    title: "What Yardstik handles, and what isn't white-labeled",
    source: "Yardstik white-labeling reference (subject to confirmation)",
    blocks: [
      {
        type: "callout",
        tone: "warn",
        title: "Subject to confirmation",
        text: "White-labeling details are subject to confirmation with your Yardstik contact. A partner can own most of the experience, but not the points where Yardstik must act, or be named, as the consumer reporting agency (CRA).",
      },
      { type: "h3", text: "Yardstik-hosted in this setup" },
      {
        type: "bullets",
        items: [
          intakeForm ? "The candidate intake form (embedded iframe) and its follow-up invitation emails." : "Nothing candidate-facing before the report runs: you host data collection and consent.",
          linkOut
            ? "The full report and all decisions, in the Yardstik application behind a Yardstik login."
            : apiData
              ? "Nothing in the report view: you build it from the API. Yardstik generates the report PDF (`report_url`) and runs the adverse action process and its notices after your client's decision."
              : "The report view and decision actions, inside the embedded report iframe.",
          "Subaccount credentialing review by Yardstik's onboarding team.",
          "Disputes, run by Yardstik as the CRA.",
        ],
      },
      { type: "h3", text: "Can be white-labeled or partner-owned today" },
      {
        type: "table",
        head: ["Item", "How"],
        widths: [30, 70],
        rows: [
          ["Candidate invitation and reminders", "Can be suppressed: by collecting consent yourself (the Build approach), or by Yardstik not sending invitations while you deliver the intake link yourself. Ask your Yardstik contact how this is configured."],
          ["\"We're processing your report\" email", "Suppressed automatically when the account collected consent itself."],
          ["Information request emails", "Can be set to account-managed with Yardstik's notifications off; you notify the candidate, driven by the report.updated webhook."],
          ["Logo and colours", "Account and subaccount branding applies to candidate emails, the candidate profile app and the dashboard. The logo can be set by API when the subaccount is created."],
          ["Disclosure and authorization presentation", "You can collect consent in your own UI and certify it. Yardstik compliance wants Yardstik's consent documents used, matched to the subaccount's permissible purpose."],
          ["Status and results", "You can show these in your own UI from the API and webhooks."],
        ],
      },
      { type: "h3", text: "Cannot be white-labeled" },
      {
        type: "table",
        head: ["Item", "Why"],
        widths: [36, 64],
        rows: [
          ["\"Consider\" email to the candidate", "One of Yardstik's own obligations as the CRA; always sent."],
          ["\"Clear\" email when the candidate asked for a copy of their report", "Never suppressed if the box is checked."],
          ["CRA identity in adverse action notices", "The notice must give the CRA's name, address and toll-free number, and say the CRA did not make the decision."],
          ["Summary of Rights, state notices and an unredacted report copy at pre-adverse", "Required content; cannot be reworded or dropped."],
          ["Disputes", "Yardstik must run the dispute process as the CRA."],
          ["One-time passcodes and payment receipts", "Always sent by Yardstik when the candidate uses the Yardstik intake form or pays."],
          ["Guardian consent for minors", "Required to process the report; avoidable only by not screening candidates under 18."],
          ["The final report", "Yardstik's working position is that it must carry Yardstik's name as the CRA."],
        ],
      },
      { type: "h3", text: "Not available today" },
      {
        type: "bullets",
        items: [
          "Opting out of Yardstik's adverse action emails, or customizing a section of them (planned). The required content applies whoever sends.",
          "Opting out of the \"Clear\" email when the copy box is not checked.",
          "Sending email from your own domain (no decision yet).",
          "Partner-level branding, as opposed to per-subaccount branding (under review).",
          "Suppressing the subaccount owner \"welcome\" and \"join\" emails.",
        ],
      },
    ],
  });

  // ---------- FAQ ----------
  if (s.includeFaq) {
    const faq: [string, string][] = [
      [
        "Do our clients' admins need a Yardstik login?",
        linkOut
          ? "Yes. Each client admin who views or acts on reports needs a Yardstik account user; it's the login they use when they follow the report link to the Yardstik application. (Connect guide › Create Account Users)"
          : apiData
            ? "No. You read reports and submit decisions with the subaccount API key, and your own permissions decide who sees full reports. Add an account user only if an admin also wants to sign in to the Yardstik app. (Build (API report data) guide › Report Access)"
          : isBuild
            ? "No separate setup: account users do not need to set up a Yardstik account. Creating an account user on the subaccount allows report access, and its email is used to request the JWT for the embedded report. (Build guide › Create Account Users)"
            : "You create an account user per subaccount; its email is the `user_email` used to request the JWT that displays the embedded report. (Embed guide › Create Account Users)",
      ],
      [
        "Who captures the candidate's consent?",
        intakeForm
          ? "The candidate provides consent in Yardstik's embedded intake form, without leaving your product. (Embedding the Intake Form)"
          : "You do, in your own UI, before creating the report, using the documents from Get Consents; then you send `account_candidate_consented: true` and keep your own audit trail. (Build guide › Candidate Consent)",
      ],
      [
        "What if the candidate doesn't finish?",
        intakeForm
          ? "Yardstik automatically sends its own invitation by email to collect the missing information; you don't build reminder logic. (Fallback via allow_invitation)"
          : "Your UI collects everything up front. If something is missing when you order, the Build guide says Yardstik returns an error naming it; update the candidate and order again. (See Questions for Yardstik.)",
      ],
      [
        "Where are adverse action decisions made?",
        linkOut
          ? "In the Yardstik application. Decisions made there come back to you as report status webhooks. (Taking Action on a Report)"
          : apiData
            ? "In your own report view. Your product sends Proceed, Pre-adverse and Cancel Adverse Action to Yardstik by API; Yardstik then runs the adverse action process and its candidate notices. Log which of your users made each decision. (Taking Action on a Report)"
            : "In the embedded report: proceed or pre_adverse while the report is in consider, and Cancel Adverse Action during the adverse action window. (Taking Action on a Report)",
      ],
      [
        "Who pays, and how is it set?",
        `With \`paid_by\` on each package when you create the subaccount: \`account\` bills the client, \`candidate\` asks the candidate to pay in the intake form before the report starts. Your choice: \`${paidBy}\`. (API reference › Platforms and Subaccounts)`,
      ],
      ...(apiData
        ? ([
            [
              "Can we store report results in our system?",
              "Yes, with care: show results only to users with a permissible purpose, show findings exactly as returned, refresh on every report.updated, encrypt stored data, set a retention period, and replace any stored PDF after every update. (Storing and Displaying Report Data)",
            ],
          ] as [string, string][])
        : []),
      ["How do we know which client a webhook is for?", "Parse the `account_id` field in the payload after validating the signature. (Configure Webhooks)"],
      ["Which package ID do we use?", "The `id` from List all packages, never `package_id`. (Get Package IDs)"],
      ["When can a new client start ordering?", "After Yardstik credentials the subaccount and sends the `sub_account.active` webhook. (Credentialing)"],
      ["What does it cost, and how long do reports take?", "Pricing and turnaround times aren't covered in the implementation guides or API reference. Ask your Yardstik contact."],
      ["Is this legal or compliance advice?", "No. This document describes how the integration works. Confirm FCRA, consent and adverse action obligations with Yardstik's team and your own counsel."],
    ];
    sections.push({
      id: "faq",
      title: "FAQ",
      source: `${G}; API reference`,
      blocks: faq.flatMap(([q, a]) => [{ type: "h3", text: q } as Block, { type: "p", text: a } as Block]),
    });
  }

  // ---------- Questions for Yardstik ----------
  const questions: string[] = [
    "Which report status should we treat as the active 'in progress' state, pending or processing? The implementation guide marks processing as deprecated; the API reference marks pending as deprecated.",
    "Which of ys_qa_review, on_hold, closed, pass and fail can occur for our packages, and how should we display them? They're in the API reference but not the guide's status table.",
    "When we create a subaccount for a client, who presents and collects the Yardstik agreements: us before the API call, or Yardstik by email to the subaccount owner during credentialing?",
    ...(apiData
      ? []
      : [
          "Which API key should we use for per-client calls (account users, candidates, reports): the platform key or the subaccount's key?",
          "Should Create Report (and Get Consents) use the subaccount's own package ids from List all packages with the subaccount key, rather than the parent package ids used in Create Subaccount?",
        ]),
  ];
  if (intakeForm) {
    questions.push(
      "For an embedded-intake integration (no account_candidate_consented), does allow_invitation control whether Yardstik emails the candidate, and can we turn those emails off? The API reference says it only applies with account_candidate_consented: true.",
    );
  }
  if (isBuild) {
    questions.push(
      "Is candidate-consented ordering (account_candidate_consented) enabled on our account and subaccounts, or do we need to request it?",
      "Will a report with missing candidate data return an error or trigger a Yardstik invitation, and how is allow_invitation set for our account?",
    );
  }
  if (isBuild && candidatePays) {
    questions.push("Can candidate-paid packages (paid_by: candidate) be used when we collect candidate data and consent ourselves? Where would the candidate pay?");
  }
  if (apiData) {
    questions.push(
      "How should our own report view identify Yardstik as the consumer reporting agency? (Yardstik's working position is that the final report carries Yardstik's name as the CRA.)",
      "The API reference marks report_screenings[].records as deprecated. Should our report view show findings from records, from adverse_action_reasons, or link to the PDF?",
    );
  }
  if (linkOut) {
    questions.push("Confirm that meta.report_url (link to the report in the Yardstik dashboard) is the link to show admins, not the top-level report_url used for PDF downloads.");
  }
  questions.push("What are the pricing and typical turnaround times for our packages?");
  sections.push({
    id: "questions",
    title: "Questions to confirm with Yardstik",
    source: "Where the guides and the API reference disagree, or don't say",
    blocks: [{ type: "steps", items: questions }],
  });

  // ---------- Next steps ----------
  sections.push({
    id: "next",
    title: "Next steps",
    blocks: [
      {
        type: "steps",
        items: [
          "Share this document with your Yardstik contact and go through the questions above.",
          "Yardstik creates your parent account (staging and production) with your legal business info, owner contact and desired packages.",
          "Create staging and production API keys, set up your webhook URL and signature key.",
          "Build client onboarding (subaccount, credentialing webhook, account users), then ordering and status tracking, then report viewing.",
          "Test end to end in staging before going live.",
        ],
      },
    ],
  });

  return {
    title: `Yardstik ${label} integration plan`,
    level,
    levelLabel: label,
    levelTitle: apiData ? API_DATA_TITLE : LEVEL_TITLES[level],
    fileSlug: apiData ? "build-api-report-data" : level.toLowerCase(),
    summary: [
      { label: "Candidate data", value: OPTION_TEXT.intake[s.intake] },
      { label: "Report viewing", value: OPTION_TEXT.reportView[s.reportView] },
      { label: "Billing", value: OPTION_TEXT.billing[s.billing] },
      ...(s.intake === "api" ? [{ label: "Driving records (MVR)", value: s.mvr ? "Included in packages" : "Not included" }] : []),
    ],
    warnings,
    sections,
    generatedOn: today.toISOString().slice(0, 10),
  };
}
