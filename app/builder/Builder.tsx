"use client";

import { type ReactNode, useMemo, useState } from "react";
import { API_DATA_TITLE, buildDocument, LEVEL_TITLES, levelFor, levelLabel, unsupportedReason } from "@/lib/builder/document";
import type { Billing, Intake, ReportView, Selection } from "@/lib/builder/types";
import { DocPreview } from "./DocPreview";

type Opt<T extends string> = { value: T; title: string; detail: string };

const INTAKE: Opt<Intake>[] = [
  {
    value: "yardstik_form",
    title: "Yardstik intake form, embedded in your product",
    detail: "You create the candidate with name and email; they enter the rest and give consent in Yardstik's form (iframe).",
  },
  {
    value: "api",
    title: "Your own UI, sent by API",
    detail: "You collect SSN, date of birth, address and consent yourself and send everything to Yardstik.",
  },
];
const VIEW: Opt<ReportView>[] = [
  {
    value: "link_out",
    title: "Link out to the Yardstik app",
    detail: "You show statuses; client admins log in to Yardstik to read reports and make decisions.",
  },
  {
    value: "embedded",
    title: "Embedded report in your product",
    detail: "Yardstik's report iframe (Embeddable SDK) inside your product, including proceed and adverse action.",
  },
  {
    value: "api_data",
    title: "Report results by API, in your own report view",
    detail: "You read results from the API, show them in your own UI, and send proceed and adverse action decisions back by API.",
  },
];
const BILLING: Opt<Billing>[] = [
  { value: "client", title: "Billed to the client", detail: "The client account that orders the report pays (paid_by: account)." },
  {
    value: "candidate",
    title: "Paid by the candidate",
    detail: "The candidate pays by card in the intake form before the report starts (paid_by: candidate).",
  },
];

function Choice<T extends string>({
  name,
  label,
  options,
  value,
  onChange,
}: {
  name: string;
  label: string;
  options: Opt<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className={`option ${value === o.value ? "on" : ""}`}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>
            <span className="option-title">{o.title}</span>
            <span className="option-detail">{o.detail}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The integration builder. Used by the website (app/page.tsx) and the standalone HTML file
 * (standalone/entry.tsx), which pass their own header and logo for the PDF.
 */
export function Builder({ header, pdfLogoSrc }: { header: ReactNode; pdfLogoSrc: () => string }) {
  const [sel, setSel] = useState<Selection>({
    intake: "api",
    reportView: "embedded",
    billing: "client",
    mvr: false,
    includeRequests: true,
    includeStatuses: true,
    includeFaq: true,
    includeWebhookList: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Selection>(k: K, v: Selection[K]) => setSel((s) => ({ ...s, [k]: v }));

  const level = levelFor(sel);
  const label = levelLabel(sel);
  const blocked = unsupportedReason(sel);
  const doc = useMemo(() => (blocked ? null : buildDocument(sel)), [sel, blocked]);

  async function downloadPdf() {
    if (!doc) return;
    setBusy(true);
    setError("");
    try {
      const [{ pdf }, { PdfDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./PdfDocument")]);
      const blob = await pdf(<PdfDocument doc={doc} logoSrc={pdfLogoSrc()} />).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `yardstik-${doc.fileSlug}-integration-plan.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      console.error(e);
      setError("Couldn't create the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      {header}
      <div className="builder">
        <aside className="panel">
          <h1 className="panel-title">Build your integration plan</h1>
          <p className="hint">
            Pick how each part should work. The plan on the right updates as you go, with the process, API calls and
            questions to confirm with Yardstik. Download it as a PDF to share.
          </p>

          <Choice name="intake" label="1. Candidate information" options={INTAKE} value={sel.intake} onChange={(v) => set("intake", v)} />
          <Choice name="view" label="2. Viewing reports and decisions" options={VIEW} value={sel.reportView} onChange={(v) => set("reportView", v)} />
          <Choice name="billing" label="3. Who pays" options={BILLING} value={sel.billing} onChange={(v) => set("billing", v)} />

          <fieldset className="choice">
            <legend>4. Include in the plan</legend>
            {sel.intake === "api" && (
              <label className="check">
                <input type="checkbox" checked={sel.mvr} onChange={(e) => set("mvr", e.target.checked)} />
                My packages include driving records (MVR)
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={sel.includeRequests} onChange={(e) => set("includeRequests", e.target.checked)} />
              Sample API requests
            </label>
            <label className="check">
              <input type="checkbox" checked={sel.includeStatuses} onChange={(e) => set("includeStatuses", e.target.checked)} />
              Report status reference
            </label>
            <label className="check">
              <input type="checkbox" checked={sel.includeWebhookList} onChange={(e) => set("includeWebhookList", e.target.checked)} />
              Full webhook event list
            </label>
            <label className="check">
              <input type="checkbox" checked={sel.includeFaq} onChange={(e) => set("includeFaq", e.target.checked)} />
              FAQ
            </label>
          </fieldset>

          <div className={`levelbox ${blocked ? "bad" : ""}`} aria-live="polite">
            {level ? (
              <>
                <div className="levelname">{label}</div>
                <div className="hint">{sel.reportView === "api_data" ? API_DATA_TITLE : LEVEL_TITLES[level]}</div>
              </>
            ) : (
              <>
                <div className="levelname">Not a documented level</div>
                <div className="hint">{blocked}</div>
              </>
            )}
            {doc?.warnings.map((w) => (
              <div key={w.title} className="levelwarn">
                {w.title}
              </div>
            ))}
          </div>

          <button className="primary wide" disabled={!doc || busy} onClick={downloadPdf}>
            {busy ? "Creating PDF…" : "Download PDF"}
          </button>
          {error && <div className="error">{error}</div>}
          <p className="hint small">
            Built from Yardstik's Connect, Embed and Build implementation guides and the Yardstik API reference. Not
            legal advice; confirm details with your Yardstik contact.
          </p>
        </aside>

        <main className="preview">
          {doc ? (
            <DocPreview doc={doc} />
          ) : (
            <div className="empty">
              <h2>This combination isn't documented</h2>
              <p>{blocked}</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
