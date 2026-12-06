// Offline eval (TDD section 11, T4). Every command except `report` and `templates` calls the API
// and costs money; add --dry-run to count input tokens (free) and print a cost estimate instead.
//
//   npm run eval -- followups --run 1 [--dry-run]   adaptive vs fixed follow-ups, blind judge
//   npm run eval -- grading [--dry-run]             scoreTranscript on eval/grading_answers.json
//   npm run eval -- templates                       write the owner's grading label template (no API)
//   npm run eval -- report                          rebuild results from saved runs + labels (no API)
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadGuide, renderFirstMessage, renderInterviewerPrompt, type Guide, type Question } from "../core/guide";
import type { Turn } from "../core/metrics";
import { SCORING_MODEL, scoreTranscript, scoringSystemPrompt, scoringUserMessage, transcriptForScoring, type ScoreClient } from "../core/score";
import { MODEL_GRADED_IDS } from "../core/schema";
import {
  ADAPTIVE,
  AdaptiveOutput,
  EVAL_WRAPPER,
  EvalAnswersFile,
  GRADING_LABEL_HEADER,
  GradingAnswersFile,
  HAND_LABEL_HEADER,
  JUDGE,
  JudgeOutput,
  SEED,
  WIN_RULE,
  costUsd,
  fixedProbeFor,
  followUpLabelReport,
  gradingReport,
  judgeSystemPrompt,
  judgeUserMessage,
  LABEL_RULES,
  probedPartsText,
  parseCsv,
  pct,
  pickIndexes,
  sha256,
  slotOrders,
  summarizeRun,
  toCsv,
  toSlots,
  unshuffle,
  type Agreement,
  type FollowUpRow,
  type GradingRow,
  type HandLabelKey,
  type Order,
  type Usage,
} from "./evalLib";

const EVAL_DIR = join(process.cwd(), "eval");
const RUNS_DIR = join(EVAL_DIR, "runs");
const P = {
  answers: join(EVAL_DIR, "answers.json"),
  gradingAnswers: join(EVAL_DIR, "grading_answers.json"),
  handLabels: join(EVAL_DIR, "hand_labels.csv"),
  labelSheet: join(EVAL_DIR, "hand_labels_sheet.md"),
  gradingLabels: join(EVAL_DIR, "grading_labels.csv"),
  gradingSheet: join(EVAL_DIR, "grading_labels_sheet.md"),
  resultsCsv: join(EVAL_DIR, "results.csv"),
  gradingCsv: join(EVAL_DIR, "grading_results.csv"),
  resultsMd: join(EVAL_DIR, "results.md"),
  grading: join(RUNS_DIR, "grading.json"),
  run: (n: number) => join(RUNS_DIR, `run${n}.json`),
};

/** Output tokens we assume per call for the dry-run estimate (thinking included). */
const ASSUMED_OUTPUT = { adaptive: 1500, judge: 3000, grading: 5000 };
/** The judge and the owner label the same 10 answers' follow-ups (10 adaptive, 10 fixed). */
const HAND_LABEL_COUNT = 10;

type CallLog = { model: string; usage: Usage; fallback: boolean };
type RunMeta = {
  run: number;
  date: string;
  git_commit: string;
  seed: number;
  guide_version: number;
  sdk_version: string;
  adaptive: typeof ADAPTIVE;
  judge: typeof JUDGE;
  hashes: Record<string, string>;
  cost_usd: number;
  calls: CallLog[];
};
type RunFile = { meta: RunMeta; rows: FollowUpRow[]; hand_label_keys: HandLabelKey[] };
type GradingFile = { meta: Omit<RunMeta, "run" | "adaptive" | "judge"> & { scoring_model: string }; rows: GradingRow[] };

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}
function gitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}
function sdkVersion(): string {
  return readJson<{ version: string }>(join(process.cwd(), "node_modules/@anthropic-ai/sdk/package.json")).version;
}
function questionFor(guide: Guide, id: string): Question {
  const q = guide.questions.find((x) => x.id === id);
  if (!q) throw new Error(`unknown question_id ${id}`);
  return q;
}
function usageOf(r: { model: string; usage: { input_tokens: number; output_tokens: number; iterations?: unknown } }): CallLog {
  const iterations = (r.usage.iterations ?? []) as { type?: string }[];
  return {
    model: r.model,
    usage: { input_tokens: r.usage.input_tokens, output_tokens: r.usage.output_tokens },
    fallback: iterations.some((i) => i.type === "fallback_message"),
  };
}
const sumCost = (calls: CallLog[]) => calls.reduce((s, c) => s + costUsd(c.model, c.usage), 0);

// ---------- Requests ----------

function adaptiveRequest(guide: Guide, question: Question, answer: string) {
  return {
    model: ADAPTIVE.model,
    max_tokens: ADAPTIVE.max_tokens,
    thinking: { type: ADAPTIVE.thinking },
    system: renderInterviewerPrompt(guide, { question: question.text, past_gaps: "" }),
    messages: [
      { role: "user" as const, content: answer },
      { role: "system" as const, content: EVAL_WRAPPER },
    ],
  };
}

function judgeRequest(guide: Guide, question: Question, answer: string, slots: { A: string; B: string }) {
  return {
    model: JUDGE.model,
    max_tokens: JUDGE.max_tokens,
    thinking: { type: JUDGE.thinking },
    system: judgeSystemPrompt(guide),
    messages: [{ role: "user" as const, content: judgeUserMessage(question.text, answer, slots) }],
  };
}

/** The grading transcript: the opening question, then the main answer. No follow-ups. */
function gradingTurns(guide: Guide, question: Question, answer: string): Turn[] {
  return [
    { role: "interviewer", text: renderFirstMessage(guide, { question: question.text, past_gaps: "" }), timeSec: 0 },
    { role: "candidate", text: answer, timeSec: 5 },
  ];
}

function hashes(guide: Guide): Record<string, string> {
  return {
    interviewer_prompt_sha256: sha256(guide.interviewer_prompt),
    eval_wrapper_sha256: sha256(EVAL_WRAPPER),
    judge_prompt_sha256: sha256(judgeSystemPrompt(guide)),
    scoring_prompt_sha256: sha256(scoringSystemPrompt(guide)),
    answers_sha256: sha256(readFileSync(P.answers, "utf8")),
    grading_answers_sha256: sha256(readFileSync(P.gradingAnswers, "utf8")),
  };
}

// ---------- Dry run ----------

async function countInput(client: Anthropic, req: { model: string; system: string; messages: unknown[] }): Promise<number> {
  const r = await client.beta.messages.countTokens({
    model: req.model,
    system: req.system,
    messages: req.messages as never,
  });
  return r.input_tokens;
}

async function dryRun(client: Anthropic, part: "followups" | "grading", guide: Guide): Promise<void> {
  let total = 0;
  const lines: string[] = [];
  if (part === "followups") {
    const { answers } = EvalAnswersFile.parse(readJson(P.answers));
    let aIn = 0;
    let jIn = 0;
    for (const [i, a] of answers.entries()) {
      const q = questionFor(guide, a.question_id);
      aIn += await countInput(client, adaptiveRequest(guide, q, a.answer));
      // Judge input with a placeholder follow-up of typical length in each slot.
      const probe = fixedProbeFor(guide.fixed_probes, i);
      jIn += await countInput(client, judgeRequest(guide, q, a.answer, { A: probe, B: `${probe} ${probe} ${probe}` }));
    }
    const aCost = costUsd(ADAPTIVE.model, { input_tokens: aIn, output_tokens: ASSUMED_OUTPUT.adaptive * answers.length });
    const jCost = costUsd(JUDGE.model, { input_tokens: jIn, output_tokens: ASSUMED_OUTPUT.judge * answers.length });
    const aMax = costUsd(ADAPTIVE.model, { input_tokens: aIn, output_tokens: ADAPTIVE.max_tokens * answers.length });
    const jMax = costUsd(JUDGE.model, { input_tokens: jIn, output_tokens: JUDGE.max_tokens * answers.length });
    lines.push(
      `adaptive: ${answers.length} calls, ${aIn} input tokens, est. $${aCost.toFixed(2)} (ceiling at max_tokens $${aMax.toFixed(2)})`,
      `judge:    ${answers.length} calls, ${jIn} input tokens, est. $${jCost.toFixed(2)} (ceiling at max_tokens $${jMax.toFixed(2)})`,
    );
    total = aCost + jCost;
  } else {
    const { answers } = GradingAnswersFile.parse(readJson(P.gradingAnswers));
    let gIn = 0;
    for (const a of answers) {
      const q = questionFor(guide, a.question_id);
      const t = transcriptForScoring(gradingTurns(guide, q, a.answer), []);
      gIn += await countInput(client, {
        model: SCORING_MODEL,
        system: scoringSystemPrompt(guide),
        messages: [{ role: "user", content: scoringUserMessage(q, "", t) }],
      });
    }
    const gCost = costUsd(SCORING_MODEL, { input_tokens: gIn, output_tokens: ASSUMED_OUTPUT.grading * answers.length });
    const gMax = costUsd(SCORING_MODEL, { input_tokens: gIn, output_tokens: 16000 * answers.length });
    lines.push(`grading:  ${answers.length} calls, ${gIn} input tokens, est. $${gCost.toFixed(2)} (ceiling at max_tokens $${gMax.toFixed(2)})`);
    total = gCost;
  }
  console.log(lines.join("\n"));
  console.log(`estimate: $${total.toFixed(2)} (output assumed ${JSON.stringify(ASSUMED_OUTPUT)} tokens per call; the schema adds a little input)`);
}

// ---------- Follow-up run ----------

async function runFollowUps(client: Anthropic, guide: Guide, run: number): Promise<void> {
  if (existsSync(P.run(run))) throw new Error(`${P.run(run)} exists; runs are never overwritten`);
  const { answers } = EvalAnswersFile.parse(readJson(P.answers));
  const orders = slotOrders(answers.length, SEED + run);
  const calls: CallLog[] = [];
  const rows: FollowUpRow[] = [];

  for (const [i, a] of answers.entries()) {
    const q = questionFor(guide, a.question_id);
    const fixed = fixedProbeFor(guide.fixed_probes, i);
    const order: Order = orders[i];
    const row: FollowUpRow = {
      run,
      answer_id: a.id,
      question_id: a.question_id,
      known_gap: a.known_gap,
      adaptive_follow_up: null,
      adaptive_targeted_gap: null,
      fixed_follow_up: fixed,
      judge_order_A: order.A,
      judge_adaptive_label: "",
      judge_adaptive_gap: null,
      judge_adaptive_why: "",
      judge_fixed_label: "",
      judge_fixed_gap: null,
      judge_fixed_why: "",
      adaptive_model: "",
      judge_model: "",
      error: "",
    };
    try {
      // No fallbacks on eval calls: a refusal is recorded, never answered by another model.
      const ar = await client.beta.messages.parse({
        ...adaptiveRequest(guide, q, a.answer),
        output_config: { effort: ADAPTIVE.effort, format: betaZodOutputFormat(AdaptiveOutput) },
      });
      calls.push(usageOf(ar));
      row.adaptive_model = ar.model;
      if (ar.stop_reason !== "end_turn") throw new Error(`adaptive stop_reason ${ar.stop_reason}`);
      const out = AdaptiveOutput.parse(ar.parsed_output);
      row.adaptive_follow_up = out.follow_up;
      row.adaptive_targeted_gap = out.targeted_gap;

      // An ended call has no follow-up to judge; the judge sees an empty slot as "(no follow-up)".
      const slots = toSlots(order, { adaptive: out.follow_up ?? "(no follow-up: the interviewer ended the call)", fixed });
      const jr = await client.beta.messages.parse({
        ...judgeRequest(guide, q, a.answer, slots),
        output_config: { effort: JUDGE.effort, format: betaZodOutputFormat(JudgeOutput) },
      });
      calls.push(usageOf(jr));
      row.judge_model = jr.model;
      if (jr.stop_reason !== "end_turn") throw new Error(`judge stop_reason ${jr.stop_reason}`);
      const byArm = unshuffle(order, JudgeOutput.parse(jr.parsed_output));
      row.judge_adaptive_label = byArm.adaptive.label;
      row.judge_adaptive_gap = byArm.adaptive.gap;
      row.judge_adaptive_why = byArm.adaptive.why;
      row.judge_fixed_label = byArm.fixed.label;
      row.judge_fixed_gap = byArm.fixed.gap;
      row.judge_fixed_why = byArm.fixed.why;
    } catch (err) {
      row.error = err instanceof Error ? err.message : String(err);
    }
    rows.push(row);
    console.log(`${a.id}: ${row.error ? `ERROR ${row.error}` : "done"}`);
  }

  // The owner labels the same 10 answers' two follow-ups, in an order independent of the judge's.
  const picked = pickIndexes(answers.length, HAND_LABEL_COUNT, SEED + 100 + run);
  const handOrders = slotOrders(picked.length, SEED + 200 + run);
  const keys: HandLabelKey[] = picked.map((idx, k) => ({ answer_id: answers[idx].id, order: handOrders[k] }));

  const file: RunFile = {
    meta: {
      run,
      date: new Date().toISOString(),
      git_commit: gitCommit(),
      seed: SEED,
      guide_version: guide.version,
      sdk_version: sdkVersion(),
      adaptive: ADAPTIVE,
      judge: JUDGE,
      hashes: hashes(guide),
      cost_usd: sumCost(calls),
      calls,
    },
    rows,
    hand_label_keys: keys,
  };
  mkdirSync(RUNS_DIR, { recursive: true });
  writeFileSync(P.run(run), JSON.stringify(file, null, 2) + "\n");
  if (run === 1) writeHandLabelTemplate(guide, file);
  console.log(`run ${run} cost: $${file.meta.cost_usd.toFixed(2)}`);
}

function writeHandLabelTemplate(guide: Guide, file: RunFile): void {
  if (existsSync(P.handLabels)) {
    console.log(`${P.handLabels} exists; left as is`);
    return;
  }
  const { answers } = EvalAnswersFile.parse(readJson(P.answers));
  const csvRows: Record<string, unknown>[] = [];
  const sheet: string[] = [
    "# Follow-up labels (blind)",
    "",
    "For each answer, read the answer, then label follow-ups A and B in `eval/hand_labels.csv`.",
    "Do this before opening `results.md`, `results.csv` or `runs/`: they say which follow-up came from where.",
    "",
    "Fill `label` (`targets_gap` or `generic`) and `gap` (approach, result, own_decision, tradeoff, clarity, or blank for none) for each row. These are the exact rules the judge was given:",
    "",
    LABEL_RULES,
    "",
    "The parts a follow-up can probe:",
    "",
    probedPartsText(guide),
    "",
  ];
  for (const k of file.hand_label_keys) {
    const a = answers.find((x) => x.id === k.answer_id)!;
    const row = file.rows.find((r) => r.answer_id === k.answer_id)!;
    const slots = toSlots(k.order, {
      adaptive: row.adaptive_follow_up ?? "(no follow-up: the interviewer ended the call)",
      fixed: row.fixed_follow_up,
    });
    sheet.push(
      `## ${a.id}`,
      "",
      `**Question:** ${questionFor(guide, a.question_id).text}`,
      "",
      `> ${a.answer}`,
      "",
      `- **A:** ${slots.A}`,
      `- **B:** ${slots.B}`,
      "",
    );
    for (const slot of ["A", "B"] as const) {
      csvRows.push({ answer_id: a.id, slot, follow_up: slots[slot], label: "", gap: "", note: "" });
    }
  }
  writeFileSync(P.handLabels, toCsv(HAND_LABEL_HEADER, csvRows));
  writeFileSync(P.labelSheet, sheet.join("\n"));
  console.log(`wrote ${P.handLabels} and ${P.labelSheet}`);
}

// ---------- Grading run ----------

function writeGradingTemplate(guide: Guide): void {
  const { answers } = GradingAnswersFile.parse(readJson(P.gradingAnswers));
  if (!existsSync(P.gradingLabels)) {
    writeFileSync(
      P.gradingLabels,
      toCsv(GRADING_LABEL_HEADER, answers.map((a) => ({ answer_id: a.id }))),
    );
    console.log(`wrote ${P.gradingLabels}`);
  } else console.log(`${P.gradingLabels} exists; left as is`);

  const rubric = guide.required_parts
    .filter((p) => (MODEL_GRADED_IDS as string[]).includes(p.id))
    .map((p) => `- **${p.id}**: ${p.description}\n  - strong: ${p.strong}\n  - partial: ${p.partial}\n  - missing: neither of the above.`)
    .join("\n");
  const sheet = [
    "# Grading labels (blind)",
    "",
    "Grade each answer's 7 criteria in `eval/grading_labels.csv` as `strong`, `partial` or `missing` (s, p, m also work).",
    "Do this before opening `results.md`, `grading_results.csv` or `runs/grading.json`. Length is graded by code, so it is not here.",
    "Grade the answer as a whole main answer (there are no follow-ups). Headline, clarity and structure are about how it is told; the rest are about what it says.",
    "",
    "## Rubric (guide v" + guide.version + ")",
    "",
    rubric,
    "",
    ...answers.flatMap((a) => [`## ${a.id}`, "", `**Question:** ${questionFor(guide, a.question_id).text}`, "", `> ${a.answer}`, ""]),
  ];
  writeFileSync(P.gradingSheet, sheet.join("\n"));
  console.log(`wrote ${P.gradingSheet}`);
}

async function runGrading(client: Anthropic, guide: Guide): Promise<void> {
  if (existsSync(P.grading)) throw new Error(`${P.grading} exists; runs are never overwritten`);
  const { answers } = GradingAnswersFile.parse(readJson(P.gradingAnswers));
  const calls: CallLog[] = [];
  // Same call the finish route makes; this wrapper only records usage and whether a fallback ran.
  const recording: ScoreClient = {
    beta: {
      messages: {
        parse: (async (params: never, opts?: never) => {
          const r = await client.beta.messages.parse(params, opts);
          calls.push(usageOf(r));
          return r;
        }) as never,
      },
    },
  };
  const rows: GradingRow[] = [];
  for (const a of answers) {
    const q = questionFor(guide, a.question_id);
    const row: GradingRow = { answer_id: a.id, model: "", error: "", levels: {} };
    try {
      const r = await scoreTranscript({
        client: recording,
        guide,
        question: q,
        pastGapsText: "",
        redactedTranscript: transcriptForScoring(gradingTurns(guide, q, a.answer), []),
      });
      if (!r.ok) row.error = `${r.error}: ${r.detail}`;
      else {
        row.model = r.model;
        const c = r.output.answers[0]?.criteria;
        if (!c) row.error = "no answer graded";
        else for (const id of MODEL_GRADED_IDS) row.levels[id] = c[id].level;
      }
    } catch (err) {
      row.error = err instanceof Error ? err.message : String(err);
    }
    rows.push(row);
    console.log(`${a.id}: ${row.error ? `ERROR ${row.error}` : "done"}`);
  }
  const file: GradingFile = {
    meta: {
      date: new Date().toISOString(),
      git_commit: gitCommit(),
      seed: SEED,
      guide_version: guide.version,
      sdk_version: sdkVersion(),
      scoring_model: SCORING_MODEL,
      hashes: hashes(guide),
      cost_usd: sumCost(calls),
      calls,
    },
    rows,
  };
  mkdirSync(RUNS_DIR, { recursive: true });
  writeFileSync(P.grading, JSON.stringify(file, null, 2) + "\n");
  console.log(`grading cost: $${file.meta.cost_usd.toFixed(2)}`);
}

// ---------- Report ----------

function confusionTable(a: Agreement, values: readonly string[], refName: string, otherName: string): string[] {
  return [
    `| ${refName} \\ ${otherName} | ${values.join(" | ")} |`,
    `|---|${values.map(() => "---").join("|")}|`,
    ...values.map((r) => `| ${r} | ${values.map((o) => a.confusion[r]?.[o] ?? 0).join(" | ")} |`),
  ];
}

function report(): void {
  const runs: RunFile[] = existsSync(RUNS_DIR)
    ? readdirSync(RUNS_DIR)
        .filter((f) => /^run\d+\.json$/.test(f))
        .map((f) => readJson<RunFile>(join(RUNS_DIR, f)))
        .sort((a, b) => a.meta.run - b.meta.run)
    : [];
  const grading = existsSync(P.grading) ? readJson<GradingFile>(P.grading) : null;
  const md: string[] = [
    "# Eval results",
    "",
    "Generated by `npm run eval -- report` from `eval/runs/` and the hand labels. Do not edit by hand.",
    "",
    "## What this measures",
    "",
    "For each of 12 made-up answers (`eval/answers.json`, each written with one known gap), the interviewer prompt from the guide runs in text on Claude Sonnet 5.5 and returns one follow-up plus the gap it targets. A fixed probe from the guide's frozen `fixed_probes` is picked by seeded rotation. A blind Claude Opus 5.5 judge sees the answer and both follow-ups, shuffled and unlabeled, and labels each \"targets a real gap\" or \"generic\" and names the gap.",
    "",
    `**Win rule (declared before run 1):** ${WIN_RULE}`,
    "",
  ];

  const csvRows: FollowUpRow[] = [];
  for (const r of runs) {
    const s = summarizeRun(r.rows);
    csvRows.push(...r.rows);
    const m = r.meta;
    md.push(
      `## Run ${m.run}`,
      "",
      `| Measure | Adaptive | Fixed |`,
      `|---|---|---|`,
      `| Judge: targets a real gap | ${s.adaptive.targets}/${s.adaptive.n} (${pct(s.adaptive.rate)}) | ${s.fixed.targets}/${s.fixed.n} (${pct(s.fixed.rate)}) |`,
      `| Judge: targets the known gap | ${s.judgeKnownGap.adaptive.targets}/${s.judgeKnownGap.adaptive.n} (${pct(s.judgeKnownGap.adaptive.rate)}) | ${s.judgeKnownGap.fixed.targets}/${s.judgeKnownGap.fixed.n} (${pct(s.judgeKnownGap.fixed.rate)}) |`,
      `| Known-gap hit (interviewer's own targeted_gap, in code) | ${s.knownGapHit.targets}/${s.knownGapHit.n} (${pct(s.knownGapHit.rate)}) | n/a |`,
      "",
      `- **Adaptive wins: ${s.adaptiveWins ? "yes" : "no"}.**`,
      `- Judge's named gap matches the interviewer's targeted_gap: ${s.judgeAgreesWithTargetedGap.targets}/${s.judgeAgreesWithTargetedGap.n}.`,
      `- Interviewer ended the call instead of asking: ${s.endedCall}. Errors (refusal, bad output, API): ${s.errors}.`,
      "",
      "Per answer (known gap, then the gap each follow-up went after as named by the judge):",
      "",
      "| Answer | Known gap | Adaptive targeted_gap | Judge on adaptive | Judge on fixed |",
      "|---|---|---|---|---|",
      ...r.rows.map(
        (x) =>
          `| ${x.answer_id} | ${x.known_gap} | ${x.adaptive_targeted_gap ?? "none"} | ${x.error ? "error" : `${x.judge_adaptive_label} (${x.judge_adaptive_gap ?? "none"})`} | ${x.error ? "error" : `${x.judge_fixed_label} (${x.judge_fixed_gap ?? "none"})`} |`,
      ),
      "",
      "Settings:",
      "",
      `- Date ${m.date.slice(0, 10)}, commit ${m.git_commit}, guide v${m.guide_version}, seed ${m.seed}, @anthropic-ai/sdk ${m.sdk_version}.`,
      `- Interviewer: ${m.adaptive.model}, thinking ${m.adaptive.thinking}, effort ${m.adaptive.effort}, max_tokens ${m.adaptive.max_tokens}, no fallbacks. Models returned: ${[...new Set(r.rows.map((x) => x.adaptive_model).filter(Boolean))].join(", ")}.`,
      `- Judge: ${m.judge.model}, thinking ${m.judge.thinking}, effort ${m.judge.effort}, max_tokens ${m.judge.max_tokens}, no fallbacks. Models returned: ${[...new Set(r.rows.map((x) => x.judge_model).filter(Boolean))].join(", ")}.`,
      `- Interviewer prompt sha256 \`${m.hashes.interviewer_prompt_sha256.slice(0, 16)}\`, eval wrapper \`${m.hashes.eval_wrapper_sha256.slice(0, 16)}\`, judge prompt \`${m.hashes.judge_prompt_sha256.slice(0, 16)}\`, answers \`${m.hashes.answers_sha256.slice(0, 16)}\`.`,
      `- Cost: $${m.cost_usd.toFixed(2)} over ${m.calls.length} calls.`,
      "",
    );
  }
  if (!runs.length) md.push("No follow-up runs yet.", "");
  // Hand-written reading of the runs, kept in a separate file so the generated tables stay generated.
  const notes = join(EVAL_DIR, "notes.md");
  if (existsSync(notes)) md.push(readFileSync(notes, "utf8").trim(), "");

  // the owner's follow-up labels against the judge (run 1).
  md.push("## Judge agreement with hand labels (run 1)", "");
  const run1 = runs.find((r) => r.meta.run === 1);
  if (run1 && existsSync(P.handLabels)) {
    const rep = followUpLabelReport(parseCsv(readFileSync(P.handLabels, "utf8")), run1.hand_label_keys, run1.rows);
    if (!rep.filled) md.push(`Waiting for hand labels in \`eval/hand_labels.csv\` (0 of ${rep.expected}).`, "");
    else {
      md.push(
        `Labels filled: ${rep.filled} of ${rep.expected}. Judge agrees with the hand label on ${rep.judgeAgreement.agree}/${rep.judgeAgreement.n} (${pct(rep.judgeAgreement.rate)}).`,
        "",
        ...confusionTable(rep.judgeAgreement, ["targets_gap", "generic"], "hand label", "judge"),
        "",
        `By hand, targets a real gap: adaptive ${rep.hand.adaptive.targets}/${rep.hand.adaptive.n}, fixed ${rep.hand.fixed.targets}/${rep.hand.fixed.n}.`,
        "",
      );
    }
  } else md.push("Waiting for run 1.", "");

  // Grading agreement.
  md.push(
    "## Grading agreement",
    "",
    "`scoreTranscript` (the same call the finish route makes) grades 10 made-up answers (`eval/grading_answers.json`), main answer only. Hand labels are compared per criterion. Length is graded by code and left out.",
    "",
  );
  if (grading) {
    const gm = grading.meta;
    const fallbacks = gm.calls.filter((c) => c.fallback).length;
    md.push(
      `Run ${gm.date.slice(0, 10)}, commit ${gm.git_commit}, guide v${gm.guide_version}, ${gm.scoring_model} (models returned: ${[...new Set(grading.rows.map((r) => r.model).filter(Boolean))].join(", ")}), fallback used on ${fallbacks} call(s), errors ${grading.rows.filter((r) => r.error).length}, scoring prompt sha256 \`${gm.hashes.scoring_prompt_sha256.slice(0, 16)}\`, cost $${gm.cost_usd.toFixed(2)}.`,
      "",
    );
    const labels = existsSync(P.gradingLabels) ? parseCsv(readFileSync(P.gradingLabels, "utf8")) : [];
    const rep = gradingReport(labels, grading.rows);
    if (!rep.overall.n) md.push("Waiting for hand labels in `eval/grading_labels.csv`.", "");
    else {
      md.push(
        `Answers labeled: ${rep.answersLabeled}. Exact agreement overall ${rep.overall.agree}/${rep.overall.n} (${pct(rep.overall.rate)}); off by one level ${rep.offByOne}; strong vs missing ${rep.offByTwo}.`,
        "",
        "| Criterion | Agree | n | Rate |",
        "|---|---|---|---|",
        ...MODEL_GRADED_IDS.map((c) => {
          const a = rep.perCriterion[c];
          return `| ${c} | ${a.agree} | ${a.n} | ${pct(a.rate)} |`;
        }),
        "",
        ...confusionTable(rep.overall, ["strong", "partial", "missing"], "hand label", "model"),
        "",
      );
    }
  } else md.push("Grading not run yet.", "");

  md.push(
    "## Limitations",
    "",
    "- Runs in text, not live voice. The live agent's LLM settings sit inside ElevenLabs and aren't visible, so the text run can't be shown to match the live interviewer exactly.",
    "- Only the first follow-up is tested. Spike finding 9 (a second follow-up repeating the same gap) is handled by rule 2 of the prompt (\"Never ask about the same gap twice\"), kept as is, and not measured here.",
    "- The judge is the same model family as the interviewer. Adaptive follow-ups quote the answer and fixed probes don't, so the judge's blindness to the source is weak.",
    "- \"Generic\" includes \"would fit almost any answer\", so a stock fixed probe rarely counts as targeting a gap even when it happens to ask about the missing part. That favors adaptive.",
    "- The follow-up hand labels are not fully blind: before labeling, the labeler saw run 1's judge totals and a short discussion of a02, a04 and a12 (the caveats in \"Reading run 1\"). The grading labels were done without seeing any model grades.",
    "- 12 answers, each written with one clear gap, is a small and easy set. Real answers often have several gaps.",
    "- Grading agreement is against one person's labels on 10 answers (n=10 per criterion), so per-criterion rates move a lot with one disagreement.",
    "",
  );
  writeFileSync(P.resultsMd, md.join("\n"));

  const header = Object.keys(
    csvRows[0] ?? ({ run: 0, answer_id: "" } as Record<string, unknown>),
  );
  writeFileSync(P.resultsCsv, toCsv(header, csvRows as unknown as Record<string, unknown>[]));
  if (grading) {
    writeFileSync(
      P.gradingCsv,
      toCsv(
        ["answer_id", ...MODEL_GRADED_IDS, "model", "error"],
        grading.rows.map((r) => ({ answer_id: r.answer_id, ...r.levels, model: r.model, error: r.error })),
      ),
    );
  }
  console.log(`wrote ${P.resultsMd} and ${P.resultsCsv}${grading ? ` and ${P.gradingCsv}` : ""}`);
}

// ---------- CLI ----------

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const dry = args.includes("--dry-run");
  const runIdx = args.indexOf("--run");
  const run = runIdx >= 0 ? Number(args[runIdx + 1]) : NaN;
  const guide = loadGuide();

  if (cmd === "report") return report();
  if (cmd === "templates") {
    writeGradingTemplate(guide);
    if (existsSync(P.run(1))) writeHandLabelTemplate(guide, readJson<RunFile>(P.run(1)));
    return;
  }
  const client = new Anthropic();
  if (cmd === "followups") {
    if (dry) return dryRun(client, "followups", guide);
    if (!Number.isInteger(run) || run < 1) throw new Error("pass --run N (1, then 2 after a prompt change)");
    await runFollowUps(client, guide, run);
    return report();
  }
  if (cmd === "grading") {
    if (dry) return dryRun(client, "grading", guide);
    await runGrading(client, guide);
    return report();
  }
  throw new Error("usage: npm run eval -- followups --run N | grading | templates | report  [--dry-run]");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
