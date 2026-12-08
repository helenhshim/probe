// The scorecard for one saved session. Shown as the last chat message and for past sessions.
// Top: the score on a dial with the pass mark, a Pass or Fail badge and the summary. Body: the
// candidate's own answer with numbered highlights where it fell short, each with a note and a rewording.
import type { ReactNode } from "react";
import { locateGaps, PASS_AT, passes, scoreOf, transcriptLines, type Highlight } from "../../core/result";
import type { AnswerRecord, GapId, SessionRecord } from "../../core/schema";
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
const ORDER = Object.keys(LABELS) as GapId[];
const LEVEL_TEXT = { strong: "Strong", partial: "Partial", missing: "Missing" } as const;

function minSec(sec: number): string {
  const s = Math.round(sec);
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`;
}

function Dial({ score }: { score: number }) {
  return (
    <div className="dial">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" className="track" />
        {/* A round cap on a very short arc draws a blob, so short arcs get a flat end and 0 draws nothing. */}
        {score > 0 && (
          <circle cx="60" cy="60" r="52" className="fill" pathLength={100} strokeDasharray={`${score} 100`} strokeLinecap={score < 12 ? "butt" : "round"} />
        )}
        <line x1="60" y1="2" x2="60" y2="16" className="tick" transform={`rotate(${PASS_AT * 3.6} 60 60)`} />
      </svg>
      <div className="n">
        <b>{score}</b>
        <small>of 100</small>
      </div>
    </div>
  );
}

function Verdict({ pass }: { pass: boolean }) {
  return (
    <span className={`verdict ${pass ? "pass" : "fail"}`}>
      <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        {pass ? <path d="M4.5 10.5l3.5 3.5 7.5-8" /> : <path d="M5 5l10 10M15 5L5 15" />}
      </svg>
      {pass ? "Pass" : "Fail"}
    </span>
  );
}

/** One block per criterion in rubric order. Missing is striped, so the bar doesn't rely on color alone. */
function LevelBar({ a }: { a: AnswerRecord }) {
  const strong = ORDER.filter((id) => a.criteria[id].level === "strong").length;
  return (
    <div className="lvlbar" role="img" aria-label={`${strong} of 8 parts strong`}>
      {ORDER.map((id) => (
        <span key={id} className={`seg ${a.criteria[id].level}`} title={`${LABELS[id]}: ${LEVEL_TEXT[a.criteria[id].level]}`} />
      ))}
    </div>
  );
}

function Story({ a, found }: { a: AnswerRecord; found: Highlight[] }) {
  const lines = transcriptLines(a.redacted_transcript);
  return (
    <div className="story">
      {lines.map((l, i) => {
        if (l.who === "interviewer") return <p key={i} className="iv">{l.text}</p>;
        const out: ReactNode[] = [];
        let pos = 0;
        for (const h of found.filter((f) => f.line === i)) {
          const c = a.criteria[h.id];
          out.push(l.text.slice(pos, h.start));
          out.push(
            <mark key={h.id} className={`hl ${c.level}`}>
              {l.text.slice(h.start, h.end)}
              <sup>
                <span className="sr-only">(note {h.n}: {LABELS[h.id]}, {LEVEL_TEXT[c.level]})</span>
                <span aria-hidden="true">{h.n}</span>
              </sup>
            </mark>,
          );
          pos = h.end;
        }
        out.push(l.text.slice(pos));
        return <p key={i} className="you-line">{out}</p>;
      })}
    </div>
  );
}

function Note({ a, id, n }: { a: AnswerRecord; id: GapId; n?: number }) {
  const c = a.criteria[id];
  return (
    <li>
      {n !== undefined ? <span className="nn" aria-hidden="true">{n}</span> : <span className="nn blank" aria-hidden="true" />}
      <div>
        <div className="row">
          <b>{n !== undefined && <span className="sr-only">Note {n}: </span>}{LABELS[id]}</b>
          <span className={`pill ${c.level}`}>{LEVEL_TEXT[c.level]}</span>
        </div>
        <p>{c.why}</p>
        {n === undefined && c.evidence && <q>{c.evidence}</q>}
        {c.rewrite && (
          <p className="try">
            <span>Try</span> {c.rewrite}
          </p>
        )}
      </div>
    </li>
  );
}

export function ResultView({
  record,
  baseline,
  previousScore,
  onRetry,
  saved,
}: {
  record: SessionRecord;
  baseline?: boolean;
  /** The score of the session before this one, if there is one. */
  previousScore?: number | null;
  /** Start a new call with the same question. Omit to hide the button (for example while a call is live). */
  onRetry?: () => void;
  /** Footer line. Omit to show none. */
  saved?: string;
}) {
  const a = record.answers[0];
  if (!a) {
    return (
      <div className="res">
        <h3>Session</h3>
        <p className="summary">{record.session.summary}</p>
      </div>
    );
  }
  const score = scoreOf(a);
  const pass = passes(score);
  const gaps = ORDER.filter((id) => a.criteria[id].level !== "strong");
  const lines = transcriptLines(a.redacted_transcript);
  const { found, unplaced } = locateGaps(lines, a, gaps);
  const delta = previousScore == null ? null : score - previousScore;

  return (
    <div className="res">
      <div className="hero">
        <Dial score={score} />
        <div className="hero-text">
          <Verdict pass={pass} />
          <h3>
            <span className="sr-only">Score {score} out of 100, {pass ? "pass" : "fail"}. </span>
            {pass ? (gaps.length ? `Passed, with ${gaps.length === 1 ? "one thing" : `${gaps.length} things`} to tighten` : "Passed on every part") : `${PASS_AT - score} points from a pass`}
          </h3>
          <p className="lede">
            {a.story_label ? `“${a.story_label}.” ` : ""}
            {minSec(a.computed.duration_sec)}, {a.computed.word_count} words, {a.computed.filler_count} filler {a.computed.filler_count === 1 ? "word" : "words"}.
            {baseline && <> <span className="delta">Baseline session.</span></>}
            {!baseline && delta !== null && (
              <> <span className={`delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`}>{delta > 0 ? `Up ${delta}` : delta < 0 ? `Down ${-delta}` : "Same as"} {delta === 0 ? "last time." : "from last time."}</span></>
            )}
          </p>
        </div>
      </div>
      <p className="summary">{record.session.summary}</p>
      <LevelBar a={a} />
      <p className="pass-note">Pass at {PASS_AT}. Strong counts 1, partial half, missing 0, across all 8 parts.</p>

      {gaps.length > 0 && (
        <div className="sect">
          <span className="kicker">Your answer, marked up</span>
          {found.length > 0 ? (
            <div className="annot">
              <Story a={a} found={found} />
              <ol className="notes" aria-label="Notes on the highlights">
                {found.map((h) => <Note key={h.id} a={a} id={h.id} n={h.n} />)}
              </ol>
            </div>
          ) : (
            <Story a={a} found={[]} />
          )}
          {unplaced.length > 0 && (
            <div className="also">
              <span className="kicker">Also worth fixing</span>
              <ul className="notes">
                {unplaced.map((id) => <Note key={id} a={a} id={id} />)}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="sect">
        <span className="kicker">Suggested headline</span>
        <p className="headline-q"><q>{a.suggested_headline}</q></p>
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
        <details className="excerpt graded">
          <summary>All 8 parts, graded</summary>
          <ul className="crit">
            {ORDER.map((id) => {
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
        </details>
      </div>
      {gaps.length === 0 && (
        <div className="sect">
          <details className="excerpt">
            <summary>Masked transcript</summary>
            <p>{a.redacted_transcript}</p>
          </details>
        </div>
      )}
      {onRetry && (
        <div className="retry-row">
          <button className="voice" type="button" onClick={onRetry}>
            <MiniOrb />
            Try this question again
          </button>
          <span>Same question, new call. Use the notes above.</span>
        </div>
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
