/**
 * Checks the integration builder for every combination of options and renders each plan to PDF.
 *   npm run test:builder            (PDFs are written to tests/output/)
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { renderToBuffer } from "@react-pdf/renderer";
import { PdfDocument } from "../app/builder/PdfDocument";
import { buildDocument, levelFor, unsupportedReason } from "../lib/builder/document";
import type { Billing, Intake, ReportView, Selection } from "../lib/builder/types";
import knowledge from "../lib/generated/knowledge.json";

const OUT = path.join(process.cwd(), "tests", "output");
fs.mkdirSync(OUT, { recursive: true });
const LOGO = path.join(process.cwd(), "public", "yardstik-logo-black.png");

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  }
};

const known = new Set([
  ...knowledge.lookup.operations.map((o) => o.docs_url),
  ...knowledge.lookup.sections.map((s) => s.url),
]);

// Endpoints each level's guide names, and ones that must not appear for it.
const EXPECT: Record<string, { has: string[]; not: string[] }> = {
  Connect: { has: ["POST /sub_accounts", "POST /candidates", "POST /reports", "meta.report_url", "allow_invitation"], not: ["web_tokens", "account_candidate_consented", "GET /consents", "embeddable-sdk"] },
  Embed: { has: ["POST /web_tokens", "embeddable-sdk", "meta.apply"], not: ["account_candidate_consented", "GET /consents", "meta.report_url"] },
  Build: { has: ["account_candidate_consented", "GET /consents", "PATCH /candidates", "POST /web_tokens", "create_api_key", "ssn"], not: ["meta.apply", "meta.report_url", "approve_by_report", "adverse_actions"] },
  "Build (API report data)": {
    has: ["account_candidate_consented", "GET /consents", "create_api_key", "approve_by_report", "POST /reports/{reportId}/adverse_actions", "PATCH /adverse_actions/{adverse_action_id}/cancel", "adverse_action_reasons", "Storing and displaying report data", "intake_fields", "external_id", "111-22-3333"],
    not: ["web_tokens", "embeddable-sdk", "meta.apply", "meta.report_url"],
  },
};

async function main() {
  const intakes: Intake[] = ["yardstik_form", "api"];
  const views: ReportView[] = ["link_out", "embedded", "api_data"];
  const bills: Billing[] = ["client", "candidate"];
  let rendered = 0;

  for (const intake of intakes)
    for (const reportView of views)
      for (const billing of bills)
        for (const mvr of [false, true]) {
          if (intake === "yardstik_form" && mvr) continue; // MVR option only shown for API input
          const sel: Selection = { intake, reportView, billing, mvr, includeRequests: true, includeStatuses: true, includeFaq: true, includeWebhookList: true };
          const name = `${intake}+${reportView}+${billing}${mvr ? "+mvr" : ""}`;
          const level = levelFor(sel);
          if ((intake === "api" && reportView === "link_out") || (intake === "yardstik_form" && reportView === "api_data")) {
            check(level === null && unsupportedReason(sel) !== null, `${name}: should be blocked as undocumented`);
            console.log(`${name}: blocked (not a documented level) ✓`);
            continue;
          }
          const doc = buildDocument(sel, new Date("2026-12-17"));
          const all = JSON.stringify(doc);
          const exp = EXPECT[doc.levelLabel];
          // "not" applies to the build steps and API calls; the questions list may name other levels' fields.
          const buildSteps = JSON.stringify(doc.sections.filter((s) => ["client", "ordering", "viewing", "api"].includes(s.id)));
          for (const h of exp.has) check(all.includes(h), `${name}: missing "${h}"`);
          for (const n of exp.not) check(!buildSteps.includes(n), `${name}: build steps should not mention "${n}"`);
          const pb = billing === "client" ? "account" : "candidate";
          check(all.includes("Your choice: `" + pb + "`") && all.includes(`\\"paid_by\\": \\"${pb}\\"`), `${name}: paid_by value`);
          check((doc.level === "Build" && billing === "candidate") === doc.warnings.length > 0, `${name}: warning presence`);
          check(doc.title.includes(doc.levelLabel), `${name}: title names the level`);
          if (intake === "api") check(all.includes("driver_license_number") , `${name}: licence fields mentioned`);
          for (const url of all.match(/https:\/\/developer\.yardstik\.com[^)\s"\\]*/g) ?? []) {
            check(known.has(url), `${name}: unknown docs link ${url}`);
          }
          check(!/\$\s?\d/.test(all), `${name}: contains a price`);

          const buf = await renderToBuffer(<PdfDocument doc={doc} logoSrc={LOGO} />);
          const file = path.join(OUT, `${name}.pdf`);
          fs.writeFileSync(file, buf);
          const text = execFileSync("pdftotext", ["-layout", file, "-"]).toString();
          const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [file]).toString())?.[1]);
          check(text.includes(doc.title), `${name}: PDF missing title`);
          check(!/[↳→≤›]/.test(text), `${name}: unrenderable symbol in PDF`);
          check(!text.includes("\uFFFD"), `${name}: replacement character in PDF`);
          rendered++;
          console.log(`${name}: ${doc.levelLabel}, ${doc.sections.length} sections, ${pages} pages, ${(buf.length / 1024).toFixed(0)} KB ✓`);
        }

  // Toggles off: sections disappear.
  const lean = buildDocument({ intake: "yardstik_form", reportView: "embedded", billing: "client", mvr: false, includeRequests: false, includeStatuses: false, includeFaq: false, includeWebhookList: false });
  const ids = lean.sections.map((s) => s.id);
  check(!ids.includes("faq") && !ids.includes("webhooks"), "toggles: FAQ/webhooks removed");
  check(!JSON.stringify(lean).includes("Sample requests"), "toggles: sample requests removed");

  console.log(`\n${rendered} PDFs rendered to ${path.relative(process.cwd(), OUT)}/; ${failures === 0 ? "all checks passed" : `${failures} check(s) failed`}`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
