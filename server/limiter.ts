// Demo safety counters (TDD sections 6 and 10), kept in Redis over its REST API (Upstash).
// Four kinds of key exist: a per-day start counter, a per-visitor per-day start counter (the key is a
// salted hash of the visitor's address, never the address), a processed-conversation marker, and a per-day
// hash of usage totals (counts, seconds, tokens). No transcript or answer text ever goes in here.
// Plain fetch, so tests can inject one.
import type { Fetch } from "./elevenlabs";

export const DEFAULT_DAILY_CAP = 15;
export const DEFAULT_VISITOR_CAP = 3;
const USAGE_TTL_SEC = 35 * 24 * 60 * 60;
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
  /** Count one start for this visitor today (a salted hash, see server/visitor.ts). */
  takeVisitor(visitor: string): Promise<Take>;
  releaseVisitor(visitor: string): Promise<void>;
  /** Add to today's usage totals. Best effort: a failure is swallowed, it must never break a call. */
  record(fields: Record<string, number>): Promise<void>;
}

export function visitorCap(env: Env): number {
  const n = Number(env.DEMO_PER_VISITOR_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_VISITOR_CAP;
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
  const today = () => deps.now().toISOString().slice(0, 10);
  const dayKey = () => `demo:${today()}`;
  const vcap = visitorCap(deps.env);
  const visitorKey = (v: string) => `visitor:${today()}:${v}`;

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
    async takeVisitor(visitor) {
      const key = visitorKey(visitor);
      const out = await run([["INCR", key], ["EXPIRE", key, COUNTER_TTL_SEC]]);
      const n = out?.[0];
      if (typeof n !== "number") return { ok: false, reason: "unavailable" };
      return n > vcap ? { ok: false, reason: "cap" } : { ok: true };
    },
    async releaseVisitor(visitor) {
      await run([["DECR", visitorKey(visitor)]]);
    },
    async record(fields) {
      const key = `usage:${today()}`;
      const cmds: (string | number)[][] = Object.entries(fields)
        .filter(([, v]) => Number.isFinite(v) && v !== 0)
        .map(([k, v]) => ["HINCRBY", key, k, Math.round(v)]);
      if (cmds.length === 0) return;
      await run([...cmds, ["EXPIRE", key, USAGE_TTL_SEC]]);
    },
    async claim(conversationId) {
      const out = await run([["SET", `processed:${conversationId}`, "1", "NX", "EX", PROCESSED_TTL_SEC]]);
      if (!out) return "unavailable";
      return out[0] === "OK" ? "new" : "seen";
    },
  };
}

/** The last `days` days of usage totals, newest first. Used by `npm run usage`. Null if Redis can't be reached. */
export async function readUsage(deps: { fetch: Fetch; env: Env; now: () => Date }, days: number) {
  const rawUrl = deps.env.UPSTASH_REDIS_REST_URL ?? deps.env.KV_REST_API_URL;
  const token = deps.env.UPSTASH_REDIS_REST_TOKEN ?? deps.env.KV_REST_API_TOKEN;
  if (!rawUrl || !token) return null;
  const dates = Array.from({ length: days }, (_, i) => new Date(deps.now().getTime() - i * 86_400_000).toISOString().slice(0, 10));
  const res = await deps.fetch(`${rawUrl.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(dates.map((d) => ["HGETALL", `usage:${d}`])),
  });
  if (!res.ok) return null;
  const out = (await res.json()) as { result?: string[] }[];
  return dates.map((date, i) => {
    const flat = out[i]?.result ?? [];
    const totals: Record<string, number> = {};
    for (let j = 0; j + 1 < flat.length; j += 2) totals[flat[j]] = Number(flat[j + 1]);
    return { date, totals };
  });
}
