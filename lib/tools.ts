import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import knowledge from "./generated/knowledge.json";

const ops = knowledge.lookup.operations;
const sections = knowledge.lookup.sections;

export const TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: "lookup_endpoint",
    description:
      "Get full details of one Yardstik API operation from the API reference: description, path/query parameters, request body fields (with required flags and descriptions), responses, and its docs link. Use the operationId from the API index. Use this before naming any field you have not seen in the sources.",
    input_schema: {
      type: "object",
      properties: {
        operation_id: { type: "string", description: "operationId from the API index, e.g. postReport" },
      },
      required: ["operation_id"],
      additionalProperties: false,
    },
    strict: true,
    eager_input_streaming: true,
  },
  {
    name: "read_doc_section",
    description:
      "Read one long-form section of the Yardstik API reference (e.g. Platforms-and-Subaccounts/Creating-Subaccounts, Report-Lifecycle/Adverse-Action, Embeddable-Views/Obtaining-JWT, Using-Webhooks/Webhook-Signing). Use the section id from the doc section list (the part of the URL after #section/).",
    input_schema: {
      type: "object",
      properties: {
        section_id: { type: "string", description: "Section id, e.g. Report-Lifecycle/Report-Statuses" },
      },
      required: ["section_id"],
      additionalProperties: false,
    },
    strict: true,
    eager_input_streaming: true,
  },
];

const LookupEndpoint = z.object({ operation_id: z.string().min(1).max(200) });
const ReadSection = z.object({ section_id: z.string().min(1).max(300) });

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function statusLabel(name: string, input: unknown): string {
  if (name === "lookup_endpoint") {
    const id = (input as { operation_id?: string })?.operation_id ?? "";
    const op = ops.find((o) => o.operationId === id);
    return `Checking the API reference: ${op?.summary ?? id}`;
  }
  if (name === "read_doc_section") {
    const id = (input as { section_id?: string })?.section_id ?? "";
    return `Reading the docs: ${id.replace(/-/g, " ").replace("/", " › ")}`;
  }
  return "Checking the docs";
}

/** Runs a tool call. Returns the tool_result content and whether it is an error. */
export function runTool(name: string, input: unknown): { content: string; is_error: boolean } {
  if (name === "lookup_endpoint") {
    const parsed = LookupEndpoint.safeParse(input);
    if (!parsed.success) return { content: "Invalid input: expected {operation_id: string}.", is_error: true };
    const want = parsed.data.operation_id;
    const op =
      ops.find((o) => o.operationId === want) ??
      ops.find((o) => norm(o.operationId) === norm(want)) ??
      ops.find((o) => norm(`${o.method}${o.path}`) === norm(want));
    if (!op) {
      return {
        content: `No operation "${want}" in the API reference. Use an operationId from the API index.`,
        is_error: true,
      };
    }
    return {
      content: [
        `${op.method} ${op.path} — ${op.summary} (operationId ${op.operationId}, tag ${op.tag})`,
        `Docs: ${op.docs_url}`,
        `Named in guide(s): ${op.levels.length ? op.levels.join(", ") : "none"}`,
        op.description && `Description: ${op.description}`,
        op.parameters.length ? `Parameters:\n${op.parameters.map((p) => `- ${p}`).join("\n")}` : "",
        op.request_body.length ? `Request body fields:\n${op.request_body.map((f) => `- ${f}`).join("\n")}` : "",
        op.responses.length ? `Responses:\n${op.responses.map((r) => `- ${r}`).join("\n")}` : "",
        "Relative links in this text are on https://developer.yardstik.com.",
      ]
        .filter(Boolean)
        .join("\n"),
      is_error: false,
    };
  }
  if (name === "read_doc_section") {
    const parsed = ReadSection.safeParse(input);
    if (!parsed.success) return { content: "Invalid input: expected {section_id: string}.", is_error: true };
    const want = parsed.data.section_id.replace(/^.*#section\//, "");
    const sec =
      sections.find((s) => s.id === want) ??
      sections.find((s) => norm(s.id) === norm(want)) ??
      sections.find((s) => norm(s.id).endsWith(norm(want)));
    if (!sec) {
      return { content: `No section "${want}". Use an id from the doc section list.`, is_error: true };
    }
    return {
      content: `${sec.title}\nDocs: ${sec.url}\nRelative links in this text are on https://developer.yardstik.com.\n\n${sec.text.slice(0, 20000)}`,
      is_error: false,
    };
  }
  return { content: `Unknown tool ${name}.`, is_error: true };
}
