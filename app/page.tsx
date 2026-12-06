"use client";
// The bare interview page (T3). Start, live transcript, end, plain result, past sessions.
// The browser only ever sends a conversation ID to the server; transcript text stays here for display.
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GapTrend } from "../core/pastGaps";
import type { GapId, SessionRecord } from "../core/schema";
import { ResultView } from "./components/ResultView";

type Line = { role: string; text: string };
type Finished = { record: SessionRecord; baseline: boolean; trends: Partial<Record<GapId, GapTrend>>; vendorDeleted: boolean };

const MIC_HELP =
  "Microphone blocked. Allow the mic for 127.0.0.1 in the browser (lock icon in the address bar) and for the browser in macOS System Settings > Privacy & Security > Microphone. Then reload.";

async function readError(r: Response): Promise<string> {
  try {
    const b = (await r.json()) as { error?: string; detail?: string };
    return [b.error, b.detail].filter(Boolean).join(" ") || `Request failed (HTTP ${r.status}).`;
  } catch {
    return `Request failed (HTTP ${r.status}).`;
  }
}

function Interview() {
  const [lines, setLines] = useState<Line[]>([]);
  const [question, setQuestion] = useState<string | null>(null);
  const [baselineHint, setBaselineHint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  const [result, setResult] = useState<Finished | null>(null);
  const [history, setHistory] = useState<SessionRecord[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const convId = useRef<string | null>(null);
  const finishing = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    const r = await fetch("/api/history");
    if (!r.ok) return setHistoryError(await readError(r));
    setHistoryError(null);
    setHistory((await r.json()) as SessionRecord[]);
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const finish = useCallback(
    async (id: string) => {
      if (finishing.current) return;
      finishing.current = true;
      setScoring(true);
      setError(null);
      try {
        const r = await fetch("/api/session/finish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId: id }),
        });
        if (!r.ok) {
          setError(await readError(r));
        } else {
          setResult((await r.json()) as Finished);
          setPendingId(null);
          void loadHistory();
        }
      } catch {
        setError("Couldn't reach the server to score this call.");
      } finally {
        setScoring(false);
        finishing.current = false;
      }
    },
    [loadHistory],
  );

  const conv = useConversation({
    onConnect: ({ conversationId }) => {
      convId.current = conversationId;
      setPendingId(conversationId);
    },
    onMessage: (m) => setLines((l) => [...l, { role: m.role, text: m.message }]),
    onDisconnect: (d) => {
      if (d.reason === "error") setError(`The call dropped: ${d.message}`);
      if (convId.current) void finish(convId.current);
    },
    onError: (message) => setError(String(message)),
  });

  async function start() {
    setError(null);
    setLines([]);
    setResult(null);
    setPendingId(null);
    convId.current = null;
    const r = await fetch("/api/session/start", { method: "POST" });
    if (!r.ok) return setError(await readError(r));
    const { signedUrl, question: q, pastGaps, baseline } = (await r.json()) as {
      signedUrl: string;
      question: string;
      pastGaps: string;
      baseline: boolean;
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      return setError(e instanceof DOMException && e.name === "NotAllowedError" ? MIC_HELP : "Couldn't open the microphone.");
    }
    setQuestion(q);
    setBaselineHint(baseline);
    conv.startSession({ signedUrl, dynamicVariables: { question: q, past_gaps: pastGaps } });
  }

  async function remove(id: string) {
    const r = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) setHistoryError(await readError(r));
    else await loadHistory();
  }

  async function clearAll() {
    if (!window.confirm("Delete all saved sessions? This can't be undone.")) return;
    const r = await fetch("/api/history", { method: "DELETE" });
    if (!r.ok) setHistoryError(await readError(r));
    else await loadHistory();
  }

  const live = conv.status === "connected" || conv.status === "connecting";
  return (
    <main>
      <h1>Voice Mock Interviewer</h1>
      <p>One behavioral question, up to two follow-ups, then written feedback. Status: <b>{conv.status}</b>{conv.status === "connected" && <> · {conv.isSpeaking ? "interviewer speaking" : "listening"}</>}</p>
      <p style={{ display: "flex", gap: 8 }}>
        <button type="button" onClick={start} disabled={live || scoring}>Start</button>
        <button type="button" onClick={() => conv.endSession()} disabled={!live}>End</button>
      </p>
      {baselineHint && live && <p><small>First session: this one is your baseline.</small></p>}
      {error && (
        <p role="alert" style={{ color: "crimson" }}>
          {error}{" "}
          {pendingId && !live && !scoring && (
            <button type="button" onClick={() => void finish(pendingId)}>Try scoring again</button>
          )}
        </p>
      )}
      {scoring && <p role="status">Scoring your answer. This can take up to a minute.</p>}

      {question && (
        <>
          <h2>Transcript</h2>
          <p><small>Question: {question}</small></p>
          <ol aria-live="polite" style={{ listStyle: "none", padding: 0 }}>
            {lines.map((l, i) => (
              <li key={i} style={{ margin: "8px 0", textAlign: l.role === "user" ? "right" : "left" }}>
                <small>{l.role === "user" ? "You" : "Interviewer"}</small>
                <div style={{ display: "inline-block", maxWidth: "85%", padding: "6px 10px", borderRadius: 8, background: l.role === "user" ? "#e8eefc" : "#f0f0f0" }}>{l.text}</div>
              </li>
            ))}
          </ol>
        </>
      )}

      {result && (
        <>
          <h2>Result</h2>
          <ResultView record={result.record} baseline={result.baseline} trends={result.trends} />
          {!result.vendorDeleted && <p><small>The call couldn't be deleted at ElevenLabs right now. It is removed there within minutes anyway.</small></p>}
        </>
      )}

      <h2>Past sessions</h2>
      {historyError && <p role="alert" style={{ color: "crimson" }}>{historyError}</p>}
      {history.length === 0 ? (
        <p>None yet.</p>
      ) : (
        <>
          <ul style={{ paddingLeft: 0, listStyle: "none" }}>
            {history.map((h) => (
              <li key={h.session.id} style={{ margin: "8px 0" }}>
                <details>
                  <summary>
                    {new Date(h.session.created_at).toLocaleString()} · {h.answers[0]?.story_label ?? "session"} · gaps: {h.answers[0]?.gaps.length ?? 0}
                  </summary>
                  <ResultView record={h} />
                </details>
                <button type="button" onClick={() => void remove(h.session.id)}>Delete this session</button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void clearAll()}>Clear all sessions</button>
        </>
      )}
    </main>
  );
}

export default function Page() {
  return (
    <ConversationProvider>
      <Interview />
    </ConversationProvider>
  );
}
