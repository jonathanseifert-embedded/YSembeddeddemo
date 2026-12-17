"use client";

import type Anthropic from "@anthropic-ai/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Header } from "../Header";
import { INTAKE, intakeMessage, prepareFile, splitChoices, type PreparedFile } from "./client-utils";

type Msg = Anthropic.Beta.BetaMessageParam;
type Item =
  | { role: "user"; text: string; files: { name: string; preview?: string }[] }
  | { role: "assistant"; text: string; status?: string; streaming?: boolean };

const MAX_TEXT = 4000;

export default function Page() {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  useEffect(() => {
    fetch("/api/unlock")
      .then((r) => r.json())
      .then((d) => {
        setConfigured(d.configured !== false);
        setUnlocked(Boolean(d.unlocked));
      })
      .catch(() => setUnlocked(false));
  }, []);

  return (
    <div className="app">
      <Header
        active="advisor"
        right={
          unlocked && configured ? (
            <button className="ghost" onClick={() => window.location.reload()}>
              New chat
            </button>
          ) : null
        }
      />
      {unlocked === null ? null : !configured ? (
        <NotConfigured />
      ) : unlocked ? (
        <Chat onLocked={() => setUnlocked(false)} />
      ) : (
        <Gate onUnlock={() => setUnlocked(true)} />
      )}
    </div>
  );
}

function NotConfigured() {
  return (
    <main className="gate">
      <div className="card">
        <h1>Advisor not set up yet</h1>
        <p className="hint">
          The AI advisor needs a Claude API key on the server. In the meantime, the{" "}
          <a href="/">integration builder</a> creates a plan for your chosen setup, with the process and API calls, as a
          PDF.
        </p>
      </div>
    </main>
  );
}

function Gate({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    }).catch(() => null);
    setBusy(false);
    if (r?.ok) return onUnlock();
    setError((await r?.json().catch(() => null))?.error ?? "Something went wrong. Please try again.");
  }
  return (
    <main className="gate">
      <form className="card" onSubmit={submit}>
        <h1>Integration Advisor</h1>
        <div className="hint">Find the Yardstik integration level that fits your platform. Enter the access code you were given.</div>
        <input
          type="password"
          autoFocus
          aria-label="Access code"
          placeholder="Access code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={!code || busy}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
    </main>
  );
}

function Chat({ onLocked }: { onLocked: () => void }) {
  const [history, setHistory] = useState<Msg[]>([]); // API-format history, returned to the server unchanged
  const [items, setItems] = useState<Item[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [items]);

  const send = useCallback(
    async (messageText: string, attachments: PreparedFile[] = []) => {
      const trimmed = messageText.trim();
      if ((!trimmed && attachments.length === 0) || busy) return;
      setError("");
      setBusy(true);
      const content: Anthropic.Beta.BetaContentBlockParam[] = [
        ...attachments.map((f) => f.block),
        { type: "text", text: trimmed || "Here are screenshots of our product or desired flow." },
      ];
      const userMsg: Msg = { role: "user", content };
      const prior = historyRef.current;
      setItems((it) => [
        ...it,
        { role: "user", text: trimmed, files: attachments.map((f) => ({ name: f.name, preview: f.preview })) },
        { role: "assistant", text: "", streaming: true },
      ]);
      setText("");
      setFiles([]);

      const updateLast = (fn: (a: Extract<Item, { role: "assistant" }>) => Partial<Item>) =>
        setItems((it) => {
          const last = it[it.length - 1];
          if (!last || last.role !== "assistant") return it;
          return [...it.slice(0, -1), { ...last, ...fn(last) } as Item];
        });
      const fail = (msg: string) => {
        setError(msg);
        // Drop the unanswered user message and placeholder so the visitor can retry.
        setItems((it) => it.slice(0, -2));
        setText(trimmed);
        setFiles(attachments);
      };

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [...prior, userMsg] }),
        });
        if (!res.ok || !res.body) {
          const d = await res.json().catch(() => null);
          if (d?.locked) onLocked();
          fail(d?.error ?? "Something went wrong. Please try again.");
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let finished = false;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line);
            if (ev.type === "text") updateLast((a) => ({ text: a.text + ev.text, status: undefined }));
            else if (ev.type === "status") updateLast(() => ({ status: ev.text }));
            else if (ev.type === "final") {
              finished = true;
              updateLast(() => ({ text: ev.text, status: undefined, streaming: false }));
              setHistory([...prior, userMsg, ...(ev.append as Msg[])]);
            } else if (ev.type === "error") {
              finished = true;
              fail(ev.message);
            }
          }
        }
        if (!finished) fail("The connection was interrupted. Please try again.");
      } catch {
        fail("Couldn't reach the advisor. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy, onLocked],
  );

  async function addFiles(list: FileList | null) {
    if (!list) return;
    setError("");
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= 3) {
        setError("Attach up to 3 files per message.");
        break;
      }
      try {
        next.push(await prepareFile(f));
      } catch (e) {
        setError((e as Error).message);
      }
    }
    setFiles(next);
    if (fileRef.current) fileRef.current.value = "";
  }

  const lastAssistant = [...items].reverse().find((i) => i.role === "assistant") as Extract<Item, { role: "assistant" }> | undefined;
  const started = items.length > 0;

  return (
    <>
      <div className="scroll" ref={scrollRef}>
        <div className="column">
          <div className="msg assistant">
            <div className="bubble md">
              <h2 style={{ border: 0, marginTop: 0 }}>Which Yardstik integration fits you?</h2>
              <p>
                I'll help you choose between <strong>Connect</strong>, <strong>Embed</strong> and <strong>Build</strong>,
                and show what building it involves. Answer three quick questions, or skip ahead and describe what you want
                to build. You can attach screenshots or mockups of your product (PNG, JPG or PDF).
              </p>
              {!started && (
                <div className="intake">
                  {INTAKE.map((q) => (
                    <div key={q.id}>
                      <div className="q">{q.question}</div>
                      <div className="chips">
                        {q.options.map((o) => (
                          <button
                            key={o.value}
                            className={`chip ${answers[q.id] === o.value ? "on" : ""}`}
                            aria-pressed={answers[q.id] === o.value}
                            onClick={() =>
                              setAnswers((a) => ({ ...a, [q.id]: a[q.id] === o.value ? "" : o.value }))
                            }
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="row">
                    <button
                      className="primary"
                      disabled={busy || !Object.values(answers).some(Boolean)}
                      onClick={() => send(intakeMessage(answers, text), files)}
                    >
                      Get my recommendation
                    </button>
                    <span className="hint">Not sure about one? Leave it blank, or just type below.</span>
                  </div>
                </div>
              )}
              <div className="notice">
                Please don't enter real candidate information (names, SSNs, dates of birth, report results). Use made-up
                examples.
              </div>
            </div>
          </div>

          {items.map((item, i) =>
            item.role === "user" ? (
              <div key={i} className="msg user">
                <div className="bubble">
                  {item.text}
                  {item.files.length > 0 && (
                    <div className="files">
                      {item.files.map((f, j) =>
                        f.preview ? <img key={j} className="thumb" src={f.preview} alt={f.name} /> : <span key={j} className="file">{f.name}</span>,
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <AssistantBubble
                key={i}
                item={item}
                showChoices={item === lastAssistant && !busy}
                onChoice={(c) => send(c)}
              />
            ),
          )}
          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </div>

      <div className="composer">
        <div className="column">
          <form
            className="box"
            onSubmit={(e) => {
              e.preventDefault();
              send(started ? text : intakeMessage(answers, text), files);
            }}
          >
            <textarea
              rows={2}
              value={text}
              maxLength={MAX_TEXT}
              placeholder={started ? "Ask a follow-up…" : "Or describe what you want to build…"}
              aria-label="Message"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="bar">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                multiple
                hidden
                onChange={(e) => addFiles(e.target.files)}
              />
              <button type="button" className="attach" disabled={busy} onClick={() => fileRef.current?.click()}>
                Attach screenshot
              </button>
              {files.map((f, i) => (
                <span key={i} className="pending">
                  {f.name}
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </span>
              ))}
              <span className="spacer" style={{ flex: 1 }} />
              <button className="primary" disabled={busy || (!text.trim() && files.length === 0)}>
                {busy ? "Working…" : "Send"}
              </button>
            </div>
          </form>
          <div className="foot">
            Answers come from Yardstik's integration guides and API reference. Confirm details with your Yardstik contact.
          </div>
        </div>
      </div>
    </>
  );
}

function AssistantBubble({
  item,
  showChoices,
  onChoice,
}: {
  item: Extract<Item, { role: "assistant" }>;
  showChoices: boolean;
  onChoice: (c: string) => void;
}) {
  const { body, choices } = splitChoices(item.text);
  return (
    <div className="msg assistant">
      <div className="bubble">
        {body ? (
          <div className="md">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) =>
                  href && /^https?:\/\//.test(href) ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {children}
                    </a>
                  ) : (
                    <span>{children}</span>
                  ),
                img: () => null,
              }}
            >
              {body}
            </ReactMarkdown>
          </div>
        ) : (
          item.streaming && (
            <div className="dots" aria-label="Thinking">
              <span />
              <span />
              <span />
            </div>
          )
        )}
        {item.status && <div className="status">{item.status}…</div>}
        {showChoices && !item.streaming && choices.length > 0 && (
          <div className="chips" style={{ marginTop: 12 }}>
            {choices.map((c) => (
              <button key={c} className="chip" onClick={() => onChoice(c)}>
                {c}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
