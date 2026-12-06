import { describe, expect, it } from "vitest";
import { gapLabel, loadGuide } from "../core/guide";
import {
  FIRST_SESSION_TEXT,
  compareGaps,
  interviewerPastGaps,
  pastGaps,
  recentSessions,
  scoringPastGaps,
} from "../core/pastGaps";
import { daysAgo, makeRecord } from "./fixtures";

const guide = loadGuide();
const label = (g: Parameters<typeof gapLabel>[1]) => gapLabel(guide, g);

describe("pastGaps", () => {
  it("0 prior sessions: nothing reaches the interviewer", () => {
    expect(pastGaps([])).toEqual({ sessions: 0, gaps: [] });
    expect(interviewerPastGaps([], label)).toBe("");
    expect(scoringPastGaps([], label)).toBe(FIRST_SESSION_TEXT);
  });

  it("1 prior session: every gap from it, as 'Last session'", () => {
    const history = [makeRecord({ id: "a", gaps: ["tradeoff", "result"] })];
    expect(pastGaps(history).gaps).toEqual(["result", "tradeoff"]);
    expect(interviewerPastGaps(history, label)).toBe(
      "Last session, these were weak or missing: a measurable result linked to the action; the tradeoff they made.",
    );
  });

  it("2 or 3 prior sessions: only gaps in 2 or more are listed as recurring", () => {
    const history = [
      makeRecord({ id: "a", createdAt: daysAgo(1), gaps: ["result", "approach"] }),
      makeRecord({ id: "b", createdAt: daysAgo(2), gaps: ["result", "tradeoff"] }),
      makeRecord({ id: "c", createdAt: daysAgo(3), gaps: ["approach", "clarity"] }),
    ];
    expect(pastGaps(history)).toEqual({ sessions: 3, gaps: ["approach", "result"] });
    expect(interviewerPastGaps(history, label)).toBe(
      "Recurring in 2 or more of the last 3 sessions: how they solved it and why over the alternatives; a measurable result linked to the action.",
    );
  });

  it("2 sessions with nothing in common: empty", () => {
    const history = [
      makeRecord({ id: "a", createdAt: daysAgo(1), gaps: ["result"] }),
      makeRecord({ id: "b", createdAt: daysAgo(2), gaps: ["tradeoff"] }),
    ];
    expect(pastGaps(history).gaps).toEqual([]);
    expect(interviewerPastGaps(history, label)).toBe("");
    expect(scoringPastGaps(history, label)).toBe("No gaps recurred in the last 2 session(s).");
  });

  it("uses only the 3 most recent sessions, by created_at", () => {
    const history = [
      makeRecord({ id: "old1", createdAt: daysAgo(30), gaps: ["tradeoff"] }),
      makeRecord({ id: "new1", createdAt: daysAgo(1), gaps: ["result"] }),
      makeRecord({ id: "old2", createdAt: daysAgo(31), gaps: ["tradeoff"] }),
      makeRecord({ id: "new2", createdAt: daysAgo(2), gaps: ["result"] }),
      makeRecord({ id: "new3", createdAt: daysAgo(3), gaps: [] }),
    ];
    expect(recentSessions(history).map((r) => r.session.id)).toEqual(["new1", "new2", "new3"]);
    expect(pastGaps(history).gaps).toEqual(["result"]);
  });

  it("the interviewer never gets delivery gaps; the scoring call does", () => {
    const history = [makeRecord({ id: "a", gaps: ["headline", "length", "structure", "own_decision"] })];
    expect(interviewerPastGaps(history, label)).toBe("Last session, these were weak or missing: their own decision, not the team's.");
    expect(scoringPastGaps(history, label)).toContain("a one-beat headline that answers the question");
  });

  it("only delivery gaps last time: empty for the interviewer", () => {
    const history = [makeRecord({ id: "a", gaps: ["headline"] })];
    expect(interviewerPastGaps(history, label)).toBe("");
  });
});

describe("compareGaps", () => {
  it("is empty on a first session", () => {
    expect(compareGaps(makeRecord({ id: "now", gaps: ["result"] }), [])).toEqual({});
  });

  it("labels improved, held and worse", () => {
    const history = [
      makeRecord({ id: "a", createdAt: daysAgo(1), gaps: ["result", "tradeoff"] }),
      makeRecord({ id: "b", createdAt: daysAgo(2), gaps: ["result", "tradeoff", "clarity"] }),
    ];
    const now = makeRecord({ id: "now", gaps: ["result", "headline", "clarity"] });
    expect(compareGaps(now, history)).toEqual({
      result: "held", // recurring and still missing
      tradeoff: "improved", // recurring and fixed now
      headline: "worse", // missing now, in none of the past sessions
    });
    // clarity was in only 1 of 2 sessions, so it isn't tracked, and it isn't new either
  });
});
