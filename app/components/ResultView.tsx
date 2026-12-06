// Plain result for one saved session. Used for the fresh result and for past sessions.
import type { GapTrend } from "../../core/pastGaps";
import type { GapId, SessionRecord } from "../../core/schema";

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

export function ResultView({
  record,
  baseline,
  trends,
}: {
  record: SessionRecord;
  baseline?: boolean;
  trends?: Partial<Record<GapId, GapTrend>>;
}) {
  const a = record.answers[0];
  return (
    <section aria-label="Result">
      {baseline && <p><strong>Baseline.</strong> This is your first session, so there is nothing to compare with yet.</p>}
      <p>{record.session.summary}</p>
      {a && (
        <>
          <h3>Suggested headline</h3>
          <p><q>{a.suggested_headline}</q></p>
          <h3>Top fixes</h3>
          <ol>{a.top_fixes.map((f, i) => <li key={i}>{f}</li>)}</ol>
          <h3>Criteria</h3>
          <table>
            <thead>
              <tr><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Evidence</th><th scope="col">Why</th></tr>
            </thead>
            <tbody>
              {(Object.keys(LABELS) as GapId[]).map((id) => (
                <tr key={id}>
                  <th scope="row">{LABELS[id]}</th>
                  <td>{a.criteria[id].level}{trends?.[id] ? ` (${trends[id]})` : ""}</td>
                  <td>{a.criteria[id].evidence ? <q>{a.criteria[id].evidence}</q> : "-"}</td>
                  <td>{a.criteria[id].why}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            <small>
              {a.computed.duration_sec}s, {a.computed.word_count} words, {a.computed.filler_count} fillers.
            </small>
          </p>
        </>
      )}
    </section>
  );
}
