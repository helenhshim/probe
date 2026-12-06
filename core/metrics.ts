// Delivery metrics computed in code, never by the model (TDD section 5).
import type { Computed, CriterionScore, Level } from "./schema";

/**
 * One transcript turn, in our own shape. T3 maps the ElevenLabs transcript
 * (role "agent" | "user", message, time_in_call_secs) into this.
 */
export type Turn = {
  role: "interviewer" | "candidate";
  text: string;
  /** Seconds from the start of the call when the turn began. */
  timeSec: number;
  /** True for a typed reply (phase 2). Typed turns are skipped by the metrics. */
  typed?: boolean;
};

// Explicit list. "like" is left out on purpose: "I'd like to" and "looked like" are not fillers.
const FILLER_WORDS = ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "hmm", "mm"];
const FILLER_PHRASES = ["you know", "i mean", "sort of", "kind of"];
const FILLER = new RegExp(
  String.raw`(?<![\w'])(?:${[...FILLER_PHRASES, ...FILLER_WORDS].map((f) => f.replace(" ", String.raw`\s+`)).join("|")})(?![\w'])`,
  "gi",
);

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)?.length ?? 0;
}

export function countFillers(text: string): number {
  return text.match(FILLER)?.length ?? 0;
}

/**
 * The candidate's main answer: candidate turns after the opening question and before the
 * interviewer's next turn (the first follow-up or the goodbye). The length criterion
 * (about 2 minutes, about 300 words) is about this answer, so metrics use it.
 */
export function mainAnswer(turns: Turn[]): Turn[] {
  const firstInterviewer = turns.findIndex((t) => t.role === "interviewer");
  const start = firstInterviewer + 1;
  const next = turns.findIndex((t, i) => i >= start && t.role === "interviewer");
  return turns.slice(start, next === -1 ? turns.length : next);
}

/**
 * Metrics over spoken candidate turns. A turn lasts until the next turn in the whole call
 * starts; the last turn of the call lasts until `callEndSec`. ElevenLabs gives only start
 * times, so this counts any pause before the next speaker as part of the turn.
 */
export function computeMetrics(allTurns: Turn[], turns: Turn[], callEndSec: number): Computed {
  let duration = 0;
  let words = 0;
  let fillers = 0;
  let typed = 0;
  for (const turn of turns) {
    if (turn.role !== "candidate") continue;
    if (turn.typed) {
      typed += 1;
      continue;
    }
    const idx = allTurns.indexOf(turn);
    const nextStart = idx >= 0 && idx + 1 < allTurns.length ? allTurns[idx + 1].timeSec : callEndSec;
    duration += Math.max(0, nextStart - turn.timeSec);
    words += countWords(turn.text);
    fillers += countFillers(turn.text);
  }
  return { duration_sec: Math.round(duration), word_count: words, filler_count: fillers, typed_turns: typed };
}

/** Metrics for the main answer (see mainAnswer). */
export function answerMetrics(turns: Turn[], callEndSec: number): Computed {
  return computeMetrics(turns, mainAnswer(turns), callEndSec);
}

/**
 * Code decides the length gap, so the model can't contradict the numbers. Too long: words
 * or time over the target by more than half. Too short: under a third of the target words
 * (time is not used here, since pauses inflate it).
 */
export function isLengthGap(c: Computed, target: { words: number; seconds: number }): boolean {
  const over = c.word_count > target.words * 1.5 || c.duration_sec > target.seconds * 1.5;
  const under = c.word_count < target.words / 3;
  return over || under;
}

/** The transcript as text for Claude and for storage. Typed turns are marked "[typed]". */
export function renderTranscript(turns: Turn[]): string {
  return turns
    .map((t) => `${t.role === "interviewer" ? "Interviewer" : "Candidate"}${t.typed ? " [typed]" : ""}: ${t.text}`)
    .join("\n");
}

/**
 * Length graded by code. missing: a length gap (see isLengthGap). strong: words within a
 * quarter of the target and time no more than a quarter over. partial: anything between.
 */
export function lengthLevel(c: Computed, target: { words: number; seconds: number }): Level {
  if (isLengthGap(c, target)) return "missing";
  const wordsOk = c.word_count >= target.words * 0.75 && c.word_count <= target.words * 1.25;
  const timeOk = c.duration_sec <= target.seconds * 1.25;
  return wordsOk && timeOk ? "strong" : "partial";
}

/** The length criterion as stored, with the numbers as evidence. */
export function lengthCriterion(c: Computed, target: { words: number; seconds: number }): CriterionScore {
  const level = lengthLevel(c, target);
  const why =
    level === "strong"
      ? "Close to the target length."
      : c.word_count < target.words
        ? "Shorter than the target; add the missing detail."
        : "Longer than the target; cut setup and repetition.";
  return {
    level,
    evidence: `${c.word_count} words in ${c.duration_sec} seconds (target about ${target.words} words, ${target.seconds} seconds)`,
    why,
  };
}
