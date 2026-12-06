# Follow-up labels (blind)

For each answer, read the answer, then label follow-ups A and B in `eval/hand_labels.csv`.
Do this before opening `results.md`, `results.csv` or `runs/`: they say which follow-up came from where.

Fill `label` (`targets_gap` or `generic`) and `gap` (approach, result, own_decision, tradeoff, clarity, or blank for none) for each row. These are the exact rules the judge was given:

- "gap": the part above that the follow-up asks the candidate to add or explain, or null if it asks about none of them.
- "label": "targets_gap" if that part is actually weak or missing in this answer, so the follow-up would draw out something the answer lacks. "generic" if it asks about a part the answer already covers well, asks about no part, or would fit almost any answer without pointing at a real hole in this one.

The parts a follow-up can probe:

- clarity: Explains the concept so someone outside their team or domain can follow it. Plain words, little jargon. Strong looks like: Plain words throughout; any key term is explained in a phrase.
- approach: The approach they chose, why it beat the alternatives, and the key technical or product details. Strong looks like: Explains how they solved it, names at least one alternative and why theirs was better.
- result: A measurable outcome, ideally a number, and a clear link between their action and the result. Strong looks like: Names a number or concrete outcome and ties it to what they did.
- own_decision: What they personally decided, as opposed to what the team did. Strong looks like: Clearly says what they decided ("I decided", "I chose") and why.
- tradeoff: What they gave up or what risk they accepted, and why. Strong looks like: Names what they gave up or the risk they took, and why it was worth it.

## a01

**Question:** Tell me about a time you made a call your team disagreed with.

> So the short version: I replaced our free trial with a discounted paid first month, my team pushed back hard, and paid conversion went from 4 percent to 7 percent in one quarter. This was at a home workout app. Most of the team wanted to keep the 14-day free trial because it drove sign-ups, and they were worried a paywall up front would kill growth. I decided to drop it anyway, because trial users who never paid were generating about 60 percent of our support tickets and almost none of our revenue. I sat down with the two engineers and the designer who disagreed most, heard them out, and agreed we'd check the numbers every week and roll back if revenue per visitor fell. Then we reworked onboarding and the pricing page and got it live. The tradeoff was real: top-of-funnel sign-ups dropped about 40 percent, and I accepted that because each visitor was worth more and support load fell by roughly a third. After the first month the people who had disagreed were the ones presenting the weekly numbers, which is how I knew the team was on board.

- **A:** What was the hardest part?
- **B:** You chose a discounted paid first month over alternatives like a shorter trial or a card-required trial, so why did that beat them, and what did you change in onboarding and the pricing page to make it work?

## a02

**Question:** Tell me about a time you had to solve a problem with no clear owner or answer.

> I took over a problem nobody owned: restaurant partners on our food delivery app kept getting menu prices out of sync with their in-store prices, and both the partner team and the catalog team thought it was the other team's job. I decided to own it myself, because customers were complaining and no one was going to pick it up. First I looked at where the mismatches came from. Most came from partners editing prices in their point-of-sale system and never touching our dashboard. There were two options: build a nightly sync with the three biggest point-of-sale systems, or add reminder emails asking partners to update our dashboard. I chose the sync, because reminders depend on busy restaurant owners doing extra work, and the sync fixes it without them doing anything. The engineers built the connector for the largest system first so we could learn before doing the other two. The tradeoff was that partners on smaller systems got nothing for a while, and I accepted that because the three big systems covered most of the partners with the problem. In the end it went pretty well and the partner team was happy with it.

- **A:** You said the sync "went pretty well" and the partner team was happy. What changed in the price mismatch rate or the customer complaints after the largest connector launched?
- **B:** How did you measure success?

## a03

**Question:** Tell me about a time you had to choose between two important things and could only do one.

> We had to choose between finishing offline mode for our note-taking app and rebuilding search, and we could only staff one that quarter. We went with search. The reason: search was used in about 70 percent of sessions, and it was the top complaint in reviews, while offline mode was requested loudly but by a small group of heavy travelers. The team looked at two ways to fix search, tuning the existing keyword index or moving to a new index that understood typos and partial words. We picked the new index, because tuning would only fix exact-match cases, and most failed searches in our logs were typos. We gave up offline mode for at least two quarters, and we knew we'd lose some of those travelers to a competitor. We explained that in a short note to the users who had asked for it, with a rough date. Search satisfaction in our in-app survey went from 3.1 to 4.2 out of 5, and searches that ended with no result clicked dropped by half, which we tied directly to the typo handling.

- **A:** You said "we went with search" and "we picked the new index", so what was your own role in the call to put offline mode on hold, and who, if anyone, disagreed with you?
- **B:** What was the impact?

## a06

**Question:** Tell me about a time you got another team to do something they weren't planning to do.

> I got our platform team to build shared address autocomplete for us, even though it wasn't on their roadmap, and it cut failed deliveries on our grocery app by 18 percent. Bad addresses were our biggest cause of failed deliveries, and every failed delivery cost us the order plus a refund. The platform team owned all the address services and had a full quarter planned. I decided this was worth pushing on, because fixing it in our own app alone would leave the other two apps with the same problem. I worked it with their lead and got it onto their plan. The tradeoff I made was giving up one of my own engineers to work on their team for six weeks, which slowed our own roadmap, and I accepted that because the fix would last longer if the owners of address data built it. Failed deliveries dropped 18 percent in the first two months, and the other two apps adopted it after us.

- **A:** You said you "worked it with their lead and got it onto their plan" even though their quarter was full. What specifically did you say or show them, and what did they drop or move to make room?
- **B:** How did you measure success?

## a07

**Question:** Tell me about a technical tradeoff you made with your engineers.

> We had to decide with the engineers whether to build real-time sync for our shared shopping list app or keep the simple refresh-on-open model. The team went with a middle path: sync on open plus push updates only when someone in the household checks off an item. Full real-time sync would have meant a persistent connection on every phone, which drains battery and would have taken about three months to build safely. Refresh-on-open was cheap but caused the main complaint, two people buying the same thing at the store. The push-on-checkoff approach covered that exact case, because the duplicate purchase only happens when one person checks something off while the other is shopping. It took five weeks. The team gave up live editing of item names and quantities, so if someone changes 'milk' to 'oat milk' the other phone sees it on the next open, and they accepted that because those edits were rare in the logs. Duplicate-purchase complaints dropped by about 80 percent the month after it shipped.

- **A:** You said the team went with push-on-checkoff as a middle path, so what did you personally decide or push for there, as opposed to what the engineers proposed?
- **B:** What was the impact?

## a08

**Question:** Tell me about a technical tradeoff you made with your engineers.

> I made the call to move our photo-sharing app's feed from fan-out on write to a hybrid with fan-out on read for high-follower accounts, and p99 feed latency went from 1.8 seconds to 400 milliseconds. The problem was that every post from a big account wrote to millions of timelines, so the write queue backed up and feeds went stale. We looked at three options: keep fan-out on write and add more workers, switch everything to fan-out on read, or go hybrid. I chose hybrid, because full fan-out on read would have spiked read QPS and blown our cache hit rate, while more workers just moved the backlog. Above a follower threshold we skip the write path and merge those posts at read time from a hot shard. The tradeoff was more complexity in the read path and a second code path to maintain, which I accepted because the stale-feed incidents were driving churn. After the change, p99 dropped to 400 milliseconds and stale-feed tickets went to near zero.

- **A:** You said accounts above a follower threshold skip the write path and get merged at read time from a hot shard. How did you choose that threshold, and how did you check it wouldn't just push the latency problem onto the read side?
- **B:** What would you do differently?

## a09

**Question:** Tell me about a time you had to choose between two important things and could only do one.

> I had to choose between launching our job board's employer analytics dashboard and fixing the application flow for job seekers on mobile, and I chose the mobile flow. I decided that because mobile was most of our applicant traffic, and the flow had a step where people had to upload a resume file, which most phones make painful. The analytics dashboard was something our sales team wanted to help close bigger employers. I compared two ways to fix the mobile flow: let people apply with a saved profile instead of a file, or add a cloud-drive picker for the upload. I chose the saved profile, because a picker still needs the person to have a resume file somewhere on their phone, and many didn't. The tradeoff was telling sales the dashboard would slip a quarter, which I knew would cost us at least a couple of big deals, and I accepted that because applicants are what employers pay us for in the first place. I explained it to the sales lead with the traffic numbers. The new flow got good feedback and things improved.

- **A:** What was the hardest part?
- **B:** You said the saved-profile flow got good feedback and things improved. What actually changed in mobile application completion or applicant volume after launch, and by how much?

## a10

**Question:** Tell me about a time you had to solve a problem with no clear owner or answer.

> Our travel booking app had hotel cancellation refunds taking up to 30 days, and nobody owned it: support blamed the payments team, payments said the hotel partners were slow to confirm. We picked it up as a team. The first step was mapping every refund from the last quarter, which showed most delays came from hotels that confirmed cancellations by email instead of through our partner tool. There were two ways forward: chase the hotels to use the partner tool, or refund customers up front once the cancellation was inside the free-cancellation window, and settle with the hotel later. The team went with refunding up front, because chasing hundreds of hotels would take a year and customers would still wait in the meantime. It meant taking on the risk of paying out refunds that a hotel later disputed, and the team accepted that because disputes were under 2 percent of cancellations in the data. Average refund time went from 30 days to 2, and refund-related support contacts fell by about 60 percent within six weeks.

- **A:** How did you measure success?
- **B:** You said the team picked this up and the team went with refunding up front; what did you personally decide or drive, and where did you have to push to get it there?

## a11

**Question:** Tell me about a launch that didn't go the way you planned.

> I launched a 'reorder your last meal' button on our meal-kit app, and it flopped: only 2 percent of users tapped it in the first month against a goal of 15 percent. Looking back, the miss was mine. I'd assumed people want to repeat meals, and I never checked that against how people actually used the app. When I dug in, I found most customers deliberately pick something new each week; variety was the reason they subscribed. So I decided to pull the button and turned the idea around into something that played to variety, and it worked out. The tradeoff was dropping work we'd already spent six weeks building and admitting to leadership that my bet was wrong, which I accepted because leaving a dead button on the home screen took space from things people did use. The replacement got about 20 percent of weekly users engaging with it, and average meals picked per order went up from 3.1 to 3.4. What I learned was to test the assumption before building the feature.

- **A:** What was the impact?
- **B:** You said you turned the idea around into something that played to variety. What exactly did you build, and why that over other ways of serving variety?

## a12

**Question:** Tell me about a time you got another team to do something they weren't planning to do.

> I got our data team to add event tracking for our podcast app's sleep timer, which wasn't on their plan, and it led to a change that raised listening time by 12 percent. We suspected the sleep timer was cutting episodes off early and hurting completion, but we had no events for it, and the data team owned all tracking. Their goal for the quarter was cleaning up the event catalog, so instead of asking for a favor I decided to frame it as part of their goal: I showed them the timer was one of the biggest untracked features, and I offered to write the event spec myself so their work was mostly review. I chose that over escalating to my director, because escalation would have gotten a yes but a grudging one. They shipped the events in two weeks. The data showed half of timer users fell asleep before it fired and lost their place, so I decided to add a 'resume where you dozed off' feature, and listening time for timer users rose 12 percent the month after.

- **A:** What would you do differently?
- **B:** You said listening time for timer users rose 12 percent the month after you added 'resume where you dozed off'. Did you test it against a control group, or compare before and after, and how sure are you the feature drove the lift?
