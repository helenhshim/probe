import { describe, expect, it } from "vitest";
import {
  answerMetrics,
  computeMetrics,
  countFillers,
  countWords,
  isLengthGap,
  mainAnswer,
  renderTranscript,
  type Turn,
} from "../core/metrics";
import { SAMPLE_CALL_END, SAMPLE_TURNS } from "./fixtures";

describe("countWords", () => {
  it("counts words, contractions and numbers", () => {
    expect(countWords("I'd say we shipped 3 weeks early, didn't we?")).toBe(9);
    expect(countWords("")).toBe(0);
  });
});

describe("countFillers", () => {
  it("counts single-word and phrase fillers", () => {
    expect(countFillers("Um, so, uh, you know, we kind of, I mean, hmm.")).toBe(6);
  });

  it("does not count false positives", () => {
    expect(countFillers("I'd like to umbrella the summer, meaning the kind word.")).toBe(0);
    expect(countFillers("It looked like a hummingbird.")).toBe(0);
  });
});

describe("mainAnswer", () => {
  it("is the candidate turns between the question and the next interviewer turn", () => {
    const main = mainAnswer(SAMPLE_TURNS);
    expect(main.map((t) => t.timeSec)).toEqual([6, 40]);
  });

  it("runs to the end when there is no follow-up", () => {
    const turns: Turn[] = [
      { role: "interviewer", text: "Question?", timeSec: 0 },
      { role: "candidate", text: "Answer.", timeSec: 5 },
    ];
    expect(mainAnswer(turns)).toHaveLength(1);
  });
});

describe("computeMetrics", () => {
  it("measures the main answer: duration to the next turn, words and fillers", () => {
    const m = answerMetrics(SAMPLE_TURNS, SAMPLE_CALL_END);
    // turn at 6 s lasts to 40 s (34 s), turn at 40 s lasts to 70 s (30 s)
    expect(m.duration_sec).toBe(64);
    expect(m.word_count).toBe(countWords(SAMPLE_TURNS[1].text) + countWords(SAMPLE_TURNS[2].text));
    expect(m.filler_count).toBe(2); // "Um" and "you know"; "I'd like to" is not a filler
    expect(m.typed_turns).toBe(0);
  });

  it("uses the call end for the last turn of the call", () => {
    const turns: Turn[] = [
      { role: "interviewer", text: "Question?", timeSec: 0 },
      { role: "candidate", text: "One two three.", timeSec: 10 },
    ];
    expect(computeMetrics(turns, turns, 40).duration_sec).toBe(30);
  });

  it("skips typed turns but counts them", () => {
    const turns: Turn[] = [
      { role: "interviewer", text: "Question?", timeSec: 0 },
      { role: "candidate", text: "spoken words here um", timeSec: 5 },
      { role: "candidate", text: "typed words um uh", timeSec: 20, typed: true },
      { role: "interviewer", text: "Follow-up?", timeSec: 30 },
    ];
    const m = answerMetrics(turns, 60);
    expect(m).toEqual({ duration_sec: 15, word_count: 4, filler_count: 1, typed_turns: 1 });
  });

  it("ignores interviewer turns", () => {
    const turns: Turn[] = [{ role: "interviewer", text: "um uh lots of words", timeSec: 0 }];
    expect(computeMetrics(turns, turns, 10)).toEqual({ duration_sec: 0, word_count: 0, filler_count: 0, typed_turns: 0 });
  });
});

describe("isLengthGap", () => {
  const target = { words: 300, seconds: 120 };
  const m = (word_count: number, duration_sec: number) => ({ word_count, duration_sec, filler_count: 0, typed_turns: 0 });
  it("is fine near the target", () => expect(isLengthGap(m(300, 120), target)).toBe(false));
  it("flags long answers by words or time", () => {
    expect(isLengthGap(m(500, 120), target)).toBe(true);
    expect(isLengthGap(m(300, 200), target)).toBe(true);
  });
  it("flags very short answers by words, even with long pauses", () => {
    expect(isLengthGap(m(60, 25), target)).toBe(true);
    expect(isLengthGap(m(60, 90), target)).toBe(true);
  });
});

describe("renderTranscript", () => {
  it("labels speakers and marks typed turns", () => {
    const turns: Turn[] = [
      { role: "interviewer", text: "Q?", timeSec: 0 },
      { role: "candidate", text: "A.", timeSec: 1, typed: true },
    ];
    expect(renderTranscript(turns)).toBe("Interviewer: Q?\nCandidate [typed]: A.");
  });
});
