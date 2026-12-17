import type Anthropic from "@anthropic-ai/sdk";
import { config } from "./config";

type Msg = Anthropic.Beta.BetaMessageParam;

export class InputError extends Error {}

// Assistant turns are echoed back exactly as the API returned them, so allow any block type the API
// may add, but never visitor-style attachments or tool results inside an assistant turn.
const NOT_ASSISTANT_BLOCKS = new Set(["image", "document", "tool_result", "search_result"]);

const b64Bytes = (data: string) => Math.floor((data.length * 3) / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);

function checkMagic(mediaType: string, data: string) {
  const head = Buffer.from(data.slice(0, 16), "base64");
  const ok =
    (mediaType === "image/png" && head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
    (mediaType === "image/jpeg" && head[0] === 0xff && head[1] === 0xd8) ||
    (mediaType === "application/pdf" && head.subarray(0, 4).toString("latin1") === "%PDF");
  if (!ok) throw new InputError("Unsupported or corrupted file. Please attach PNG, JPG or PDF files.");
}

/**
 * Validates the conversation the browser sends back. The browser holds the history
 * (including the assistant's thinking blocks, which must be returned unchanged),
 * so the server re-checks every cap here.
 */
export function validateMessages(body: unknown): Msg[] {
  const messages = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 200) {
    throw new InputError("Invalid conversation.");
  }
  let visitorTurns = 0;
  let attachmentBytes = 0;

  messages.forEach((m: any, i: number) => {
    if (!m || (m.role !== "user" && m.role !== "assistant")) throw new InputError("Invalid message.");
    if (i === 0 && m.role !== "user") throw new InputError("Invalid conversation.");
    const blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    if (!Array.isArray(blocks) || blocks.length === 0 || blocks.length > 40) throw new InputError("Invalid message.");

    if (m.role === "assistant") {
      for (const b of blocks) {
        if (!b || typeof b.type !== "string" || NOT_ASSISTANT_BLOCKS.has(b.type)) throw new InputError("Invalid conversation.");
        if (b.type === "text" && (typeof b.text !== "string" || b.text.length > 40_000)) {
          throw new InputError("Invalid conversation.");
        }
      }
      return;
    }

    let files = 0;
    let visitorContent = false;
    for (const b of blocks) {
      if (b?.type === "text") {
        if (typeof b.text !== "string" || b.text.length > config.maxTextChars + 2000) {
          throw new InputError(`Messages are limited to ${config.maxTextChars} characters.`);
        }
        visitorContent = true;
      } else if (b?.type === "image" || b?.type === "document") {
        const src = b.source;
        if (src?.type !== "base64" || typeof src.data !== "string") throw new InputError("Invalid attachment.");
        const okType =
          b.type === "image" ? ["image/png", "image/jpeg"].includes(src.media_type) : src.media_type === "application/pdf";
        if (!okType) throw new InputError("Attachments must be PNG, JPG or PDF.");
        checkMagic(src.media_type, src.data);
        const bytes = b64Bytes(src.data);
        const max = b.type === "image" ? config.maxImageBytes : config.maxPdfBytes;
        if (bytes > max) throw new InputError(`Each ${b.type === "image" ? "image" : "PDF"} must be under ${Math.round(max / 1048576)} MB.`);
        attachmentBytes += bytes;
        files++;
        visitorContent = true;
      } else if (b?.type === "tool_result") {
        if (typeof b.tool_use_id !== "string" || JSON.stringify(b.content ?? "").length > 30_000) {
          throw new InputError("Invalid conversation.");
        }
      } else {
        throw new InputError("Invalid message.");
      }
    }
    if (files > config.maxFilesPerMessage) throw new InputError(`Attach up to ${config.maxFilesPerMessage} files per message.`);
    if (visitorContent) visitorTurns++;
  });

  const last = messages[messages.length - 1];
  if (last.role !== "user") throw new InputError("Invalid conversation.");
  if (visitorTurns > config.maxUserMessages) {
    throw new InputError(
      `This conversation has reached its limit of ${config.maxUserMessages} messages. Start a new chat to continue.`,
    );
  }
  if (attachmentBytes > config.maxConversationAttachmentBytes) {
    throw new InputError("This conversation has reached its attachment limit. Start a new chat to share more files.");
  }
  return messages as Msg[];
}
