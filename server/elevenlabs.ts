// The few ElevenLabs calls the routes need. Dependencies (fetch, sleep) are passed in so tests never touch the network.
import type { Turn } from "../core/metrics";

const API = "https://api.elevenlabs.io/v1/convai";

export type Fetch = typeof fetch;

export type RawTurn = {
  role: "user" | "agent";
  message: string | null;
  time_in_call_secs: number;
  /** "audio" for speech, "text" for a typed reply (seen in spike run 3). Missing counts as spoken. */
  source_medium?: "audio" | "text" | null;
  tool_calls?: { tool_name?: string }[];
};

export type Conversation = {
  status?: string;
  agent_id?: string;
  transcript?: RawTurn[];
  metadata?: { call_duration_secs?: number; start_time_unix_secs?: number; termination_reason?: string };
  conversation_initiation_client_data?: { dynamic_variables?: Record<string, unknown> };
};

export class VendorError extends Error {
  constructor(
    readonly kind: "not_found" | "failed" | "not_ended" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "VendorError";
  }
}

export async function getSignedUrl(f: Fetch, key: string, agentId: string): Promise<string> {
  const r = await f(`${API}/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`, {
    headers: { "xi-api-key": key },
    cache: "no-store",
  });
  if (!r.ok) throw new VendorError("unavailable", `ElevenLabs refused the signed URL request (HTTP ${r.status}).`);
  const body = (await r.json()) as { signed_url?: string };
  if (!body.signed_url) throw new VendorError("unavailable", "ElevenLabs returned no signed URL.");
  return body.signed_url;
}

/**
 * Fetch a finished conversation. Retention is 0, so ElevenLabs deletes it within minutes:
 * poll until the status is done (about every 3 s, up to 30 s), then return it.
 */
export async function fetchConversation(
  f: Fetch,
  key: string,
  id: string,
  opts: { sleep: (ms: number) => Promise<void>; intervalMs?: number; maxWaitMs?: number },
): Promise<Conversation> {
  const interval = opts.intervalMs ?? 3000;
  const maxWait = opts.maxWaitMs ?? 30000;
  let waited = 0;
  for (;;) {
    let status = 0;
    try {
      const r = await f(`${API}/conversations/${encodeURIComponent(id)}`, { headers: { "xi-api-key": key }, cache: "no-store" });
      status = r.status;
      if (r.status === 404) throw new VendorError("not_found", "ElevenLabs no longer has this call.");
      if (r.ok) {
        const body = (await r.json()) as Conversation;
        if (body.status === "done") return body;
        if (body.status === "failed") throw new VendorError("failed", "ElevenLabs marked this call as failed.");
      }
    } catch (err) {
      if (err instanceof VendorError) throw err;
      // A network blip: treat it like a not-ready poll and try again until the window closes.
    }
    if (waited >= maxWait) {
      throw new VendorError(
        "not_ended",
        status && status !== 200 ? `ElevenLabs kept answering HTTP ${status}.` : "The call hasn't finished processing. End the call and try again.",
      );
    }
    await opts.sleep(interval);
    waited += interval;
  }
}

/** Best effort. Returns true when ElevenLabs confirmed the delete. */
export async function deleteConversation(f: Fetch, key: string, id: string): Promise<boolean> {
  try {
    const r = await f(`${API}/conversations/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "xi-api-key": key } });
    return r.ok;
  } catch {
    return false;
  }
}

/** ElevenLabs roles to ours. Empty or null messages (tool calls, silence) are dropped. */
export function mapTranscript(raw: RawTurn[] | undefined): Turn[] {
  const turns: Turn[] = [];
  for (const t of raw ?? []) {
    const text = (t.message ?? "").trim();
    if (!text) continue;
    turns.push({
      role: t.role === "agent" ? "interviewer" : "candidate",
      text,
      timeSec: t.time_in_call_secs,
      // Only the user's turns can be typed. Typed turns stay out of the spoken length and filler counts.
      ...(t.role === "user" && t.source_medium === "text" ? { typed: true } : {}),
    });
  }
  return turns;
}

/** Names of tools the agent called (for example skip_turn), with the second each started. Local debugging only. */
export function toolCallTimes(raw: RawTurn[] | undefined): string[] {
  return (raw ?? []).flatMap((t) => (t.tool_calls ?? []).map((c) => `${c.tool_name ?? "tool"}@${Math.round(t.time_in_call_secs)}s`));
}
