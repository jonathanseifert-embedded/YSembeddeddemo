const int = (name: string, fallback: number) => {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const config = {
  model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
  maxUserMessages: int("MAX_USER_MESSAGES", 30),
  ratePer10Min: int("RATE_LIMIT_PER_10_MIN", 15),
  ratePerDay: int("RATE_LIMIT_PER_DAY", 80),
  globalDaily: int("GLOBAL_DAILY_LIMIT", 1000),
  maxTextChars: 4000,
  maxFilesPerMessage: 3,
  maxImageBytes: 3 * 1024 * 1024, // after in-browser downscaling
  maxPdfBytes: 2 * 1024 * 1024,
  maxConversationAttachmentBytes: 3 * 1024 * 1024, // whole history is re-sent each turn; Vercel caps bodies at 4.5 MB
  maxRequestBytes: 4_400_000,
  maxToolRounds: 4,
  sessionDays: 7,
};

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}
