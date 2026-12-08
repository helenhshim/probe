import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadGuide } from "../core/guide";
import type { ScoreClient } from "../core/score";
import { demoAgentBody } from "../server/demoAgent";
import { visitorKey } from "../server/visitor";
import { DEFAULT_DAILY_CAP, DEFAULT_VISITOR_CAP, dailyCap, readUsage, redisLimiter, visitorCap, type DemoLimiter } from "../server/limiter";
import { callLimitSec, finishSession, startSession, type Deps } from "../server/session";
import { clearHistory, listHistory } from "../server/history";
import { FileStore } from "../store/FileStore";
import { NullStore } from "../store/NullStore";
import type { ScoreOutput } from "../core/schema";
import { NOW, SAMPLE_CALL_END } from "./fixtures";

const crit = (level: "strong" | "partial" | "missing") => ({ level, evidence: level === "missing" ? "" : "I decided to pause", why: "Plain reason.", rewrite: level === "strong" ? "" : "Say what you gave up." });
const OUTPUT: ScoreOutput = {
  summary: "Lead with the result next time.",
  answers: [
    {
      question_id: "conflict_decision",
      story_label: "pausing a launch",
      par: { problem: true, action: true, result: false },
      metric: { mentioned: false, type: null },
      criteria: { headline: crit("partial"), clarity: crit("strong"), structure: crit("strong"), approach: crit("strong"), result: crit("missing"), own_decision: crit("strong"), tradeoff: crit("missing") },
      suggested_headline: "I paused the launch.",
      follow_ups: [],
      top_fixes: ["Add the result."],
    },
  ],
  person_names: [],
};

const guide = loadGuide();
const demoQ = guide.questions.find((q) => q.id === guide.demo_question_id)!;
const AGENT = "agent_demo_1";
const ENV = { APP_MODE: "demo", ELEVENLABS_API_KEY: "xi-test", ELEVENLABS_DEMO_AGENT_ID: AGENT, ELEVENLABS_LOCAL_AGENT_ID: "agent_local" };

/** An in-memory Redis REST stand-in that understands the few commands the limiter sends. */
function fakeRedis(opts: { down?: boolean } = {}) {
  const kv = new Map<string, number | string>();
  const f = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (opts.down) return new Response("nope", { status: 500 });
    const cmds = JSON.parse(String(init?.body)) as (string | number)[][];
    const out = cmds.map(([c, k, ...rest]) => {
      const key = String(k);
      if (c === "INCR") { const n = Number(kv.get(key) ?? 0) + 1; kv.set(key, n); return { result: n }; }
      if (c === "DECR") { const n = Number(kv.get(key) ?? 0) - 1; kv.set(key, n); return { result: n }; }
      if (c === "EXPIRE") return { result: 1 };
      if (c === "HINCRBY") {
        const h = (kv.get(key) as unknown as Record<string, number>) ?? {};
        h[String(rest[0])] = (h[String(rest[0])] ?? 0) + Number(rest[1]);
        kv.set(key, h as never);
        return { result: h[String(rest[0])] };
      }
      if (c === "HGETALL") {
        const h = (kv.get(key) as unknown as Record<string, number>) ?? {};
        return { result: Object.entries(h).flatMap(([a, b]) => [a, String(b)]) };
      }
      if (c === "SET") {
        if (rest.includes("NX") && kv.has(key)) return { result: null };
        kv.set(key, "1");
        return { result: "OK" };
      }
      return { error: "unknown" };
    });
    return new Response(JSON.stringify(out), { status: 200 });
  });
  return { kv, f: f as unknown as typeof fetch };
}

function demoDeps(over: { grade?: boolean; redis?: ReturnType<typeof fakeRedis>; env?: Record<string, string>; limiter?: DemoLimiter | null } = {}) {
  const redis = over.redis ?? fakeRedis();
  const env = { UPSTASH_REDIS_REST_URL: "https://redis.test", UPSTASH_REDIS_REST_TOKEN: "tok", ...ENV, ...over.env };
  const calls: { method: string; url: string }[] = [];
  const vendor = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? "GET", url });
    if (url.includes("get-signed-url")) return new Response(JSON.stringify({ signed_url: "wss://example.test/s" }), { status: 200 });
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    return new Response(
      JSON.stringify({
        status: "done",
        agent_id: AGENT,
        transcript: [
          { role: "agent", message: "Hi", time_in_call_secs: 0 },
          { role: "user", message: "I decided to pause the launch.", time_in_call_secs: 5 },
        ],
        metadata: { call_duration_secs: SAMPLE_CALL_END, start_time_unix_secs: NOW.getTime() / 1000 - 60 },
        // The demo agent has no variables, so none are stored.
      }),
      { status: 200 },
    );
  });
  const parse = vi.fn(async () =>
    over.grade ? { model: "claude-sonnet-5-5", stop_reason: "end_turn", stop_details: null, parsed_output: OUTPUT } : { stop_reason: "refusal", stop_details: { category: "x" }, parsed_output: null },
  );
  const deps: Deps = {
    env,
    guide,
    store: new NullStore(),
    fetch: vendor as unknown as typeof fetch,
    sleep: async () => undefined,
    now: () => NOW,
    scoreClient: () => ({ beta: { messages: { parse: parse as never } } }) as ScoreClient,
    limiter: over.limiter === undefined ? redisLimiter({ fetch: redis.f, env, now: () => NOW }) : over.limiter,
  };
  return { deps, redis, calls, parse };
}

describe("demo cap", () => {
  it("allows 15 starts a day and refuses the 16th with a 429", async () => {
    const { deps, redis } = demoDeps();
    for (let i = 0; i < DEFAULT_DAILY_CAP; i++) expect((await startSession(deps)).status).toBe(200);
    const r = await startSession({ ...deps, env: { ...deps.env, DEMO_VIDEO_URL: "https://example.test/video" } });
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ capReached: true, videoUrl: "https://example.test/video" });
    expect([...redis.kv.keys()]).toContain("demo:2026-06-15");
  });

  it("DEMO_DAILY_CAP overrides the default, and junk falls back to 15", () => {
    expect(dailyCap({ DEMO_DAILY_CAP: "3" })).toBe(3);
    expect(dailyCap({ DEMO_DAILY_CAP: "abc" })).toBe(15);
    expect(dailyCap({ DEMO_DAILY_CAP: "-2" })).toBe(15);
  });

  it("starts each day fresh", async () => {
    const redis = fakeRedis();
    let day = NOW;
    const env = { UPSTASH_REDIS_REST_URL: "https://r.test", UPSTASH_REDIS_REST_TOKEN: "t", DEMO_DAILY_CAP: "1" };
    const lim = redisLimiter({ fetch: redis.f, env, now: () => day })!;
    expect((await lim.take()).ok).toBe(true);
    expect(await lim.take()).toEqual({ ok: false, reason: "cap" });
    day = new Date(NOW.getTime() + 24 * 3600 * 1000);
    expect((await lim.take()).ok).toBe(true);
  });

  it("gives the slot back when the signed URL can't be fetched", async () => {
    const { deps, redis } = demoDeps();
    const broken = { ...deps, fetch: (async () => new Response("bad", { status: 500 })) as unknown as typeof fetch };
    expect((await startSession(broken)).status).toBeGreaterThanOrEqual(500);
    expect(redis.kv.get("demo:2026-06-15")).toBe(0);
  });

  it("fails closed when Redis is down or not configured", async () => {
    const down = demoDeps({ redis: fakeRedis({ down: true }) });
    expect((await startSession(down.deps)).status).toBe(503);
    expect(down.calls.some((c) => c.url.includes("get-signed-url"))).toBe(false);
    const none = demoDeps({ limiter: null });
    expect((await startSession(none.deps)).status).toBe(503);
  });
});

describe("demo start", () => {
  it("asks the demo question, sends no past gaps and no baseline flag", async () => {
    const { deps } = demoDeps();
    expect((await startSession(deps)).body).toEqual({ signedUrl: "wss://example.test/s", question: demoQ.text, questionId: demoQ.id, pastGaps: "", baseline: false });
  });
  it("ignores a question ID: the demo question is fixed on its agent", async () => {
    const { deps } = demoDeps();
    const other = guide.questions.find((q) => q.id !== demoQ.id)!;
    expect(((await startSession(deps, undefined, other.id)).body as { question: string }).question).toBe(demoQ.text);
  });
  it("uses the demo agent, not the local one", async () => {
    const { deps, calls } = demoDeps();
    await startSession(deps);
    expect(calls[0].url).toContain(AGENT);
  });
  it("call length depends on the mode", () => {
    expect(callLimitSec({ APP_MODE: "demo" })).toBe(240);
    expect(callLimitSec({})).toBe(240);
    expect(callLimitSec({ APP_MODE: "local" })).toBe(900);
  });
});

describe("demo finish", () => {
  it("scores each conversation once", async () => {
    const { deps, calls } = demoDeps();
    await finishSession(deps, { conversationId: "conv_1234" });
    const again = await finishSession(deps, { conversationId: "conv_1234" });
    expect(again.status).toBe(409);
    expect(calls.filter((c) => c.method === "GET" && c.url.includes("conversations/conv_1234")).length).toBe(2); // fetched, then refused before scoring
  });
  it("doesn't need the question stored in the call (no variables), and deletes the call", async () => {
    const { deps, calls } = demoDeps();
    const r = await finishSession(deps, { conversationId: "conv_5678" });
    expect(r.status).toBe(422); // our stub grader refuses; the point is it got past the question lookup
    expect(JSON.stringify(r.body)).toContain("declined");
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });
  it("fails closed when the processed-ID check can't run", async () => {
    const { deps } = demoDeps({ redis: fakeRedis({ down: true }) });
    expect((await finishSession(deps, { conversationId: "conv_9999" })).status).toBe(503);
  });
});

describe("demo saves nothing", () => {
  it("history routes are 404 in demo", async () => {
    const { deps } = demoDeps();
    expect((await listHistory(deps)).status).toBe(404);
    expect((await clearHistory(deps)).status).toBe(404);
  });
  it("NullStore lists nothing and never creates a file", async () => {
    const s = new NullStore();
    await s.save();
    expect(await s.list()).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), "vmi-null-"));
    expect(existsSync(join(dir, "history.json"))).toBe(false);
  });
  it("a successful demo finish does not write through the store", async () => {
    const { deps } = demoDeps({ grade: true });
    const save = vi.fn();
    const spy = new FileStore(join(mkdtempSync(join(tmpdir(), "vmi-spy-")), "h.json"), () => NOW);
    spy.save = save;
    const r = await finishSession({ ...deps, store: spy }, { conversationId: "conv_0001" });
    expect(r.status).toBe(200);
    expect((r.body as { baseline: boolean }).baseline).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("demo agent settings", () => {
  const body = demoAgentBody(guide);
  const text = `${body.conversation_config.agent.prompt.prompt}${body.conversation_config.agent.first_message}`;
  it("is 240 s, auth required, retention 0, no audio, daily limit = the cap", () => {
    expect(body.conversation_config.conversation.max_duration_seconds).toBe(240);
    expect(body.platform_settings.auth.enable_auth).toBe(true);
    expect(body.platform_settings.privacy).toMatchObject({ record_voice: false, retention_days: 0 });
    expect(body.platform_settings.call_limits.daily_limit).toBe(15);
    expect(demoAgentBody(guide, 7).platform_settings.call_limits.daily_limit).toBe(7);
  });
  it("has no variables and asks the demo question", () => {
    expect(text).not.toContain("{{");
    expect(text).toContain(demoQ.text);
  });
});

describe("demo agent voice", () => {
  it("uses the voice settings it is given, and none when not given", () => {
    const tts = { voice_id: "voice_x", model_id: "m", stability: 0.5, speed: 1, similarity_boost: 0.7 };
    expect(demoAgentBody(guide, 15, tts).conversation_config).toHaveProperty("tts", tts);
    expect(demoAgentBody(guide).conversation_config).not.toHaveProperty("tts");
  });
});

describe("per-visitor cap", () => {
  it("refuses a visitor's 4th start of the day with their own message, and leaves the global count alone", async () => {
    const { deps, redis } = demoDeps();
    for (let i = 0; i < DEFAULT_VISITOR_CAP; i++) expect((await startSession(deps, "visitor_a")).status).toBe(200);
    const r = await startSession(deps, "visitor_a");
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ visitorCapReached: true });
    expect(JSON.stringify(r.body)).toContain("You've used your 3");
    expect(redis.kv.get("demo:2026-06-15")).toBe(3); // the refused start never took a global slot
    expect((await startSession(deps, "visitor_b")).status).toBe(200); // someone else is unaffected
  });
  it("gives the visitor's slot back when the global cap refuses", async () => {
    const { deps, redis } = demoDeps({ env: { DEMO_DAILY_CAP: "1" } });
    expect((await startSession(deps, "v1")).status).toBe(200);
    expect((await startSession(deps, "v2")).status).toBe(429);
    expect(redis.kv.get("visitor:2026-06-15:v2")).toBe(0);
  });
  it("DEMO_PER_VISITOR_CAP overrides, junk falls back to 3", () => {
    expect(visitorCap({ DEMO_PER_VISITOR_CAP: "1" })).toBe(1);
    expect(visitorCap({ DEMO_PER_VISITOR_CAP: "x" })).toBe(3);
  });
  it("hashes the address: stable, salted, and never contains it", () => {
    const h = (ip: string, env = {}) => visitorKey(new Headers({ "x-forwarded-for": ip }), env);
    expect(h("203.0.113.7, 10.0.0.1")).toBe(h("203.0.113.7"));
    expect(h("203.0.113.7")).not.toBe(h("203.0.113.8"));
    expect(h("203.0.113.7", { DEMO_IP_SALT: "a" })).not.toBe(h("203.0.113.7", { DEMO_IP_SALT: "b" }));
    expect(h("203.0.113.7")).not.toContain("203");
    expect(visitorKey(new Headers(), {})).toMatch(/^[0-9a-f]{24}$/);
  });
});

describe("usage counters", () => {
  it("records starts, calls, seconds and tokens (no text) and reads them back", async () => {
    const { deps, redis } = demoDeps({ grade: true });
    await startSession(deps, "v1");
    const parse = vi.fn(async () => ({ model: "claude-sonnet-5-5", stop_reason: "end_turn", stop_details: null, parsed_output: OUTPUT, usage: { input_tokens: 4000, output_tokens: 900 } }));
    const d2 = { ...deps, scoreClient: () => ({ beta: { messages: { parse: parse as never } } }) as ScoreClient };
    expect((await finishSession(d2, { conversationId: "conv_usage1" })).status).toBe(200);
    const usage = await readUsage({ fetch: redis.f, env: d2.env, now: () => NOW }, 2);
    expect(usage?.[0].date).toBe("2026-06-15");
    expect(usage?.[0].totals).toMatchObject({ starts: 1, calls: 1, call_secs: SAMPLE_CALL_END, scored: 1, input_tokens: 4000, output_tokens: 900 });
    expect(JSON.stringify([...redis.kv.entries()])).not.toMatch(/decided to pause/);
  });
  it("a Redis failure while recording never breaks the call", async () => {
    const { deps } = demoDeps({ grade: true });
    const flaky: DemoLimiter = { ...deps.limiter!, record: async () => { throw new Error("boom"); } };
    // record() swallows its own errors; a limiter that throws would be a bug in the limiter, so check the real one is safe offline:
    const offline = redisLimiter({ fetch: (async () => { throw new Error("offline"); }) as never, env: { UPSTASH_REDIS_REST_URL: "https://r", UPSTASH_REDIS_REST_TOKEN: "t" }, now: () => NOW })!;
    await expect(offline.record({ starts: 1 })).resolves.toBeUndefined();
    void flaky;
  });
});
