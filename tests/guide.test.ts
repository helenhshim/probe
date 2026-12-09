import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_GUIDE_PATH,
  loadGuide,
  parseGuide,
  pickDemoQuestion,
  pickQuestion,
  renderFirstMessage,
  renderInterviewerPrompt,
  renderRubric,
} from "../core/guide";
import { GAP_IDS } from "../core/schema";
import { readLastQuestion, saveLastQuestion } from "../core/lastQuestion";
// @ts-expect-error: plain .mjs spike config, no types
import { FIRST_MESSAGE, INTERVIEWER_PROMPT } from "../scripts/spike/agent-config.mjs";
import { daysAgo, makeRecord } from "./fixtures";

const guide = loadGuide();

describe("guides/behavioral.yaml", () => {
  it("validates and covers every gap id once", () => {
    expect(guide.required_parts.map((p) => p.id).sort()).toEqual([...GAP_IDS].sort());
    expect(guide.probe_order).toEqual(["approach", "result", "own_decision", "tradeoff", "clarity"]);
  });

  it("carries prompt v2 exactly (agent render keeps the ElevenLabs variables)", () => {
    expect(renderInterviewerPrompt(guide)).toBe(INTERVIEWER_PROMPT);
    expect(renderFirstMessage(guide)).toBe(FIRST_MESSAGE);
  });

  it("eval render fills in the variables, taking '$' literally", () => {
    const out = renderInterviewerPrompt(guide, { question: "Q about $5?", past_gaps: "" });
    expect(out).toContain("The question is: Q about $5?");
    expect(out).toContain("which may be empty:  If a gap");
    expect(out).not.toContain("{{");
  });

  it("rejects a guide whose live parts don't match the probed gaps", () => {
    const text = readFileSync(DEFAULT_GUIDE_PATH, "utf8").replace(
      /(- id: headline[\s\S]*?when:) after/,
      "$1 live",
    );
    expect(() => parseGuide(text)).toThrow(/probed gaps/);
  });

  it("every question says what it tests and every part has level anchors", () => {
    for (const q of guide.questions) expect(q.tests.length).toBeGreaterThan(10);
    for (const p of guide.required_parts) {
      expect(p.strong.length).toBeGreaterThan(10);
      expect(p.partial.length).toBeGreaterThan(10);
    }
  });

  it("rejects an unknown demo question", () => {
    const text = readFileSync(DEFAULT_GUIDE_PATH, "utf8").replace("demo_question_id: conflict_decision", "demo_question_id: nope");
    expect(() => parseGuide(text)).toThrow(/demo_question_id/);
  });

  it("renders the rubric for the scoring call", () => {
    const rubric = renderRubric(guide);
    expect(rubric.split("\n")).toHaveLength(GAP_IDS.length * 4);
    expect(rubric).toContain("  missing: neither of the above.");
    expect(rubric).toContain("- headline (scored after the call):");
    expect(rubric).toContain("- approach (probed live):");
  });
});

describe("pickQuestion", () => {
  it("demo mode always asks the demo question", () => {
    expect(pickQuestion(guide, "demo", [makeRecord({ id: "a" })]).id).toBe("conflict_decision");
  });

  it("local mode asks a never-answered question first, in guide order", () => {
    expect(pickQuestion(guide, "local", []).id).toBe(guide.questions[0].id);
    const history = [makeRecord({ id: "a", questionId: guide.questions[0].id })];
    expect(pickQuestion(guide, "local", history).id).toBe(guide.questions[1].id);
  });

  it("local mode then asks the least recently answered question", () => {
    const history = guide.questions.map((q, i) => makeRecord({ id: q.id, questionId: q.id, createdAt: daysAgo(i + 1) }));
    // the last question was answered longest ago
    expect(pickQuestion(guide, "local", history).id).toBe(guide.questions[guide.questions.length - 1].id);
  });
});

describe("pickDemoQuestion", () => {
  const g = loadGuide();
  const ids = g.questions.map((q) => q.id);
  it("excludes the last question and uses the injected random source", () => {
    expect(pickDemoQuestion(g, ids[0], () => 0).id).toBe(ids[1]);
    expect(pickDemoQuestion(g, ids[0], () => 0.999).id).toBe(ids[ids.length - 1]);
    for (const last of ids) for (const r of [0, 0.5, 0.999]) expect(pickDemoQuestion(g, last, () => r).id).not.toBe(last);
  });
  it("picks from all questions when the last one is missing or unknown, and clamps a bad draw", () => {
    expect(pickDemoQuestion(g, undefined, () => 0).id).toBe(ids[0]);
    expect(pickDemoQuestion(g, "nope", () => 0.999).id).toBe(ids[ids.length - 1]);
    expect(pickDemoQuestion(g, undefined, () => 1).id).toBe(ids[ids.length - 1]);
    expect(pickDemoQuestion(g, undefined, () => -1).id).toBe(ids[0]);
  });
  it("leaves the local least-recently-asked pick as it was", () => {
    expect(pickQuestion(g, "local", []).id).toBe(ids[0]);
    expect(pickQuestion(g, "demo").id).toBe(g.demo_question_id);
  });
});

describe("last question storage", () => {
  const box = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("round-trips an ID, rejects junk, and survives blocked storage", () => {
    const b = box();
    expect(readLastQuestion(b)).toBeUndefined();
    saveLastQuestion(b, "prioritization");
    expect(readLastQuestion(b)).toBe("prioritization");
    saveLastQuestion(b, "not an id!");
    expect(readLastQuestion(b)).toBeUndefined();
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readLastQuestion(blocked)).toBeUndefined();
    expect(() => saveLastQuestion(blocked, "x")).not.toThrow();
  });
});
