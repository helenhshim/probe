// One real scoring call on a made-up transcript, to prove the API accepts our schema with
// fallbacks: "default" (T3). Costs one Sonnet call. Prints levels only, never keys or the transcript.
// Usage: npx tsx --env-file=.env.local scripts/probe-score.mts
import Anthropic from "@anthropic-ai/sdk";
import { loadGuide } from "../core/guide";
import type { Turn } from "../core/metrics";
import { scoreTranscript, transcriptForScoring } from "../core/score";

const guide = loadGuide();
const question = guide.questions[0];
const turns: Turn[] = [
  { role: "interviewer", text: `Thanks for joining. Here is your question: ${question.text}`, timeSec: 0 },
  {
    role: "candidate",
    text: "Last year our design lead, Sam, wanted to launch the new onboarding flow to everyone at once. I thought we should test it first, and I made the call to run a two-week test on ten percent of new users. The team was not happy about the delay. We found that the first version lost people at the signup step, fixed it, and then launched. Completion went up by 18 percent compared with the old flow.",
    timeSec: 6,
  },
  { role: "interviewer", text: "What did you consider before choosing a two-week test over a full launch?", timeSec: 52 },
  {
    role: "candidate",
    text: "Um, mostly the risk. A full launch would have been faster, but if the flow was broken we would have hurt every new user. I weighed that against the delay and decided the delay was cheaper.",
    timeSec: 60,
  },
  { role: "interviewer", text: "Thanks, that's all I have.", timeSec: 80 },
];

const result = await scoreTranscript({
  client: new Anthropic(),
  guide,
  question,
  pastGapsText: "First session: this is your baseline.",
  redactedTranscript: transcriptForScoring(turns, []),
});
if (!result.ok) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(1);
}
const a = result.output.answers[0];
console.log(
  JSON.stringify(
    {
      ok: true,
      model: result.model,
      answers: result.output.answers.length,
      levels: Object.fromEntries(Object.entries(a.criteria).map(([k, v]) => [k, v.level])),
      follow_ups: a.follow_ups.length,
      top_fixes: a.top_fixes.length,
      person_names: result.output.person_names,
    },
    null,
    2,
  ),
);
