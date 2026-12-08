// The score, the pass mark and where each gap sits in the candidate's own words. Pure, so the
// result view and the tests share it. Computed from the stored levels, so old records score too.
import { GAP_IDS, type AnswerRecord, type GapId, type Level } from "./schema";

/** Pass at this score or above, out of 100. */
export const PASS_AT = 70;
const WEIGHT: Record<Level, number> = { strong: 1, partial: 0.5, missing: 0 };

/** The average over all 8 criteria (strong 1, partial 0.5, missing 0), as a whole number from 0 to 100. */
export function scoreOf(a: Pick<AnswerRecord, "criteria">): number {
  const sum = GAP_IDS.reduce((s, id) => s + WEIGHT[a.criteria[id].level], 0);
  return Math.round((sum / GAP_IDS.length) * 100);
}

export const passes = (score: number) => score >= PASS_AT;

export type Line = { who: "interviewer" | "candidate"; text: string };

/** Split a stored transcript ("Interviewer: ...", "Candidate [typed]: ...") into lines. */
export function transcriptLines(transcript: string): Line[] {
  return transcript
    .split("\n")
    .map((raw) => {
      const m = /^(Interviewer|Candidate)(?: \[typed\])?: ?(.*)$/.exec(raw);
      if (!m) return null;
      return { who: m[1] === "Interviewer" ? "interviewer" : "candidate", text: m[2] } as Line;
    })
    .filter((l): l is Line => l !== null && l.text.trim() !== "");
}

/** Lowercase, straight quotes, single spaces; with a map from each normalized index back to the original. */
function normalize(s: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let space = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (/\s/.test(ch)) {
      if (space || text === "") continue;
      space = true;
      ch = " ";
    } else {
      space = false;
      ch = ch.replace(/[‘’]/, "'").replace(/[“”]/, '"').toLowerCase();
    }
    text += ch;
    map.push(i);
  }
  return { text, map };
}

/** The quote as it is likely to appear: no wrapping quotes, no trailing punctuation or ellipsis. */
function needle(evidence: string): string {
  return normalize(evidence.trim().replace(/^["“'‘]+|["”'’]+$/g, "").replace(/(\.\.\.|…|[.,;:!?])+$/, "")).text.trim();
}

export type Highlight = { id: GapId; line: number; start: number; end: number; n: number };

/**
 * Find each gap's evidence in the candidate's lines, word for word after normalizing case,
 * quotes and spaces. Returns highlights in story order, numbered from 1, without overlaps,
 * and the gaps whose quote could not be placed (shown as cards instead).
 */
export function locateGaps(lines: Line[], a: Pick<AnswerRecord, "criteria">, gaps: GapId[]): { found: Highlight[]; unplaced: GapId[] } {
  const norm = lines.map((l) => (l.who === "candidate" ? normalize(l.text) : null));
  const found: Omit<Highlight, "n">[] = [];
  const unplaced: GapId[] = [];
  for (const id of gaps) {
    const q = needle(a.criteria[id].evidence);
    if (q.length < 4) {
      unplaced.push(id); // no usable quote (missing parts often have none): shown as a card
      continue;
    }
    let placed = false;
    for (let line = 0; line < lines.length && !placed; line++) {
      const n = norm[line];
      if (!n) continue;
      let from = 0;
      for (let at = n.text.indexOf(q, from); at >= 0 && !placed; at = n.text.indexOf(q, from)) {
        const start = n.map[at];
        const end = n.map[at + q.length - 1] + 1;
        if (!found.some((f) => f.line === line && start < f.end && end > f.start)) {
          found.push({ id, line, start, end });
          placed = true;
        }
        from = at + 1;
      }
    }
    if (!placed) unplaced.push(id);
  }
  found.sort((x, y) => x.line - y.line || x.start - y.start);
  return { found: found.map((f, i) => ({ ...f, n: i + 1 })), unplaced };
}
