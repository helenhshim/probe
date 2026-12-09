"use client";
// The chat UI (T6). A thread, the orb above the message box while the call is live, a stacked step
// progress message while scoring, and the scorecard as the last message. Same routes as T3.
// The browser only ever sends a conversation ID to the server; transcript text stays here for display.
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasConsent, saveConsent } from "../core/consent";
import { readLastQuestion, saveLastQuestion } from "../core/lastQuestion";
import { passes, scoreOf } from "../core/result";
import type { GapTrend } from "../core/pastGaps";
import { echoKey, forAgent } from "../core/typed";
import type { GapId, SessionRecord } from "../core/schema";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ConsentSheet } from "./components/ConsentSheet";
import { MiniOrb, Orb, type OrbState } from "./components/Orb";
import { ResultView } from "./components/ResultView";

type Msg = { id: number; role: "ai" | "you"; text: string; typed: boolean };
type Finished = { record: SessionRecord; baseline: boolean; trends: Partial<Record<GapId, GapTrend>>; vendorDeleted: boolean };

const micHelp = () =>
  `Microphone blocked. Allow the mic for ${window.location.hostname} in the browser (lock icon in the address bar) and for the browser in your system's microphone privacy settings. Then reload.`;
/** Self-hosted audio worklets (scripts/copy-worklets.mjs), so the CSP needs no blob:, data: or CDN. */
const WORKLETS = {
  workletPaths: { rawAudioProcessor: "/elevenlabs/rawAudioProcessor.js", audioConcatProcessor: "/elevenlabs/audioConcatProcessor.js" },
  libsampleratePath: "/elevenlabs/libsamplerate.worklet.js",
};
/** Until /api/config answers: the longest call, so the countdown never starts low. The server sends the real value. */
const DEFAULT_LIMIT_SEC = 900;
/** Shown while the finish route works. Only the steps a user cares about: masking and the vendor delete fold into
 * "Transcribing" and "Finalizing". The route is one request, so these follow elapsed time, not server events. */
const STEPS = ["Transcribing", "Scoring answer", "Finalizing"];
const STEP_AT_MS = [0, 1500];
/** A typed reply may come back as a user transcript. Skip an echo of the same text seen within this window. */
const ECHO_WINDOW_MS = 15000;
/** Spike run 3: one typed turn got no reply. If the interviewer says nothing this long after a typed reply, say so. */
const NO_REPLY_MS = 12000;

async function readError(r: Response): Promise<string> {
  try {
    const b = (await r.json()) as { error?: string; detail?: string };
    return [b.error, b.detail].filter(Boolean).join(" ") || `Request failed (HTTP ${r.status}).`;
  } catch {
    return `Request failed (HTTP ${r.status}).`;
  }
}

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const I = {
  mic: "M7 2.5h6v10H7zM4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5",
  micoff: "M7 2.5h6v10H7zM4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5M3 3l14 14",
  phone: "M3.5 16.5l13-13M6.3 11.6c-1.4-1.9-2.2-3.9-2.4-5.3-.1-.6.3-1.2.9-1.4l1.6-.5c.5-.2 1.1.1 1.3.6l.8 2c.2.5 0 1-.4 1.3l-.9.6c.3.7.7 1.4 1.2 2M9.8 13.2c.6.4 1.3.8 2 1.1l.6-.9c.3-.4.9-.6 1.3-.4l2 .8c.5.2.8.8.6 1.3l-.5 1.6c-.2.6-.8 1-1.4.9-1.6-.2-3.5-1-5.1-2.2",
  up: "M10 15.5V5M5.5 9.5L10 5l4.5 4.5",
  plus: "M10 4v12M4 10h12",
  trash: "M4 6h12M8 6V4h4v2M6 6l.8 10.5h6.4L14 6",
  menu: "M3 5.5h14M3 10h14M3 14.5h14",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  close: "M5 5l10 10M15 5L5 15",
};

/** One row per step, stacked. Done rows get a check, the current row a spinner and a shimmer, later rows stay muted.
 * A row's class change replays its CSS entry animation, so each step slides in as it starts. */
/** A past session's score in the history list: a pass or fail dot, then the number. */
function ScoreTag({ score }: { score: number }) {
  const pass = passes(score);
  return (
    <span className={`score-tag ${pass ? "pass" : "fail"}`}>
      <span className="sr-only">{pass ? "Pass" : "Fail"}, score </span>
      {score}
    </span>
  );
}

function Progress({ step }: { step: number }) {
  const said = `Scoring progress: step ${step + 1} of ${STEPS.length}, ${STEPS[step].toLowerCase()}`;
  return (
    <div className="agent-steps" role="status" aria-label={said}>
      <span className="sr-only">{said}</span>
      <ol aria-hidden="true">
        {STEPS.map((label, i) => {
          const cls = i < step ? "done" : i === step ? "now" : "todo";
          return (
            <li key={label} className={cls}>
              <span className="ic">{cls === "done" && <Icon d={I.check} size={9} />}</span>
              <span className="lbl">{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Interview() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [baselineHint, setBaselineHint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<Finished | null>(null);
  const [viewing, setViewing] = useState<SessionRecord | null>(null);
  const [history, setHistory] = useState<SessionRecord[]>([]);
  const [historyOn, setHistoryOn] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  /** Which destructive action is waiting for a yes: one session (its id) or all of them. */
  /** The question a "Try this question again" asked for, kept across the demo consent sheet. */
  const retryId = useRef<string | undefined>(undefined);
  const [confirming, setConfirming] = useState<{ kind: "one"; id: string } | { kind: "all" } | null>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const [starting, setStarting] = useState(false);
  // The server decides the mode (APP_MODE). null until /api/config answers, then Start unlocks.
  const [mode, setMode] = useState<"local" | "demo" | null>(null);
  const [limitSec, setLimitSec] = useState(DEFAULT_LIMIT_SEC);
  const [privacyUrl, setPrivacyUrl] = useState<string | null>(null);
  const [consentOpen, setConsentOpen] = useState<"ask" | "read" | null>(null);
  const [capLink, setCapLink] = useState<string | null>(null);
  const [left, setLeft] = useState(DEFAULT_LIMIT_SEC);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const typedEchoes = useRef<{ text: string; at: number }[]>([]);
  const [noReply, setNoReply] = useState(false);
  const noReplyTimer = useRef<number | undefined>(undefined);
  const convId = useRef<string | null>(null);
  const finishing = useRef(false);
  const startedAt = useRef(0);
  const nextId = useRef(0);
  const endBtn = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const loadHistory = useCallback(async () => {
    const r = await fetch("/api/history");
    if (r.status === 404) return setHistoryOn(false); // hosted demo: no history routes, no sidebar
    setHistoryOn(true);
    if (!r.ok) return setHistoryError(await readError(r));
    setHistoryError(null);
    setHistory((await r.json()) as SessionRecord[]);
  }, []);

  useEffect(() => () => window.clearTimeout(noReplyTimer.current), []);

  // Phone drawer: focus moves into it on open and back to the menu button on close; Esc closes it.
  const drawerWasOpen = useRef(false);
  useEffect(() => {
    if (sideOpen) {
      drawerWasOpen.current = true;
      sideRef.current?.focus(); // the drawer itself, so Tab goes straight into it without a ring on its first button
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSideOpen(false);
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
    if (drawerWasOpen.current) {
      drawerWasOpen.current = false;
      menuBtn.current?.focus();
    }
  }, [sideOpen]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/config");
        const c = (await r.json()) as { mode: "local" | "demo"; limitSec: number; privacyUrl: string | null };
        if (!alive) return;
        setLimitSec(c.limitSec);
        setPrivacyUrl(c.privacyUrl);
        setLeft(c.limitSec);
        setMode(c.mode);
        if (c.mode === "local") void loadHistory();
      } catch {
        // Can't tell the mode: stay locked rather than guess.
        if (alive) setError("Couldn't reach the server.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadHistory]);

  const clearNoReply = useCallback(() => {
    window.clearTimeout(noReplyTimer.current);
    setNoReply(false);
  }, []);

  const finish = useCallback(
    async (id: string) => {
      if (finishing.current) return;
      finishing.current = true;
      setScoring(true);
      setStep(0);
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
      startedAt.current = Date.now();
      setLeft(limitSec);
      setPendingId(conversationId);
    },
    onMessage: (m) => {
      if (m.role === "user") {
        // Drop the echo of a typed reply (already shown, tagged) so it doesn't appear twice.
        const now = Date.now();
        const pending = typedEchoes.current.filter((e) => now - e.at < ECHO_WINDOW_MS);
        const hit = pending.findIndex((e) => e.text === echoKey(m.message));
        typedEchoes.current = pending.filter((_, i) => i !== hit);
        if (hit !== -1) return;
      }
      if (m.role !== "user") clearNoReply();
      setMsgs((l) => [...l, { id: nextId.current++, role: m.role === "user" ? "you" : "ai", text: m.message, typed: false }]);
    },
    onDisconnect: (d) => {
      if (d.reason === "error") setError(`The call dropped: ${d.message}`);
      clearNoReply();
      if (convId.current) void finish(convId.current);
    },
    onError: (message) => setError(String(message)),
  });

  const connected = conv.status === "connected";
  const live = connected || conv.status === "connecting";
  const orbState: OrbState = scoring ? "thinking" : connected ? (conv.isSpeaking ? "speaking" : "listening") : live ? "idle" : "off";
  const empty = msgs.length === 0 && !result && !viewing && !scoring && !live && !error;

  // Scoring progress follows elapsed time up to "Scoring answer", then waits for the server.
  useEffect(() => {
    if (!scoring) return;
    const timers = STEP_AT_MS.slice(1).map((ms, i) => window.setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach(window.clearTimeout);
  }, [scoring]);

  // Time left, shown while connected.
  useEffect(() => {
    if (!connected) return;
    const t = window.setInterval(() => setLeft(Math.max(0, limitSec - (Date.now() - startedAt.current) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [connected, limitSec]);

  // Keep the newest message in view; move focus to End when the call starts and to the result when it lands.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (viewing) topRef.current?.scrollIntoView({ block: "start" }); // a past session reads from its top
    else bottom.current?.scrollIntoView({ block: "end", behavior: reduce ? "auto" : "smooth" });
  }, [msgs, scoring, result, error, viewing]);
  useEffect(() => {
    if (connected) endBtn.current?.focus();
  }, [connected]);
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  const getVolume = useCallback(() => (conv.isSpeaking ? conv.getOutputVolume() : conv.getInputVolume()), [conv]);

  function reset() {
    setError(null);
    setCapLink(null);
    setMsgs([]);
    setResult(null);
    setViewing(null);
    setPendingId(null);
    convId.current = null;
    typedEchoes.current = [];
    clearNoReply();
    setDraft("");
  }

  function sendTyped(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !connected) return;
    try {
      conv.sendUserMessage(forAgent(text));
    } catch {
      return setError("Couldn't send that message. Try again, or speak your answer.");
    }
    typedEchoes.current.push({ text: echoKey(text), at: Date.now() });
    setMsgs((l) => [...l, { id: nextId.current++, role: "you", text, typed: true }]);
    setDraft("");
    clearNoReply();
    noReplyTimer.current = window.setTimeout(() => setNoReply(true), NO_REPLY_MS);
  }

  /** The demo asks for consent first (once per version). Nothing is sent to the server until then. */
  function begin(questionId?: string) {
    retryId.current = questionId;
    if (mode === "demo" && !hasConsent(window.localStorage)) return setConsentOpen("ask");
    void start(questionId);
  }

  /** `questionId` asks the same guide question again. The demo also sends its last question, so the next one differs. */
  async function start(questionId?: string) {
    reset();
    setStarting(true);
    try {
      const lastQuestionId = mode === "demo" ? readLastQuestion(window.localStorage) : undefined;
      const r = await fetch("/api/session/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(questionId ? { questionId } : {}), ...(lastQuestionId ? { lastQuestionId } : {}) }),
      });
      if (!r.ok) {
        if (r.status === 429) {
          const b = (await r.json().catch(() => ({}))) as { error?: string; videoUrl?: string | null };
          setCapLink(b.videoUrl ?? null);
          return setError(b.error ?? "Today's demo interviews are used up.");
        }
        return setError(await readError(r));
      }
      const { signedUrl, question: q, questionId: qid, pastGaps, baseline } = (await r.json()) as {
        signedUrl: string;
        question: string;
        questionId: string;
        pastGaps: string;
        baseline: boolean;
      };
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch (e) {
        return setError(e instanceof DOMException && e.name === "NotAllowedError" ? micHelp() : "Couldn't open the microphone.");
      }
      setBaselineHint(baseline);
      // The demo agent gets only the question ID the server picked; it holds the question texts itself.
      if (mode === "demo") saveLastQuestion(window.localStorage, qid);
      conv.startSession(
        mode === "demo"
          ? { signedUrl, dynamicVariables: { question_id: qid }, ...WORKLETS }
          : { signedUrl, dynamicVariables: { question: q, past_gaps: pastGaps }, ...WORKLETS },
      );
    } catch {
      setError("Couldn't reach the server to start.");
    } finally {
      setStarting(false);
    }
  }

  async function remove(id: string) {
    const r = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) setHistoryError(await readError(r));
    else {
      if (viewing?.session.id === id) reset();
      await loadHistory();
    }
  }

  async function clearAll() {
    const r = await fetch("/api/history", { method: "DELETE" });
    if (!r.ok) setHistoryError(await readError(r));
    else {
      if (viewing) reset();
      await loadHistory();
    }
  }

  function openPast(rec: SessionRecord) {
    if (live || scoring) return;
    reset();
    setViewing(rec);
    setSideOpen(false);
  }

  function newInterview() {
    if (live || scoring) return;
    reset();
    setSideOpen(false);
  }

  /** The score of the newest saved session older than this one (history is newest first). Demo mode has no history. */
  const previousScore = (r: SessionRecord): number | null => {
    const prev = history.find((h) => h.session.id !== r.session.id && h.session.created_at < r.session.created_at && h.answers[0]);
    return prev ? scoreOf(prev.answers[0]) : null;
  };
  const busy = live || scoring;
  const status = scoring ? (
    <>Scoring <b>your answer</b></>
  ) : conv.status === "connecting" ? (
    <b>Connecting</b>
  ) : conv.isSpeaking ? (
    <>Interviewer <b>speaking</b>. Talk to interrupt</>
  ) : (
    <><b>Listening</b> take your time</>
  );

  return (
    <div className={`app${historyOn ? " has-side" : ""}`}>
      <a className="skip" href="#composer">Skip to message box</a>
      {historyOn && (
        <nav className={`side${sideOpen ? " open" : ""}`} aria-label="Past sessions" id="side" ref={sideRef} tabIndex={-1}>
          <div className="side-top">
            <button className="new" type="button" onClick={newInterview} disabled={busy}>
              <Icon d={I.plus} /> New interview
            </button>
            <button className="ibtn side-close" type="button" aria-label="Close past sessions" onClick={() => setSideOpen(false)}>
              <Icon d={I.close} size={16} />
            </button>
          </div>
          <h2>Last sessions</h2>
          {history.length === 0 ? (
            <p className="side-note">None yet.</p>
          ) : (
            <ul>
              {history.map((h) => (
                <li key={h.session.id}>
                  <button
                    type="button"
                    className="item"
                    aria-current={viewing?.session.id === h.session.id ? "true" : undefined}
                    onClick={() => openPast(h)}
                    disabled={busy}
                  >
                    <span className="item-t">{h.answers[0]?.story_label || "Session"}</span>
                    <small>
                      {new Date(h.session.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </small>
                    {h.answers[0] && <ScoreTag score={scoreOf(h.answers[0])} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {historyError && <p className="side-note" role="alert" style={{ color: "var(--err)" }}>{historyError}</p>}
          {history.length > 0 && (
            <button className="clear" type="button" onClick={() => setConfirming({ kind: "all" })} disabled={busy}>Clear all sessions</button>
          )}
        </nav>
      )}
      {historyOn && sideOpen && <div className="scrim" aria-hidden="true" onClick={() => setSideOpen(false)} />}

      <main className="col" id="main" inert={sideOpen || undefined}>
        <header className="top">
          <div className="top-l">
            {historyOn && (
              <button className="ibtn menu-btn" type="button" ref={menuBtn} aria-label="Past sessions" aria-expanded={sideOpen} aria-controls="side" onClick={() => setSideOpen((o) => !o)}>
                <Icon d={I.menu} size={18} />
              </button>
            )}
            <h1 className="logo"><MiniOrb />Probe</h1>
          </div>
          <div className="chips">
            {connected && <span className="chip"><span className="dot" aria-hidden="true" />Live</span>}
            {connected && <span className="chip" role="timer" aria-label={`${clock(left)} left`}>{clock(left)} left</span>}
            {!live && !scoring && result && <span className="chip opt">Call ended</span>}
            {!live && !scoring && !result && !viewing && <span className="chip opt">Behavioral</span>}
            {!live && !scoring && !result && !viewing && mode === "local" && <span className="chip opt">{Math.round(limitSec / 60)} min max</span>}
            {!live && !scoring && !result && !viewing && mode === "demo" && <span className="chip opt">Demo, {Math.round(limitSec / 60)} min max</span>}
            {viewing && (
              <button className="ibtn" type="button" aria-label="Delete this session" title="Delete this session" onClick={() => setConfirming({ kind: "one", id: viewing.session.id })}>
                <Icon d={I.trash} />
              </button>
            )}
          </div>
        </header>

        <div className="scroll">
          {empty ? (
            <div className="empty">
              <Orb state="idle" size={110} />
              <h2>Practice an answer out loud</h2>
              <p>One behavioral question. Up to two follow-ups aimed at what your answer leaves out. Then a score out of 100 and the exact spots your answer fell short.</p>
              <ul className="sugs" aria-label="Examples of follow-ups">
                <li className="sug">Skip the result, and it asks <q>How did you measure it?</q></li>
                <li className="sug">Blur who decided, and it asks <q>What did you personally decide?</q></li>
              </ul>
            </div>
          ) : (
            <div className="thread" role="log" aria-label="Interview" aria-live="polite" aria-relevant="additions">
              <div ref={topRef} />
              {baselineHint && live && <p className="hint">First session: this one is your baseline.</p>}
              {msgs.map((m) =>
                m.role === "ai" ? (
                  <div className="msg ai" key={m.id}>
                    <MiniOrb />
                    <div className="t"><span className="sr">Interviewer: </span>{m.text}</div>
                  </div>
                ) : (
                  <div className="msg you" key={m.id}>
                    <div className="b">
                      <span className="sr">You{m.typed ? " (typed)" : ""}: </span>{m.text}
                      {m.typed && <span className="tag" aria-hidden="true">typed</span>}
                    </div>
                  </div>
                ),
              )}
              {scoring && (
                <div className="msg ai">
                  <Orb state="thinking" size={20} />
                  <Progress step={step} />
                </div>
              )}
              {error && (
                <div className="msg ai err" role="alert">
                  <MiniOrb />
                  <div className="t">
                    {error}
                    {capLink && (
                      <> <a href={capLink} target="_blank" rel="noopener noreferrer">Watch the walkthrough video</a>.</>
                    )}
                    {pendingId && !live && !scoring && (
                      <button className="retry" type="button" onClick={() => void finish(pendingId)}>Try scoring again</button>
                    )}
                  </div>
                </div>
              )}
              {result && (
                <div className="msg ai" ref={resultRef} tabIndex={-1} aria-label="Result">
                  <MiniOrb />
                  <ResultView
                    record={result.record}
                    baseline={result.baseline}
                    previousScore={previousScore(result.record)}
                    onRetry={busy ? undefined : () => begin(result.record.session.question_id)}
                    saved={
                      result.vendorDeleted
                        ? mode === "demo" ? "Nothing was saved. The call was deleted at ElevenLabs." : "Saved to the history file on this laptop, masked. The call was deleted at ElevenLabs."
                        : "The call couldn't be deleted at ElevenLabs right now. It is removed there within minutes anyway."
                    }
                  />
                </div>
              )}
              {viewing && (
                <div className="msg ai" aria-label="Past session">
                  <MiniOrb />
                  <ResultView
                    record={viewing}
                    previousScore={previousScore(viewing)}
                    onRetry={busy ? undefined : () => begin(viewing.session.question_id)}
                    saved="Saved on this laptop, masked."
                  />
                </div>
              )}
              <div ref={bottom} />
            </div>
          )}
        </div>

        {live && (
          <div className="dock">
            <Orb state={orbState} size={84} getVolume={getVolume} />
            <span className="status" role="status">{status}</span>
          </div>
        )}

        {live ? (
          <form className="composer" id="composer" onSubmit={sendTyped}>
            <label htmlFor="msg" className="sr">Message</label>
            <input
              id="msg"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={!connected}
              placeholder={connected ? "Type a reply, or just speak" : "Connecting..."}
              autoComplete="off"
              enterKeyHint="send"
            />
            {noReply && connected && (
              <p className="noreply" role="status">No reply to your typed message yet. Try speaking, or send it again.</p>
            )}
            <div className="crow">
              {(
                <button className="ibtn" type="button" aria-pressed={conv.isMuted} aria-label={conv.isMuted ? "Unmute microphone" : "Mute microphone"} onClick={() => conv.setMuted(!conv.isMuted)} disabled={!connected}>
                  <Icon d={conv.isMuted ? I.micoff : I.mic} size={17} />
                </button>
              )}
              <div className="r">
                <button className="end" type="button" ref={endBtn} onClick={() => conv.endSession()}>
                  <Icon d={I.phone} size={15} /> End
                </button>
                <button className="send" type="submit" aria-label="Send message" disabled={!connected || !draft.trim()}>
                  <Icon d={I.up} size={15} />
                </button>
              </div>
            </div>
          </form>
        ) : (
          // Before and after a call there is nothing to type into, so the box is a start bar, not a disabled input.
          <div className="composer idle" id="composer">
            <p className="idle-hint">
              {scoring ? "Scoring your answer..." : "The interview starts by voice. Once it starts, you can also type replies."}
            </p>
            <button className="voice" type="button" onClick={() => begin()} disabled={scoring || starting || mode === null}>
              <MiniOrb />
              {starting ? "Starting..." : result || viewing || error ? "Start a new interview" : "Start voice interview"}
            </button>
          </div>
        )}
        <div className="foot">
          {mode === "demo" ? (
            <>
              {connected ? "Recording. Demo saves nothing." : "Voice by ElevenLabs. Scored by Anthropic. Demo saves nothing."}{" "}
              <button className="linkish" type="button" onClick={() => setConsentOpen("read")}>Privacy note</button>
            </>
          ) : (
            "Voice by ElevenLabs. Scored by Anthropic. Only masked text is saved, on this laptop."
          )}
        </div>
        {confirming && (
          <ConfirmDialog
            title={confirming.kind === "all" ? "Delete all saved sessions?" : "Delete this session?"}
            body={
              confirming.kind === "all"
                ? "Every saved session is removed from this laptop. This can't be undone."
                : "Its score, notes and masked transcript are removed from this laptop. This can't be undone."
            }
            confirmLabel={confirming.kind === "all" ? "Delete all" : "Delete"}
            onClose={() => setConfirming(null)}
            onConfirm={() => {
              const c = confirming;
              setConfirming(null);
              void (c.kind === "all" ? clearAll() : remove(c.id));
            }}
          />
        )}
        {consentOpen && (
          <ConsentSheet
            privacyUrl={privacyUrl}
            onClose={() => setConsentOpen(null)}
            onAgree={
              consentOpen === "ask"
                ? () => {
                    saveConsent(window.localStorage);
                    setConsentOpen(null);
                    void start(retryId.current);
                  }
                : undefined
            }
          />
        )}
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <ConversationProvider>
      <Interview />
    </ConversationProvider>
  );
}
