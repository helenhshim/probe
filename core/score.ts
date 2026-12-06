// The one structured Claude call after the call, and building the saved record (TDD section 7).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { renderRubric, type Guide, type Question } from "./guide";
import { answerMetrics, isLengthGap, renderTranscript, type Turn } from "./metrics";
import { redactModelText, redactPass1, redactPass2 } from "./redact";
import { ScoreOutput, SessionRecord, type GapId } from "./schema";

export const SCORING_MODEL = "claude-sonnet-5-5";

/** Just the part of the SDK client we use, so tests can pass a stub. */
export type ScoreClient = { beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"] } } };

export type ScoreError = {
  ok: false;
  /** refusal: the model (and its fallback) declined. invalid_output: no valid record came back. */
  error: "refusal" | "invalid_output";
  detail: string;
};
export type ScoreResult = { ok: true; output: ScoreOutput; model: string } | ScoreError;

/** Pass 1 over the rendered transcript: what Claude sees. */
export function transcriptForScoring(turns: Turn[], sensitiveTerms: string[]): string {
  return redactPass1(renderTranscript(turns), sensitiveTerms);
}

export function scoringSystemPrompt(guide: Guide): string {
  return `You score one mock behavioral interview for a product manager candidate. The interview has already ended. You only read and score; you never talk to the candidate.

The rubric. A gap is a part the main answer is missing or does weakly:
${renderRubric(guide)}

How to score:
- Return exactly one entry in "answers", for the question asked. Judge the candidate's main answer (before the first follow-up) for the gaps, and use the follow-up answers only to judge approach, result, own_decision and tradeoff.
- "star": which of situation, task, action and result the main answer covers.
- "metric": whether the candidate named a measurable result, and its type. Numbers in the transcript are already masked as [NUM], [NUM%] and [NUM$]; a placeholder still counts as a metric.
- "follow_ups": each question the interviewer asked after the opening question, word for word, with the gap it targeted (approach, result, own_decision, tradeoff or clarity), or null if it targeted none.
- "top_fixes": the 1 or 2 most useful fixes, each one short, plain sentence the candidate can act on next time ("Lead with the result in one sentence.").
- "story_label": 3 to 6 neutral words naming what the story was about. No names, companies, products or numbers.
- "summary": 2 to 4 plain sentences: what went well, what to fix first, and how this compares with past sessions (see the past gaps). If it is the first session, say it is the baseline.
- "person_names": every person's name that appears in the transcript (first names, full names, nicknames), so we can mask them. Empty if none.
- Never repeat a real name, email, phone number, company name or number value in any field except person_names. Refer to people by role ("my manager", "the engineer").`;
}

export function scoringUserMessage(question: Question, pastGapsText: string, redactedTranscript: string): string {
  return `<question id="${question.id}">${question.text}</question>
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
  if (response.stop_reason === "refusal") {
    const category = response.stop_details?.category ?? "unknown";
    return { ok: false, error: "refusal", detail: `declined (category: ${category})` };
  }
  if (response.stop_reason === "max_tokens") {
    return { ok: false, error: "invalid_output", detail: "output was cut off at max_tokens" };
  }
  const parsed = ScoreOutput.safeParse(response.parsed_output);
  if (!parsed.success) return { ok: false, error: "invalid_output", detail: "output did not match the schema" };
  return { ok: true, output: parsed.data, model: response.model };
}

export type SessionMeta = {
  id: string;
  created_at: string;
  mode: "local" | "demo";
  interviewer_model: string;
};

/**
 * Build the record we keep: pass 2 on every text field Claude wrote and on the transcript,
 * code-computed metrics, the length gap set by code, top_fixes capped at 2, and no
 * person_names. Throws if the result doesn't validate.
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
  const lengthGap = isLengthGap(computed, guide.length_target);

  const answers = output.answers.slice(0, 1).map((a) => {
    const gaps = new Set<GapId>(a.gaps.filter((g) => g !== "length"));
    if (lengthGap) gaps.add("length");
    return {
      question_id: question.id,
      story_label: model(a.story_label),
      star: a.star,
      own_decision_stated: a.own_decision_stated,
      metric: a.metric,
      gaps: [...gaps],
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
