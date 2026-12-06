// Pure pieces of the follow-up eval and the grading-agreement check (TDD section 11, T4).
// scripts/eval.ts does the I/O and the API calls; everything here is testable for $0.
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Guide } from "../core/guide";
import { MODEL_GRADED_IDS, Level, ProbedGapId, PROBED_GAP_IDS } from "../core/schema";

// ---------- Inputs ----------

export const EvalAnswer = z.object({
  id: z.string().min(1),
  question_id: z.string().min(1),
  known_gap: ProbedGapId,
  answer: z.string().min(1),
});
export type EvalAnswer = z.infer<typeof EvalAnswer>;
export const EvalAnswersFile = z.object({ answers: z.array(EvalAnswer).min(1) });

export const GradingAnswer = z.object({
  id: z.string().min(1),
  question_id: z.string().min(1),
  answer: z.string().min(1),
});
export type GradingAnswer = z.infer<typeof GradingAnswer>;
export const GradingAnswersFile = z.object({ answers: z.array(GradingAnswer).min(1) });

// ---------- Settings (recorded with every run) ----------

export const SEED = 20261206;
export const ADAPTIVE = { model: "claude-sonnet-5-5", thinking: "adaptive", effort: "high", max_tokens: 16000 } as const;
export const JUDGE = { model: "claude-opus-5-5", thinking: "adaptive", effort: "high", max_tokens: 16000 } as const;

/** Declared before run 1. Ties are not a win. */
export const WIN_RULE =
  "Adaptive wins if the blind judge labels a higher share of adaptive follow-ups than fixed follow-ups as \"targets a real gap\". A tie is not a win.";

/** USD per million tokens (claude-api skill pricing table, cached 2026-11-03). */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

export type Usage = { input_tokens: number; output_tokens: number };
export function costUsd(model: string, u: Usage): number {
  const p = PRICES[model];
  if (!p) return NaN;
  return (u.input_tokens * p.input + u.output_tokens * p.output) / 1e6;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

// ---------- Seeded randomness ----------

/** mulberry32: small, deterministic PRNG so the same seed gives the same picks and orders. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fixed probe for the i-th answer: a rotation through fixed_probes, offset by the seed. */
export function fixedProbeFor(probes: string[], index: number, seed: number = SEED): string {
  return probes[(index + seed) % probes.length];
}

export type Arm = "adaptive" | "fixed";
export type Slot = "A" | "B";
/** Which arm sits in slot A and slot B. */
export type Order = { A: Arm; B: Arm };

/** One seeded coin flip per answer decides which follow-up the judge sees as A. */
export function slotOrders(n: number, seed: number): Order[] {
  const r = rng(seed);
  return Array.from({ length: n }, () =>
    r() < 0.5 ? { A: "adaptive", B: "fixed" } : { A: "fixed", B: "adaptive" },
  );
}

/** Put the two follow-ups into slots A and B by the order. */
export function toSlots(order: Order, byArm: Record<Arm, string>): Record<Slot, string> {
  return { A: byArm[order.A], B: byArm[order.B] };
}

/** Map per-slot judge results back to arms. The inverse of toSlots. */
export function unshuffle<T>(order: Order, bySlot: Record<Slot, T>): Record<Arm, T> {
  return order.A === "adaptive"
    ? { adaptive: bySlot.A, fixed: bySlot.B }
    : { adaptive: bySlot.B, fixed: bySlot.A };
}

/** Seeded pick of k distinct indexes out of n, in ascending order. */
export function pickIndexes(n: number, k: number, seed: number): number[] {
  const r = rng(seed);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, Math.min(k, n)).sort((a, b) => a - b);
}

// ---------- Adaptive follow-up (text-mode wrapper) ----------

export const AdaptiveOutput = z.object({
  follow_up: z.string().nullable(),
  targeted_gap: ProbedGapId.nullable(),
});
export type AdaptiveOutput = z.infer<typeof AdaptiveOutput>;

/**
 * Eval-only instruction, sent as a system message after the candidate's answer. It is the
 * same in every run, so a prompt change between runs changes only the guide's prompt.
 */
export const EVAL_WRAPPER = `Text-only evaluation of this call. The candidate has just finished their main answer, given in the last user message. Do not speak or call tools. Return the one follow-up you would ask now under your rules, word for word as you would say it, in "follow_up", and in "targeted_gap" the gap from rule 2 it aims at: approach, result, own_decision, tradeoff or clarity. If under rule 5 you would end the call now instead, return null for both.`;

// ---------- Blind judge ----------

export const JudgeItem = z.object({
  /** The probed part this follow-up asks about, or null if it asks about none. */
  gap: ProbedGapId.nullable(),
  /** targets_gap: it asks about a part this answer is actually weak or missing on. */
  label: z.enum(["targets_gap", "generic"]),
  why: z.string(),
});
export type JudgeItem = z.infer<typeof JudgeItem>;
export const JudgeOutput = z.object({ A: JudgeItem, B: JudgeItem });
export type JudgeOutput = z.infer<typeof JudgeOutput>;

/** How "gap" and "label" are defined. The judge prompt and the hand-label sheet both use this text. */
export const LABEL_RULES = `- "gap": the part above that the follow-up asks the candidate to add or explain, or null if it asks about none of them.
- "label": "targets_gap" if that part is actually weak or missing in this answer, so the follow-up would draw out something the answer lacks. "generic" if it asks about a part the answer already covers well, asks about no part, or would fit almost any answer without pointing at a real hole in this one.`;

/** The probed parts as the judge sees them. Also shown on the hand-label sheet. */
export function probedPartsText(guide: Guide): string {
  return guide.required_parts
    .filter((p) => (PROBED_GAP_IDS as readonly string[]).includes(p.id))
    .map((p) => `- ${p.id}: ${p.description} Strong looks like: ${p.strong}`)
    .join("\n");
}

export function judgeSystemPrompt(guide: Guide): string {
  const parts = probedPartsText(guide);
  return `You review follow-up questions from mock behavioral interviews for product manager candidates. You see the question, the candidate's main answer, and two candidate follow-up questions, A and B. They come from different sources, in random order. Judge each one on its own; neither is known to be better.

The parts of an answer a follow-up can probe:
${parts}

For each follow-up, A and B:
${LABEL_RULES}
- "why": one plain sentence.`;
}

export function judgeUserMessage(question: string, answer: string, slots: Record<Slot, string>): string {
  return `<question>${question}</question>
<answer>
${answer}
</answer>
<follow_up id="A">${slots.A}</follow_up>
<follow_up id="B">${slots.B}</follow_up>`;
}

// ---------- One row of a follow-up run ----------

export type FollowUpRow = {
  run: number;
  answer_id: string;
  question_id: string;
  known_gap: string;
  adaptive_follow_up: string | null;
  adaptive_targeted_gap: string | null;
  fixed_follow_up: string;
  judge_order_A: Arm;
  judge_adaptive_label: string;
  judge_adaptive_gap: string | null;
  judge_adaptive_why: string;
  judge_fixed_label: string;
  judge_fixed_gap: string | null;
  judge_fixed_why: string;
  adaptive_model: string;
  judge_model: string;
  error: string;
};

export type ArmSummary = { n: number; targets: number; rate: number };
export type RunSummary = {
  n: number;
  judged: number;
  adaptive: ArmSummary;
  fixed: ArmSummary;
  /** adaptive targeted_gap == known_gap (code). */
  knownGapHit: ArmSummary;
  /** judge's named gap == known_gap, counted only when labeled targets_gap. */
  judgeKnownGap: { adaptive: ArmSummary; fixed: ArmSummary };
  /** judge's named gap agrees with the interviewer's own targeted_gap. */
  judgeAgreesWithTargetedGap: ArmSummary;
  endedCall: number;
  errors: number;
  adaptiveWins: boolean;
};

const arm = (n: number, targets: number): ArmSummary => ({ n, targets, rate: n ? targets / n : 0 });

export function summarizeRun(rows: FollowUpRow[]): RunSummary {
  const judged = rows.filter((r) => !r.error);
  const adaptiveTargets = judged.filter((r) => r.judge_adaptive_label === "targets_gap").length;
  const fixedTargets = judged.filter((r) => r.judge_fixed_label === "targets_gap").length;
  const withFollowUp = rows.filter((r) => r.adaptive_follow_up !== null && !r.error);
  return {
    n: rows.length,
    judged: judged.length,
    adaptive: arm(judged.length, adaptiveTargets),
    fixed: arm(judged.length, fixedTargets),
    // Every answer counts: an ended call or an error is a miss.
    knownGapHit: arm(rows.length, rows.filter((r) => !r.error && r.adaptive_targeted_gap === r.known_gap).length),
    judgeKnownGap: {
      adaptive: arm(
        judged.length,
        judged.filter((r) => r.judge_adaptive_label === "targets_gap" && r.judge_adaptive_gap === r.known_gap).length,
      ),
      fixed: arm(
        judged.length,
        judged.filter((r) => r.judge_fixed_label === "targets_gap" && r.judge_fixed_gap === r.known_gap).length,
      ),
    },
    judgeAgreesWithTargetedGap: arm(
      withFollowUp.length,
      withFollowUp.filter((r) => r.judge_adaptive_gap === r.adaptive_targeted_gap).length,
    ),
    endedCall: rows.filter((r) => !r.error && r.adaptive_follow_up === null).length,
    errors: rows.filter((r) => r.error).length,
    adaptiveWins: judged.length > 0 && adaptiveTargets > fixedTargets,
  };
}

// ---------- CSV ----------

export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Record<string, unknown>[]): string {
  return [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n";
}

/** Small RFC 4180 parser: quoted cells, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (!nonEmpty.length) return [];
  const [header, ...body] = nonEmpty;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// ---------- Agreement ----------

export type Agreement = {
  n: number;
  agree: number;
  rate: number;
  /** counts of [reference][other] pairs, e.g. confusion.strong.partial */
  confusion: Record<string, Record<string, number>>;
};

export function agreement(pairs: { ref: string; other: string }[], values: readonly string[]): Agreement {
  const confusion = Object.fromEntries(values.map((a) => [a, Object.fromEntries(values.map((b) => [b, 0]))]));
  let agree = 0;
  for (const { ref, other } of pairs) {
    if (confusion[ref] && other in confusion[ref]) confusion[ref][other]++;
    if (ref === other) agree++;
  }
  return { n: pairs.length, agree, rate: pairs.length ? agree / pairs.length : 0, confusion };
}

// ---------- the owner's follow-up labels ----------

export const HAND_LABEL_HEADER = ["answer_id", "slot", "follow_up", "label", "gap", "note"];
export const HAND_LABEL_VALUES = ["targets_gap", "generic"] as const;

export type HandLabelKey = { answer_id: string; order: Order };

/** Normalize the owner's free-typed label; returns null if blank or not recognized. */
export function normalizeLabel(raw: string): "targets_gap" | "generic" | null {
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (["targets_gap", "target", "targets", "t", "gap", "real_gap", "yes", "y"].includes(s)) return "targets_gap";
  if (["generic", "g", "no", "n"].includes(s)) return "generic";
  return null;
}

export function normalizeLevel(raw: string): Level | null {
  const s = raw.trim().toLowerCase();
  if (["strong", "s"].includes(s)) return "strong";
  if (["partial", "p"].includes(s)) return "partial";
  if (["missing", "m", "none"].includes(s)) return "missing";
  return null;
}

export type FollowUpLabelReport = {
  filled: number;
  expected: number;
  judgeAgreement: Agreement;
  hand: { adaptive: ArmSummary; fixed: ArmSummary };
};

/** Join the owner's labels with the hidden slot key and the judge's labels. */
export function followUpLabelReport(
  labels: Record<string, string>[],
  keys: HandLabelKey[],
  rows: FollowUpRow[],
): FollowUpLabelReport {
  const pairs: { ref: string; other: string }[] = [];
  const hand = { adaptive: { n: 0, t: 0 }, fixed: { n: 0, t: 0 } };
  for (const l of labels) {
    const label = normalizeLabel(l.label ?? "");
    const key = keys.find((k) => k.answer_id === l.answer_id);
    const row = rows.find((r) => r.answer_id === l.answer_id);
    if (!label || !key || !row || (l.slot !== "A" && l.slot !== "B")) continue;
    const which: Arm = key.order[l.slot as Slot];
    const judge = which === "adaptive" ? row.judge_adaptive_label : row.judge_fixed_label;
    pairs.push({ ref: label, other: judge });
    hand[which].n++;
    if (label === "targets_gap") hand[which].t++;
  }
  return {
    filled: pairs.length,
    expected: keys.length * 2,
    judgeAgreement: agreement(pairs, HAND_LABEL_VALUES),
    hand: { adaptive: arm(hand.adaptive.n, hand.adaptive.t), fixed: arm(hand.fixed.n, hand.fixed.t) },
  };
}

// ---------- Grading agreement ----------

export const GRADING_LABEL_HEADER = ["answer_id", ...MODEL_GRADED_IDS, "note"];

export type GradingRow = { answer_id: string; model: string; error: string; levels: Partial<Record<string, Level>> };

export type GradingReport = {
  answersLabeled: number;
  perCriterion: Record<string, Agreement>;
  overall: Agreement;
  /** off by one level (strong vs partial, or partial vs missing) */
  offByOne: number;
  /** strong vs missing */
  offByTwo: number;
};

const LEVEL_RANK: Record<Level, number> = { strong: 0, partial: 1, missing: 2 };

export function gradingReport(labels: Record<string, string>[], graded: GradingRow[]): GradingReport {
  const perPairs: Record<string, { ref: string; other: string }[]> = Object.fromEntries(
    MODEL_GRADED_IDS.map((c) => [c, []]),
  );
  const all: { ref: string; other: string }[] = [];
  let offByOne = 0;
  let offByTwo = 0;
  const labeledAnswers = new Set<string>();
  for (const l of labels) {
    const g = graded.find((x) => x.answer_id === l.answer_id && !x.error);
    if (!g) continue;
    for (const c of MODEL_GRADED_IDS) {
      const ref = normalizeLevel(l[c] ?? "");
      const other = g.levels[c];
      if (!ref || !other) continue;
      labeledAnswers.add(l.answer_id);
      perPairs[c].push({ ref, other });
      all.push({ ref, other });
      const d = Math.abs(LEVEL_RANK[ref] - LEVEL_RANK[other]);
      if (d === 1) offByOne++;
      if (d === 2) offByTwo++;
    }
  }
  return {
    answersLabeled: labeledAnswers.size,
    perCriterion: Object.fromEntries(MODEL_GRADED_IDS.map((c) => [c, agreement(perPairs[c], ["strong", "partial", "missing"])])),
    overall: agreement(all, ["strong", "partial", "missing"]),
    offByOne,
    offByTwo,
  };
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
