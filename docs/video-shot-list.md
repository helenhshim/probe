# 60-second video: shot list

Goal: show the loop (question, answer, adaptive follow-up, graded result) and one line on the eval. Keep it plain and honest. About 60 seconds.

## Rules for what appears on screen

- Answer with a made-up story. Never a real project, company, teammate or employer. Suggested script below.
- Use made-up names only (for example "the Atlas project", "my teammate Sam").
- Before recording: use a fresh history file (`HISTORY_PATH=/tmp/demo-history.json npm run dev`) so no real past sessions or gaps show up.
- Hide the browser's bookmarks bar, other tabs, notifications and the menu bar clock/user name. Do not show `.env.local`, the ElevenLabs dashboard or any terminal that prints keys or agent IDs.
- Check the first frame and the last frame for anything personal before posting.

## Shots

| Time | On screen | Say or show |
|---|---|---|
| 0:00 to 0:06 | Title card or the README top, then the app start page | "Voice Mock Interviewer: practice a behavioral PM interview out loud and get pushed on what's actually missing." |
| 0:06 to 0:14 | Click Start, allow the mic, the agent asks the question | Let the agent's question play: "Tell me about a time you made a call your team disagreed with." |
| 0:14 to 0:30 | You answer out loud (about 12 to 15 seconds of the made-up story) | Keep it short and slightly incomplete on purpose, for example no clear result. |
| 0:30 to 0:38 | The agent asks an adaptive follow-up | It should go after the missing piece, for example "How did you know the call worked?" Answer in one sentence. |
| 0:38 to 0:50 | The result view appears: the 8 criteria with strong, partial or missing and a quote each | Scroll slowly. Say: "It grades the answer on 8 criteria, with evidence, and tells me the one thing to fix next." |
| 0:50 to 0:57 | Cut to the README eval table | "I measured this: adaptive follow-ups hit a real gap 11 of 12 times against 0 of 12 for stock questions. The grader is about one level too lenient on weak answers, and the README says so." |
| 0:57 to 1:00 | End card with the repo name | "Code and eval are in the repo." |

## Made-up answer to read (adjust freely)

"On the Atlas project, my team wanted to ship the new onboarding to everyone at once. I thought we should test it with a small group first, because the last big launch had confused people. I wrote a one-page case for a two-week pilot and walked Sam and the engineers through it. We agreed to pilot. [Pause, stop here so the agent probes the missing result.]"

Follow-up answer: "The pilot group finished setup faster than the control group, so we rolled it out."

## After recording

- Watch it once with the sound off and once with it on, looking only for personal details.
- Add the video link (and a screenshot of the result view) near the top of the README, under the intro bullets.
