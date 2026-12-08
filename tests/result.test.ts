import { describe, expect, it } from "vitest";
import { locateGaps, passes, PASS_AT, scoreOf, transcriptLines } from "../core/result";
import type { Criteria, CriterionScore } from "../core/schema";
import { makeCriteria } from "./fixtures";

const c = (level: CriterionScore["level"], evidence = ""): CriterionScore => ({ level, evidence, why: "Reason." });

describe("scoreOf", () => {
  it("is 100 when every criterion is strong and 0 when every one is missing", () => {
    expect(scoreOf({ criteria: makeCriteria([]) })).toBe(100);
    const allMissing = Object.fromEntries(Object.keys(makeCriteria()).map((k) => [k, c("missing")])) as Criteria;
    expect(scoreOf({ criteria: allMissing })).toBe(0);
  });

  it("counts partial as half: two partials out of eight is 88", () => {
    expect(scoreOf({ criteria: makeCriteria(["result", "tradeoff"]) })).toBe(88);
  });

  it("passes at the mark and not below it", () => {
    expect(passes(PASS_AT)).toBe(true);
    expect(passes(PASS_AT - 1)).toBe(false);
  });
});

describe("transcriptLines", () => {
  it("reads both speakers and the typed tag, and skips anything else", () => {
    const lines = transcriptLines("Interviewer: Tell me about a time.\nCandidate [typed]: We cut churn.\nnoise\nCandidate: More.");
    expect(lines).toEqual([
      { who: "interviewer", text: "Tell me about a time." },
      { who: "candidate", text: "We cut churn." },
      { who: "candidate", text: "More." },
    ]);
  });
});

describe("locateGaps", () => {
  const lines = transcriptLines(
    "Interviewer: I decided to pause, you said?\nCandidate: So at [TERM] I decided to pause the launch.  It saved about [NUM$].\nCandidate: We learned a lot.",
  );
  const criteria = {
    ...makeCriteria(),
    headline: c("partial", "“I decided to pause the launch.”"),
    result: c("partial", "it   saved ABOUT [NUM$]"),
    tradeoff: c("missing", ""),
    approach: c("partial", "a sentence nobody said"),
  } as Criteria;

  it("finds quotes in candidate lines only, ignoring case, spacing, quotes and the final period", () => {
    const { found } = locateGaps(lines, { criteria }, ["headline", "result"]);
    expect(found.map((f) => [f.id, f.line, lines[f.line].text.slice(f.start, f.end), f.n])).toEqual([
      ["headline", 1, "I decided to pause the launch", 1],
      ["result", 1, "It saved about [NUM$]", 2],
    ]);
  });

  it("returns gaps it can't place, including ones with no quote", () => {
    const { found, unplaced } = locateGaps(lines, { criteria }, ["approach", "tradeoff", "result"]);
    expect(found.map((f) => f.id)).toEqual(["result"]);
    expect(unplaced).toEqual(["approach", "tradeoff"]);
  });

  it("never overlaps two highlights on the same words", () => {
    const same = { ...criteria, approach: c("partial", "I decided to pause the launch") } as Criteria;
    const { found, unplaced } = locateGaps(lines, { criteria: same }, ["headline", "approach"]);
    expect(found.map((f) => f.id)).toEqual(["headline"]);
    expect(unplaced).toEqual(["approach"]);
  });
});
