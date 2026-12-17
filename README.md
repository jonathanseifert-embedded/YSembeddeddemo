# Yardstik Integration Advisor

A one-page, shareable chat that helps prospects and partners choose a Yardstik integration level (**Connect**, **Embed** or **Build**) and see what building it involves. Visitors answer three quick questions or describe their build (optionally with screenshots), and get a recommendation grounded only in Yardstik's implementation guides and API reference.

- One page, one chat. No accounts, no database. The conversation lives in the visitor's browser tab and is gone when they close it or click **New chat**.
- Claude (`claude-opus-5-5`, which reads images and PDFs) answers with streaming. The Anthropic API key stays on the server.
- Protected for outside visitors: a shared access code, per-visitor and per-network rate limits, a daily spend guard, and caps on conversation length and upload size.

## How it works

```
app/page.tsx              Chat UI: access gate, intake chips, free text, attachments, streaming, choice buttons
app/client-utils.ts       Intake questions, in-browser image downscaling, [[choices: …]] parsing
app/api/unlock/route.ts   Checks the access code, sets a signed httpOnly cookie (7 days)
app/api/chat/route.ts     Cookie check → validation and caps → rate limits → streams the advisor's reply
lib/advisor.ts            Claude call: streaming, lookup-tool loop, refusal fallback, usage logging
lib/prompt.ts             The assistant's rules + all source material (cached system prompt)
lib/tools.ts              lookup_endpoint and read_doc_section tools over the full API reference
lib/validate.ts           Re-checks every message the browser sends (types, sizes, counts)
lib/ratelimit.ts          Upstash Redis rate limits, with an in-memory fallback for local dev
lib/session.ts            Signed visitor cookie and access-code check
sources/                  The source of truth (see "Updating the source material")
scripts/build-index.ts    Turns sources/ into lib/generated/knowledge.json
tests/scenarios.ts        End-to-end test scenarios; writes transcripts to tests/transcripts/
```

**What the assistant knows.** The three guides (transcribed from `sources/originals/*.pdf`), Yardstik's clarifications (`sources/decisions.md`: level definitions, billing, intake questions, known contradictions), the white-labeling reference (`sources/white-label.md`), and a compact index of every operation in the API spec with the levels whose guide names it. These go in the system prompt (about 15K tokens) with prompt caching, so after the first request each turn reads them from cache at a fraction of the cost. Full field-level detail and the long-form doc sections (webhooks, adverse action, embeddable views…) stay on the server; the assistant fetches them with two lookup tools when it needs them.

**Conversation history.** The browser sends the whole conversation back on each turn, including the assistant's reasoning blocks, unchanged. Claude's thinking blocks are tied to the exact conversation that produced them, so the history must stay append-only; the server also sets `drop_block` so an altered history degrades gracefully instead of failing.

## Run it locally

Requires Node.js 20.9 or later.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Fill in `.env.local` (see the table below), then:

```bash
npm run dev
```

Open http://localhost:3000 and enter your `ACCESS_CODE`. Without Upstash variables, rate limits are kept in memory, which is fine locally.

To check a production build:

```bash
npm run build && npm start
```

## Environment variables

| Variable | Required | What it is |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Claude API key from the Claude Console (console.anthropic.com → API keys). Server-only. Consider a dedicated key with a monthly spend limit set in the Console. |
| `ACCESS_CODE` | Yes | The shared code you give visitors. Change it to revoke access for new visitors (existing cookies last up to 7 days; change `SESSION_SECRET` too to sign everyone out). |
| `SESSION_SECRET` | Yes | Long random string for signing visitor cookies, e.g. the output of `openssl rand -hex 32`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Recommended in production | Shared store for rate limits. Vercel runs many short-lived server instances, so in-memory limits there are only best-effort. Upstash's free tier is plenty; it stores request counters only, never chat content. (`KV_REST_API_URL` / `KV_REST_API_TOKEN` are also accepted.) |
| `CLAUDE_MODEL` | No | Defaults to `claude-opus-5-5`. |
| `RATE_LIMIT_PER_10_MIN` | No | Chat requests per visitor (and per network) per 10 minutes. Default 15. |
| `RATE_LIMIT_PER_DAY` | No | Chat requests per visitor (and per network) per day. Default 80. |
| `GLOBAL_DAILY_LIMIT` | No | Chat requests per day across everyone, as a spend guard. Default 1000. |
| `MAX_USER_MESSAGES` | No | Visitor messages per conversation. Default 30. |

Fixed caps (in `lib/config.ts`): 4,000 characters per message; up to 3 files per message; PNG, JPG or PDF only (checked by file signature, not just extension); images are downscaled in the browser to 1568 px on the long edge and must then be under 3 MB; PDFs under 2 MB; 3 MB of attachments per conversation (Vercel limits request bodies to 4.5 MB and the whole conversation is re-sent each turn); unlock attempts limited to 10 per 10 minutes per network.

## Deploy to Vercel

1. Push this repository to GitHub (it already is, if you're reading this there).
2. In Vercel: **Add New → Project**, import the repository. The framework preset is detected as Next.js; keep the defaults.
3. Before the first deploy, open **Environment Variables** and add `ANTHROPIC_API_KEY`, `ACCESS_CODE` and `SESSION_SECRET` (Production, and Preview if you use preview links).
4. Add rate-limit storage: **Storage → Create Database → Upstash for Redis** (from the Marketplace), connect it to the project. It sets the Redis URL and token variables for you. Alternatively create a free database at upstash.com and paste `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` yourself.
5. **Deploy.** Share the production URL and the access code with your visitors.
6. Check it: open the URL, enter the code, run one question. In **Logs**, each turn prints a `turn {...}` line with token usage; from the second turn on, `cache_read_input_tokens` should be well above zero.

Notes:
- The chat route allows up to 300 seconds per response (`maxDuration` in `app/api/chat/route.ts`); answers that look things up can take 30 to 90 seconds. On Vercel's Hobby plan the limit is lower; if responses get cut off, use a Pro plan or reduce `maxDuration` expectations.
- The page sends `X-Robots-Tag: noindex` and `X-Frame-Options: DENY`, so it isn't indexed or embeddable elsewhere.
- To use a custom domain, add it under **Settings → Domains**.

## Updating the source material

Everything the assistant says comes from `sources/`. After any change, run `npm run index` (the build also runs it) and redeploy.

| To update… | Edit | Notes |
|---|---|---|
| A guide (Connect, Embed, Build) | `sources/guides/<level>.md`, and replace the PDF in `sources/originals/` | The Markdown is what the assistant reads; keep it a faithful transcription of the PDF. |
| The API spec | Replace `sources/swagger.json` with the new export | `npm run index` fails loudly if an operation the guides use (listed in `LEVEL_USES` in `scripts/build-index.ts`) disappears. If a guide starts or stops naming an endpoint, update `LEVEL_USES`. |
| Level definitions, billing, intake, known contradictions | `sources/decisions.md` | When Yardstik resolves one of the listed contradictions, delete it from the list (and fix the guide if needed). |
| White-labeling | `sources/white-label.md` | Once Yardstik compliance has confirmed this content, remove the "Status" paragraph at the top and the matching caveat rule in `lib/prompt.ts` ("subject to confirmation"). |
| The assistant's behaviour and answer format | `lib/prompt.ts` (`INSTRUCTIONS`) | |
| The three intake questions on the page | `app/client-utils.ts` (`INTAKE`) and the matching text in `sources/decisions.md` and `lib/prompt.ts` | |

Then re-run the scenarios (below) to check nothing regressed.

## Test scenarios

`tests/scenarios.ts` runs six conversations end to end through the real routes and writes a transcript for each to `tests/transcripts/`, with token usage, timing and a few automatic checks (the checks are hints; read the transcripts):

1. Clear fit for Connect
2. Clear fit for Embed, with a white-labeling follow-up
3. Clear fit for Build, with a developer follow-up
4. An ambiguous case
5. A question the docs don't answer (pricing and turnaround)
6. A screenshot upload (`tests/fixtures/shifthub-mockup.png`, a made-up partner screen)

Start the server with generous limits, then run them (each run calls the Claude API):

```bash
RATE_LIMIT_PER_10_MIN=100 RATE_LIMIT_PER_DAY=500 npm run dev
```

```bash
ACCESS_CODE=your-code npm run scenarios
```

Run a subset with `npm run scenarios -- 03 06`.

## Privacy and data

- Visitors are told not to enter real candidate data, and the assistant never asks for any.
- Nothing is stored by this app: no database, no chat logs. Server logs contain only a random visitor id and token counts per turn.
- Messages and attachments are sent to Anthropic's API to generate answers, under your Anthropic account's data terms.
