import type Anthropic from "@anthropic-ai/sdk";

export const INTAKE = [
  {
    id: "data",
    question: "1. How should candidate information be collected?",
    options: [
      { value: "own", label: "We collect it and store it in our own system" },
      { value: "yardstik", label: "Candidates provide it directly to Yardstik" },
    ],
  },
  {
    id: "billing",
    question: "2. Who pays for the screening?",
    options: [
      { value: "client", label: "Our client (the company ordering)" },
      { value: "candidate", label: "The candidate" },
    ],
  },
  {
    id: "admin",
    question: "3. Where should your clients review reports and make decisions?",
    options: [
      { value: "yardstik", label: "They log in to Yardstik" },
      { value: "ours", label: "Inside our product (Yardstik's embedded report)" },
      { value: "api", label: "In our own report view, built from the API" },
    ],
  },
] as const;

/** Builds the first message from the intake choices plus anything the visitor typed. */
export function intakeMessage(answers: Record<string, string>, extra: string): string {
  const lines: string[] = [];
  for (const q of INTAKE) {
    const chosen = q.options.find((o) => o.value === answers[q.id]);
    lines.push(`- ${q.question.replace(/^\d+\.\s*/, "")} ${chosen ? chosen.label : "Not sure yet"}`);
  }
  const answered = INTAKE.some((q) => answers[q.id]);
  const extraText = extra.trim();
  if (!answered) return extraText;
  return `Intake answers:\n${lines.join("\n")}${extraText ? `\n\n${extraText}` : ""}`;
}

/** Splits a trailing [[choices: A | B]] line off an assistant message. */
export function splitChoices(text: string): { body: string; choices: string[] } {
  const m = /\n?\s*\[\[choices:\s*([^\]]+)\]\]\s*$/.exec(text);
  if (!m) return { body: text.replace(/\[\[choices:[^\]]*$/, ""), choices: [] };
  const choices = m[1]
    .split("|")
    .map((s) => s.trim())
    .filter((s) => s && s.length <= 80)
    .slice(0, 4);
  return { body: text.slice(0, m.index), choices };
}

export type PreparedFile = {
  name: string;
  preview?: string;
  block: Anthropic.Beta.BetaContentBlockParam;
};

const MAX_EDGE = 1568; // larger images are downscaled by the API anyway
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_PDF_BYTES = 2 * 1024 * 1024;

const toBase64 = (buf: ArrayBuffer) => {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Validates a PNG/JPG/PDF and returns a Claude content block. Images are downscaled in the browser. */
export async function prepareFile(file: File): Promise<PreparedFile> {
  const name = file.name.slice(0, 80);
  if (file.type === "application/pdf") {
    if (file.size > MAX_PDF_BYTES) throw new Error(`${name}: PDFs must be under 2 MB.`);
    const data = toBase64(await file.arrayBuffer());
    return {
      name,
      block: { type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: name },
    };
  }
  if (file.type !== "image/png" && file.type !== "image/jpeg") {
    throw new Error(`${name}: please attach PNG, JPG or PDF files.`);
  }
  if (file.size > MAX_INPUT_BYTES) throw new Error(`${name}: images must be under 15 MB.`);

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(`${name}: couldn't read this image.`);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  // Keep screenshots crisp as PNG; fall back to JPEG when PNG is too large.
  let dataUrl = canvas.toDataURL("image/png");
  let mediaType: "image/png" | "image/jpeg" = "image/png";
  if (dataUrl.length > 1.2 * 1024 * 1024) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    mediaType = "image/jpeg";
  }
  const data = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return {
    name,
    preview: dataUrl,
    block: { type: "image", source: { type: "base64", media_type: mediaType, data } },
  };
}
