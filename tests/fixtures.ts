// Made-up test data only. No real sessions, people, companies or stories.
import type { Turn } from "../core/metrics";
import { GAP_IDS, type Criteria, type CriterionScore, type GapId, type SessionRecord } from "../core/schema";

export const NOW = new Date("2026-06-15T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

export function daysAgo(days: number, from: Date = NOW): string {
  return new Date(from.getTime() - days * DAY_MS).toISOString();
}

const STRONG: CriterionScore = { level: "strong", evidence: "we shipped it", why: "Clear." };
const PARTIAL: CriterionScore = { level: "partial", evidence: "it went well", why: "Vague." };

/** Criteria where the given gaps are partial and the rest strong. */
export function makeCriteria(gaps: GapId[] = []): Criteria {
  return Object.fromEntries(GAP_IDS.map((id) => [id, gaps.includes(id) ? PARTIAL : STRONG])) as Criteria;
}

export function makeRecord(opts: {
  id: string;
  createdAt?: string;
  gaps?: GapId[];
  questionId?: string;
}): SessionRecord {
  const questionId = opts.questionId ?? "conflict_decision";
  return {
    session: {
      id: opts.id,
      created_at: opts.createdAt ?? NOW.toISOString(),
      mode: "local",
      guide_version: 2,
      interviewer_model: "claude-sonnet-5-5",
      question_id: questionId,
      summary: "Clear story about a pricing page test. Lead with the result next time.",
    },
    answers: [
      {
        question_id: questionId,
        story_label: "pricing page experiment",
        par: { problem: true, action: true, result: false },
        metric: { mentioned: false, type: null },
        criteria: makeCriteria(opts.gaps),
        gaps: opts.gaps ?? [],
        suggested_headline: "I ran a pricing page test that cut churn by [NUM%].",
        follow_ups: [{ text: "How did you know the test worked?", targeted_gap: "result" }],
        top_fixes: ["Lead with the result in one sentence."],
        computed: { duration_sec: 95, word_count: 240, filler_count: 3, typed_turns: 0 },
        redacted_transcript: "Interviewer: Tell me about a time.\nCandidate: At [TERM] we cut churn by [NUM%].",
      },
    ],
  };
}

/** A made-up call: question, a main answer in two spoken turns, one follow-up, goodbye. */
export const SAMPLE_TURNS: Turn[] = [
  { role: "interviewer", text: "Thanks for joining. Here is your question: Tell me about a time you made a call your team disagreed with.", timeSec: 0 },
  { role: "candidate", text: "Um, so at Acme Robotics I decided to pause the mobile launch, you know, because crash rates were 12% on older phones.", timeSec: 6 },
  { role: "candidate", text: "Dana Whitfield on my team disagreed, and I'd like to say we talked it through with Priya.", timeSec: 40 },
  { role: "interviewer", text: "What did you personally decide, and why not ship to newer phones first?", timeSec: 70 },
  { role: "candidate", text: "I chose a staged rollout. It saved about $2M in support costs. Email me at dana.w@example.com or call 415-555-0142.", timeSec: 75 },
  { role: "interviewer", text: "Thanks, that's all for today.", timeSec: 110 },
];
export const SAMPLE_CALL_END = 115;
