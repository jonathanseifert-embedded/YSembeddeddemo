/**
 * Assembles an implementation document for the options a visitor picks.
 * All wording comes from sources/guides/*.md, sources/decisions.md, sources/white-label.md
 * and the API spec (via lib/generated/knowledge.json). Keep it in step with those files.
 */
import knowledge from "../generated/knowledge.json";
import type { Block, BuiltDocument, Section, Selection } from "./types";

const DOCS = "https://developer.yardstik.com";
const STAGING = (knowledge.generated_from.servers.find((s: { url: string }) => /staging/.test(s.url)) ?? { url: "" }).url;
const PRODUCTION = (knowledge.generated_from.servers.find((s: { url: string }) => !/staging/.test(s.url)) ?? { url: "" }).url;

/** Docs link for an operationId, checked against the API spec. */
function op(id: string): string {
  const o = knowledge.lookup.operations.find((x) => x.operationId === id);
  if (!o) throw new Error(`Unknown operationId ${id}`);
  return o.docs_url;
}
/** Docs link for a long-form section id, checked against the API spec. */
function sec(id: string): string {
  const s = knowledge.lookup.sections.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown doc section ${id}`);
  return s.url;
}

export const OPTION_TEXT = {
  intake: {
    yardstik_form: "Candidates enter their information in Yardstik's intake form, embedded in your product",
    api: "You collect candidate information in your own UI and send it by API",
  },
  reportView: {
    link_out: "Client admins open reports in the Yardstik app (link out, Yardstik login)",
    embedded: "Reports are shown inside your product (embedded report)",
  },
  billing: {
    client: "Billed to the client (paid_by: account)",
    candidate: "Paid by the candidate (paid_by: candidate)",
  },
} as const;

export function levelFor(s: Pick<Selection, "intake" | "reportView">): "Connect" | "Embed" | "Build" | null {
  if (s.intake === "yardstik_form" && s.reportView === "link_out") return "Connect";
  if (s.intake === "yardstik_form" && s.reportView === "embedded") return "Embed";
  if (s.intake === "api" && s.reportView === "embedded") return "Build";
  return null;
}

export const LEVEL_TITLES = {
  Connect: "Embedded Intake + Link Out Reports",
  Embed: "Embedded Intake + Embedded Reports",
  Build: "Embedded Candidate Data + Embedded Reports",
} as const;

/** Why a combination cannot be generated, or null if it can. */
export function unsupportedReason(s: Selection): string | null {
  if (levelFor(s) === null) {
    return "Collecting candidate data in your own UI while client admins view reports in the Yardstik app isn't one of the documented integration levels. The Build guide pairs API candidate input with embedded reports. Choose the embedded report view, or ask your Yardstik contact whether this combination is supported.";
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
  const G = `${level} guide`;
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
        text: `These choices match the **${level}** integration level, documented in Yardstik's "${LEVEL_TITLES[level]}" implementation guide.`,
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
      { type: "h3", text: "Create account users" },
      {
        type: "p",
        text: `Once the subaccount is credentialed, call [Create an account user](${op("createAccountUser")}) (\`POST /accounts/{accountId}/users\`), using the subaccount's \`id\` as \`accountId\`, with the client admin's \`email_address\`, \`first_name\` and \`last_name\` (all required). ${userText}`,
      },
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
      ];
  const reportRows: string[][] = [
    ["account_package_id", "string", "Required"],
    ["candidate_id", "string", "Required"],
    ...(level === "Connect" ? [["allow_invitation", "boolean", "Optional"]] : []),
    ...(isBuild ? [["account_candidate_consented", "boolean", "Required — must be true"]] : []),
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
      { type: "p", text: "Once a report is created, store the report `id` and listen for `report.updated` webhooks to track status." },
    );
  }
  sections.push({ id: "ordering", title: "3. Ordering reports", source: `${G} › Ordering Reports`, blocks: ordering });

  // ---------- Report processing ----------
  const considerAction =
    level === "Connect"
      ? "Display NEEDS ATTENTION — admin must decide in Yardstik application"
      : level === "Embed"
        ? "Display NEEDS ATTENTION — admin must decide: proceed, pre-adverse, or close"
        : "Display NEEDS ATTENTION — admin must decide in the embedded report: proceed, pre-adverse, or close";
  const statusRows: string[][] = [
    ...(isBuild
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
    ["", "pre_adverse", "Admin has initiated pre-adverse action; candidate is in the waiting/response period", "Display IN ADVERSE ACTION — report is not final"],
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
    title: linkOut ? "5. Viewing reports: link out to Yardstik" : "5. Viewing reports: embedded in your product",
    source: `${G} › Retrieving Reports; Taking Action on a Report`,
    blocks: viewing,
  });

  // ---------- API call sequence ----------
  type Call = [string, string, string, string];
  const calls: Call[] = [
    ["Once", "GET /packages", "List platform packages (parent-level key). Use `id`, not `package_id`.", op("getPackages")],
    ["Once", "Webhook URL + signing", "One webhook URL for all subaccounts; register event types (`sub_account.active`, report status events).", sec("Using-Webhooks")],
    ["Per client", "POST /sub_accounts", `Create the client's subaccount; \`paid_by: "${paidBy}"\` on each package${isBuild ? "; `create_api_key: true`" : ""}.`, op("createSubaccount")],
    ["Per client", "webhook: sub_account.active", "Subaccount credentialed; enable ordering.", sec("Platforms-and-Subaccounts/Credentialing-Subaccounts")],
    ["Per client", "POST /accounts/{accountId}/users", linkOut ? "One account user per client admin (their Yardstik login)." : "Account user whose email is the JWT `user_email`.", op("createAccountUser")],
    ["Per candidate", "POST /candidates", intakeForm ? "Basic candidate info (name, email, optional phone)." : "All candidate info collected in your UI.", op("createCandidate")],
    ...(isBuild
      ? ([["Per candidate", "GET /consents", "Consent documents for the package and candidate location; capture consent in your UI.", op("getConsents")]] as Call[])
      : []),
    ["Per candidate", "POST /reports", isBuild ? "Order the report with `account_candidate_consented: true`." : "Order the report; embed `meta.apply` in an iframe.", op("postReport")],
    ...(isBuild
      ? ([["If data is missing", "PATCH /candidates/{candidate_id}", "Add the missing information, then Create Report again.", op("patchCandidateById")]] as Call[])
      : []),
    ["On each status webhook", "GET /reports/{reportId}", linkOut ? "Refresh status; show `meta.report_url` link when there are results to review." : "Refresh status shown in your product.", op("getReportById")],
    ...(!linkOut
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
      text: "Which API key to use for each per-client call (platform key or the subaccount's key) isn't spelled out in the guides; see Questions for Yardstik.",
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
      {
        type: "code",
        title: "Create an account user",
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
        }),
      },
      { type: "code", title: "Get a report", text: request("GET", "/reports/<report id>") },
      ...(!linkOut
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
    source: `${G}; API reference (${knowledge.generated_from.swagger_title} ${knowledge.generated_from.swagger_version})`,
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
          rows: knowledge.prompt.webhooks
            .split("\n")
            .map((l) => /^- ([^:]+): (.*)$/.exec(l))
            .filter((m): m is RegExpExecArray => Boolean(m))
            .map((m) => [`\`${m[1]}\``, m[2]]),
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
          linkOut ? "The full report and all decisions, in the Yardstik application behind a Yardstik login." : "The report view and decision actions, inside the embedded report iframe.",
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
          : "In the embedded report: proceed or pre_adverse while the report is in consider, and Cancel Adverse Action during the adverse action window. (Taking Action on a Report)",
      ],
      [
        "Who pays, and how is it set?",
        `With \`paid_by\` on each package when you create the subaccount: \`account\` bills the client, \`candidate\` asks the candidate to pay in the intake form before the report starts. Your choice: \`${paidBy}\`. (API reference › Platforms and Subaccounts)`,
      ],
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
    "Which API key should we use for per-client calls (account users, candidates, reports): the platform key or the subaccount's key?",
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
    title: `Yardstik ${level} integration plan`,
    level,
    levelTitle: LEVEL_TITLES[level],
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
