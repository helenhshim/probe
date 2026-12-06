# T1 spike results

Spike for TDD section 3 items marked **[spike]**. Run on the local agent (settings in [agent-settings.md](agent-settings.md)). Made-up answers only. No IDs or keys here.

How it was run:
- **Automated (text over WebSocket, no mic):** `node --env-file=.env.local scripts/spike/run.mjs`
- **Voice (by the owner, in the browser):** `npm run dev`, then open `http://127.0.0.1:3000/spike`

## Results

Automated run: 2026-12-05, `run.mjs` against the local agent on `claude-sonnet-5-5`.

| # | Check | How | Result | Notes |
|---|---|---|---|---|
| 1 | Start with the agent ID only (no signed URL) fails | automated, A | **Pass** | Socket opens, then closes with code 3000 "This agent requires authorization to access." No agent turn. It still leaves a "failed" conversation record at ElevenLabs |
| 2 | Dynamic variables (`question`, `past_gaps`) arrive with a signed URL | automated, B | **Pass** | First message contained the question verbatim; both variables echoed back in the stored conversation |
| 2b | One signed URL starting a second call | automated, C | **Reusable** | The same signed URL started a second conversation (got an ID and the first message). Not single use within its 15-minute window. See finding 5 |
| 2c | Client prompt override refused | automated, D | **Pass** | Closed with code 1008 "Override for field 'first_message' is not allowed by config." Also leaves a conversation record |
| 3 | Transcript GET works with retention 0 | automated, E | **Pass** | `status: done` on the first poll right after the call, full transcript (role, message, time). Audio flags false. ElevenLabs had already scheduled deletion within minutes of the call |
| 4 | DELETE conversation works | automated, E | **Pass** | `DELETE /v1/convai/conversations/{id}` returns 204 with an empty body; GET afterwards returns 404 |
| 5 | `end_call` fires after the 2nd follow-up | automated (text), then voice | **Pass** (text and voice run 3) | Order: question, answer, follow-up 1, answer, follow-up 2, answer, thanks + `end_call`. Termination reason "end_call tool was called." |
| 6 | A 2-minute spoken answer is not cut off | voice | **Pass** | Run 3: a long answer with a mid-sentence pause, no cut-in (patient eagerness, `skip_turn` rule v2) |
| 7 | Skip-turn on a mid-story pause | voice | **Pass, with a tuned rule** | Run 1 logs show `skip_turn` firing, though too eagerly after a complete answer. With rule v2 and patient turn-taking, run 3's mid-sentence pause was waited out. A latency filler exists; a true backchannel does not (finding 3) |
| 8 | Sonnet 5.5 pause feels natural (else Haiku 4.5, logged) | voice | **Pass** | Run 2: about 2 s from the end of speech to the follow-up, judged natural. Staying on Sonnet 5.5 |
| 9 | `sendUserMessage` exists and works mid-call | SDK types + automated + voice | **Exists**, and works over the socket during a voice call; one browser run got no reply (open for T7) | In `@elevenlabs/react` 1.25.1 `useConversation()`. The automated run sends the same `user_message` event the SDK uses, and the agent answered each one (transcript `source_medium: text`) |

Text-mode caveat: the scripted replies were sent on a 2.5-second timer, so they interrupted the agent's audio 4 times. Turn order was checked by hand from the transcript. Both follow-ups probed the metric, because the made-up answers never gave a number and `past_gaps` named the metric. That follows the prompt, but see finding 7.

## Findings that change the TDD (T2 onward)

1. **React SDK v1 needs a provider.** `useConversation()` must sit inside `<ConversationProvider>`. `startSession()` returns nothing; the conversation ID comes from `onConnect({ conversationId })` or `getId()`. TDD section 1 says `useConversation` only.
2. **Signed URL means WebSocket.** In the SDK types a `signedUrl` session is WebSocket only. WebRTC needs a conversation token from `GET /v1/convai/conversation/token`, which also returns the conversation ID. Phase 1 stays on signed URL plus WebSocket.
3. **There is no backchannel tool.** `soft_timeout_config` plays a filler ("Mm-hm.") while the model is slow after the user's turn has ended. It does not fire during a pause inside the user's answer. Mid-story pauses rely on `turn_eagerness: patient` and the `skip_turn` system tool, which the prompt tells the model to call. TDD section 3 "skip-turn or backchannel" should read "patient turn-taking plus skip_turn; soft timeout as a latency filler."
4. **Retention 0 works for the main path, with a short window.** The transcript is there right after the call, and ElevenLabs schedules deletion within minutes. The finish route should fetch right away, retry for up to about 30 seconds, then DELETE. Fallback 1 (retention 1 day) is not needed. If T3 ever fetches late, it gets a 404, so it should show "couldn't fetch this call" rather than fail silently.
5. **A signed URL is not single use.** Within its 15 minutes it can start more than one conversation. Locally that doesn't matter. For the demo (T8), the daily cap counts start-route calls, so a visitor could reuse one URL for extra calls. The 240 s max duration and the agent's `call_limits.daily_limit` are the backstop. Set the demo agent's `daily_limit` to the cap in T8, and note it in the TDD.
6. **`skip_turn` needs a tight rule and a short timeout.** In voice run 1 the model skipped the turn after a complete short answer, and the agent then waited out the full turn timeout in silence. The guide's prompt must limit `skip_turn` to clearly unfinished sentences, and the turn timeout is the cost of a wrong skip. TDD section 3 should record turn timeout 8 s.
7. **The browser sees the agent ID.** It is a query parameter inside the signed URL. That's fine because auth is required (check 1), but the TDD shouldn't claim the ID stays server-side.
8. **Every start leaves a vendor record, even refused ones.** Refused and override-blocked starts appear as "failed" or short conversations. Retention 0 removes them within minutes, but the finish route only deletes the calls it scores. Abandoned calls (tab closed mid-call) also rely on retention 0. State this in the privacy note (T9).
9. **Follow-up targeting can repeat a gap.** When the answer to follow-up 1 still lacks the metric, the model asks about the metric again rather than moving to the next missing part. Decide in T4 (eval) whether that is wanted. If not, add "never probe the same part twice" to the prompt.
10. **Client override flags.** By default the agent lets the client set `conversation.text_only`. Every other override is off. Harmless (it can only remove audio), so it was left as is.
11. **The rubric changed to PM behavioral criteria.** The guide's `required_parts` (TDD section 4) and the record's `gaps` (section 8) should become: headline (answer up front in one beat), clarity, structure (problem, action, result in order), length (about 2 minutes), approach (how, and why over alternatives), result (measurable, linked to the action), own_decision, tradeoff. The interviewer only probes content gaps (approach, result, own_decision, tradeoff, clarity). Headline, structure and length are scored after the call. This supersedes the metric-first follow-up order.

## Voice checklist (owner)

About 10 minutes. Use a made-up story. Open `http://127.0.0.1:3000/spike`, allow the mic, and click **Start**.

1. **2-minute answer.** Answer the question for a full 2 minutes, with at least two natural pauses of 3 to 5 seconds mid-story. Did the interviewer cut in before you finished? (yes or no, and roughly when)
2. **Skip-turn.** During one pause, did it stay silent or say something short and let you go on? Did "skip_turn" show under Tool calls?
3. **Pause feel.** After you finish, does the gap before the interviewer replies feel natural, slow, or awkward? Did you hear "Mm-hm." (the slow-model filler)?
4. **Follow-ups.** Were there at most 2, each aimed at something missing (metric, your decision, outcome, tradeoff)?
5. **`end_call`.** After you answer the 2nd follow-up, did it thank you and hang up on its own? Did "end_call" show under Tool calls?
6. **Typing.** During the call, type one reply in the box and send it. Did the interviewer respond to it?
7. Click **Fetch summary + delete** and paste the JSON it shows into chat (it has no transcript text, only counts). It deletes the call at ElevenLabs.

If the pause feels slow, I switch the agent to Haiku 4.5 (`create-agent.mjs --llm claude-haiku-4-5`) and you run steps 1 to 3 again.

### Voice run log

| Run | Setup | What happened | Change made |
|---|---|---|---|
| 1 | Sonnet 5.5, turn timeout 15 s, prompt: "if the candidate pauses mid-story, call skip_turn" | About a 25-second answer, then a pause. At 30 s the model called `skip_turn` and stayed silent. The owner ended the call at 40 s, before the 15 s wait ran out, so no follow-up and no `end_call`. No cut-in | Prompt: call `skip_turn` only when the last sentence is clearly unfinished, otherwise treat the answer as done. Turn timeout 15 s to 8 s, so a wrong skip costs at most 8 s of silence |
| prompt v2 | Sonnet 5.5, turn timeout 5 s (owner's choice). Prompt rewritten to PM behavioral criteria: one-beat headline, easy to follow, problem then action then result, about 2 minutes. Follow-ups go after content gaps in this order: approach and technical detail, result, own decision, tradeoff, clarity. Never the same gap twice. Delivery is judged after the call, not during it | Run 2 (owner): follow-ups were high quality. The interviewer came in about 2 s after the owner stopped talking, which felt reasonable. Transcript lines appeared faster than in run 1. No cut-in reported. The owner ended the call, so `end_call` wasn't reached. The answer was shorter than 2 minutes, and typing wasn't tried | Decision: keep Sonnet 5.5. A 2 s gap feels natural, so no Haiku 4.5 switch |
| 3 (owner) | Prompt v2, turn timeout 5 s | Long answer with a mid-sentence pause: it waited, no cut-in. After the 2nd follow-up it thanked the owner and hung up by itself (`end_call`). A typed reply to the 1st follow-up got no response | Repro with a scratch WebSocket client streaming silent or noisy mic audio: the typed `user_message` got a reply within about 2 s both times, so typing works during a voice call. The cause is still open: either `skip_turn` on an unpunctuated typed answer, or sending while the agent was talking. The spike page now shows interruptions to tell these apart |

### Owner results

See the voice run log above (runs 1 to 3).
