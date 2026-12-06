// Eval logic (T4). Pure functions only; no API calls, $0.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadGuide } from "../core/guide";
import { PROBED_GAP_IDS } from "../core/schema";
import {
  EvalAnswersFile,
  GradingAnswersFile,
  agreement,
  costUsd,
  fixedProbeFor,
  followUpLabelReport,
  gradingReport,
  judgeSystemPrompt,
  normalizeLabel,
  normalizeLevel,
  parseCsv,
  pickIndexes,
  slotOrders,
  summarizeRun,
  toCsv,
  toSlots,
  unshuffle,
  type FollowUpRow,
} from "../scripts/evalLib";

const guide = loadGuide();

function row(over: Partial<FollowUpRow>): FollowUpRow {
  return {
    run: 1,
    answer_id: "a01",
    question_id: "conflict_decision",
    known_gap: "approach",
    adaptive_follow_up: "Why that over the alternative?",
    adaptive_targeted_gap: "approach",
    fixed_follow_up: "What was the impact?",
    judge_order_A: "adaptive",
    judge_adaptive_label: "targets_gap",
    judge_adaptive_gap: "approach",
    judge_adaptive_why: "",
    judge_fixed_label: "generic",
    judge_fixed_gap: "result",
    judge_fixed_why: "",
    adaptive_model: "claude-sonnet-5-5",
    judge_model: "claude-opus-5-5",
    error: "",
    ...over,
  };
}

describe("eval data files", () => {
  it("answers.json: 12 answers, known gaps are probed gaps, questions exist, gaps balanced", () => {
    const { answers } = EvalAnswersFile.parse(JSON.parse(readFileSync("eval/answers.json", "utf8")));
    expect(answers).toHaveLength(12);
    expect(new Set(answers.map((a) => a.id)).size).toBe(12);
    const qids = guide.questions.map((q) => q.id);
    for (const a of answers) expect(qids).toContain(a.question_id);
    for (const g of PROBED_GAP_IDS) {
      const n = answers.filter((a) => a.known_gap === g).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it("grading_answers.json: about 10 answers with known questions and no stored levels", () => {
    const raw = JSON.parse(readFileSync("eval/grading_answers.json", "utf8"));
    const { answers } = GradingAnswersFile.parse(raw);
    expect(answers).toHaveLength(10);
    for (const a of answers) expect(guide.questions.map((q) => q.id)).toContain(a.question_id);
    expect(JSON.stringify(raw)).not.toMatch(/"(strong|partial|missing)"/);
  });
});

describe("fixed probe rotation", () => {
  it("is deterministic and uses each probe equally over 12 answers", () => {
    const picks = Array.from({ length: 12 }, (_, i) => fixedProbeFor(guide.fixed_probes, i));
    expect(picks).toEqual(Array.from({ length: 12 }, (_, i) => fixedProbeFor(guide.fixed_probes, i)));
    for (const p of guide.fixed_probes) expect(picks.filter((x) => x === p)).toHaveLength(3);
  });
});

describe("shuffle and un-shuffle", () => {
  it("slot orders are seeded and use both orders", () => {
    const a = slotOrders(12, 7);
    expect(slotOrders(12, 7)).toEqual(a);
    expect(a.some((o) => o.A === "adaptive")).toBe(true);
    expect(a.some((o) => o.A === "fixed")).toBe(true);
  });

  it("unshuffle inverts toSlots for both orders", () => {
    for (const order of [
      { A: "adaptive", B: "fixed" },
      { A: "fixed", B: "adaptive" },
    ] as const) {
      const slots = toSlots(order, { adaptive: "ADAPTIVE", fixed: "FIXED" });
      // The judge returns something per slot; it must land back on the arm that was in that slot.
      const judged = { A: `judged ${slots.A}`, B: `judged ${slots.B}` };
      expect(unshuffle(order, judged)).toEqual({ adaptive: "judged ADAPTIVE", fixed: "judged FIXED" });
    }
  });

  it("pickIndexes picks k distinct, sorted, seeded indexes", () => {
    const p = pickIndexes(12, 10, 3);
    expect(p).toHaveLength(10);
    expect(new Set(p).size).toBe(10);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
    expect(pickIndexes(12, 10, 3)).toEqual(p);
  });
});

describe("summarizeRun", () => {
  it("counts judge rates per arm, known-gap hits in code, and the win rule", () => {
    const s = summarizeRun([
      row({}),
      row({ answer_id: "a02", known_gap: "result", adaptive_targeted_gap: "approach", judge_fixed_label: "targets_gap", judge_fixed_gap: "result" }),
      row({ answer_id: "a03", adaptive_follow_up: null, adaptive_targeted_gap: null, judge_adaptive_label: "generic", judge_adaptive_gap: null }),
      row({ answer_id: "a04", error: "adaptive stop_reason refusal", judge_adaptive_label: "", judge_fixed_label: "" }),
    ]);
    expect(s.judged).toBe(3);
    expect(s.adaptive).toMatchObject({ n: 3, targets: 2 });
    expect(s.fixed).toMatchObject({ n: 3, targets: 1 });
    // a01 hits; a02 targets approach not result; a03 ended the call; a04 errored. All 4 count.
    expect(s.knownGapHit).toMatchObject({ n: 4, targets: 1 });
    expect(s.judgeKnownGap.adaptive.targets).toBe(1);
    expect(s.judgeKnownGap.fixed.targets).toBe(1);
    expect(s.endedCall).toBe(1);
    expect(s.errors).toBe(1);
    expect(s.adaptiveWins).toBe(true);
  });

  it("a tie is not a win", () => {
    const s = summarizeRun([row({ judge_fixed_label: "targets_gap" })]);
    expect(s.adaptiveWins).toBe(false);
  });
});

describe("CSV", () => {
  it("round-trips quotes, commas and newlines", () => {
    const rows = [{ a: 'He said "hi", then left', b: "line1\nline2", c: "" }];
    expect(parseCsv(toCsv(["a", "b", "c"], rows))).toEqual(rows);
  });
  it("ignores blank lines and trims cells", () => {
    expect(parseCsv("x,y\n 1 , 2 \n\n")).toEqual([{ x: "1", y: "2" }]);
  });
});

describe("agreement", () => {
  it("counts exact agreement and a confusion matrix", () => {
    const a = agreement(
      [
        { ref: "strong", other: "strong" },
        { ref: "strong", other: "partial" },
        { ref: "missing", other: "missing" },
      ],
      ["strong", "partial", "missing"],
    );
    expect(a).toMatchObject({ n: 3, agree: 2 });
    expect(a.confusion.strong.partial).toBe(1);
  });

  it("normalizes hand-typed labels and levels", () => {
    expect(normalizeLabel(" Targets gap ")).toBe("targets_gap");
    expect(normalizeLabel("G")).toBe("generic");
    expect(normalizeLabel("")).toBeNull();
    expect(normalizeLevel("P")).toBe("partial");
    expect(normalizeLevel("weak")).toBeNull();
  });

  it("follow-up labels use the hidden slot key, not the judge's order", () => {
    // The labeler saw adaptive in slot B; the judge saw it in slot A.
    const keys = [{ answer_id: "a01", order: { A: "fixed", B: "adaptive" } as const }];
    const rep = followUpLabelReport(
      [
        { answer_id: "a01", slot: "A", label: "generic" },
        { answer_id: "a01", slot: "B", label: "targets_gap" },
      ],
      keys,
      [row({})],
    );
    expect(rep.filled).toBe(2);
    expect(rep.judgeAgreement.agree).toBe(2);
    expect(rep.hand.adaptive.targets).toBe(1);
    expect(rep.hand.fixed.targets).toBe(0);
  });

  it("grading report compares per criterion and skips blanks and errored rows", () => {
    const rep = gradingReport(
      [
        { answer_id: "g01", headline: "strong", clarity: "p", structure: "", approach: "missing" },
        { answer_id: "g02", headline: "strong" },
      ],
      [
        { answer_id: "g01", model: "claude-sonnet-5-5", error: "", levels: { headline: "strong", clarity: "strong", approach: "strong" } },
        { answer_id: "g02", model: "", error: "refusal: declined", levels: {} },
      ],
    );
    expect(rep.answersLabeled).toBe(1);
    expect(rep.overall).toMatchObject({ n: 3, agree: 1 });
    expect(rep.perCriterion.headline).toMatchObject({ n: 1, agree: 1 });
    expect(rep.offByOne).toBe(1);
    expect(rep.offByTwo).toBe(1);
  });
});

describe("judge prompt and cost", () => {
  it("names only the probed parts and never the arms or the known gap", () => {
    const p = judgeSystemPrompt(guide);
    for (const g of PROBED_GAP_IDS) expect(p).toContain(`- ${g}:`);
    expect(p).not.toMatch(/- (headline|structure|length):/);
    expect(p).not.toMatch(/adaptive|fixed probe|known_gap/i);
  });

  it("prices tokens per model", () => {
    expect(costUsd("claude-opus-5-5", { input_tokens: 1e6, output_tokens: 1e6 })).toBe(24);
    expect(costUsd("claude-sonnet-5-5", { input_tokens: 1e6, output_tokens: 0 })).toBe(2);
  });
});
