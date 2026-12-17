export type Intake = "yardstik_form" | "api";
export type ReportView = "link_out" | "embedded" | "api_data";
export type Billing = "client" | "candidate";

export type Selection = {
  intake: Intake;
  reportView: ReportView;
  billing: Billing;
  mvr: boolean; // packages include a driving record (MVR) check
  includeRequests: boolean; // sample API requests
  includeStatuses: boolean; // report status reference
  includeFaq: boolean;
  includeWebhookList: boolean;
};

/**
 * Inline text supports `code`, **bold** and [label](https://url).
 * Every block is rendered both on the page and in the PDF.
 */
export type Block =
  | { type: "p"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "steps"; items: string[] }
  | { type: "table"; head: string[]; rows: string[][]; widths?: number[] }
  | { type: "code"; title?: string; text: string }
  | { type: "callout"; tone: "info" | "warn"; title: string; text: string }
  | { type: "h3"; text: string };

export type Section = { id: string; title: string; source?: string; blocks: Block[] };

export type BuiltDocument = {
  title: string;
  level: "Connect" | "Embed" | "Build" | null;
  /** Display name, e.g. "Build (API report data)". */
  levelLabel: string;
  levelTitle: string;
  fileSlug: string;
  summary: { label: string; value: string }[];
  warnings: { title: string; text: string }[];
  sections: Section[];
  generatedOn: string;
};
