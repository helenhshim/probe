// Demo safety counters (TDD sections 6 and 10), kept in Redis over its REST API (Upstash).
// Only two kinds of key exist: a per-day start counter and a processed-conversation marker.
// No transcript or answer text ever goes in here. Plain fetch, so tests can inject one.
import type { Fetch } from "./elevenlabs";

export const DEFAULT_DAILY_CAP = 15;
const COUNTER_TTL_SEC = 2 * 24 * 60 * 60;
const PROCESSED_TTL_SEC = 7 * 24 * 60 * 60;

export type Take = { ok: true } | { ok: false; reason: "cap" | "unavailable" };
export type Claim = "new" | "seen" | "unavailable";

export interface DemoLimiter {
  /** Count one start against today's cap. */
  take(): Promise<Take>;
  /** Give a start back (the start failed after it was counted). Best effort. */
  release(): Promise<void>;
  /** Mark a conversation as processed. "seen" means it already was. */
  claim(conversationId: string): Promise<Claim>;
}

type Env = Record<string, string | undefined>;

export function dailyCap(env: Env): number {
  const n = Number(env.DEMO_DAILY_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_CAP;
}

/** Null when Redis isn't configured. Callers treat that as "demo unavailable", never as "no cap". */
export function redisLimiter(deps: { fetch: Fetch; env: Env; now: () => Date }): DemoLimiter | null {
  const rawUrl = deps.env.UPSTASH_REDIS_REST_URL ?? deps.env.KV_REST_API_URL;
  const token = deps.env.UPSTASH_REDIS_REST_TOKEN ?? deps.env.KV_REST_API_TOKEN;
  if (!rawUrl || !token) return null;
  const base = rawUrl.replace(/\/$/, "");
  const cap = dailyCap(deps.env);
  const dayKey = () => `demo:${deps.now().toISOString().slice(0, 10)}`;

  async function run(commands: (string | number)[][]): Promise<unknown[] | null> {
    try {
      const res = await deps.fetch(`${base}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(commands),
      });
      if (!res.ok) return null;
      const out = (await res.json()) as { result?: unknown; error?: string }[];
      if (!Array.isArray(out) || out.length !== commands.length || out.some((o) => o.error)) return null;
      return out.map((o) => o.result);
    } catch {
      return null;
    }
  }

  return {
    async take() {
      const key = dayKey();
      const out = await run([["INCR", key], ["EXPIRE", key, COUNTER_TTL_SEC]]);
      const n = out?.[0];
      if (typeof n !== "number") return { ok: false, reason: "unavailable" };
      return n > cap ? { ok: false, reason: "cap" } : { ok: true };
    },
    async release() {
      await run([["DECR", dayKey()]]);
    },
    async claim(conversationId) {
      const out = await run([["SET", `processed:${conversationId}`, "1", "NX", "EX", PROCESSED_TTL_SEC]]);
      if (!out) return "unavailable";
      return out[0] === "OK" ? "new" : "seen";
    },
  };
}
