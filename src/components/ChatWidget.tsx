"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Msg = { role: "user" | "assistant"; text: string };

const SUGGESTIONS = [
  "How is the portfolio doing?",
  "Why did the system buy its last stock?",
  "What changed in the rules this week?",
  "Why were there no trades today?",
  "How much does it cost to run?",
];

export function ChatWidget() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  async function ask(text: string) {
    const t = text.trim().slice(0, 800);
    if (!t || busy) return;
    const next: Msg[] = [...msgs, { role: "user" as const, text: t }].slice(-12);
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, page: path }),
      });
      const j = await r.json().catch(() => ({}));
      setMsgs([...next, { role: "assistant", text: j.answer ?? j.error ?? "Sorry, something went wrong. Please try again." }]);
    } catch {
      setMsgs([...next, { role: "assistant", text: "I couldn't connect. Please check your connection and try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="chat-fab" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="chat-panel">
        {open ? "Close" : "Ask the pilot"}
        <span className="arrow" aria-hidden>
          {open ? "×" : "→"}
        </span>
      </button>
      {open ? (
        <div className="chat-panel" id="chat-panel" role="dialog" aria-label="Ask the pilot">
          <div className="chat-head">
            <div>
              <b>Ask the pilot</b>
              <div className="small">Answers from the live records. It can explain, but it can&apos;t trade or change rules.</div>
            </div>
            {msgs.length ? (
              <button className="link" onClick={() => setMsgs([])}>
                Clear
              </button>
            ) : null}
          </div>
          <div className="chat-body">
            {!msgs.length ? (
              <div className="chat-suggest">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => ask(s)}>
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
            {msgs.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.text}
              </div>
            ))}
            {busy ? <div className="bubble assistant typing">Reading the records…</div> : null}
            <div ref={end} />
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about trades, rules, costs…"
              maxLength={800}
              aria-label="Your question"
            />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send">
              →
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
