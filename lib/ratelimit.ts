import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { config } from "./config";

type Limiter = { limit: (key: string) => Promise<{ success: boolean; reset: number }> };

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

/** In-memory sliding window. Per server instance only: fine for local dev, best-effort on Vercel. */
function memoryLimiter(max: number, windowMs: number): Limiter {
  const hits = new Map<string, number[]>();
  return {
    async limit(key) {
      const now = Date.now();
      const list = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
      const success = list.length < max;
      if (success) list.push(now);
      hits.set(key, list);
      if (hits.size > 10_000) hits.clear();
      return { success, reset: (list[0] ?? now) + windowMs };
    },
  };
}

function make(prefix: string, max: number, window: `${number} ${"m" | "h" | "d"}`, windowMs: number): Limiter {
  if (url && token) {
    return new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(max, window),
      prefix: `ya:${prefix}`,
    });
  }
  return memoryLimiter(max, windowMs);
}

const short = make("10m", config.ratePer10Min, "10 m", 10 * 60_000);
const daily = make("day", config.ratePerDay, "1 d", 86_400_000);
const global = make("global", config.globalDaily, "1 d", 86_400_000);
const unlock = make("unlock", 10, "10 m", 10 * 60_000);

export const rateLimitBackend = url && token ? "upstash" : "memory";

/** Checks visitor (cookie id) and IP limits plus the global daily cap. */
export async function checkChatLimits(visitorId: string, ip: string): Promise<string | null> {
  for (const [limiter, key, msg] of [
    [short, `v:${visitorId}`, "You're sending messages quickly. Please wait a few minutes and try again."],
    [short, `ip:${ip}`, "Too many requests from your network. Please wait a few minutes and try again."],
    [daily, `v:${visitorId}`, "You've reached today's limit for this advisor. Please come back tomorrow or contact your Yardstik representative."],
    [daily, `ip:${ip}`, "Your network has reached today's limit for this advisor. Please try again tomorrow."],
    [global, "all", "The advisor is busy today. Please try again later or contact your Yardstik representative."],
  ] as const) {
    const r = await limiter.limit(key);
    if (!r.success) return msg;
  }
  return null;
}

export async function checkUnlockLimit(ip: string): Promise<boolean> {
  return (await unlock.limit(`ip:${ip}`)).success;
}
