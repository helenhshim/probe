// The scorecard for one saved session. Shown as the last chat message and for past sessions.
import type { GapTrend } from "../../core/pastGaps";
import type { GapId, SessionRecord } from "../../core/schema";
import { MiniOrb } from "./Orb";

export const LABELS: Record<GapId, string> = {
  headline: "Headline",
  clarity: "Clarity",
  structure: "Structure",
  length: "Length",
  approach: "Approach",
  result: "Result",
  own_decision: "Own decision",
  tradeoff: "Tradeoff",
};

const LEVEL_TEXT = { strong: "Strong", partial: "Partial", missing: "Missing" } as const;
const TREND_TEXT: Record<GapTrend, string> = { improved: "Improved", held: "Held", worse: "Worse" };
const NUMBER_WORDS = ["No fixes", "One thing to fix", "Two things to fix"];

function minSec(sec: number): string {
  const s = Math.round(sec);
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`;
}

export function ResultView({
  record,
  baseline,
  trends,
  saved,
}: {
  record: SessionRecord;
  baseline?: boolean;
  trends?: Partial<Record<GapId, GapTrend>>;
  /** Footer line. Omit to show none. */
  saved?: string;
}) {
  const a = record.answers[0];
  const trendRows = trends ? (Object.keys(trends) as GapId[]) : [];
  return (
    <div className="res">
      {a ? (
        <>
          <h3>{NUMBER_WORDS[Math.min(a.top_fixes.length, 2)]}</h3>
          <p className="lede">
            {a.story_label ? `“${a.story_label}.” ` : ""}
            {minSec(a.computed.duration_sec)}, {a.computed.word_count} words, {a.computed.filler_count} filler words.
          </p>
        </>
      ) : (
        <h3>Session</h3>
      )}
      {baseline && (
        <p className="baseline-note">
          <strong>Baseline.</strong> This is your first session, so there is nothing to compare with yet.
        </p>
      )}
      <p className="summary">{record.session.summary}</p>
      {a && (
        <>
          {a.top_fixes.length > 0 && (
            <ol className="fixes" aria-label="Top fixes">
              {a.top_fixes.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ol>
          )}
          {trendRows.length > 0 && (
            <div className="sect">
              <span className="kicker">Compared with your last sessions</span>
              <table className="trend">
                <thead>
                  <tr><th scope="col">Gap</th><th scope="col">Today</th></tr>
                </thead>
                <tbody>
                  {trendRows.map((g) => (
                    <tr key={g}>
                      <th scope="row" style={{ fontWeight: 500 }}>{LABELS[g]}</th>
                      <td><span className={`pill ${trends![g]}`}>{TREND_TEXT[trends![g]!]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="sect">
            <span className="kicker">Suggested headline</span>
            <p className="headline-q"><q>{a.suggested_headline}</q></p>
          </div>
          <div className="sect">
            <span className="kicker">Your answer, graded</span>
            <ul className="crit">
              {(Object.keys(LABELS) as GapId[]).map((id) => {
                const c = a.criteria[id];
                return (
                  <li key={id}>
                    <div className="row">
                      <span className="name">{LABELS[id]}</span>
                      <span className={`pill ${c.level}`}>{LEVEL_TEXT[c.level]}</span>
                    </div>
                    <p className="why">{c.why}</p>
                    {c.evidence && <q>{c.evidence}</q>}
                  </li>
                );
              })}
            </ul>
          </div>
          {a.follow_ups.length > 0 && (
            <div className="sect">
              <span className="kicker">What the interviewer probed</span>
              {a.follow_ups.map((f, i) => (
                <div className="probe" key={i}>
                  {f.text}
                  {f.targeted_gap && <small>Aimed at: {LABELS[f.targeted_gap]}.</small>}
                </div>
              ))}
            </div>
          )}
          <div className="sect">
            <details className="excerpt">
              <summary>Masked transcript</summary>
              <p>{a.redacted_transcript}</p>
            </details>
          </div>
        </>
      )}
      {saved && (
        <div className="saved">
          <MiniOrb />
          {saved}
        </div>
      )}
    </div>
  );
}
