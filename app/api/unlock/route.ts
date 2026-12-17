import { cookies } from "next/headers";
import { COOKIE, clientIp, codeMatches, createSession, verifySession } from "@/lib/session";
import { checkUnlockLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";

/** GET: is this browser already unlocked? */
export async function GET() {
  const configured = Boolean(process.env.ANTHROPIC_API_KEY && process.env.ACCESS_CODE && process.env.SESSION_SECRET);
  if (!configured) return Response.json({ configured: false, unlocked: false });
  const jar = await cookies();
  return Response.json({ configured: true, unlocked: verifySession(jar.get(COOKIE)?.value) !== null });
}

/** POST {code}: check the shared access code and set a signed, httpOnly session cookie. */
export async function POST(req: Request) {
  if (!process.env.ACCESS_CODE || !process.env.SESSION_SECRET) {
    return Response.json({ error: "The advisor isn't set up yet." }, { status: 503 });
  }
  if (!(await checkUnlockLimit(clientIp(req)))) {
    return Response.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 200 || !codeMatches(code)) {
    return Response.json({ error: "That access code isn't right." }, { status: 401 });
  }
  const { token, maxAge } = createSession();
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  return Response.json({ unlocked: true });
}
