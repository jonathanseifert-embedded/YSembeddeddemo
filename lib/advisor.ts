import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config";
import { SYSTEM } from "./prompt";
import { TOOLS, runTool, statusLabel } from "./tools";

type Msg = Anthropic.Beta.BetaMessageParam;

export type AdvisorEvent =
  | { type: "status"; text: string }
  | { type: "text"; text: string }
  /** Authoritative text of the reply; replaces whatever was streamed (covers mid-stream fallbacks). */
  | { type: "final"; text: string; append: Msg[]; usage: UsageSummary }
  | { type: "error"; message: string };

export type UsageSummary = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  rounds: number;
  model: string;
  tools: string[];
};

const BETAS = ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"] as const;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ maxRetries: 2 }));

/** Text the visitor should see from one assistant message: text after the last fallback switch point. */
function visibleText(content: Anthropic.Beta.BetaContentBlock[]): string {
  let start = 0;
  content.forEach((b, i) => {
    if (b.type === "fallback") start = i + 1;
  });
  return content
    .slice(start)
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/**
 * Runs one visitor turn: streams Claude's reply, answers lookup tool calls, and returns
 * the messages to append to the history (unchanged, so later turns keep their thinking).
 */
export async function* runAdvisor(history: Msg[], signal?: AbortSignal): AsyncGenerator<AdvisorEvent> {
  const messages: Msg[] = [...history];
  const append: Msg[] = [];
  const usage: UsageSummary = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    rounds: 0,
    model: config.model,
    tools: [],
  };
  const shown: string[] = [];

  for (let round = 0; round <= config.maxToolRounds; round++) {
    usage.rounds = round + 1;
    const lastRound = round === config.maxToolRounds;
    let message: Anthropic.Beta.BetaMessage;
    try {
      const stream = getClient().beta.messages.stream(
        {
          model: config.model,
          max_tokens: 16000,
          betas: [...BETAS],
          fallbacks: "default",
          thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
          output_config: { effort: "medium" },
          system: SYSTEM,
          tools: TOOLS,
          // On the last allowed round, stop tool use so the turn always ends with an answer.
          tool_choice: lastRound ? { type: "none" } : { type: "auto" },
          cache_control: { type: "ephemeral" }, // also cache the growing conversation
          messages,
        },
        { signal },
      );
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        }
      }
      message = await stream.finalMessage();
    } catch (err) {
      yield { type: "error", message: friendlyError(err) };
      return;
    }

    usage.input_tokens += message.usage.input_tokens;
    usage.output_tokens += message.usage.output_tokens;
    usage.cache_read_input_tokens += message.usage.cache_read_input_tokens ?? 0;
    usage.cache_creation_input_tokens += message.usage.cache_creation_input_tokens ?? 0;
    usage.model = message.model;

    if (message.stop_reason === "refusal") {
      // Not appended: the refused turn is dropped and the visitor can rephrase.
      yield {
        type: "final",
        text: "I can't help with that request. I can help you plan a Yardstik integration: Connect, Embed or Build.",
        append: [],
        usage,
      };
      return;
    }

    const assistant: Msg = { role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] };
    messages.push(assistant);
    append.push(assistant);
    const text = visibleText(message.content);
    if (text) shown.push(text);

    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || toolUses.length === 0) break;

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((t) => {
      usage.tools.push(`${t.name}(${JSON.stringify(t.input)})`);
      const r = runTool(t.name, t.input);
      return { type: "tool_result", tool_use_id: t.id, content: r.content, is_error: r.is_error };
    });
    for (const t of toolUses) yield { type: "status", text: statusLabel(t.name, t.input) };
    const toolMsg: Msg = { role: "user", content: results };
    messages.push(toolMsg);
    append.push(toolMsg);
    if (text) yield { type: "text", text: "\n\n" };
  }

  yield { type: "final", text: shown.join("\n\n"), append, usage };
}

function friendlyError(err: unknown): string {
  if (err instanceof Error && err.name === "AbortError") return "Request cancelled.";
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) {
    console.error("Claude API busy:", err.status, err.message);
    return "The advisor is busy right now. Please try again in a minute.";
  }
  if (err instanceof Anthropic.BadRequestError) {
    console.error("Claude API bad request:", err.message);
    return "Something about that message couldn't be processed. Try starting a new chat, or send it without attachments.";
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    console.error("Claude API auth error:", err.message);
    return "The advisor isn't configured correctly. Please contact your Yardstik representative.";
  }
  if (err instanceof Anthropic.APIError) {
    console.error("Claude API error:", err.status, err.message);
    return "Something went wrong reaching the advisor. Please try again.";
  }
  console.error("Advisor error:", err);
  return "Something went wrong. Please try again.";
}
