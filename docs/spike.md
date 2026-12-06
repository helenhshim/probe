# T1 spike results

Spike for TDD section 3 items marked **[spike]**. Run on the local agent (settings in [agent-settings.md](agent-settings.md)). Made-up answers only. No IDs or keys here.

How it was run:
- **Automated (text over WebSocket, no mic):** `node --env-file=.env.local scripts/spike/run.mjs`
- **Voice (by the owner, in the browser):** `npm run dev`, then open `http://127.0.0.1:3000/spike`

## Results

| # | Check | How | Result | Notes |
|---|---|---|---|---|
| 1 | Start with the agent ID only (no signed URL) fails | automated, A | _pending_ | |
| 2 | Dynamic variables (`question`, `past_gaps`) arrive with a signed URL | automated, B | _pending_ | |
| 2b | One signed URL starting a second call | automated, C | _pending_ | |
| 2c | Client prompt override refused | automated, D | _pending_ | |
| 3 | Transcript GET works with retention 0 | automated, E | _pending_ | |
| 4 | DELETE conversation works (GET after returns 404) | automated, E | _pending_ | |
| 5 | `end_call` fires after the 2nd follow-up | automated (text), then voice | _pending_ | |
| 6 | A 2-minute spoken answer is not cut off | voice | _pending_ | |
| 7 | Skip-turn on a mid-story pause | voice | _pending_ | |
| 8 | Sonnet 5.5 pause feels natural (else Haiku 4.5, logged) | voice | _pending_ | |
| 9 | `sendUserMessage` exists and works mid-call | SDK types + voice | Exists in `@elevenlabs/react` 1.25.1 `useConversation()` as `sendUserMessage(text)`; live behavior _pending_ | |

## Findings that change the TDD (T2 onward)

1. **React SDK v1 needs a provider.** `useConversation()` must sit inside `<ConversationProvider>`. `startSession()` returns nothing; the conversation ID comes from `onConnect({ conversationId })` or `getId()`. TDD section 1 says `useConversation` only.
2. **Signed URL means WebSocket.** In the SDK types a `signedUrl` session is WebSocket only. WebRTC needs a conversation token from `GET /v1/convai/conversation/token`, which also returns the conversation ID. Phase 1 stays on signed URL plus WebSocket.
3. **There is no backchannel tool.** `soft_timeout_config` plays a filler ("Mm-hm.") while the model is slow after the user's turn has ended. It does not fire during a pause inside the user's answer. Mid-story pauses rely on `turn_eagerness: patient` and the `skip_turn` system tool, which the prompt tells the model to call. TDD section 3 "skip-turn or backchannel" should read "patient turn-taking plus skip_turn; soft timeout as a latency filler."
4. **`retention_days: 0`** is not documented anywhere on the conversation pages; the result of check 3 decides between the TDD's main path and fallback 1.
5. _More from the runs below._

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

### Owner results

| Step | Result |
|---|---|
| 1 | _pending_ |
| 2 | _pending_ |
| 3 | _pending_ |
| 4 | _pending_ |
| 5 | _pending_ |
| 6 | _pending_ |
| 7 | _pending_ |
