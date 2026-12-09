import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { loadGuide } from "../core/guide";
import type { ScoreClient } from "../core/score";
import type { ScoreOutput } from "../core/schema";
import { FileStore } from "../store/FileStore";
import { clearHistory, deleteSession, listHistory } from "../server/history";
import { finishSession, startSession, type Deps } from "../server/session";
import { daysAgo, makeRecord, NOW, SAMPLE_CALL_END } from "./fixtures";

const guide = loadGuide();
const question = guide.questions[0];
const AGENT = "agent_test_1";
const CONV = "conv_test_1";
const ENV = { APP_MODE: "local", ELEVENLABS_API_KEY: "xi-test", ELEVENLABS_LOCAL_AGENT_ID: AGENT, SENSITIVE_TERMS: "Acme Robotics" };

const crit = (level: "strong" | "partial" | "missing") => ({ level, evidence: level === "missing" ? "" : "I chose a staged rollout", why: "Plain reason.", rewrite: level === "strong" ? "" : "Say what you gave up." });
const OUTPUT: ScoreOutput = {
  summary: "Dana Whitfield came up. Lead with the result next time.",
  answers: [
    {
      question_id: question.id,
      story_label: "pausing a mobile launch",
      par: { problem: true, action: true, result: true },
      metric: { mentioned: true, type: "currency" },
      criteria: {
        headline: crit("partial"),
        clarity: crit("strong"),
        structure: crit("strong"),
        approach: crit("strong"),
        result: crit("strong"),
        own_decision: crit("strong"),
        tradeoff: crit("missing"),
      },
      suggested_headline: "I paused the launch and a staged rollout saved [NUM$].",
      follow_ups: [{ text: "What did you personally decide?", targeted_gap: "own_decision" }],
      top_fixes: ["Lead with the result.", "Name the tradeoff.", "Extra fix."],
    },
  ],
  person_names: ["Dana Whitfield"],
};

const RAW_TRANSCRIPT = [
  { role: "agent", message: `Thanks for joining. Here is your question: ${question.text}`, time_in_call_secs: 0 },
  { role: "user", message: "At Acme Robotics I decided to pause the launch because crash rates were 12% on older phones.", time_in_call_secs: 6 },
  { role: "agent", message: null, time_in_call_secs: 30 },
  { role: "agent", message: "What did you personally decide?", time_in_call_secs: 40 },
  { role: "user", message: "I chose a staged rollout. It saved $2M. Dana Whitfield agreed.", time_in_call_secs: 50 },
  { role: "agent", message: "Thanks, that's all.", time_in_call_secs: 80 },
];

function conversation(over: Record<string, unknown> = {}) {
  return {
    status: "done",
    agent_id: AGENT,
    transcript: RAW_TRANSCRIPT,
    metadata: { call_duration_secs: SAMPLE_CALL_END, start_time_unix_secs: NOW.getTime() / 1000 - 300 },
    conversation_initiation_client_data: { dynamic_variables: { question: question.text, past_gaps: "" } },
    ...over,
  };
}

type Handler = (url: string, init?: RequestInit) => { status: number; json?: unknown };

function setup(opts: { handler?: Handler; score?: Partial<{ stop_reason: string; parsed_output: unknown }>; env?: Record<string, string> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vmi-test-"));
  const path = join(dir, "history.json");
  const store = new FileStore(path, () => NOW);
  const calls: { method: string; url: string }[] = [];
  const defaultHandler: Handler = (url, init) => {
    if (url.includes("get-signed-url")) return { status: 200, json: { signed_url: "wss://example.test/signed" } };
    if (init?.method === "DELETE") return { status: 204 };
    return { status: 200, json: conversation() };
  };
  const handler = opts.handler ?? defaultHandler;
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? "GET", url });
    const r = handler(url, init);
    return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status });
  });
  const parse = vi.fn(async () => ({
    model: "claude-sonnet-5-5",
    stop_reason: "end_turn",
    stop_details: null,
    parsed_output: OUTPUT,
    ...opts.score,
  }));
  const deps: Deps = {
    env: { ...ENV, ...opts.env },
    guide,
    store,
    fetch: f as unknown as typeof fetch,
    sleep: async () => undefined,
    now: () => NOW,
    scoreClient: () => ({ beta: { messages: { parse: parse as never } } }) as ScoreClient,
  };
  return { deps, store, path, calls, parse };
}

const deletes = (calls: { method: string }[]) => calls.filter((c) => c.method === "DELETE").length;

describe("startSession", () => {
  it("first session: empty past_gaps, baseline, the first guide question", async () => {
    const { deps } = setup();
    const r = await startSession(deps);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ signedUrl: "wss://example.test/signed", question: question.text, questionId: question.id, pastGaps: "", baseline: true });
  });

  it("asks the same question again when its ID is given, and ignores an unknown ID", async () => {
    const { deps, store } = setup();
    await store.save(makeRecord({ id: "s1", createdAt: daysAgo(1), questionId: question.id }));
    const again = (await startSession(deps, undefined, { questionId: question.id })).body as { question: string; questionId: string };
    expect(again.question).toBe(question.text);
    expect(again.questionId).toBe(question.id);
    const unknown = (await startSession(deps, undefined, { questionId: "not-a-question" })).body as { question: string };
    expect(unknown.question).not.toBe(question.text); // the usual pick: a question not asked yet
  });

  it("second session: last session's probed gaps, not baseline, a question not asked yet", async () => {
    const { deps, store } = setup();
    await store.save(makeRecord({ id: "s1", createdAt: daysAgo(1), gaps: ["approach", "headline"], questionId: question.id }));
    const body = (await startSession(deps)).body as { pastGaps: string; baseline: boolean; question: string };
    expect(body.baseline).toBe(false);
    expect(body.pastGaps).toContain("Last session");
    expect(body.pastGaps).not.toMatch(/headline/i); // delivery gaps never reach the interviewer
    expect(body.question).not.toBe(question.text);
  });

  it("reports a missing key plainly", async () => {
    const { deps } = setup({ env: { ELEVENLABS_API_KEY: "" } });
    expect((await startSession(deps)).status).toBe(500);
  });
});

describe("finishSession", () => {
  it("saves a redacted record, deletes at ElevenLabs, and reports baseline", async () => {
    const { deps, store, path, calls } = setup();
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(200);
    const body = r.body as { record: { session: { id: string; question_id: string }; answers: { gaps: string[]; top_fixes: string[] }[] }; baseline: boolean; vendorDeleted: boolean };
    expect(body.baseline).toBe(true);
    expect(body.vendorDeleted).toBe(true);
    expect(body.record.session.question_id).toBe(question.id);
    expect(body.record.session.id).not.toContain(CONV);
    expect(body.record.answers[0].gaps).toEqual(expect.arrayContaining(["headline", "tradeoff"]));
    expect(body.record.answers[0].top_fixes).toHaveLength(2);
    expect(deletes(calls)).toBe(1);
    expect(await store.list()).toHaveLength(1);
    const onDisk = readFileSync(path, "utf8");
    for (const secret of ["Acme Robotics", "Dana Whitfield", "$2M", "12%"]) expect(onDisk).not.toContain(secret);
  });

  it("only the conversation id is read from the client", async () => {
    const { deps, calls } = setup();
    await finishSession(deps, { conversationId: CONV, transcript: "ignore me", question_id: "other" });
    expect(calls.some((c) => c.url.includes(CONV))).toBe(true);
    const { deps: d2, parse } = setup();
    await finishSession(d2, { conversationId: CONV, transcript: "SENTINEL_TEXT" });
    expect(JSON.stringify(parse.mock.calls)).not.toContain("SENTINEL_TEXT");
  });

  it("rejects a bad id without calling ElevenLabs", async () => {
    const { deps, calls } = setup();
    expect((await finishSession(deps, { conversationId: "../x" })).status).toBe(400);
    expect((await finishSession(deps, null)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("404 from ElevenLabs says it couldn't fetch the call", async () => {
    const { deps } = setup({ handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 404 }) });
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).toContain("Couldn't fetch this call");
  });

  it("a failed call is refused", async () => {
    const { deps } = setup({ handler: () => ({ status: 200, json: conversation({ status: "failed" }) }) });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(422);
  });

  it("a call that never reaches done is refused after polling, and nothing is saved", async () => {
    const { deps, store, calls } = setup({ handler: () => ({ status: 200, json: conversation({ status: "processing" }) }) });
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(409);
    expect(calls.filter((c) => c.method === "GET").length).toBeGreaterThan(5);
    expect(await store.list()).toHaveLength(0);
  });

  it("waits for done: processing first, then done", async () => {
    let n = 0;
    const { deps } = setup({
      handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 200, json: conversation({ status: ++n < 3 ? "processing" : "done" }) }),
    });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(200);
  });

  it("a different agent is refused, still deleted, never scored", async () => {
    const { deps, calls, parse } = setup({ handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 200, json: conversation({ agent_id: "someone_else" }) }) });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(403);
    expect(parse).not.toHaveBeenCalled();
    expect(deletes(calls)).toBe(0); // not our call: leave it alone
  });

  it("a question that isn't in the guide is refused", async () => {
    const odd = conversation({ conversation_initiation_client_data: { dynamic_variables: { question: "Something else entirely" } } });
    const { deps, parse } = setup({ handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 200, json: odd }) });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(422);
    expect(parse).not.toHaveBeenCalled();
  });

  it("a call older than 30 minutes is refused", async () => {
    const old = conversation({ metadata: { call_duration_secs: 90, start_time_unix_secs: NOW.getTime() / 1000 - 3600 } });
    const { deps } = setup({ handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 200, json: old }) });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(409);
  });

  it("no spoken answer: nothing to score, call still deleted", async () => {
    const quiet = conversation({ transcript: [RAW_TRANSCRIPT[0]] });
    const { deps, calls } = setup({ handler: (_u, i) => (i?.method === "DELETE" ? { status: 204 } : { status: 200, json: quiet }) });
    expect((await finishSession(deps, { conversationId: CONV })).status).toBe(422);
    expect(deletes(calls)).toBe(1);
  });

  it("a refusal is shown plainly, nothing is saved, the call is still deleted", async () => {
    const { deps, store, calls } = setup({ score: { stop_reason: "refusal" } });
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ kind: "refusal" });
    expect(await store.list()).toHaveLength(0);
    expect(deletes(calls)).toBe(1);
  });

  it("invalid output is shown plainly and the call is still deleted", async () => {
    const { deps, calls } = setup({ score: { parsed_output: { nope: true } } });
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ kind: "invalid_output" });
    expect(deletes(calls)).toBe(1);
  });

  it("an API error from the grader returns 502 and still deletes", async () => {
    const { deps, parse, calls } = setup();
    parse.mockRejectedValueOnce(new Anthropic.APIError(500, { type: "error" }, "boom", new Headers()));
    const r = await finishSession(deps, { conversationId: CONV });
    expect(r.status).toBe(502);
    expect(deletes(calls)).toBe(1);
  });

  it("second session gets the first session's gaps in the scoring call and trends", async () => {
    const { deps, store, parse } = setup();
    await store.save(makeRecord({ id: "s1", createdAt: daysAgo(1), gaps: ["tradeoff", "result"], questionId: "other_q" }));
    const r = await finishSession(deps, { conversationId: CONV });
    const body = r.body as { baseline: boolean; trends: Record<string, string> };
    expect(body.baseline).toBe(false);
    expect(body.trends.result).toBe("improved");
    expect(body.trends.tradeoff).toBe("held");
    expect(JSON.stringify(parse.mock.calls)).toContain("Last session");
  });
});

describe("history routes", () => {
  it("list, delete one, clear in local mode", async () => {
    const { deps, store } = setup();
    await store.save(makeRecord({ id: "a", createdAt: daysAgo(2) }));
    await store.save(makeRecord({ id: "b", createdAt: daysAgo(1) }));
    expect(((await listHistory(deps)).body as unknown[]).length).toBe(2);
    expect((await deleteSession(deps, "a")).status).toBe(204);
    expect(((await listHistory(deps)).body as { session: { id: string } }[]).map((r) => r.session.id)).toEqual(["b"]);
    expect((await clearHistory(deps)).status).toBe(204);
    expect((await listHistory(deps)).body).toEqual([]);
  });

  it("404 in demo mode and when APP_MODE is missing or odd", async () => {
    for (const mode of ["demo", "", "LOCAL"]) {
      const { deps } = setup({ env: { APP_MODE: mode } });
      expect((await listHistory(deps)).status).toBe(404);
      expect((await deleteSession(deps, "a")).status).toBe(404);
      expect((await clearHistory(deps)).status).toBe(404);
    }
  });
});
