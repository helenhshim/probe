import { describe, expect, it, vi } from "vitest";
import { loadGuide } from "../core/guide";
import { buildRecord, scoreTranscript, transcriptForScoring, type ScoreClient } from "../core/score";
import { SessionRecord, type ScoreOutput } from "../core/schema";
import { SAMPLE_CALL_END, SAMPLE_TURNS } from "./fixtures";

const guide = loadGuide();
const question = guide.questions[0];
const TERMS = ["Acme Robotics"];

const OUTPUT: ScoreOutput = {
  summary: "Dana Whitfield came up a lot. Good structure; lead with the result. Reach dana.w@example.com.",
  answers: [
    {
      question_id: question.id,
      story_label: "pausing a mobile launch at Acme Robotics",
      star: { situation: true, task: false, action: true, result: true },
      own_decision_stated: true,
      metric: { mentioned: true, type: "currency" },
      gaps: ["headline", "tradeoff", "length"],
      follow_ups: [{ text: "Why not ship to newer phones first, like Priya suggested?", targeted_gap: "approach" }],
      top_fixes: ["Lead with the result.", "Say what Dana gave up.", "A third fix that should be dropped."],
    },
  ],
  person_names: ["Dana Whitfield", "Priya"],
};

function stubClient(response: Record<string, unknown>): ScoreClient & { calls: unknown[] } {
  const calls: unknown[] = [];
  const parse = vi.fn(async (params: unknown) => {
    calls.push(params);
    return { model: "claude-sonnet-5-5", stop_reason: "end_turn", stop_details: null, ...response };
  });
  return { beta: { messages: { parse: parse as never } }, calls };
}

const args = (client: ScoreClient) => ({
  client,
  guide,
  question,
  pastGapsText: "",
  redactedTranscript: transcriptForScoring(SAMPLE_TURNS, TERMS),
});

describe("transcriptForScoring", () => {
  it("is pass 1 over the transcript: no contacts, terms or digits reach Claude", () => {
    const t = transcriptForScoring(SAMPLE_TURNS, TERMS);
    expect(t).not.toMatch(/\d/);
    expect(t).not.toContain("example.com");
    expect(t).not.toContain("Acme");
    expect(t).toContain("[NUM%]");
    expect(t).toContain("[NUM$]");
    expect(t).toContain("[PHONE]");
  });
});

describe("scoreTranscript", () => {
  it("makes one structured call with fallback on and returns the parsed output", async () => {
    const client = stubClient({ parsed_output: OUTPUT });
    const res = await scoreTranscript(args(client));
    expect(res).toEqual({ ok: true, output: OUTPUT, model: "claude-sonnet-5-5" });
    expect(client.calls).toHaveLength(1);
    const params = client.calls[0] as Record<string, unknown>;
    expect(params.model).toBe("claude-sonnet-5-5");
    expect(params.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(params.fallbacks).toBe("default");
    expect(params).not.toHaveProperty("thinking");
    expect(params).not.toHaveProperty("temperature");
    expect(JSON.stringify(params.messages)).not.toContain("example.com");
  });

  it("returns a refusal error", async () => {
    const res = await scoreTranscript(
      args(stubClient({ stop_reason: "refusal", stop_details: { category: "general_harms" }, parsed_output: null })),
    );
    expect(res).toEqual({ ok: false, error: "refusal", detail: "declined (category: general_harms)" });
  });

  it("returns invalid_output when nothing parsed", async () => {
    const res = await scoreTranscript(args(stubClient({ parsed_output: null })));
    expect(res).toMatchObject({ ok: false, error: "invalid_output" });
  });

  it("returns invalid_output when cut off", async () => {
    const res = await scoreTranscript(args(stubClient({ stop_reason: "max_tokens", parsed_output: null })));
    expect(res).toMatchObject({ ok: false, error: "invalid_output" });
  });

  it("returns invalid_output when the helper throws a parse error", async () => {
    const client: ScoreClient = {
      beta: { messages: { parse: (async () => { throw new SyntaxError("bad json"); }) as never } },
    };
    expect(await scoreTranscript(args(client))).toEqual({ ok: false, error: "invalid_output", detail: "bad json" });
  });
});

describe("buildRecord", () => {
  const record = buildRecord({
    meta: { id: "s1", created_at: "2026-06-15T12:00:00.000Z", mode: "local", interviewer_model: "claude-sonnet-5-5" },
    guide,
    question,
    output: OUTPUT,
    turns: SAMPLE_TURNS,
    callEndSec: SAMPLE_CALL_END,
    sensitiveTerms: TERMS,
  });

  it("validates as a SessionRecord and never stores person_names", () => {
    expect(SessionRecord.safeParse(record).success).toBe(true);
    expect(record).not.toHaveProperty("person_names");
    expect(JSON.stringify(record)).not.toContain("person_names");
  });

  it("caps top_fixes at 2 and fills metrics from code", () => {
    const a = record.answers[0];
    expect(a.top_fixes).toEqual(["Lead with the result.", "Say what [PERSON] gave up."]);
    expect(a.computed.duration_sec).toBe(64);
    expect(a.computed.typed_turns).toBe(0);
  });

  it("sets the length gap from the metrics, overriding the model", () => {
    // a ~40-word main answer is under a third of the 300-word target, so length is a gap
    expect(record.answers[0].gaps).toContain("length");
    const long = buildRecord({
      meta: { id: "s2", created_at: "2026-06-15T12:00:00.000Z", mode: "local", interviewer_model: "m" },
      guide,
      question,
      output: OUTPUT,
      turns: [
        { role: "interviewer", text: "Q?", timeSec: 0 },
        { role: "candidate", text: Array(280).fill("word").join(" "), timeSec: 2 },
      ],
      callEndSec: 120,
      sensitiveTerms: [],
    });
    expect(long.answers[0].gaps).not.toContain("length");
  });

  it("leaks no name, email, phone, private term or number value anywhere", () => {
    const json = JSON.stringify(record);
    for (const leak of ["Dana", "Whitfield", "Priya", "example.com", "415", "0142", "Acme", "12%", "$2M", "2M"]) {
      expect(json, leak).not.toContain(leak);
    }
    expect(record.answers[0].redacted_transcript).not.toMatch(/\d/);
  });
});

describe("structured output format", () => {
  it("the SDK helper turns ScoreOutput into a JSON schema without errors", async () => {
    const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
    const { ScoreOutput } = await import("../core/schema");
    const format = betaZodOutputFormat(ScoreOutput) as unknown as { type: string; schema: Record<string, unknown> };
    expect(format.type).toBe("json_schema");
    expect(JSON.stringify(format.schema)).toContain("person_names");
  });
});
