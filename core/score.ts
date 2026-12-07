// The one structured Claude call after the call, and building the saved record (TDD section 7).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { renderRubric, type Guide, type Question } from "./guide";
import { answerMetrics, lengthCriterion, renderTranscript, type Turn } from "./metrics";
import { redactModelText, redactPass1, redactPass2 } from "./redact";
import { GAP_IDS, ScoreOutput, SessionRecord, type CriterionScore, type Criteria } from "./schema";

export const SCORING_MODEL = "claude-sonnet-5-5";

/** Just the part of the SDK client we use, so tests can pass a stub. */
export type ScoreClient = { beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"] } } };

export type ScoreError = {
  ok: false;
  /** refusal: the model (and its fallback) declined. invalid_output: no valid record came back. */
  error: "refusal" | "invalid_output";
  detail: string;
  /** Tokens the call used (billed even when the result is unusable), for cost tracking. */
  usage?: ScoreUsage;
};
export type ScoreUsage = { input_tokens: number; output_tokens: number };
export type ScoreResult = { ok: true; output: ScoreOutput; model: string; usage?: ScoreUsage } | ScoreError;

/** Pass 1 over the rendered transcript: what Claude sees. */
export function transcriptForScoring(turns: Turn[], sensitiveTerms: string[]): string {
  return redactPass1(renderTranscript(turns), sensitiveTerms);
}

export function scoringSystemPrompt(guide: Guide): string {
  return `You grade one mock behavioral interview for a product manager candidate. The interview has already ended. You only read and grade; you never talk to the candidate.

The rubric. Grade every part strong, partial or missing:
${renderRubric(guide)}

How to grade:
- Return exactly one entry in "answers", for the question asked. Grade headline, clarity and structure on the candidate's main answer (before the first follow-up). Grade approach, result, own_decision and tradeoff on the main answer plus the follow-up answers. Length is graded by code, so it is not in your output.
- Judge the answer against what the question tests (given with the question). An answer that tells a good story but doesn't answer the question asked is at best partial on headline.
- For each criterion in "criteria": "level"; "evidence", a short quote of at most 25 words copied word for word from the candidate's own lines (never the interviewer's) that shows the level ("" when missing); "why", one plain sentence; and "rewrite", for partial or missing only, one or two sentences the candidate could have said instead at that point, in their voice and built from their own story ("" when strong). Keep placeholders like [NUM%] in a rewrite; never invent a number.
- "par": which of problem, action and result the main answer covers.
- "metric": whether the candidate named a measurable result, and its type. Numbers in the transcript are already masked as [NUM], [NUM%] and [NUM$]; a placeholder still counts as a metric.
- "suggested_headline": one or two sentences the candidate could have opened with, built from their own words and outcome, that answer the question asked. Keep placeholders like [NUM%] as they are.
- "follow_ups": each question the interviewer asked after the opening question, word for word, with the gap it targeted (approach, result, own_decision, tradeoff or clarity), or null if it targeted none.
- "top_fixes": the 1 or 2 most useful fixes, each one short, plain sentence the candidate can act on next time ("Lead with the result in one sentence.").
- "story_label": 3 to 6 neutral words naming what the story was about. No names, companies, products or numbers.
- "summary": 2 to 4 plain sentences: what went well, what to fix first, and how this compares with past sessions (see the past gaps). If it is the first session, say it is the baseline.
- "person_names": every person's name that appears in the transcript (first names, full names, nicknames), so we can mask them. Empty if none.
- Never repeat a real name, email, phone number, company name or number value in any field except person_names. Refer to people by role ("my manager", "the engineer").`;
}

export function scoringUserMessage(question: Question, pastGapsText: string, redactedTranscript: string): string {
  return `<question id="${question.id}">${question.text}</question>
<what_it_tests>${question.tests}</what_it_tests>
<past_gaps>${pastGapsText}</past_gaps>
<transcript>
${redactedTranscript}
</transcript>`;
}

/**
 * Score a redacted transcript with one structured-output call. Server-side fallback is on,
 * so a policy refusal is retried on a fallback model inside the same call. The caller
 * handles API errors (network, 4xx, 5xx); this returns a typed error for a refusal or for
 * output that doesn't parse.
 */
export async function scoreTranscript(args: {
  client: ScoreClient;
  guide: Guide;
  question: Question;
  pastGapsText: string;
  redactedTranscript: string;
  model?: string;
}): Promise<ScoreResult> {
  const { client, guide, question, pastGapsText, redactedTranscript, model = SCORING_MODEL } = args;
  let response;
  try {
    response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: scoringSystemPrompt(guide),
      messages: [{ role: "user", content: scoringUserMessage(question, pastGapsText, redactedTranscript) }],
      output_config: { format: betaZodOutputFormat(ScoreOutput) },
    });
  } catch (err) {
    if (err instanceof Anthropic.APIError) throw err;
    return { ok: false, error: "invalid_output", detail: err instanceof Error ? err.message : String(err) };
  }
  const usage: ScoreUsage | undefined = response.usage
    ? { input_tokens: response.usage.input_tokens ?? 0, output_tokens: response.usage.output_tokens ?? 0 }
    : undefined;
  if (response.stop_reason === "refusal") {
    const category = response.stop_details?.category ?? "unknown";
    return { ok: false, error: "refusal", detail: `declined (category: ${category})`, usage };
  }
  if (response.stop_reason === "max_tokens") {
    return { ok: false, error: "invalid_output", detail: "output was cut off at max_tokens", usage };
  }
  const parsed = ScoreOutput.safeParse(response.parsed_output);
  if (!parsed.success) return { ok: false, error: "invalid_output", detail: "output did not match the schema", usage };
  return { ok: true, output: parsed.data, model: response.model, usage };
}

export type SessionMeta = {
  id: string;
  created_at: string;
  mode: "local" | "demo";
  interviewer_model: string;
};

/**
 * Build the record we keep: pass 2 on every text field Claude wrote and on the transcript,
 * code-computed metrics, length graded by code, gaps derived from the levels (anything
 * below strong), top_fixes capped at 2, and no person_names. Throws if it doesn't validate.
 */
export function buildRecord(args: {
  meta: SessionMeta;
  guide: Guide;
  question: Question;
  output: ScoreOutput;
  turns: Turn[];
  callEndSec: number;
  sensitiveTerms: string[];
}): SessionRecord {
  const { meta, guide, question, output, turns, callEndSec, sensitiveTerms } = args;
  const names = output.person_names;
  const model = (s: string) => redactModelText(s, names, sensitiveTerms);
  const computed = answerMetrics(turns, callEndSec);
  const transcript = redactPass2(transcriptForScoring(turns, sensitiveTerms), names);
  const length = lengthCriterion(computed, guide.length_target);
  const redactCriterion = (c: CriterionScore): CriterionScore => {
    const { rewrite, ...rest } = c;
    const out: CriterionScore = { ...rest, evidence: model(c.evidence), why: model(c.why) };
    // Only gaps keep a rewrite; "" (strong) or a missing field is dropped so the record stays small.
    if (rewrite && c.level !== "strong") out.rewrite = model(rewrite);
    return out;
  };

  const answers = output.answers.slice(0, 1).map((a) => {
    const criteria = Object.fromEntries(
      Object.entries({ ...a.criteria, length }).map(([id, c]) => [id, redactCriterion(c)]),
    ) as Criteria;
    return {
      question_id: question.id,
      story_label: model(a.story_label),
      par: a.par,
      metric: a.metric,
      criteria,
      gaps: GAP_IDS.filter((id) => criteria[id].level !== "strong"),
      suggested_headline: model(a.suggested_headline),
      follow_ups: a.follow_ups.map((f) => ({ text: model(f.text), targeted_gap: f.targeted_gap })),
      top_fixes: a.top_fixes.slice(0, 2).map(model),
      computed,
      redacted_transcript: transcript,
    };
  });

  return SessionRecord.parse({
    session: {
      id: meta.id,
      created_at: meta.created_at,
      mode: meta.mode,
      guide_version: guide.version,
      interviewer_model: meta.interviewer_model,
      question_id: question.id,
      summary: model(output.summary),
    },
    answers,
  });
}
