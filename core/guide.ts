// Load and validate the interview guide, pick a question, render prompts (TDD section 4).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { GAP_IDS, GapId, PROBED_GAP_IDS, ProbedGapId, type SessionRecord } from "./schema";

// Resolved from the repo root (where next and vitest run), so it survives bundling.
export const DEFAULT_GUIDE_PATH = join(process.cwd(), "guides", "behavioral.yaml");

const Part = z.object({
  id: GapId,
  label: z.string().min(1),
  description: z.string().min(1),
  when: z.enum(["live", "after"]),
  strong: z.string().min(1),
  partial: z.string().min(1),
});

export const Guide = z
  .object({
    version: z.number().int(),
    demo_question_id: z.string(),
    questions: z
      .array(z.object({ id: z.string().min(1), text: z.string().min(1), tests: z.string().min(1) }))
      .min(1),
    required_parts: z.array(Part),
    probe_order: z.array(ProbedGapId),
    length_target: z.object({ words: z.number().positive(), seconds: z.number().positive() }),
    fixed_probes: z.array(z.string().min(1)).min(1),
    first_message: z.string().min(1),
    interviewer_prompt: z.string().min(1),
  })
  .superRefine((g, ctx) => {
    const ids = g.questions.map((q) => q.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "duplicate question id" });
    if (!ids.includes(g.demo_question_id)) {
      ctx.addIssue({ code: "custom", message: `demo_question_id ${g.demo_question_id} is not a question` });
    }
    const parts = g.required_parts.map((p) => p.id);
    if (parts.length !== GAP_IDS.length || GAP_IDS.some((id) => !parts.includes(id))) {
      ctx.addIssue({ code: "custom", message: "required_parts must list every gap id exactly once" });
    }
    const live = g.required_parts.filter((p) => p.when === "live").map((p) => p.id).sort();
    if (JSON.stringify(live) !== JSON.stringify([...PROBED_GAP_IDS].sort())) {
      ctx.addIssue({ code: "custom", message: "parts with when: live must be exactly the probed gaps" });
    }
    if (JSON.stringify([...g.probe_order].sort()) !== JSON.stringify([...PROBED_GAP_IDS].sort())) {
      ctx.addIssue({ code: "custom", message: "probe_order must list each probed gap once" });
    }
    for (const v of ["{{question}}", "{{past_gaps}}"]) {
      if (!g.interviewer_prompt.includes(v)) ctx.addIssue({ code: "custom", message: `prompt is missing ${v}` });
    }
  });
export type Guide = z.infer<typeof Guide>;
export type Question = Guide["questions"][number];

export function parseGuide(yamlText: string): Guide {
  return Guide.parse(parseYaml(yamlText));
}

export function loadGuide(path: string = DEFAULT_GUIDE_PATH): Guide {
  // The path is fixed; next.config.ts adds guides/ to the deploy, so skip the whole-project trace.
  return parseGuide(readFileSync(/*turbopackIgnore: true*/ path, "utf8"));
}

/** Plain-language label for a gap, for past-gaps text and feedback. */
export function gapLabel(guide: Guide, id: GapId): string {
  return guide.required_parts.find((p) => p.id === id)?.label ?? id;
}

/** The guide question with this exact ID, or undefined. Takes unknown so callers can pass raw input. */
export function findQuestion(guide: Guide, id: unknown): Question | undefined {
  return typeof id === "string" ? guide.questions.find((q) => q.id === id) : undefined;
}

/** The demo agent's fallback question, asked when its `question_id` variable is missing or unknown. */
export function demoFallbackQuestion(guide: Guide): Question {
  return findQuestion(guide, guide.demo_question_id)!;
}

/**
 * Demo: a random guide question, never the visitor's last one. `lastId` comes from the browser,
 * so it only narrows the pick when it is a real guide ID. `random` returns a number in [0, 1).
 */
export function pickDemoQuestion(guide: Guide, lastId: unknown, random: () => number = Math.random): Question {
  const pool = guide.questions.filter((q) => q.id !== lastId);
  const from = pool.length ? pool : guide.questions;
  const i = Math.min(from.length - 1, Math.max(0, Math.floor(random() * from.length)));
  return from[i];
}

/**
 * Demo mode asks the fallback question (use pickDemoQuestion for a random one). Local mode asks
 * a question never answered before (in guide order), else the one answered least recently.
 */
export function pickQuestion(guide: Guide, mode: "local" | "demo", history: SessionRecord[] = []): Question {
  if (mode === "demo") return demoFallbackQuestion(guide);
  const lastAsked = new Map<string, number>();
  for (const r of history) {
    const t = Date.parse(r.session.created_at);
    if (t > (lastAsked.get(r.session.question_id) ?? -Infinity)) lastAsked.set(r.session.question_id, t);
  }
  const fresh = guide.questions.find((q) => !lastAsked.has(q.id));
  if (fresh) return fresh;
  return [...guide.questions].sort((a, b) => lastAsked.get(a.id)! - lastAsked.get(b.id)!)[0];
}

export type PromptVars = { question: string; past_gaps: string };

function fill(template: string, vars?: PromptVars): string {
  if (!vars) return template;
  // A function replacement, so "$" in the values is taken literally.
  return template.replace(/\{\{(question|past_gaps)\}\}/g, (_, k: keyof PromptVars) => vars[k]);
}

/**
 * The interviewer's system prompt. With no vars it keeps {{question}} and {{past_gaps}} for
 * ElevenLabs to fill in (agent render). With vars it fills them in (eval render, T4).
 */
export function renderInterviewerPrompt(guide: Guide, vars?: PromptVars): string {
  return fill(guide.interviewer_prompt, vars);
}

export function renderFirstMessage(guide: Guide, vars?: PromptVars): string {
  return fill(guide.first_message, vars);
}

/** The rubric as plain text, for the scoring call, with what strong and partial look like. */
export function renderRubric(guide: Guide): string {
  return guide.required_parts
    .map((p) =>
      [
        `- ${p.id} (${p.when === "live" ? "probed live" : "scored after the call"}): ${p.description}`,
        `  strong: ${p.strong}`,
        `  partial: ${p.partial}`,
        `  missing: neither of the above.`,
      ].join("\n"),
    )
    .join("\n");
}
