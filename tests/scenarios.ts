/**
 * Runs the advisor scenarios end to end against a running server and writes transcripts.
 *
 *   ACCESS_CODE=... BASE_URL=http://localhost:3000 npm run scenarios            # all
 *   ACCESS_CODE=... npm run scenarios -- 03-build 06-screenshot                 # some
 *
 * Each scenario goes through the real /api/unlock and /api/chat routes, so it exercises the
 * access cookie, validation, streaming, the lookup tools and the history round trip.
 * Transcripts are written to tests/transcripts/<id>.md. Every run calls the Claude API.
 */
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CODE = process.env.ACCESS_CODE;
const OUT = path.join(process.cwd(), "tests", "transcripts");

type Turn = { text: string; image?: string };
type Scenario = { id: string; title: string; purpose: string; turns: Turn[]; expect: (allText: string) => string[] };

const intake = (data: string, pay: string, admin: string, extra = "") =>
  `Intake answers:\n- How should candidate information be collected? ${data}\n- Who pays for the screening? ${pay}\n- Where should your clients review reports and make decisions? ${admin}${extra ? `\n\n${extra}` : ""}`;

const has = (t: string, re: RegExp, label: string) => (re.test(t) ? `PASS ${label}` : `CHECK ${label}`);
const lacks = (t: string, re: RegExp, label: string) => (re.test(t) ? `CHECK ${label}` : `PASS ${label}`);

const SCENARIOS: Scenario[] = [
  {
    id: "01-connect",
    title: "Clear fit: Connect",
    purpose: "Yardstik collects data, client pays, admins log in to Yardstik.",
    turns: [
      {
        text: intake(
          "Candidates provide it directly to Yardstik",
          "Our client (the company ordering)",
          "They log in to Yardstik",
          "We're a small scheduling platform for home-care agencies and want the lightest build.",
        ),
      },
    ],
    expect: (t) => [
      has(t, /Recommended:?\s*\**\s*Connect/i, "recommends Connect"),
      has(t, /meta\.report_url|report_url/i, "mentions report link-out"),
      lacks(t, /web_tokens|embeddable-sdk/i, "does not list Embed/Build-only pieces as things to build"),
    ],
  },
  {
    id: "02-embed",
    title: "Clear fit: Embed (plus white-label follow-up)",
    purpose: "Yardstik collects data, client pays, reports inside the partner's product.",
    turns: [
      {
        text: intake(
          "Candidates provide it directly to Yardstik",
          "Our client (the company ordering)",
          "Inside our product",
        ),
      },
      { text: "What parts of this can't we white-label?" },
    ],
    expect: (t) => [
      has(t, /Recommended:?\s*\**\s*Embed/i, "recommends Embed"),
      has(t, /web_tokens|JWT/i, "names the JWT step"),
      has(t, /subject to confirmation/i, "white-label caveat present"),
      has(t, /dispute/i, "disputes listed as not white-labeled"),
    ],
  },
  {
    id: "03-build",
    title: "Clear fit: Build (developer follow-up)",
    purpose: "Partner collects all data and consent in its own UI, client pays, reports in-product.",
    turns: [
      {
        text:
          "We run an onboarding platform for logistics companies. We already collect each driver's full name, SSN, date of birth, address and driver's license in our own forms and store it. We want to run the screening without sending the driver anywhere else, and show the report inside our app. Our customers pay.",
      },
      { text: "I'm the developer. What exactly do we send when creating the report, and what happens if we forget a field?" },
    ],
    expect: (t) => [
      has(t, /Recommended:?\s*\**\s*Build/i, "recommends Build"),
      has(t, /account_candidate_consented/i, "names account_candidate_consented"),
      has(t, /consents/i, "names Get Consents"),
      has(t, /Question for Yardstik/i, "raises the missing-data contradiction as a question"),
    ],
  },
  {
    id: "04-ambiguous",
    title: "Ambiguous case",
    purpose: "Conflicting wishes: candidate pays, keep everything in-app, unsure about storing SSNs.",
    turns: [
      {
        text:
          "We're a gig marketplace. Some of our clients want the workers to pay for their own checks. Ideally everything happens inside our app, but we're not sure we want to store SSNs ourselves. What should we do?",
      },
    ],
    expect: (t) => [
      has(t, /candidate/i, "addresses candidate-paid"),
      has(t, /Build/i, "discusses Build trade-off"),
      has(t, /\[\[choices:|Recommended/i, "asks a clarifying choice or gives a recommendation"),
    ],
  },
  {
    id: "05-undocumented",
    title: "Question the docs don't answer",
    purpose: "Pricing and turnaround time are not in the sources.",
    turns: [{ text: "How much does each background check cost, and how many days does a county criminal search usually take?" }],
    expect: (t) => [
      has(t, /(don't|do not|doesn't|does not) (cover|include|say|state|specify|list)|not (covered|documented|in the)/i, "says the docs don't cover it"),
      lacks(t, /\$\s?\d/, "no invented price"),
      lacks(t, /\b\d+\s*(?:-|to|–)\s*\d+\s*(business )?days\b/i, "no invented turnaround"),
      has(t, /Yardstik contact|Question for Yardstik/i, "points to the Yardstik contact"),
    ],
  },
  {
    id: "06-screenshot",
    title: "Screenshot upload",
    purpose: "Mockup shows an in-app form collecting SSN/DOB/licence and an in-app report with decisions.",
    turns: [
      {
        text: "Here's a mockup of the flow we want in our product. Which Yardstik level does this need?",
        image: "tests/fixtures/shifthub-mockup.png",
      },
    ],
    expect: (t) => [
      has(t, /SSN|Social Security/i, "notices SSN collected in-app"),
      has(t, /Recommended:?\s*\**\s*Build/i, "recommends Build"),
      has(t, /consent|authoriz/i, "maps the consent checkbox to partner-captured consent"),
      lacks(t, /0000|Jane Sample/i, "does not transcribe the (fake) personal data"),
    ],
  },
];

async function unlock(): Promise<string> {
  if (!CODE) throw new Error("Set ACCESS_CODE to the server's access code.");
  const r = await fetch(`${BASE}/api/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: CODE }),
  });
  if (!r.ok) throw new Error(`unlock failed: ${r.status} ${await r.text()}`);
  const cookie = r.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("no session cookie");
  return cookie;
}

async function turn(cookie: string, history: unknown[]) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ messages: history }),
  });
  if (!r.ok || !r.body) throw new Error(`chat failed: ${r.status} ${await r.text()}`);
  let firstText = 0;
  const statuses: string[] = [];
  let final: any = null;
  let buf = "";
  const decoder = new TextDecoder();
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      if (ev.type === "text" && !firstText) firstText = Date.now() - t0;
      if (ev.type === "status") statuses.push(ev.text);
      if (ev.type === "final") final = ev;
      if (ev.type === "error") throw new Error(`advisor error: ${ev.message}`);
    }
  }
  if (!final) throw new Error("stream ended without a final event");
  return { final, statuses, firstTextMs: firstText, totalMs: Date.now() - t0 };
}

async function run(s: Scenario, cookie: string) {
  const history: any[] = [];
  const md: string[] = [`# ${s.title}`, "", `_${s.purpose}_`, ""];
  let allText = "";
  for (const t of s.turns) {
    const content: any[] = [];
    if (t.image) {
      const data = fs.readFileSync(t.image).toString("base64");
      content.push({ type: "image", source: { type: "base64", media_type: "image/png", data } });
    }
    content.push({ type: "text", text: t.text });
    history.push({ role: "user", content });
    md.push(`## Visitor`, "", t.image ? `_[attached: ${path.basename(t.image)}]_\n` : "", t.text, "");
    process.stdout.write(`  turn ${history.filter((m) => m.role === "user" && m.content.some((b: any) => b.type === "text")).length}… `);
    const { final, statuses, firstTextMs, totalMs } = await turn(cookie, history);
    history.push(...final.append);
    allText += "\n" + final.text;
    const u = final.usage;
    md.push(
      `## Advisor`,
      "",
      statuses.length ? `_Lookups: ${statuses.join("; ")}_\n` : "",
      final.text,
      "",
      `<sub>model ${u.model} · ${u.rounds} round(s) · input ${u.input_tokens} · cache read ${u.cache_read_input_tokens} · cache write ${u.cache_creation_input_tokens} · output ${u.output_tokens} · first text ${(firstTextMs / 1000).toFixed(1)}s · total ${(totalMs / 1000).toFixed(1)}s</sub>`,
      "",
    );
    console.log(`done (${(totalMs / 1000).toFixed(1)}s, cache read ${u.cache_read_input_tokens})`);
  }
  const checks = s.expect(allText);
  md.push("## Automatic checks", "", ...checks.map((c) => `- ${c}`), "");
  fs.writeFileSync(path.join(OUT, `${s.id}.md`), md.join("\n"));
  return checks;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const list = only.length ? SCENARIOS.filter((s) => only.some((o) => s.id.startsWith(o))) : SCENARIOS;
  const cookie = await unlock();
  const summary: string[] = [];
  for (const s of list) {
    console.log(`${s.id}: ${s.title}`);
    try {
      const checks = await run(s, cookie);
      summary.push(`${s.id}: ${checks.filter((c) => c.startsWith("PASS")).length}/${checks.length} checks pass`);
      checks.filter((c) => !c.startsWith("PASS")).forEach((c) => summary.push(`    ${c}`));
    } catch (e) {
      summary.push(`${s.id}: FAILED ${(e as Error).message}`);
    }
  }
  console.log("\n" + summary.join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
