# Voice Mock Interviewer: design

Public copy of the product spec (PRD v5) and the technical design (TDD v3). Personal details are removed; the working copies stay private.

# Part 1: Product (what and why)

## 1. Why build this

- Practice behavioral interview answers out loud with an interviewer that pushes back, and see progress over time.
- It should be a tool the owner actually uses day to day, not a specialized research product.
- It shows an adaptive AI interviewer at small scale: follow-ups that make the data better, plus a way to measure whether they did. Phase 1 gives a public repo, a video and the eval; phase 2 adds a demo link anyone can try.

## 2. Who it's for

- Primary: the owner, a PM preparing for interview loops, practicing out loud 3x a week.
- Secondary: other job seekers who want an interviewer that pushes back. Out of scope for the MVP, they only matter for the public demo.

## 3. The user's problem

Today's loop is a voice recording, then a transcription script, then a separate critique step, then lessons copied into a notes doc. Three gaps:

1. **No live pushback.** Real interviewers probe ("What was the metric?", "Why was that your call?"). Recordings never get probed, and adapting under pressure is the skill that needs the most practice.
2. **No memory across sessions.** Each critique stands alone, so I can't see which story I overuse, which gap keeps recurring, or whether I'm improving.
3. **Too many steps.** Three tools and copy-paste per rep means fewer reps.

**Goal:** practice an answer out loud, get probed on what's actually missing, and leave with a scored record and a clear "fix this next" that builds over time. One step, under 10 minutes.

## 4. What it must do (MVP)

**Phases.** The core logic (guide, redaction, scoring, past gaps, record schema) is built once and reused by both phases.

| | Phase 1: local, just me | Phase 2: styled UI and public demo |
|---|---|---|
| Where it runs | My laptop, localhost only, no deploy | Same app; the demo build is hosted on Vercel |
| Page | Bare page: Start button, chat-style transcript, plain result | Chat-style UI with the gradient orb for voice states, optional typing |
| Users | Me | Me locally, plus anyone with the demo link |
| Items below | 2 to 9, 11 | Adds 1 and 10, plus typing |
| History | Local JSON file on my laptop | Unchanged; the hosted demo saves nothing |

1. **Consent first (phase 2, hosted demo only).** Before the mic turns on, a screen with 5 lines:
   1. What is recorded and who processes it (the voice and AI vendors, named)
   2. The demo saves nothing on our side
   3. For adults (18+) only
   4. Don't name other people or share confidential numbers
   5. Link to a short privacy note (vendors, retention, deletion)

   Nothing starts without agreement. Shown once per person: on first use, and again only if the consent text changes (versioned). Consent is saved only in the person's own browser, never on our server. After that, a persistent one-line reminder sits by the mic: "Recording. Demo saves nothing. Privacy note."
2. **Voice mock interview.** One question type: behavioral. One question from a guide file, the full answer heard out, then at most 2 follow-ups. The interviewer picks follow-ups live from the guide's rubric, aimed at what the answer was missing (metric, my own decision, outcome, tradeoff).
3. **Interview guide as a config file.** Questions, required answer parts and probing rules live in a file, not in code, so the engine can run other kinds of interviews later.
4. **One pass after the call.** All scoring, the structured record and feedback are produced after the conversation ends, not during it.
5. **Structured record per answer:** question, story used, STAR parts covered, whether a metric was mentioned and its type (%, $, count; never the value), length, filler count, gaps found, and the follow-ups asked. Scoring uses a delivery rubric (length, front-loading, redundancy, filler, missing context).
6. **Feedback per answer:** the top 1 to 2 fixes for that answer, in plain language ("lead with the result", "say the metric").
7. **End-of-session summary:** what went well, the top 2 to 3 things to fix, and (local app) how this session compares to recent ones. A first session says "First session: this is your baseline" and skips the comparison.
8. **Builds on past sessions (local app only):** before a new session, the interviewer gets a short summary of my gaps from recent sessions and probes those harder. Built from my local history file, only when at least 1 prior saved session exists; uses up to the last 3. A gap is labeled "recurring" only if it appears in 2 or more sessions. On a first session the summary slot is empty, so no past-gaps text reaches the interviewer. The session summary says whether each recurring gap improved, held, or got worse.
9. **Redaction before saving.** Names, emails and phone numbers are masked automatically. A private list of sensitive terms (for example internal project names) is masked too. Number values are never stored, only that a metric was mentioned and its type. Only redacted data is fed back into future sessions.
10. **Two modes, set by where the app runs (no owner key):**
    - **Local (phase 1, me):** 1 question, up to 2 follow-ups, 15-minute hard stop. History saved to a local file, past-session context on.
    - **Demo (phase 2, public URL):** 1 question, up to 2 follow-ups, 4-minute hard stop. Per-answer feedback and summary on screen, nothing saved, no past-session context. Global cap of 15 demo sessions a day, then "demo limit reached, here's the video."
11. **History controls (local only):** history lives in one JSON file on my laptop, outside the repo. "Delete session" and "Clear all" in the page; the file itself is the export. Entries older than 90 days are dropped automatically when the app starts. Progress shows up in the session summary (improved, held, worse per recurring gap), not in a separate table.
12. **Typing (phase 2):** a message box lets me type a reply during the call instead of speaking. Typed turns are marked "typed"; length and filler counts use spoken turns only.

## 5. Non-goals (MVP)

- Product sense and "tell me about yourself" questions
- Accounts for anyone but me
- Mobile app
- Live coaching in the middle of an answer, or real-time scoring during the call
- Storing audio files
- More than 2 follow-ups per answer
- Charts, a progress table, and a "most-used stories" ranking
- Hosted storage of any session content, cross-device history, an owner mode on the hosted app, and a login system (later, if needed: Supabase)
- Voice cloning or speaker identification
- The consumer research guide (stretch)
- The "simulated me" check: predicting my answer to a held-out question from my records (stretch)
- Export to an external notes doc

## 6. Privacy and security requirements

- **Be honest about scope:** vendors process raw audio and transcripts. Our storage holds only redacted data. The consent screen says this in one sentence.
- Voice provider: audio storage off, transcript retention set to the minimum. The TDD confirms each setting against current docs.
- LLM: API access that does not train on my data. LLM calls made by the voice provider on its own account fall under the provider's terms. The privacy note names both paths.
- Demo sessions store nothing on our side.
- No hosted database holds session content. The hosted demo keeps only a daily demo counter and a list of processed conversation IDs (no content, auto-expiring).
- My history (structured record plus redacted transcript, never audio) is stored only in a local file on my laptop, outside the repo, for 90 days, with delete and clear-all.
- The local app listens on localhost only, so nothing on my network can reach it. The hosted demo has no history or past-session features to unlock, so it needs no owner key.
- No API keys in the browser. Demo caps (section 4, item 10) are enforced server-side so the demo can't run up my bill.
- The repo contains only made-up sample data, never a real session.
- **Known limitations, stated in the README:** no signed data processing agreements with vendors, no vendor zero-retention tier, no security certification, history lives on one laptop (no sync or backup beyond copying the file), and there is no login. These are what an enterprise version would add.

## 7. Success metrics

- **Usage:** at least 3 real practice sessions in the first week.
- **Follow-up quality (the eval):**
  - Public eval set: 12 made-up answers in the repo, each with a known gap (missing metric, decision, or outcome). Reproducible by anyone.
  - For each answer, compare the adaptive follow-up with one from a fixed question list. The judge sees both, shuffled and unlabeled, and marks each "targets a real gap" or "generic."
  - I hand-label 20 (10 adaptive, 10 fixed) and report how often the judge agrees with me.
  - Report adaptive X% vs fixed Y% plus judge agreement. No pass bar. If adaptive doesn't win, fix the interviewer prompt once, re-run, and report both runs.
  - My real sessions are evaluated privately and never published.
- **Record completeness:** every required field filled on 100% of records.
- **Feedback is usable:** for 3 sessions in a row, I can name the one thing to fix next from the summary alone.
- **Speed:** opening the app to having a record takes under 10 minutes.

## 8. Demo plan

- **Phase 1:** public repo, a 60-second screen recording of a real local session (made-up story) in the README, the eval results table (adaptive vs fixed, judge agreement, both runs if re-run), and a README section on privacy design and known limitations.
- **Phase 2:** public URL in demo mode; the video becomes the fallback when the demo cap is hit.

## 9. Model choices

Rule: easiest to implement, then highest-quality follow-ups.

| Job | Model | Why |
|---|---|---|
| Live interviewer (inside ElevenLabs) | Claude Sonnet 5.5 | Built into ElevenLabs (one setting) and callable through the Anthropic API for the eval, so the eval tests the live model. Near-top follow-up quality for a narrow task. Fallback: Haiku 4.5 if the pause feels laggy on a real voice call in the spike (one-setting switch, logged) |
| After-call record and feedback | Claude Sonnet 5.5 with structured outputs | Feedback quality matters, speed less so; structured outputs keep every record on schema |
| Eval judge | Claude Opus 5.5 | Stronger than and different from the interviewer it grades; about 24 judgments, so cost is trivial |

Ruled out: Opus 5.5 as interviewer (longer pause, small gain on a one-question task); Haiku 5.5 or any custom model (not built into ElevenLabs, needs a custom endpoint); ElevenLabs realtime models (can't be called in text, so the eval would test a different model). Known limitation: the judge is from the same model family; the 20 hand labels are the check.

## 10. Ship order and drop order

- **Phase 1: about 6 hours.** Voice interview, structured record, per-answer feedback, session summary, local history and past-session context, redaction, eval, README and video.
- **Phase 2: about 4 hours.** Chat-style UI with the orb, typing, consent, hosted demo with caps, public URL.
- **Order:** phase 1 always ships first. If phase 1 runs long, past-session context moves to the start of phase 2.

## 11. Decision log

- 2026-12-05: Chose the mock interviewer over other research-interview topics: daily usefulness wins, and the guide-as-config keeps the research story.
- 2026-12-05: Option A (private owner app plus public demo mode that saves nothing) over a video-only demo or public accounts.
- 2026-12-05: Max 2 follow-ups per answer for the MVP.
- 2026-12-05: Added per-answer feedback, end-of-session summary, and past-session context to the MVP.
- 2026-12-05 (pressure test): Progress view cut to one plain table.
- 2026-12-05 (pressure test): Follow-ups chosen live by the interviewer prompt; all scoring in one pass after the call.
- 2026-12-05 (pressure test): Redaction = auto PII + private sensitive-term list; number values never stored.
- 2026-12-05 (pressure test): Privacy section states that vendors see raw data; our storage is redacted only. Judged an acceptable MVP tradeoff with stated known limitations.
- 2026-12-05 (pressure test): Owner storage = record + redacted transcript, 90 days, delete button + daily purge.
- 2026-12-05 (pressure test): Demo caps: 1 question, 2 follow-ups, 4 minutes, 15 sessions/day global.
- 2026-12-05 (pressure test): Eval adds a blind fixed-list baseline, 20 hand labels, a public made-up eval set, and no pass bar.
- 2026-12-05 (pressure test): Consent screen has 5 specified lines including 18+.
- 2026-12-05 (pressure test): Drop order set: progress table, then past-session context, then owner login and history.
- 2026-12-05: Consent shown once per person (versioned); owner consent on profile, demo consent only in the visitor's browser; persistent reminder by the mic.
- 2026-12-05: No past-gaps summary on a first session or in demo; up to last 3 sessions after that; "recurring" means 2+ sessions.
- 2026-12-05: Models: Sonnet 5.5 live interviewer (Haiku 4.5 fallback if the pause feels laggy), Sonnet 5.5 for the record and feedback, Opus 5.5 judge. Rule: easiest to implement, then best follow-ups.
- 2026-12-05 (descope to 1 day): Owner history moved to my browser (no Supabase, no login, no purge cron); owner key instead of login; Redis for the demo counter and processed IDs; progress table cut (summary shows progress); agents configured by hand; spike folded into setup. Removes the Supabase inactivity-pause risk. Supabase returns in v1.1 only if cross-device history is needed.
- 2026-12-05 (v5, phased build): Phase 1 is a local app for me with a bare page, built on a shared TypeScript core; phase 2 adds the chat-style UI with the gradient orb, typing, consent and the hosted demo. TypeScript over a Python terminal app because ElevenLabs' JS SDK is built for the browser and the core carries straight into phase 2. My history moves from browser storage to a local file, and the owner key is dropped: the hosted app is demo only. Typing added in phase 2 (about 30 minutes).

# Part 2: Technical design (how)

Facts marked **[verified 12/5]** were checked against the ElevenLabs docs on 2026-12-05. Facts marked **[spike]** are unconfirmed and get tested in T1 before anything depends on them.

## 0. Phases at a glance

| | Phase 1: local, just me (~6 h) | Phase 2: styled UI and hosted demo (~4 h) |
|---|---|---|
| Runs | `localhost` only on my laptop | Same app; demo build on Vercel |
| Mode | `APP_MODE=local` | `APP_MODE=demo` on Vercel; my laptop stays `local` |
| Agent | Local agent (900 s) | Adds the demo agent (240 s) |
| UI | Bare page: Start, chat-style transcript, plain result, session list | Chat UI with the gradient orb, typing, consent sheet, cap message |
| Storage | `HistoryStore` backed by a JSON file outside the repo | Demo uses no store; local unchanged |
| Server extras | none | Redis demo counter and processed IDs |

The core (`core/`) is written once in phase 1 and not touched in phase 2. Phase 2 only adds a face and the public-demo safety pieces.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Voice agent | ElevenLabs Agents, configured by hand: local agent (phase 1), demo agent (phase 2) | Built-in Claude models, per-agent privacy settings, max duration, signed URLs |
| Live interviewer model | Claude Sonnet 5.5 (set inside ElevenLabs); fallback Haiku 4.5 | PRD section 9 |
| Record and feedback model | Claude Sonnet 5.5 via Anthropic API, structured outputs | PRD section 9 |
| Eval judge | Claude Opus 5.5 via Anthropic API | PRD section 9 |
| App | Next.js (App Router, TypeScript). Phase 1 on localhost, phase 2 also on Vercel | Server routes hold all keys; same code both phases |
| Voice client | `@elevenlabs/react` (`useConversation`, `onMessage` for the transcript) **[verified 12/5]** | Browser handles the mic and speakers, so no audio code of ours |
| History (local) | One JSON file at `~/.voice-mock-interviewer/history.json`, outside the repo, redacted records only | Simplest store; nothing on any server |
| Demo counter and processed IDs (phase 2) | Redis (Upstash via the Vercel Marketplace) | Two atomic one-line operations with built-in expiry |
| Validation | zod schemas shared by routes, the Claude call, the store and tests | One record shape everywhere |
| Tests | Vitest for redaction, past gaps, metrics, history pruning, caps | The privacy rules are code, so they get tests |

Repo: public GitHub `probe`. TypeScript throughout, including the eval script.

## 2. Architecture

**Diagram:** [architecture.svg](architecture.svg). Legend below: `[OURS]` is code or a file we write. `(VENDOR)` is a managed service we configure.

### 2a. Live interview (latency path)

```
 INPUTS                     ORCHESTRATION                 LLM                        TOOLS / CALLS               DATA STORES
 ──────                     ─────────────                 ───                        ─────────────               ───────────
 Start click ───────▶ [OURS] page (bare in P1, chat UI in P2)
 (P2 demo: consent once)       │ POST /api/session/start
                               ▼
 guides/behavioral.yaml ▶ [OURS] start route ── local: pastGaps(store) ◀──────────────────────────────────────  [OURS] history.json (local)
 question + rubric             │              ── demo:  INCR today's key ───────────────────────────────────▶  (Redis) demo:YYYY-MM-DD  [P2]
                               │ ─────────────────────────────────────────▶ GET signed URL ────────▶ (ElevenLabs API)
                               ▼ { signedUrl, question, pastGaps? }
 Candidate voice ───▶ (ElevenLabs agent runtime)
 (+ typed turns, P2)   speech-to-text ─▶ (Claude Sonnet 5.5) ─▶ text-to-speech
 + past_gaps (local)                      interviewer prompt     ──▶ (ElevenLabs) end_call, skip turn [spike]  (ElevenLabs) conversation
                                          [OURS], from guide                                                   store: audio off, retention 0
```

### 2b. After the call (quality path)

```
 conversationId ────▶ [OURS] finish route
 (never transcript)          │ 1. GET transcript ◀────────────────────────────────────────────── (ElevenLabs) conversation store
                             │ 2. verify agent matches APP_MODE, call ended
                             │    demo only: SET NX processed:{id} ─────────────────────────────▶ (Redis) processed IDs, 7-day TTL  [P2]
                             │ 3. ──────────────────────────────────────▶ core/redact pass 1
                             │ 4. ───────────────▶ (Claude Sonnet 5.5) structured output
                             │ 5. ──────────────────────────────────────▶ core/redact pass 2, core/metrics
                             │ 6. ──────────────────────────────────────▶ DELETE conversation ─▶ (ElevenLabs) [spike]
                             │ 7. local only: store.save(record) ───────────────────────────────▶ [OURS] history.json
                             ▼ { record, top_fixes, summary }
 Result in page ◀───
```

### 2c. Eval (offline, run from a laptop)

```
 eval/answers.json ─▶ [OURS] scripts/eval.ts ─▶ (Claude Sonnet 5.5) adaptive follow-up + targeted_gap
 guide fixed_probes ─▶       │ ─▶ [OURS] seeded pick of a fixed probe
                             │ ─▶ (Claude Opus 5.5) judge: both follow-ups, shuffled, unlabeled
 eval/hand_labels.csv ─▶     ▼ ─▶ [OURS] score(): X vs Y, known-gap hit, agreement ─▶ eval/results.md (README)
```

## 3. ElevenLabs agents

Set up by hand in the ElevenLabs dashboard. `npm run print-prompts` renders each agent's prompt from the guide file so it can be pasted in, and every setting is recorded in `docs/agent-settings.md` with a screenshot. The guide stays the single source of truth.

| Setting | Local agent (P1) | Demo agent (P2) | Source |
|---|---|---|---|
| LLM | Claude Sonnet 5.5 | Claude Sonnet 5.5 | **[verified 12/5]** Claude models are built in |
| Audio saving (`platform_settings.privacy.record_voice`) | false | false | **[verified 12/5]** |
| Retention (`platform_settings.privacy.retention_days`) | 0 (scheduled deletion) | 0 | **[verified 12/5]**; transcript fetch after call is **[spike]** |
| Zero Retention Mode | not used | not used | Enterprise-only per general docs, and it removes the transcript GET |
| Max duration (`conversation_config.conversation.max_duration_seconds`) | 900 | 240 | **[verified 12/5]** range 60 to 7,200 |
| System prompt override | disabled | disabled | Off by default **[verified 12/5]** |
| Dynamic variables | `question`, `past_gaps` | `question_id` only (a guide question ID) | **[spike]** passing them with a signed URL from the React SDK. The signed-URL call takes no variables, so whatever the browser sends is visitor-controlled; a prompt variable the page doesn't send fails the call |
| Auth | authentication required; start only with a server-issued signed URL | same | Signed URL **[verified 12/5]**, valid 15 min to start. Setting name, and whether one signed URL can start more than one call **[spike]** |
| End of call | `end_call` system tool after the 2nd follow-up | same | **[spike]** |
| Turn-taking | turn timeout and eagerness tuned for 2-minute answers with pauses; skip-turn or backchannel ("mm-hm, go on") if available | same | **[spike]**. The prompt cannot fix interruptions: the model only runs after ElevenLabs decides the turn ended |
| Typed turns (P2) | `sendUserMessage` during a voice call | same | **[spike]** name and behavior |

**Why auth matters even locally:** a public agent can be started by anyone with its ID, which matters most for the demo agent in phase 2. Requiring it from day one keeps both agents the same and the start route the only door.

**Interviewer prompt** (prompt v2, rendered from the guide, same text used by the eval):
1. Ask the question, then let the candidate finish. Call `skip_turn` only when the last sentence is clearly unfinished.
2. Check the answer against the guide's rubric.
3. Ask at most 2 follow-ups, each one short sentence built on the candidate's own words, aimed at the biggest open gap in `probe_order`: approach, result, own_decision, tradeoff, clarity. Never a generic "tell me more", and never the same gap twice.
4. If `past_gaps` is non-empty, prefer those gaps when they are also open now.
5. Don't coach delivery (headline, structure, length) during the call. Those are scored after the call.
6. After the 2nd follow-up is answered, or if nothing is open, thank the candidate and call `end_call`.

The local prompt includes `{{past_gaps}}` inside a sentence that reads naturally when empty. The demo prompt has one variable, `{{question_id}}`: it lists every guide question keyed by ID, asks the one whose ID matches exactly, and falls back to `demo_question_id` for anything else. The value is treated as a lookup key only. The demo's first message is fixed text, and the question is asked on the candidate's first reply.

## 4. Interview guide (config file)

`guides/behavioral.yaml`:

```yaml
version: 3
demo_question_id: conflict_decision
questions:               # 7 made-up behavioral questions
  - id: conflict_decision
    text: "Tell me about a time you made a call your team disagreed with."
    tests: "How they made a call under disagreement: heard the other side, decided, and brought the team along."
required_parts:          # the 8 PM criteria, each graded strong, partial or missing
  - id: headline
    label: "a one-beat headline that answers the question"
    description: "Answers the question asked, up front, in one clear beat: what they did and how it turned out."
    when: after          # live: probed in the call; after: scored after the call only
    strong: "The first 1 or 2 sentences answer the question asked and state the outcome."
    partial: "The answer comes, but only after setup, or it skips the outcome, or it drifts from the question."
  # clarity (live), structure (after), length (after), approach, result, own_decision, tradeoff (live)
probe_order: [approach, result, own_decision, tradeoff, clarity]
length_target: { words: 300, seconds: 120 }
fixed_probes:            # eval baseline only; frozen before any results
  - "What was the impact?"
  - "What would you do differently?"
  - "What was the hardest part?"
  - "How did you measure success?"
first_message: "Thanks for joining. Here is your question: {{question}}"
interviewer_prompt: |-   # prompt v2; {{question}} and {{past_gaps}} stay for ElevenLabs to fill
```

`when: live` parts are probed in the call; `when: after` parts (headline, structure, length) are scored after it. The loader rejects a guide where these, `probe_order` and the probed gaps don't line up. Prompt v2 carries the probe wording, so there is no separate `probes` map. `strong` and `partial` anchor the grades; missing means neither applies. Length is graded by code, not the model.

Local mode picks the question I haven't answered most recently. Demo picks one at random per interview, skipping the visitor's last question (kept in their browser), when `DEMO_RANDOM_QUESTIONS=1`; otherwise it uses `demo_question_id`, which is also the agent's fallback.

## 5. Core and store (the part both phases share)

`core/` holds pure functions with no UI, no Next.js and no network except the Claude call:

| Module | Does | Tested |
|---|---|---|
| `core/guide.ts` | Load and validate the guide, pick a question, render prompts | yes |
| `core/redact.ts` | Pass 1 (emails, phones, sensitive terms, numbers to typed placeholders) and pass 2 (person names) | yes, heavily |
| `core/metrics.ts` | Duration, word count, filler count from spoken turns only (typed turns skipped) | yes |
| `core/score.ts` | The one structured Claude call, refusal check, fallback | with a stubbed client |
| `core/pastGaps.ts` | Build the past-gaps text and the improved/held/worse comparison | yes |
| `core/schema.ts` | zod record schema | n/a |

`store/` is one small interface so the routes never care where history lives:

```ts
interface HistoryStore {
  list(): Promise<SessionRecord[]>      // validated, 90-day pruned
  save(r: SessionRecord): Promise<void>
  remove(id: string): Promise<void>
  clear(): Promise<void>
}
```

- `FileStore` (phase 1): reads and writes `history.json` atomically (write to a temp file, then rename). Prunes entries older than 90 days on read.
- `NullStore` (phase 2 demo): `list` returns nothing, `save` does nothing. This is how "demo saves nothing" is enforced in code.

## 6. Server routes

| Route | Phase | In | Out | Rejects |
|---|---|---|---|---|
| `POST /api/session/start` | 1 | `{}` | `{ signedUrl, question, pastGaps? }` | demo cap reached (429 with video link, P2) |
| `POST /api/session/finish` | 1 | `{ conversationId }` | `{ record, top_fixes, summary }` | wrong agent for `APP_MODE`, call not ended, already processed (P2), conversation older than 30 min |
| `GET /api/history` | 1 | | `SessionRecord[]` | 404 when `APP_MODE=demo` |
| `DELETE /api/history/[id]` and `DELETE /api/history` | 1 | | `204` | 404 when `APP_MODE=demo` |

**Mode comes from the server, never the client.** `APP_MODE` is an env var; the browser can't ask for local behavior on the hosted app.

**Localhost only (phase 1):** the dev and start scripts bind to `127.0.0.1` (`next dev -H 127.0.0.1`), so nothing else on the network can reach the routes.

**Demo counter (P2, Redis, atomic):** `INCR demo:<YYYY-MM-DD>` with a 2-day expiry; above `DEMO_DAILY_CAP` (15), refuse. **Processed IDs (P2):** `SET processed:<id> 1 NX EX 604800`.

## 7. Post-call pipeline (finish route)

1. **Fetch:** `GET /v1/convai/conversations/{id}` **[verified 12/5]** returns `transcript` (role, message, `time_in_call_secs`), `metadata`. If retention 0 makes this unavailable **[spike]**:
   - **Fallback 1 (preferred):** retention 1 day plus the immediate DELETE in step 6. Raw text stays at ElevenLabs for minutes and never touches our storage.
   - **Fallback 2 (last resort):** post-call webhook (`post_call_transcription`, HMAC verified), named in the privacy note.
2. **Verify:** agent ID matches `APP_MODE`'s agent; status ended; demo only: processed-ID `SET NX` succeeds.
3. **Redact pass 1** (`core/redact`), before Claude sees anything from our side:
   - Emails and phone numbers to `[EMAIL]`, `[PHONE]`.
   - Terms in `SENSITIVE_TERMS` (env var, never in the repo), case-insensitive, to `[TERM]`.
   - Numbers become typed placeholders: `40%` to `[NUM%]`, `$2M` to `[NUM$]`, other numbers to `[NUM]`.
4. **Claude Sonnet 5.5, one structured call** (`core/score`, schema in section 8) with the redacted transcript, the guide rubric and, locally, the past-gaps summary: record per answer, follow-ups and the gap each targeted, top 1 to 2 fixes per answer, session summary (baseline on a first session, improved / held / worse otherwise), and a list of person names spotted. Structured outputs via the SDK's parse helper, a `refusal` check, and server-side fallback per current API guidance.
5. **Redact pass 2 and metrics:** person names to `[PERSON]` in every text field; duration, word count and filler count computed in code from spoken turns.
6. **Delete at the vendor:** `DELETE` the conversation at ElevenLabs **[spike: confirm endpoint]**.
7. **Save and return:** `store.save()` (a no-op in demo), then return the redacted result.

## 8. Data shapes

**Record schema (zod; the Claude output schema is the same minus the fields code fills):**
```
session: { id, created_at, mode, guide_version, interviewer_model, question_id, summary }
answers[]:
  question_id, story_label
  par: { problem, action, result }                    booleans
  metric: { mentioned: boolean, type: "percent" | "currency" | "count" | "other" | null }
  criteria: { headline, clarity, structure, length, approach, result, own_decision, tradeoff }
    each: { level: "strong" | "partial" | "missing", evidence (short redacted quote), why (one sentence) }
    length is graded by code from computed; the other 7 by Claude
  gaps: (criterion id)[]          derived in code: every criterion below strong
  suggested_headline: string      the opening line, rewritten from the candidate's own words
  follow_ups: [{ text, targeted_gap: "approach" | "result" | "own_decision" | "tradeoff" | "clarity" | null }]
  top_fixes: string[]  (max 2, enforced in code)
  computed: { duration_sec, word_count, filler_count, typed_turns }   (filled by code, main answer only)
  redacted_transcript: string     (typed turns marked "[typed]")
```

Claude's output also carries `person_names`, used only for redaction pass 2 and never stored; the saved record rejects extra fields. `computed` covers the main answer (before the first follow-up), since the length criterion is about it.

**Where state lives:** local history in `~/.voice-mock-interviewer/history.json`. Phase 2 browser: `vmi_consent` (consent version) only. Phase 2 server: Redis `demo:<date>` and `processed:<id>`. No content on any hosted server.

## 9. Past gaps, first session, consent

- **past_gaps builder** (`core/pastGaps`, unit tested), from the store:
  - 0 prior sessions: `""` (nothing reaches the interviewer).
  - 1 prior session: "Last session, these were weak or missing: X; Y."
  - 2 or 3 prior sessions: gaps in 2 or more of them are listed as recurring; others omitted.
  - A gap is any criterion graded below strong ("weak or missing" in the text). Labels are joined with semicolons, since they contain "and".
  - The interviewer gets probed gaps only (approach, result, own_decision, tradeoff, clarity). Headline, structure and length go to the scoring call, never to the interviewer, because prompt v2 forbids live delivery coaching.
  - Trends, computed in code: **improved** is a past gap that isn't missing now; **held** is a past gap still missing; **worse** is missing now but in none of the last 3 sessions.
- The same summary goes into the Claude call so the session summary can say improved, held or worse; a first session says "First session: this is your baseline."
- **Consent (P2 demo only):** `CONSENT_VERSION` constant; shown when `localStorage["vmi_consent"]` doesn't match; nothing sent to the server. Reminder line by the mic on every demo session.

## 10. Security rules (checklist for review)

1. No API key in the browser bundle (check the built JS for `xi-api-key`, `sk-ant`, the Redis token).
2. The finish route never accepts transcript text from the client.
3. Mode comes from `APP_MODE` on the server; history routes return 404 in demo.
4. Phase 1 binds to `127.0.0.1` only.
5. `history.json` lives outside the repo; `.gitignore` also covers `*.history.json` and any export folder.
6. Both agents require auth; overrides disabled on both. The local agent takes `question` and `past_gaps`. The demo agent takes only `question_id`, a guide question ID: its prompt holds the question texts and treats the value as a lookup key, and the finish route grades only a question whose ID is in the guide (else 422). Anyone with a signed URL can still send any value, so this bounds what our page sends, not what an attacker can type, which is no more than they could already say in the call.
7. P2: demo cap enforced by an atomic `INCR`; each conversation ID processed once; max duration enforced by ElevenLabs.
8. `SENSITIVE_TERMS` only in `.env.local` and Vercel env vars.
9. Redaction, metrics and pruning tests run with made-up data; repo contains no real session data.
10. P2: Content Security Policy blocks third-party scripts.
11. **Public repo holds no private or personal details.** Before the first push:
    - The working PRD and TDD stay private: `private/` is in `.gitignore`, and only scrubbed copies go public as `docs/design.md`.
    - Removed from everything public: owner name, the target company and role, the resume line and application timing, employer and project names, personal tools and docs (recording app, practice skill, interview-notes doc), and personal stories in examples. The mock and the diagram use neutral labels ("you", "owner") and made-up example answers.
    - `.gitignore` covers `.env*`, `private/`, history files and exports. No agent IDs, keys or `SENSITIVE_TERMS` values in tracked files.
    - Commits use the GitHub noreply email, and commit messages carry no personal details.
    - A pre-commit hook runs gitleaks plus a grep against a private denylist (kept in `private/denylist.txt`, which is never tracked). The same check runs once over every tracked file before the first push.
    - The owner reviews `git ls-files` and the full first commit before the repo is made public.

Known gaps accepted: one visitor can use all 15 demo sessions in a day (optional Vercel Firewall per-IP rule); history is on one laptop with no backup beyond copying the file.

## 11. Eval

Unchanged from v2. Files: `eval/answers.json` (12 made-up answers, each with a `known_gap`), `guides/behavioral.yaml` (`fixed_probes`, frozen before the first run), `eval/hand_labels.csv`, `scripts/eval.ts`, outputs `eval/results.csv` and `eval/results.md`.

For each answer:
1. **Adaptive follow-up:** the interviewer prompt rendered from the guide, run in text on Claude Sonnet 5.5, returning the follow-up and a structured `targeted_gap`.
2. **Fixed follow-up:** one of `fixed_probes`, chosen by a seeded rotation.
3. **Judge (Claude Opus 5.5):** sees the answer and both follow-ups, shuffled and unlabeled. Labels each "targets a real gap" or "generic," and names the gap.
4. **Known-gap hit rate:** compare `targeted_gap` to `known_gap` in code; cross-check with the judge's named gap.

Report: adaptive X% vs fixed Y% (judge), known-gap hit rate, judge agreement with the owner's 20 hand labels (10 adaptive, 10 fixed). No pass bar. If adaptive doesn't win, change the prompt once, re-run, report both runs. Each run records model IDs, thinking and effort settings, guide version and a hash of the prompt.

Stated limitations: runs in text, not live voice; judge is the same model family; 12 answers is a small set.

## 12. Repo layout

```
core/                 guide, redact, metrics, score, pastGaps, schema   (P1, shared)
store/                HistoryStore, FileStore (P1), NullStore (P2)
app/                  P1: / (bare page), /history   P2: chat UI, consent, /privacy
app/api/session/      start, finish
app/api/history/      list, delete one, clear
guides/behavioral.yaml
scripts/print-prompts.ts, scripts/eval.ts
eval/                 answers.json, hand_labels.csv, results.*
tests/                redaction, metrics, pastGaps, pruning, caps (P2)
docs/                 architecture.svg, agent-settings.md, privacy-note.md, spike.md
```

Environment variables (local `.env.local`, and Vercel in P2; never committed): `APP_MODE`, `ELEVENLABS_API_KEY`, `ELEVENLABS_LOCAL_AGENT_ID`, `ANTHROPIC_API_KEY`, `SENSITIVE_TERMS`, `HISTORY_PATH` (optional). Phase 2 adds `ELEVENLABS_DEMO_AGENT_ID`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `DEMO_DAILY_CAP=15`.

## 13. Tickets

**Phase 1 (about 6 hours)**

| # | Ticket | Est. | Done when |
|---|---|---|---|
| T1 | Setup and spike | 1 h | Public repo (after the owner confirms), Next.js running on `127.0.0.1`, local agent configured per section 3 and recorded in `docs/agent-settings.md`. Spike results in `docs/spike.md`: required auth (an agent-ID-only start fails); variables with a signed URL; transcript GET with retention 0; DELETE endpoint; `end_call` after 2 follow-ups; turn timeout on a 2-minute answer; skip-turn or backchannel; Sonnet 5.5 pause feels natural (else Haiku 4.5, logged); `sendUserMessage` exists. Architecture diagram redrawn for v3. **Privacy scrub before the first push** (security rule 11): personal and private details removed, the owner reviews the final file list before the repo goes public |
| T2 | Core and store | 1.5 h | `core/*` and `FileStore` written; redaction, metrics, pastGaps and pruning tests pass with made-up data |
| T3 | Bare page and routes | 1.5 h | Start, live chat-style transcript, end, plain result, session list with delete and clear. A real session saves a redacted record; a first session gets empty `past_gaps` and "baseline"; a second gets "last session" gaps |
| T4 | Eval | 1.5 h | 12 answers and frozen fixed probes committed; `npm run eval` writes results; 20 hand labels in; results table filled |
| T5 | README and video | 0.5 h | README with how to run locally, 60-second video of a made-up session, eval table, privacy design and known limitations |

**Phase 2 (about 4 hours)**

| # | Ticket | Est. | Done when |
|---|---|---|---|
| T6 | Chat UI with the orb | 1.5 h | Page matches [journey-mock.html](journey-mock.html): chat thread, voice dock with the orb's four states driven by SDK volume and `isSpeaking`, one-line progress while scoring, result as a message, sidebar history (local) |
| T7 | Typing | 0.5 h | Message box sends typed turns during the call; typed turns marked and skipped by metrics; test passes |
| T8 | Hosted demo | 1.5 h | Demo agent configured; `APP_MODE=demo` on a Vercel preview; consent once per version; Redis cap (16th start refused) and processed IDs; `NullStore`; CSP; history routes 404 |
| T9 | README and privacy note for the link | 0.5 h | Demo link and cap fallback in README; privacy note names both vendor paths and says the demo saves nothing |

If phase 1 runs long: past-session context (part of T3) moves to the start of phase 2 (PRD section 10).

## 14. Risks

| Risk | Mitigation |
|---|---|
| Interviewer cuts in during pauses | Turn settings and backchannel tested in T1 |
| Sonnet 5.5 pause feels laggy | One-setting switch to Haiku 4.5, logged |
| Transcript gone with retention 0 | Fallback 1 (retention 1 day + immediate delete) |
| Demo cost abuse (P2) | Required agent auth, daily cap, 240 s max, signed URLs; firewall rule if needed |
| Redaction misses a name | Two passes plus tests; nothing stored on any hosted server |
| History file lost (laptop crash) | It's one file; copy it to a backup folder. Stated in the README |
| Local app reachable from the network | Bound to `127.0.0.1` |
| Claude refusal or malformed output | Structured outputs, refusal check, server-side fallback, "couldn't score this one" instead of a failed session |
| Redis free tier inactivity behavior (P2) | Checked in T8; the counter key is written on every demo start anyway |
