# Probe

Probe is a voice mock interviewer. Practice a behavioral PM interview out loud: an AI interviewer asks one question, listens, asks up to two follow-ups aimed at what is actually missing from your answer, then grades the answer after the call.

- **Interview:** an ElevenLabs voice agent running Claude Sonnet 5.5. It asks one question from a small guide, then up to 2 adaptive follow-ups.
- **Grading:** after the call, Claude Sonnet 5.5 grades the answer with structured output on 8 PM criteria (headline, clarity, structure, length, approach, result, own decision, tradeoff). Each is strong, partial or missing, with a quote as evidence.
- **Memory:** in the local app, sessions are saved (redacted) so the next interview can open with the gaps you keep repeating.
- **Eval:** the claim that adaptive follow-ups beat stock ones is measured, and so is how far the grader can be trusted. See [Eval](#eval). The numbers are small and the caveats sit next to them.

Stack: TypeScript, Next.js, the Anthropic SDK, zod, Vitest.

## Try it

**Live demo: https://probe-demo.vercel.app** (no sign-up; it needs a microphone, or you can type your replies).

- One behavioral question, up to 2 follow-ups, a 4-minute limit. You see the graded result on screen.
- **The demo saves nothing.** No account, no history, no past-session context. Details in the [privacy note](#privacy-note), which also shows once as a consent screen before the first call.
- **It has a daily cap of 15 interviews** (it counts starts, resets at midnight UTC) because every call costs real money. When the cap is hit the page says so and you can try again after the count resets. You can still run it yourself with your own keys, below.
- Please make up your story and don't name other people. For adults, 18 or older.

## How it works

1. The browser asks the server to start a session. The server picks a question, fetches a signed ElevenLabs URL and returns it. API keys never reach the browser.
2. You talk to the voice agent in the browser. It asks the question and up to 2 follow-ups.
3. When the call ends, the server fetches the transcript from ElevenLabs itself (it never accepts transcript text from the client), redacts it, grades it, deletes the call at ElevenLabs and, in local mode only, saves the redacted record.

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

### Run your own hosted demo

The hosted demo is the same app with `APP_MODE=demo` (anything other than `local` counts as demo). It saves nothing, hides the history routes, asks a random guide question per interview (never the same one twice in a row) and enforces the daily cap. It needs a second ElevenLabs agent (240 s limit, one prompt variable: `question_id`) and a Redis store for the cap, any Redis with an Upstash-style REST API.

**How the question is chosen.** The demo agent's prompt holds all 7 guide questions, keyed by ID. On each start the server picks one at random, skipping the ID the browser says it asked last, and the page passes only that ID to the agent as `question_id`. Free text never goes to the agent from our page. The agent opens with a fixed greeting and asks the question once you reply, so it never reads a variable aloud. A missing or unknown ID makes the agent ask the fallback question (`demo_question_id` in the guide). After the call, the finish route reads `question_id` back from the call's start data and grades that question: missing means the fallback, unknown means a 422 and no grading.

```bash
npm run demo-agent                  # dry run: prints the settings, sends nothing
npm run demo-agent -- --apply       # creates or updates the demo agent; copies the local agent's voice
npm run build && npm run bundle-check   # checks that no key reached the browser bundle
```

| Variable | What it is |
|---|---|
| `APP_MODE` | `demo` |
| `ELEVENLABS_DEMO_AGENT_ID` | Filled in by `npm run demo-agent -- --apply`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | The cap counter. `KV_REST_API_URL` and `KV_REST_API_TOKEN` (the Vercel Marketplace names) also work. If Redis is missing or down, the demo refuses to start calls instead of running uncapped. |
| `DEMO_RANDOM_QUESTIONS` | `1` turns on the random question per interview. Anything else asks the fallback question every time. Set it only once the demo agent reads `question_id` (rollout below). |
| `DEMO_DAILY_CAP` | Starts allowed per UTC day. Default 15. The demo agent's own daily call limit is set to the same number. |
| `DEMO_PER_VISITOR_CAP` | Starts one visitor may use per UTC day. Default 3. Counted per salted hash of the IP address, so the daily cap can't be used up by one person. |
| `DEMO_IP_SALT` | Secret salt for that hash. Set it to a long random string so the hashes can't be reversed. |
| `ELEVENLABS_USD_PER_MIN` | Optional, used only by `npm run usage` to estimate voice cost. Depends on your ElevenLabs plan. |
| `DEMO_PRIVACY_URL`, `DEMO_VIDEO_URL` | Optional. A link to this privacy note for the consent screen, and a walkthrough video link shown when the cap is hit. |

**Rolling out the random question on a live demo.** ElevenLabs fails a call whose prompt names a variable the page didn't send, so the order matters:

1. Deploy this app with `DEMO_RANDOM_QUESTIONS` unset. It still asks the fallback question, and the page starts sending `question_id` (the old agent ignores it).
2. Run `npm run demo-agent -- --apply`. The read-back should show `variables_in_prompt: ["question_id"]` and no variables in the first message. Do one call to check.
3. Set `DEMO_RANDOM_QUESTIONS=1` and redeploy.

A browser still holding a page from before step 1 sends no `question_id`, so after step 2 its call fails to start. Reloading the page fixes it.

The page is served with a strict Content Security Policy (a nonce per request, no third-party scripts), and the voice SDK's audio worklets are copied from `node_modules` into `public/elevenlabs/` at build time so the policy needs no `blob:` or `data:` exceptions.

**If something is off:** the mic prompt needs a browser that allows microphone access on `127.0.0.1`. If a session ends with an error, a failed grading call cannot be retried (the call is deleted at ElevenLabs), so start a new session.

## Privacy note

The honest scope first: **the voice and model vendors see your voice and words while the call runs.** What this project controls is what it keeps, what it sends onward and what it commits. This section covers the hosted demo and the local app.

### What happens to what you say

There are two vendor paths.

1. **The call (ElevenLabs, running Claude).** Your voice streams from your browser straight to ElevenLabs, which transcribes it, runs the interviewer (Claude Sonnet 5.5) and speaks the reply. Typed replies go the same way. The agent is set to not save audio and to keep zero days of history, so ElevenLabs schedules the call for deletion within minutes. After the call ends, our server also deletes it explicitly. A call that is abandoned (you close the tab) or refused leaves a short record at ElevenLabs until that automatic deletion removes it.
2. **The grading (Anthropic).** After the call our server fetches the transcript from ElevenLabs, masks it (below), and sends the masked text to the Anthropic API to be graded. The result comes back to your browser.

Both vendors handle that data under their own policies, which this project does not control. Don't say anything you would not want a vendor to process, and don't name other people or share confidential numbers.

### Watching spend

`npm run usage` prints the last 7 days of starts, call minutes and grading tokens with estimated cost (`npm run usage -- 30` for a month). It reads the Redis counters, so run `vercel env pull .env.local --environment production` first. Set `ELEVENLABS_USD_PER_MIN` to see voice cost. The hard stops live at the vendors: set a monthly spend limit in the Anthropic console, usage alerts at ElevenLabs, and a spend limit in Vercel.

### What the hosted demo keeps

**Nothing about you.** The demo writes no transcript, record or result anywhere: not to disk, not to a database. The result exists on your screen until you leave the page. Specifically:

- **Our server** holds your transcript only in memory for the seconds it takes to mask and grade it. The demo uses a store that discards everything.
- **Redis** holds counts and nothing else: how many interviews were started today, how many your network address has started (stored as a salted hash, never the address itself), daily totals for the owner's cost report (calls, call minutes, grading token counts), and the IDs of calls already graded (so a call is graded once). No content, and every key expires by itself.
- **Your browser** keeps two things: a flag saying you accepted this note, which is never sent anywhere, and the ID of the last question you were asked (such as `prioritization`), which is sent when you start the next interview so you get a different one.
- **Vercel**, which hosts the app, sees ordinary web requests (such as your IP address and request times) the way any host does.
- There is no account, no analytics and no tracking cookie. To delete your data there is nothing to delete on our side, and the call at ElevenLabs is deleted automatically as described above.

### How the masking works

- **Redaction before grading.** Emails, phone numbers and any private terms configured by the operator are masked before Claude sees the transcript from our side. Number values become typed placeholders, so a result says that a metric was mentioned, not what it was. Person names that Claude spots are masked before the result is shown or saved. This is regex plus a model pass, tested on made-up data. It is not a guarantee that nothing identifying survives, and it does not apply to what the voice vendor processes live.
- **No keys in the browser.** The server holds the API keys. The finish route takes a conversation ID, never transcript text from the client.
- **Mode comes from the server.** The browser cannot ask for local behavior on the hosted app.

### The local app

Run on your own machine, the app also keeps a history so the next interview can open with the gaps you keep repeating. That history is one JSON file outside the repo, holding only masked records, pruned after 90 days, with delete and clear-all. No audio is stored. It listens on `127.0.0.1` only.

### The repo

The repo itself holds no personal data. Only made-up sample answers are committed. A pre-commit hook runs gitleaks and a grep against a private denylist that is never tracked, and `scripts/privacy-check.sh --all` runs the same check over every tracked file. `.env*`, history files and exports are git-ignored.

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

- **Vendors see raw data.** See the [privacy note](#privacy-note). Redaction applies to what this project stores and sends onward, not to what the voice vendor processes live.
- **The demo cap is global, not per person.** One visitor can use all 15 daily interviews. A per-IP rule in the host's firewall would fix that and is not set up.
- **A start link can be reused.** The signed link that starts a call stays valid for 15 minutes and can start more than one call, so the agent also enforces its own daily limit and a 240-second call length.
- **History lives on one laptop.** No sync or backup beyond copying the file.
- **Grading is strongest at telling good answers from weak ones.** On the weakest answers it tends to say "partial" where a human would say "missing". Sharpening what "missing" looks like for each criterion is the next step, and the same hand labels will show whether it helped.
- **Eval scope.** Text not voice, one model family, 12 follow-up answers and 10 grading answers, first follow-up only, one labeler.
- **Redaction is best effort.** Tested on made-up data. A name the model misses, or an unusual identifier, can survive into the local history.

## Repo map

| Path | What is there |
|---|---|
| `guides/behavioral.yaml` | Questions, interviewer rules, rubric and stock probes |
| `core/` | Guide loader, redaction, metrics, scoring, past gaps, record schema |
| `server/`, `app/api/` | ElevenLabs client, session start and finish, demo cap, routes |
| `store/` | Local history file with 90-day pruning, and the demo store that saves nothing |
| `eval/`, `scripts/eval.ts` | Answers, labels, runs, results and the eval script |
| `docs/` | Design doc, agent settings, spike notes |
| `tests/` | Vitest tests for redaction, scoring, store, session flow and eval math |

MIT licensed.
