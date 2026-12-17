import { cookies } from "next/headers";
import { runAdvisor } from "@/lib/advisor";
import { config } from "@/lib/config";
import { checkChatLimits } from "@/lib/ratelimit";
import { COOKIE, clientIp, verifySession } from "@/lib/session";
import { InputError, validateMessages } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 300; // seconds; long answers with tool lookups can take a while

const json = (body: unknown, status: number) => Response.json(body, { status });

/**
 * POST {messages}: the full conversation so far (as returned by earlier turns) plus the
 * new visitor message. Streams newline-delimited JSON events (see AdvisorEvent).
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY || !process.env.ACCESS_CODE || !process.env.SESSION_SECRET) {
    return json({ error: "The advisor isn't set up yet." }, 503);
  }
  const jar = await cookies();
  const visitor = verifySession(jar.get(COOKIE)?.value);
  if (!visitor) return json({ error: "Please enter the access code.", locked: true }, 401);

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > config.maxRequestBytes) {
    return json({ error: "This conversation is too large. Remove attachments or start a new chat." }, 413);
  }

  let messages;
  try {
    messages = validateMessages(await req.json());
  } catch (err) {
    const msg = err instanceof InputError ? err.message : "Invalid request.";
    return json({ error: msg }, 400);
  }

  const limited = await checkChatLimits(visitor, clientIp(req));
  if (limited) return json({ error: limited }, 429);

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runAdvisor(messages, req.signal)) {
          if (event.type === "final") {
            console.log("turn", JSON.stringify({ visitor, ...event.usage }));
          }
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }
      } catch (err) {
        console.error("stream error", err);
        controller.enqueue(encoder.encode(JSON.stringify({ type: "error", message: "Something went wrong. Please try again." }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
