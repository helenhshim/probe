"use client";
// T1 spike page. Throwaway: replaced by the bare interview page in T3.
// Starts the local agent with a server-issued signed URL and dynamic variables,
// shows the live transcript, lets you type a turn (sendUserMessage), then fetches,
// summarizes and deletes the conversation through /api/spike/finish.
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useRef, useState } from "react";

type Line = { role: string; text: string; at: number };

function Spike() {
  const [lines, setLines] = useState<Line[]>([]);
  const [tools, setTools] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const [err, setErr] = useState<string | null>(null);
  const convId = useRef<string | null>(null);
  const t0 = useRef(0);
  const sec = () => Math.round((Date.now() - t0.current) / 1000);

  const conv = useConversation({
    onConnect: ({ conversationId }) => {
      convId.current = conversationId;
    },
    onMessage: (m) => setLines((l) => [...l, { role: m.role, text: m.message, at: sec() }]),
    onAgentToolResponse: (t) => setTools((x) => [...x, `${t.tool_name} at ${sec()}s`]),
    onInterruption: () => setTools((x) => [...x, `interruption at ${sec()}s`]),
    onError: (message) => setErr(String(message)),
  });

  async function start() {
    setErr(null);
    setLines([]);
    setTools([]);
    setResult(null);
    const r = await fetch("/api/spike/start", { method: "POST" });
    if (!r.ok) return setErr(`start failed: ${r.status}`);
    const { signedUrl, question, pastGaps } = await r.json();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "Error";
      return setErr(
        name === "NotAllowedError"
          ? "Microphone blocked. Allow the mic for 127.0.0.1 in the browser (lock icon in the address bar), and for the browser app in macOS System Settings > Privacy & Security > Microphone. Then reload."
          : `Microphone error: ${name}`,
      );
    }
    t0.current = Date.now();
    conv.startSession({ signedUrl, dynamicVariables: { question, past_gaps: pastGaps } });
  }

  async function finish() {
    const id = convId.current;
    if (!id) return setErr("no conversation id yet");
    setResult("fetching (can take up to a minute)...");
    const r = await fetch("/api/spike/finish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: id }),
    });
    setResult(await r.json());
  }

  const live = conv.status === "connected";
  return (
    <main>
      <h1>T1 spike</h1>
      <p>
        Status: <b>{conv.status}</b> {live && <>· {conv.isSpeaking ? "agent speaking" : "listening"}</>}
      </p>
      <p style={{ display: "flex", gap: 8 }}>
        <button type="button" onClick={start} disabled={live}>Start</button>
        <button type="button" onClick={() => conv.endSession()} disabled={!live}>End</button>
        <button type="button" onClick={finish} disabled={live}>Fetch summary + delete</button>
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) conv.sendUserMessage(typed.trim());
          setLines((l) => [...l, { role: "user (typed)", text: typed.trim(), at: sec() }]);
          setTyped("");
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <label htmlFor="typed" style={{ position: "absolute", left: -9999 }}>Type a turn</label>
        <input id="typed" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type a turn (sendUserMessage)" style={{ flex: 1 }} disabled={!live} />
        <button type="submit" disabled={!live}>Send</button>
      </form>
      {err && <p role="alert" style={{ color: "crimson" }}>{err}</p>}
      <h2>Transcript</h2>
      <ol>
        {lines.map((l, i) => (
          <li key={i}>
            <small>{l.at}s</small> <b>{l.role}</b>: {l.text}
          </li>
        ))}
      </ol>
      <h2>Tool calls and interruptions</h2>
      <p>{tools.length ? tools.join(", ") : "none yet"}</p>
      <h2>After the call</h2>
      <pre style={{ whiteSpace: "pre-wrap" }}>{result ? JSON.stringify(result, null, 2) : "End the call, then click Fetch summary + delete."}</pre>
    </main>
  );
}

export default function Page() {
  return (
    <ConversationProvider>
      <Spike />
    </ConversationProvider>
  );
}
