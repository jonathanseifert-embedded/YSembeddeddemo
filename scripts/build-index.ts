/**
 * Builds lib/generated/knowledge.json from the files in sources/.
 * Run with `npm run index` (also runs before `npm run build`).
 *
 * Output:
 *  - prompt sections (guides, decisions, white-label, endpoint index, webhook list, doc sections)
 *  - lookup data for the assistant's tools (full endpoint details, long-form doc sections)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "sources");
const OUT = path.join(ROOT, "lib", "generated", "knowledge.json");
const DOCS_BASE = "https://developer.yardstik.com";

type Json = any; // the OpenAPI document is untyped input

const spec: Json = JSON.parse(fs.readFileSync(path.join(SRC, "swagger.json"), "utf8"));
const read = (p: string) => fs.readFileSync(path.join(SRC, p), "utf8").trim();

// Endpoints each guide names explicitly (by operationId). Keep in step with sources/guides/*.md.
const LEVEL_USES: Record<string, string[]> = {
  getPackages: ["Connect", "Embed", "Build", "Build (API report data)"],
  createSubaccount: ["Connect", "Embed", "Build", "Build (API report data)"],
  createAccountUser: ["Connect", "Embed", "Build", "Build (API report data) (optional)"],
  createCandidate: ["Connect", "Embed", "Build", "Build (API report data)"],
  postReport: ["Connect", "Embed", "Build", "Build (API report data)"],
  getReportById: ["Connect", "Embed", "Build", "Build (API report data)"],
  getWebToken: ["Embed", "Build"],
  getConsents: ["Build", "Build (API report data)"],
  patchCandidateById: ["Build", "Build (API report data)"],
  updateAccountLogo: ["Build (API report data)"],
  proceedACandidateReport: ["Build (API report data)"],
  createAAReportById: ["Build (API report data)"],
  cancelAAReportById: ["Build (API report data)"],
  getReportDocuments: ["Build (API report data) (if packages collect documents)"],
};

function deref(node: Json, seen = new Set<string>()): Json {
  if (node && typeof node === "object" && typeof node.$ref === "string") {
    if (seen.has(node.$ref)) return {};
    const parts = node.$ref.replace(/^#\//, "").split("/");
    let target: Json = spec;
    for (const p of parts) target = target?.[p];
    return deref(target, new Set([...seen, node.$ref]));
  }
  return node;
}

const clean = (s: string | undefined, max = 400) => {
  if (!s) return "";
  const t = s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
};

function fields(schemaIn: Json, depth = 0, prefix = ""): string[] {
  const schema = deref(schemaIn);
  if (!schema || depth > 2) return [];
  const out: string[] = [];
  for (const key of ["allOf", "oneOf", "anyOf"]) {
    if (Array.isArray(schema[key])) for (const s of schema[key]) out.push(...fields(s, depth, prefix));
  }
  const req: string[] = schema.required ?? [];
  for (const [name, propIn] of Object.entries<Json>(schema.properties ?? {})) {
    const prop = deref(propIn);
    const type = prop.type ?? (prop.properties ? "object" : "");
    const enums = prop.enum ? ` (one of: ${prop.enum.join(", ")})` : "";
    out.push(
      `${prefix}${name}${type ? ` [${type}]` : ""}${req.includes(name) ? " (required)" : ""}${enums}${
        prop.description ? `: ${clean(prop.description, 300)}` : ""
      }`,
    );
    if (prop.properties) out.push(...fields(prop, depth + 1, prefix + "  "));
    if (prop.type === "array" && prop.items) out.push(...fields(prop.items, depth + 1, prefix + "  "));
  }
  return out;
}

const slug = (s: string) => s.trim().replace(/[`]/g, "").replace(/\s+/g, "-");
const tagUrl = (tag: string, opId: string) => `${DOCS_BASE}/tag/${slug(tag)}#operation/${opId}`;

type Op = {
  operationId: string;
  method: string;
  path: string;
  summary: string;
  tag: string;
  docs_url: string;
  levels: string[];
  description: string;
  parameters: string[];
  request_body: string[];
  responses: string[];
};

const ops: Op[] = [];
for (const [p, methods] of Object.entries<Json>(spec.paths)) {
  for (const [m, opIn] of Object.entries<Json>(methods)) {
    if (!["get", "post", "put", "patch", "delete"].includes(m)) continue;
    const op = opIn;
    const tag = op.tags?.[0] ?? "";
    const body = op.requestBody ? deref(op.requestBody) : null;
    const json = body?.content?.["application/json"] ?? Object.values<Json>(body?.content ?? {})[0];
    const responses: string[] = [];
    for (const [code, rIn] of Object.entries<Json>(op.responses ?? {})) {
      const r = deref(rIn);
      const s = r?.content?.["application/json"]?.schema;
      const top = s ? Object.keys(deref(s)?.properties ?? {}) : [];
      responses.push(`${code}: ${clean(r?.description, 120)}${top.length ? ` (fields: ${top.slice(0, 25).join(", ")})` : ""}`);
    }
    ops.push({
      operationId: op.operationId,
      method: m.toUpperCase(),
      path: p,
      summary: op.summary ?? "",
      tag,
      docs_url: tagUrl(tag, op.operationId),
      levels: LEVEL_USES[op.operationId] ?? [],
      description: clean(op.description, 2500),
      parameters: (op.parameters ?? []).map((prIn: Json) => {
        const pr = deref(prIn);
        return `${pr.in} ${pr.name}${pr.required ? " (required)" : ""}${pr.description ? `: ${clean(pr.description, 200)}` : ""}`;
      }),
      request_body: json?.schema ? fields(json.schema) : [],
      responses,
    });
  }
}
for (const id of Object.keys(LEVEL_USES)) {
  if (!ops.some((o) => o.operationId === id)) throw new Error(`LEVEL_USES names unknown operationId ${id}`);
}

// Long-form doc sections from info.description ("#" and "##" headings).
const desc: string = spec.info.description ?? "";
type Section = { id: string; title: string; url: string; text: string };
const sections: Section[] = [];
{
  const lines = desc.split("\n");
  let h1 = "";
  let cur: Section | null = null;
  for (const line of lines) {
    const m1 = /^# (.+)/.exec(line);
    const m2 = /^## (.+)/.exec(line);
    if (m1 || m2) {
      if (cur) sections.push(cur);
      const title = (m1 ?? m2)![1].trim();
      if (m1) h1 = title;
      const id = m1 ? slug(title) : `${slug(h1)}/${slug(title)}`;
      cur = { id, title: m1 ? title : `${h1} > ${title}`, url: `${DOCS_BASE}/#section/${id}`, text: "" };
    }
    if (cur) cur.text += line + "\n";
  }
  if (cur) sections.push(cur);
}

// Webhook event types table from "Listen for Webhook Events".
const webhookSection = sections.find((s) => s.id === "Using-Webhooks/Listen-for-Webhook-Events");
const webhookRows = (webhookSection?.text ?? "")
  .split("\n")
  .filter((l) => /^\| [a-z_]+\.[a-z_]+ \|/.test(l))
  .map((l) => {
    const [, name, what] = l.split("|").map((x) => x.trim());
    return `- ${name}: ${clean(what, 200)}`;
  });
if (webhookRows.length < 10) throw new Error("webhook table not found in spec");

const indexLines = [
  "| Method | Path | Summary | operationId | Named in guide(s) | Docs |",
  "|---|---|---|---|---|---|",
  ...ops.map(
    (o) =>
      `| ${o.method} | ${o.path} | ${o.summary} | ${o.operationId} | ${o.levels.join(", ") || "-"} | ${o.docs_url} |`,
  ),
];

const sectionLines = sections.map((s) => `- ${s.title}: ${s.url}`);

const knowledge = {
  generated_from: {
    swagger_title: spec.info.title,
    swagger_version: spec.info.version,
    servers: spec.servers,
  },
  prompt: {
    connect: read("guides/connect.md"),
    embed: read("guides/embed.md"),
    build: read("guides/build.md"),
    build_api_reports: read("guides/build-api-reports.md"),
    decisions: read("decisions.md"),
    white_label: read("white-label.md"),
    api_index: indexLines.join("\n"),
    webhooks: webhookRows.join("\n"),
    doc_sections: sectionLines.join("\n"),
  },
  lookup: {
    operations: ops,
    sections,
  },
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(knowledge, null, 1));

// Slim data for the integration builder (also bundled into the standalone HTML file).
const builderData = {
  swagger_title: spec.info.title,
  swagger_version: spec.info.version,
  servers: spec.servers,
  operations: Object.fromEntries(ops.map((o) => [o.operationId, o.docs_url])),
  sections: Object.fromEntries(sections.map((s) => [s.id, s.url])),
  webhooks: webhookRows.map((l) => {
    const m = /^- ([^:]+): (.*)$/.exec(l)!;
    return [m[1], m[2]];
  }),
};
fs.writeFileSync(path.join(path.dirname(OUT), "builder-data.json"), JSON.stringify(builderData, null, 1));
console.log(
  `Wrote ${path.relative(ROOT, OUT)}: ${ops.length} operations, ${sections.length} doc sections, ${webhookRows.length} webhook types`,
);
