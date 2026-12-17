import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config, requireEnv } from "./config";

export const COOKIE = "ya_session";

const sign = (payload: string) => createHmac("sha256", requireEnv("SESSION_SECRET")).update(payload).digest("base64url");

/** Creates a signed visitor token: "<visitorId>.<expiresAtMs>.<signature>". */
export function createSession(): { token: string; maxAge: number } {
  const id = randomBytes(12).toString("base64url");
  const maxAge = config.sessionDays * 24 * 3600;
  const payload = `${id}.${Date.now() + maxAge * 1000}`;
  return { token: `${payload}.${sign(payload)}`, maxAge };
}

/** Returns the visitor id if the token is valid and unexpired. */
export function verifySession(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  const expected = Buffer.from(sign(`${id}.${exp}`));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  if (!(Number(exp) > Date.now())) return null;
  return id;
}

export function codeMatches(input: string): boolean {
  const a = createHmac("sha256", "cmp").update(input).digest();
  const b = createHmac("sha256", "cmp").update(requireEnv("ACCESS_CODE")).digest();
  return timingSafeEqual(a, b);
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim();
}
