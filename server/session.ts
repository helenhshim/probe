// Start and finish logic for a session (TDD sections 6 and 7). Plain functions with injected
// dependencies, so tests run without the network. The route files only wrap these.
import { randomUUID } from "node:crypto";
import { demoFallbackQuestion, findQuestion, gapLabel, pickDemoQuestion, pickQuestion, type Guide } from "../core/guide";
import { compareGaps, interviewerPastGaps, scoringPastGaps, type GapTrend } from "../core/pastGaps";
import { parseSensitiveTerms } from "../core/redact";
import { buildRecord, scoreTranscript, transcriptForScoring, type ScoreClient } from "../core/score";
import type { GapId, SessionRecord } from "../core/schema";
import { CorruptHistoryError } from "../store/FileStore";
import { dailyCap, visitorCap, type DemoLimiter } from "./limiter";
import type { HistoryStore } from "../store/HistoryStore";
import {
  deleteConversation,
  fetchConversation,
  getSignedUrl,
  mapTranscript,
  toolCallTimes,
  VendorError,
  type Fetch,
} from "./elevenlabs";

export const MAX_CALL_AGE_SEC = 30 * 60;
export const INTERVIEWER_MODEL = "claude-sonnet-5-5";

export type Deps = {
  env: Record<string, string | undefined>;
  guide: Guide;
  store: HistoryStore;
  fetch: Fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  scoreClient: () => ScoreClient;
  /** Demo only. Null or missing in demo means "unavailable", never "no cap". */
  limiter?: DemoLimiter | null;
  /** Demo question pick, a number in [0, 1). Injected so tests are repeatable. Defaults to Math.random. */
  random?: () => number;
};

export const LOCAL_LIMIT_SEC = 900;
export const DEMO_LIMIT_SEC = 240;
/** How long a call may run, for the countdown. ElevenLabs enforces the real limit on the agent. */
export const callLimitSec = (env: Deps["env"]) => (appMode(env) === "local" ? LOCAL_LIMIT_SEC : DEMO_LIMIT_SEC);

export type Reply = { status: number; body: unknown };
const UNAVAILABLE = "The demo is paused right now. Please try again later.";
const err = (status: number, message: string, extra: object = {}): Reply => ({ status, body: { error: message, ...extra } });

/** Mode comes from the server only. Anything but exactly "local" is treated as demo. */
export function appMode(env: Deps["env"]): "local" | "demo" {
  return env.APP_MODE === "local" ? "local" : "demo";
}

/**
 * Demo only: pick a random question per interview. Off unless set to exactly "1", so a deploy of this
 * code asks the fallback question until the demo agent reads `question_id` (rollout in the README).
 */
export function demoRandomQuestions(env: Deps["env"]): boolean {
  return env.DEMO_RANDOM_QUESTIONS === "1";
}

function agentFor(env: Deps["env"]): string | undefined {
  return appMode(env) === "local" ? env.ELEVENLABS_LOCAL_AGENT_ID : env.ELEVENLABS_DEMO_AGENT_ID;
}

export type StartInput = {
  /** Ask this guide question again ("Try this question again"). An unknown ID is ignored. */
  questionId?: unknown;
  /** Demo: the visitor's last question, from their browser, so the random pick skips it. */
  lastQuestionId?: unknown;
};

/**
 * `visitor` is the hashed visitor key from the route (server/visitor.ts). Demo only.
 * Both IDs in `input` come from the browser: they only ever select a guide question by exact ID,
 * and anything else is ignored. The reply's `questionId` is what the page passes to the demo agent.
 */
export async function startSession(d: Deps, visitor?: string, input: StartInput = {}): Promise<Reply> {
  const key = d.env.ELEVENLABS_API_KEY;
  const agent = agentFor(d.env);
  if (!key || !agent) return err(500, "The ElevenLabs key or agent ID is not set on the server.");
  const demo = appMode(d.env) === "demo";
  let counted = false;
  let visitorCounted = false;
  if (demo) {
    if (!d.limiter) return err(503, UNAVAILABLE);
    // The per-visitor check goes first, so one person hammering Start can't use up everyone's slots.
    if (visitor) {
      const v = await d.limiter.takeVisitor(visitor);
      if (!v.ok && v.reason === "unavailable") return err(503, UNAVAILABLE);
      if (!v.ok) {
        void d.limiter.record({ visitor_refused: 1 });
        return err(429, `You've used your ${visitorCap(d.env)} demo interviews for today. Come back tomorrow (the count resets at midnight UTC).`, {
          visitorCapReached: true,
          videoUrl: d.env.DEMO_VIDEO_URL || null,
        });
      }
      visitorCounted = true;
    }
    const taken = await d.limiter.take();
    if (!taken.ok) {
      if (visitorCounted && visitor) await d.limiter.releaseVisitor(visitor);
      if (taken.reason === "unavailable") return err(503, UNAVAILABLE);
      void d.limiter.record({ cap_refused: 1 });
      const cap = dailyCap(d.env);
      return err(429, `Today's ${cap} demo interviews are used up. The count resets at midnight UTC.`, {
        capReached: true,
        videoUrl: d.env.DEMO_VIDEO_URL || null,
      });
    }
    counted = true;
  }
  try {
    const history = await d.store.list();
    const random = demo && demoRandomQuestions(d.env);
    const again = !demo || random ? findQuestion(d.guide, input.questionId) : undefined;
    const question =
      again ??
      (!demo ? pickQuestion(d.guide, "local", history) : random ? pickDemoQuestion(d.guide, input.lastQuestionId, d.random) : demoFallbackQuestion(d.guide));
    const pastGaps = interviewerPastGaps(history, (g) => gapLabel(d.guide, g));
    const signedUrl = await getSignedUrl(d.fetch, key, agent);
    if (demo) await d.limiter?.record({ starts: 1 });
    return { status: 200, body: { signedUrl, question: question.text, questionId: question.id, pastGaps, baseline: !demo && history.length === 0 } };
  } catch (e) {
    // A start that never reached the browser shouldn't use up one of today's slots.
    if (counted) await d.limiter?.release();
    if (visitorCounted && visitor) await d.limiter?.releaseVisitor(visitor);
    return failure(e);
  }
}

export type FinishBody = {
  record: SessionRecord;
  baseline: boolean;
  trends: Partial<Record<GapId, GapTrend>>;
  vendorDeleted: boolean;
};

export async function finishSession(d: Deps, input: unknown): Promise<Reply> {
  const conversationId = (input as { conversationId?: unknown } | null)?.conversationId;
  if (typeof conversationId !== "string" || !/^[\w-]{4,128}$/.test(conversationId)) {
    return err(400, "A valid conversationId is required.");
  }
  const key = d.env.ELEVENLABS_API_KEY;
  const agent = agentFor(d.env);
  if (!key || !agent) return err(500, "The ElevenLabs key or agent ID is not set on the server.");

  let conv;
  try {
    conv = await fetchConversation(d.fetch, key, conversationId, { sleep: d.sleep });
  } catch (e) {
    return failure(e);
  }

  // Not our agent's call: refuse and leave it alone.
  if (conv.agent_id !== agent) return err(403, "That call belongs to a different agent.");

  // Demo: each conversation is scored once, even if the browser asks again.
  if (appMode(d.env) === "demo") {
    const claimed = d.limiter ? await d.limiter.claim(conversationId) : "unavailable";
    if (claimed === "unavailable") return err(503, UNAVAILABLE);
    if (claimed === "seen") return err(409, "This call was already processed. Start a new interview.");
  }

  // From here on it is our call, so it is deleted at ElevenLabs whatever happens next.
  let vendorDeleted = false;
  try {
    const started = conv.metadata?.start_time_unix_secs;
    if (typeof started === "number" && d.now().getTime() / 1000 - started > MAX_CALL_AGE_SEC) {
      return err(409, "That call is more than 30 minutes old, so it isn't scored.");
    }

    // Grade the question the agent actually asked, read from the call's own start data.
    // Local: the question text the page passed in. Demo: the `question_id` the page passed in, which
    // the agent looks up in its prompt. A missing ID means the agent asked its fallback question
    // (a call from a page or agent older than question_id). An unknown ID is never scored.
    const allTurns = mapTranscript(conv.transcript);
    // Voice minutes are what ElevenLabs bills, so count them for every call of ours that we fetched,
    // including calls refused below (an unknown question_id is what abuse would look like).
    if (appMode(d.env) === "demo") {
      const secs = conv.metadata?.call_duration_secs ?? (allTurns.length ? Math.max(...allTurns.map((t) => t.timeSec)) : 0);
      await d.limiter?.record({ calls: 1, call_secs: secs });
    }

    const vars = conv.conversation_initiation_client_data?.dynamic_variables;
    let question;
    if (appMode(d.env) === "demo") {
      const id = vars?.question_id;
      question = id === undefined || id === null || id === "" ? demoFallbackQuestion(d.guide) : findQuestion(d.guide, id);
    } else {
      question = d.guide.questions.find((q) => q.text === vars?.question);
    }
    if (!question) return err(422, "This call didn't start from a question in the guide, so it isn't scored.");

    // Demo: the greeting and the candidate's "ready" come before the question, so they are not the answer.
    const turns = appMode(d.env) === "demo" ? fromAskedQuestion(allTurns, question.text) : allTurns;
    if (appMode(d.env) === "local") logTiming(turns, toolCallTimes(conv.transcript));
    if (!turns.some((t) => t.role === "candidate")) return err(422, "No answer was heard on this call, so there is nothing to score.");
    const callEndSec = conv.metadata?.call_duration_secs ?? Math.max(...turns.map((t) => t.timeSec));
    const sensitiveTerms = parseSensitiveTerms(d.env.SENSITIVE_TERMS);

    const history = await d.store.list();
    const scored = await scoreTranscript({
      client: d.scoreClient(),
      guide: d.guide,
      question,
      pastGapsText: scoringPastGaps(history, (g) => gapLabel(d.guide, g)),
      redactedTranscript: transcriptForScoring(turns, sensitiveTerms),
    });
    if (appMode(d.env) === "demo") {
      await d.limiter?.record({
        input_tokens: scored.usage?.input_tokens ?? 0,
        output_tokens: scored.usage?.output_tokens ?? 0,
        ...(scored.ok ? { scored: 1 } : { score_failed: 1 }),
      });
    }
    if (!scored.ok) {
      const message =
        scored.error === "refusal"
          ? "The grader declined to score this call, so nothing was saved."
          : "The grader returned output we couldn't use, so nothing was saved.";
      return err(422, message, { kind: scored.error, detail: scored.detail });
    }

    const record = buildRecord({
      meta: {
        id: randomUUID(),
        created_at: d.now().toISOString(),
        mode: appMode(d.env),
        interviewer_model: INTERVIEWER_MODEL,
      },
      guide: d.guide,
      question,
      output: scored.output,
      turns,
      callEndSec,
      sensitiveTerms,
    });
    if (appMode(d.env) === "local") await d.store.save(record);
    const body: FinishBody = {
      record,
      baseline: appMode(d.env) === "local" && history.length === 0,
      trends: compareGaps(record, history),
      vendorDeleted: false,
    };
    // Delete now, so the flag reflects the result. The finally block only covers early exits.
    vendorDeleted = await deleteConversation(d.fetch, key, conversationId);
    body.vendorDeleted = vendorDeleted;
    return { status: 200, body };
  } catch (e) {
    return failure(e);
  } finally {
    if (!vendorDeleted) await deleteConversation(d.fetch, key, conversationId);
  }
}

/**
 * The demo agent greets, waits for the candidate's reply, then asks the question. Keep the call from
 * the interviewer turn that asks it (it contains the question text), else from the second
 * interviewer turn. With neither, the question was never asked, so nothing is left to grade.
 * A call that opened with the question (an agent from before question_id) is kept whole.
 */
export function fromAskedQuestion<T extends { role: string; text: string }>(turns: T[], questionText: string): T[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
  const q = norm(questionText);
  let i = turns.findIndex((t) => t.role === "interviewer" && norm(t.text).includes(q));
  if (i === -1) i = turns.map((t, j) => (t.role === "interviewer" ? j : -1)).filter((j) => j >= 0)[1] ?? -1;
  return i === -1 ? [] : turns.slice(i);
}

function failure(e: unknown): Reply {
  if (e instanceof VendorError) {
    if (e.kind === "not_found") return err(404, "Couldn't fetch this call. ElevenLabs no longer has it.");
    if (e.kind === "failed") return err(422, "ElevenLabs marked this call as failed, so there is nothing to score.");
    if (e.kind === "not_ended") return err(409, e.message);
    return err(502, e.message);
  }
  if (e instanceof CorruptHistoryError) return err(500, e.message);
  const name = e instanceof Error ? e.name : "Error";
  return err(502, `Something failed while scoring (${name}). Check the server log.`);
}

export function historyEnabled(env: Deps["env"]): boolean {
  return appMode(env) === "local";
}

/**
 * Local debugging only: who spoke, when each turn started and how many words it had. No text.
 * The call is deleted at ElevenLabs right after scoring, so this is the only trace of the timing.
 * "gap" is the time from the previous turn's start; a candidate's speaking time is inside it.
 */
function logTiming(turns: ReturnType<typeof mapTranscript>, tools: string[]): void {
  const rows = turns.map((t, i) => {
    const gap = i === 0 ? 0 : Math.round(t.timeSec - turns[i - 1].timeSec);
    return `${t.role === "interviewer" ? "I" : "C"}@${Math.round(t.timeSec)}s(+${gap}s,${t.text.split(/\s+/).length}w)`;
  });
  console.info(`[finish timing] ${rows.join(" ")}${tools.length ? ` tools: ${tools.join(" ")}` : ""}`);
}
