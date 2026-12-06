// Record schema (TDD section 8), shared by the routes, the Claude call, the store and tests.
import { z } from "zod";

/** Every rubric part an answer can be missing (spike finding 11: PM behavioral criteria). */
export const GAP_IDS = [
  "headline",
  "clarity",
  "structure",
  "length",
  "approach",
  "result",
  "own_decision",
  "tradeoff",
] as const;
export const GapId = z.enum(GAP_IDS);
export type GapId = z.infer<typeof GapId>;

/** Gaps the interviewer may probe live. Headline, structure and length are scored after the call. */
export const PROBED_GAP_IDS = ["approach", "result", "own_decision", "tradeoff", "clarity"] as const;
export const ProbedGapId = z.enum(PROBED_GAP_IDS);
export type ProbedGapId = z.infer<typeof ProbedGapId>;

export const MetricType = z.enum(["percent", "currency", "count", "other"]);

export const FollowUp = z.object({
  text: z.string(),
  targeted_gap: ProbedGapId.nullable(),
});

/** What Claude scores for one answer. Code fills in everything else. */
export const ScoredAnswer = z.object({
  question_id: z.string(),
  story_label: z.string(),
  star: z.object({
    situation: z.boolean(),
    task: z.boolean(),
    action: z.boolean(),
    result: z.boolean(),
  }),
  own_decision_stated: z.boolean(),
  metric: z.object({ mentioned: z.boolean(), type: MetricType.nullable() }),
  gaps: z.array(GapId),
  follow_ups: z.array(FollowUp),
  top_fixes: z.array(z.string()),
});
export type ScoredAnswer = z.infer<typeof ScoredAnswer>;

/**
 * The Claude output schema. `person_names` feeds redaction pass 2 and is never stored.
 * No min/max constraints here: limits (top_fixes at most 2) are enforced in code after parsing.
 */
export const ScoreOutput = z.object({
  summary: z.string(),
  answers: z.array(ScoredAnswer),
  person_names: z.array(z.string()),
});
export type ScoreOutput = z.infer<typeof ScoreOutput>;

export const Computed = z.object({
  duration_sec: z.number().nonnegative(),
  word_count: z.number().int().nonnegative(),
  filler_count: z.number().int().nonnegative(),
  typed_turns: z.number().int().nonnegative(),
});
export type Computed = z.infer<typeof Computed>;

export const AnswerRecord = ScoredAnswer.extend({
  top_fixes: z.array(z.string()).max(2),
  computed: Computed,
  redacted_transcript: z.string(),
});
export type AnswerRecord = z.infer<typeof AnswerRecord>;

export const SessionRecord = z
  .object({
    session: z.object({
      id: z.string().min(1),
      created_at: z.iso.datetime(),
      mode: z.enum(["local", "demo"]),
      guide_version: z.number().int(),
      interviewer_model: z.string(),
      question_id: z.string(),
      summary: z.string(),
    }),
    answers: z.array(AnswerRecord),
  })
  .strict(); // no stray fields (for example person_names) can be saved
export type SessionRecord = z.infer<typeof SessionRecord>;
