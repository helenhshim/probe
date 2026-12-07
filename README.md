# Probe

Probe is a voice mock interviewer. Practice a behavioral PM interview out loud: an AI interviewer asks one question, listens, asks up to two follow-ups aimed at what is actually missing from your answer, then grades the answer after the call.

- **Interview:** an ElevenLabs voice agent running Claude Sonnet 5.5. It asks one question from a small guide, then up to 2 adaptive follow-ups.
- **Grading:** after the call, Claude Sonnet 5.5 grades the answer with structured output on 8 PM criteria (headline, clarity, structure, length, approach, result, own decision, tradeoff). Each is strong, partial or missing, with a quote as evidence.
- **Memory:** sessions are saved locally (redacted) so the next interview can open with the gaps you keep repeating.
- **Eval:** the claim that adaptive follow-ups beat stock ones is measured, and so is how far the grader can be trusted. See [Eval](#eval). The numbers are small and the caveats sit next to them.

Stack: TypeScript, Next.js, the Anthropic SDK, zod, Vitest.

**Video (60 s):** _link coming soon_

## How it works

1. The browser asks the server to start a session. The server picks a question, fetches a signed ElevenLabs URL and returns it. API keys never reach the browser.
2. You talk to the voice agent in the browser. It asks the question and up to 2 follow-ups.
3. When the call ends, the server fetches the transcript from ElevenLabs itself (it never accepts transcript text from the client), redacts it, grades it, saves the redacted record and deletes the call at ElevenLabs.

The interview guide (questions, interviewer rules, grading rubric and the stock probes the eval compares against) is one file, [guides/behavioral.yaml](guides/behavioral.yaml). The full design is in [docs/design.md](docs/design.md).

## Run it locally

You need a current Node (developed on Node 24), an [Anthropic API key](https://console.anthropic.com/) and an [ElevenLabs](https://elevenlabs.io/) account with the Agents platform and API access. A browser with a microphone is required for a live session.

```bash
git clone <this repo's URL> probe
cd probe
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | What it is |
|---|---|
| `APP_MODE` | `local` (the default in `.env.example`). Local mode saves history. |
| `ANTHROPIC_API_KEY` | Used by the server for grading and by the eval. |
| `ELEVENLABS_API_KEY` | Used by the server only. |
| `ELEVENLABS_LOCAL_AGENT_ID` | Filled in by the setup script below. |
| `SENSITIVE_TERMS` | Optional. Comma-separated private words (for example internal project names) to mask before grading. |
| `HISTORY_PATH` | Optional. Defaults to `~/.voice-mock-interviewer/history.json`. |

Create the ElevenLabs agent. This script creates it through the API with the settings in code, and writes the new agent ID into `.env.local` (it never prints keys or the ID):

```bash
node --env-file=.env.local scripts/spike/create-agent.mjs
```

Run it again later to update the same agent. The settings it applies (Claude Sonnet 5.5, patient turn-taking, audio saving off, zero retention days, auth required) are listed in [docs/agent-settings.md](docs/agent-settings.md). The agent's prompt lives in the setup script and a test pins it to the guide. To see exactly what the interviewer and the grader are told:

```bash
npm run print-prompts
```

Start the app. It listens on `127.0.0.1` only:

```bash
npm run dev
```

Open http://127.0.0.1:3000, allow the microphone and start a session. Talk through your answer, take the follow-up, and the page shows your graded result when the call ends. Your history is then used to open the next session with the gaps you keep repeating. Other commands: `npm test`, `npm run typecheck`, `npm run privacy-check`.

**No voice setup needed to look around.** `npm test` runs offline. `npm run print-prompts` shows the interviewer and grader prompts. `npm run eval -- report` rebuilds the eval results from the saved runs for free. Only the live interview needs ElevenLabs, and only a re-run of the eval needs just an Anthropic key.

**If something is off:** the mic prompt needs a browser that allows microphone access on `127.0.0.1`. If a session ends with an error, a failed grading call cannot be retried (the call is deleted at ElevenLabs), so start a new session.

## Privacy design

The honest scope first: **the voice and model vendors see your raw audio and transcript while the call runs.** What this project controls is what it keeps and what it commits.

- **Redaction before grading.** Emails, phone numbers and your private `SENSITIVE_TERMS` are masked before Claude sees the transcript from our side. Number values are replaced with typed placeholders, so a record says that a metric was mentioned, not what it was. Person names that Claude spots are masked before anything is saved. Redaction is regex plus a model pass, tested on made-up data. It is not a guarantee that nothing identifying survives.
- **Only redacted data is stored.** History is one JSON file on your machine, outside the repo, pruned after 90 days, with delete and clear-all. No audio is stored. Only redacted records feed the "gaps you keep repeating" context in later sessions.
- **Vendor settings.** The agent is configured with audio saving off and zero retention days, and the server deletes each call at ElevenLabs after it has fetched the transcript.
- **No keys in the browser, localhost only.** The dev server binds to `127.0.0.1`. The finish route takes a conversation ID, not transcript text.
- **The repo itself holds no personal data.** Only made-up sample answers are committed. A pre-commit hook runs gitleaks and a grep against a private denylist that is never tracked, and `scripts/privacy-check.sh --all` runs the same check over every tracked file. `.env*`, history files and exports are git-ignored.

## Eval

Two questions, both measured offline with made-up answers. Everything here is regenerated by `npm run eval -- report` into [eval/results.md](eval/results.md), which has per-answer detail. [eval/notes.md](eval/notes.md) has the full discussion.

### 1. Do adaptive follow-ups beat stock ones?

Method: 12 made-up answers, each written with one known gap. The guide's interviewer prompt runs on Claude Sonnet 5.5 in text and returns one follow-up and the gap it targets. A fixed stock probe ("What was the impact?", "What would you do differently?") is picked by seeded rotation. A blind, shuffled Claude Opus 5.5 judge sees the answer and both follow-ups, unlabeled, and says whether each targets a real gap in that answer or is generic. The win rule was written down before the run: adaptive must target a real gap more often than fixed, and a tie is not a win.

| Measure | Adaptive | Fixed |
|---|---|---|
| Judge: targets a real gap (12 answers) | **11/12** | 0/12 |
| Known-gap hit (the gap each answer was written to be missing) | 9/12 | 0/12 |
| Hand labels: targets a real gap (10 answers hand-labeled) | **10/10** | 0/10 |

The judge agrees with my hand labels on 19 of 20 follow-ups. Adaptive won under the declared rule, so the prompt was not changed and there was no second run.

**Read it with these caveats:**

- **Fixed is near zero partly by definition.** "Generic" includes "would fit almost any answer", so a stock question rarely counts as targeting a gap. In one case it did (a stock "How did you measure success?" on an answer missing a result), so a looser reading puts fixed at 1/12. The judge and the hand labels also note that a stock probe can still be a fair question a real interviewer would ask. "Generic" means it does not aim at this answer's hole, not that it is a bad question.
- **Known-gap hit is 9/12, not 11/12.** Two misses are answers I wrote to be missing a tradeoff but where the result was not clearly tied to the action, so the interviewer reasonably asked about the result first (the test answers had two gaps). One is a real miss: on a jargon-heavy technical answer, the interviewer dug into an approach that was already strong instead of the unexplained jargon.
- **Text, not voice, and the same model family.** The eval runs the prompt in text. The live agent's model settings sit inside ElevenLabs and are not visible, so I cannot show the text run matches the live interviewer. The judge is Claude and so is the interviewer.
- **Small and easy.** 12 answers, each with one clear gap. Real answers have several.
- **Only the first follow-up is tested.** The rule against asking about the same gap twice is in the prompt and is not measured.
- **My follow-up hand labels were not fully blind.** Before labeling I had seen run 1's judge totals and a short discussion of three answers.

### 2. Can the grader be trusted?

Method: the same call the app makes after a session grades 10 made-up answers (some strong, some weak), and I hand-labeled every criterion (7 criteria, since length is computed in code) before looking at the model's grades. The labels were not changed afterwards.

**Exact agreement: 45/70 (64%).** 23 more cells are off by one level, and 2 are strong versus missing.

| Criterion | Agree | Rate |
|---|---|---|
| Result | 8/10 | 80% |
| Clarity | 7/10 | 70% |
| Own decision | 7/10 | 70% |
| Headline | 6/10 | 60% |
| Structure | 6/10 | 60% |
| Tradeoff | 6/10 | 60% |
| Approach | 5/10 | 50% |

**The grader is about one level lenient on weak answers.** Of 25 disagreements, the model grades higher than I did on 21 and lower on 4. I used "missing" 18 times; the grader used it 5 times. Most of the gap sits in the four weaker answers (a rambling one differs on all 7 criteria). The grader separates strong from weak answers, but it softens the bottom end. A likely cause is that the rubric gives concrete anchors for strong and partial but not for missing, so the grader falls back to partial. A fix is known and not yet tried (see limitations).

**Caveats:** one labeler, 10 answers, so n=10 per criterion and one flipped cell moves a rate by 10 points. A few of my labels are stricter than the rubric wording, and they stayed as labeled. These are made-up answers, not real sessions.

### Cost and how to re-run

A full run (follow-ups and grading) cost about **$0.34** in Anthropic API usage: $0.19 for the follow-up run (24 calls) and $0.15 for grading. Add `--dry-run` to any call to get a free token count and a cost estimate first.

```bash
npm run eval -- followups --run 2 --dry-run   # estimate only
npm run eval -- followups --run 2             # new follow-up run (use a new run number)
rm eval/runs/grading.json && npm run eval -- grading
npm run eval -- report                        # free; rebuilds eval/results.md
```

The 12 answers are committed before any run, so they cannot be tuned to the results. Run files record the guide version, model IDs returned, seed, and hashes of the prompts. Run 1 and the grading run record commit `fb463ad`, the branch before it was rebased. The same eval code and data are `6e64dba` on main.

## Known limitations

- **Vendors see raw data.** See the privacy design. Redaction applies to what this project stores and sends onward, not to what the voice vendor processes live.
- **History lives on one laptop.** No sync or backup beyond copying the file.
- **Grading is strongest at telling good answers from weak ones.** On the weakest answers it tends to say "partial" where a human would say "missing". Sharpening what "missing" looks like for each criterion is the next step, and the same hand labels will show whether it helped.
- **Eval scope.** Text not voice, one model family, 12 follow-up answers and 10 grading answers, first follow-up only, one labeler.
- **Redaction is best effort.** Tested on made-up data. A name the model misses, or an unusual identifier, can survive into the local history.

## Repo map

| Path | What is there |
|---|---|
| `guides/behavioral.yaml` | Questions, interviewer rules, rubric and stock probes |
| `core/` | Guide loader, redaction, metrics, scoring, past gaps, record schema |
| `server/`, `app/api/` | ElevenLabs client, session start and finish, routes |
| `store/` | Local history file with 90-day pruning |
| `eval/`, `scripts/eval.ts` | Answers, labels, runs, results and the eval script |
| `docs/` | Design doc, agent settings, spike notes |
| `tests/` | Vitest tests for redaction, scoring, store, session flow and eval math |

MIT licensed.
