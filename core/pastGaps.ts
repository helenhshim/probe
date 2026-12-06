// Past gaps from local history (TDD section 9).
import { PROBED_GAP_IDS, type GapId, type SessionRecord } from "./schema";

export const MAX_PAST_SESSIONS = 3;
export const FIRST_SESSION_TEXT = "First session: this is your baseline.";

export type PastGaps = {
  /** How many prior sessions were used (0 to 3). */
  sessions: number;
  /** Gaps that matter: every gap of the one prior session, or the recurring ones (2+ sessions). */
  gaps: GapId[];
};

/** The last 3 sessions, newest first. */
export function recentSessions(history: SessionRecord[]): SessionRecord[] {
  return [...history]
    .sort((a, b) => Date.parse(b.session.created_at) - Date.parse(a.session.created_at))
    .slice(0, MAX_PAST_SESSIONS);
}

export function sessionGaps(record: SessionRecord): Set<GapId> {
  return new Set(record.answers.flatMap((a) => a.gaps));
}

/** Rubric order, so text is stable. */
const ORDER: GapId[] = ["headline", "clarity", "structure", "length", "approach", "result", "own_decision", "tradeoff"];

export function pastGaps(history: SessionRecord[]): PastGaps {
  const recent = recentSessions(history);
  if (recent.length === 0) return { sessions: 0, gaps: [] };
  const counts = new Map<GapId, number>();
  for (const r of recent) for (const g of sessionGaps(r)) counts.set(g, (counts.get(g) ?? 0) + 1);
  const min = recent.length === 1 ? 1 : 2;
  return { sessions: recent.length, gaps: ORDER.filter((g) => (counts.get(g) ?? 0) >= min) };
}

function list(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/**
 * Text for a past-gaps slot. "" when there is nothing to say, so on a first session
 * nothing reaches the interviewer. `only` limits which gaps may appear.
 */
export function pastGapsText(past: PastGaps, label: (g: GapId) => string, only?: readonly GapId[]): string {
  const gaps = only ? past.gaps.filter((g) => only.includes(g)) : past.gaps;
  if (past.sessions === 0 || gaps.length === 0) return "";
  const labels = list(gaps.map(label));
  if (past.sessions === 1) return `Last session, these were missing: ${labels}.`;
  return `Recurring in ${past.sessions === 2 ? "both" : "2 or more"} of the last ${past.sessions} sessions: ${labels}.`;
}

/**
 * For the interviewer's {{past_gaps}}: probed gaps only. Prompt v2 rule 4 forbids live
 * delivery coaching, so headline, structure and length never go to the interviewer.
 */
export function interviewerPastGaps(history: SessionRecord[], label: (g: GapId) => string): string {
  return pastGapsText(pastGaps(history), label, PROBED_GAP_IDS);
}

/** For the scoring call: every gap, or the first-session line. */
export function scoringPastGaps(history: SessionRecord[], label: (g: GapId) => string): string {
  const past = pastGaps(history);
  if (past.sessions === 0) return FIRST_SESSION_TEXT;
  return pastGapsText(past, label) || `No gaps recurred in the last ${past.sessions} session(s).`;
}

export type GapTrend = "improved" | "held" | "worse";

/**
 * Compare this session with past ones, per gap:
 *   improved  a past gap that is not missing now
 *   held      a past gap that is still missing now
 *   worse     missing now, but in none of the last 3 sessions (a regression)
 * Code computes this so the summary can't contradict it.
 */
export function compareGaps(current: SessionRecord, history: SessionRecord[]): Partial<Record<GapId, GapTrend>> {
  const recent = recentSessions(history);
  if (recent.length === 0) return {};
  const now = sessionGaps(current);
  const tracked = pastGaps(history).gaps;
  const seen = new Set(recent.flatMap((r) => [...sessionGaps(r)]));
  const out: Partial<Record<GapId, GapTrend>> = {};
  for (const g of tracked) out[g] = now.has(g) ? "held" : "improved";
  for (const g of ORDER) if (now.has(g) && !seen.has(g)) out[g] = "worse";
  return out;
}
