# Grading labels (blind)

Grade each answer's 7 criteria in `eval/grading_labels.csv` as `strong`, `partial` or `missing` (s, p, m also work).
Do this before opening `results.md`, `grading_results.csv` or `runs/grading.json`. Length is graded by code, so it is not here.
Grade the answer as a whole main answer (there are no follow-ups). Headline, clarity and structure are about how it is told; the rest are about what it says.

## Rubric (guide v3)

- **headline**: Answers the question asked, up front, in one clear beat: what they did and how it turned out.
  - strong: The first 1 or 2 sentences answer the question asked and state the outcome.
  - partial: The answer comes, but only after setup, or it skips the outcome, or it drifts from the question.
  - missing: neither of the above.
- **clarity**: Explains the concept so someone outside their team or domain can follow it. Plain words, little jargon.
  - strong: Plain words throughout; any key term is explained in a phrase.
  - partial: Mostly followable, but one key term or step is jargon or skipped.
  - missing: neither of the above.
- **structure**: The problem and why it mattered, then what they did and how, then the result.
  - strong: Problem, action and result all present and in that order, with no backtracking.
  - partial: All three present but out of order or tangled, or one is very thin.
  - missing: neither of the above.
- **approach**: The approach they chose, why it beat the alternatives, and the key technical or product details.
  - strong: Explains how they solved it, names at least one alternative and why theirs was better.
  - partial: Says what they did but not why, or names no alternative, or hand-waves the key detail.
  - missing: neither of the above.
- **result**: A measurable outcome, ideally a number, and a clear link between their action and the result.
  - strong: Names a number or concrete outcome and ties it to what they did.
  - partial: The outcome is vague ("it went well") or not tied to their action.
  - missing: neither of the above.
- **own_decision**: What they personally decided, as opposed to what the team did.
  - strong: Clearly says what they decided ("I decided", "I chose") and why.
  - partial: Mostly "we"; their own call is implied but never stated.
  - missing: neither of the above.
- **tradeoff**: What they gave up or what risk they accepted, and why.
  - strong: Names what they gave up or the risk they took, and why it was worth it.
  - partial: Hints at a cost or risk without saying what it was or why they accepted it.
  - missing: neither of the above.

## g01

**Question:** Tell me about a time you made a call your team disagreed with.

> I paused the launch of a new home screen on our recipe app over my team's objections, and the version we shipped two weeks later lifted saved recipes by 15 percent. The team wanted to ship on the date we'd promised marketing. I decided to hold it, because in the last round of user tests four of six people couldn't find their saved recipes, which is the main reason people open the app. I weighed shipping on time and fixing it after launch, but a confusing home screen on day one would have hit every user at once. I met with the designer and the two engineers, agreed on one change, a saved-recipes shortcut at the top, and gave them a firm new date. What I gave up was the marketing moment, the launch email went out late and got less attention, and I accepted that because a broken first impression is harder to undo. Saved recipes went up 15 percent in the first month.

## g02

**Question:** Tell me about a time you had to solve a problem with no clear owner or answer.

> So, um, this was a while ago. There was this thing with our notifications, our app sent a lot of them, and there was a lot of back and forth about whose job it was. Marketing sent some, the product teams sent some. And people were turning them off. We had some meetings about it. Eventually we made a kind of system where there was a limit on how many you could get in a day. I think it helped. People seemed happier with it, and marketing got used to it after a while.

## g03

**Question:** Tell me about a time you had to choose between two important things and could only do one.

> Okay, so to give some background, I was on the growth team for a used-furniture marketplace, and the team had a lot going on that year, we'd just reorganized, there was a new head of design, and we were also moving to a new analytics tool, which took a lot of everyone's time. And the company had set a goal around seller growth, but buyers were also a big focus because of the holiday season. So there were a lot of competing priorities. Anyway, the two things on the table were a seller listing tool that let people list from photos, and a buyer delivery-quote feature. Both had strong support. I chose the listing tool, because seller supply was the bottleneck, buyers were searching and finding nothing in a lot of cities. We built it so you take three photos and it fills in category, size and a suggested price. Listings per new seller went up 35 percent. I said no to delivery quotes for that half, which meant some buyers dropped off at checkout when they saw delivery costs late, and I accepted that because without supply there was nothing to buy. Oh, and before that, we'd tried a referral bonus for sellers, which didn't really work.

## g04

**Question:** Tell me about a time data changed your mind about a product decision.

> Data changed my mind about our onboarding quiz: I was sure a longer quiz would personalize the app better, the drop-off data showed it was losing a third of new users, and I cut it to three questions, which raised completed sign-ups by 20 percent. We decided as a team to test it after seeing the funnel. We ran a split test of the five-question version against three questions. The short version kept personalization almost as good, measured by how often people saved the first recommendations, and completed sign-ups went up 20 percent. We lost some detail about users' goals, which the content team used, and we accepted that because a user who quits at question four gives us nothing.

## g05

**Question:** Tell me about a launch that didn't go the way you planned.

> Our launch of group bookings on a fitness class app missed: we expected 10 percent of bookings to be group bookings and got under 1 percent. We built a flow where one person books for up to four friends and pays for all of them. It turned out people didn't want to front money for friends, so they didn't use it. My part in it was that I skipped testing the payment step with real users, because I thought it was a small detail. After we saw the numbers I talked to about a dozen users. Then we changed it so each friend gets a link and pays for their own spot, and group bookings went to 6 percent of all bookings within two months. The lesson I took: test the money step, it's never a small detail.

## g06

**Question:** Tell me about a time you got another team to do something they weren't planning to do.

> I needed the infra team to add a regional CDN edge for our video app's LATAM traffic, because rebuffer rate there was 4x NA and our TTFF was over 3 seconds. Their OKRs were about cost, not latency. So I built a model showing that lower rebuffer would cut CDN egress through fewer retries and ABR downshifts, which mapped to their cost OKR. I pitched it in their planning review, and they took it. We went with a single edge PoP instead of multi-region active-active, because the latter needed a full quarter. The cost was that we stayed single-region for failover, which I accepted because the PoP covered 80 percent of the affected sessions. Rebuffer in LATAM dropped 60 percent and egress fell 9 percent.

## g07

**Question:** Tell me about a technical tradeoff you made with your engineers.

> I worked with our engineers on how to add search to a small team wiki product. We went with the database's built-in text search instead of a separate search service. That was the tradeoff. It shipped in about three weeks, and users could search their pages. People used it a fair amount.

## g08

**Question:** Tell me about a time you made a call your team disagreed with.

> The headline is that I overruled my team on pricing for our photo-editing app, moved us from a one-time purchase to a subscription, and revenue per user tripled within six months. The team was against it. They believed, fairly, that our users hated subscriptions, and our reviews proved it, any app that switched got hammered. I decided to do it anyway, but in a way that answered their concern: everyone who already owned the app kept every feature they'd paid for forever, and only new cloud features were in the subscription. I picked that over a hard switch, which would have brought in more money faster but would have burned our most loyal users, and over staying one-time, which couldn't pay for cloud storage costs that grew every month. The cost was slower revenue growth in year one, since existing users had no reason to pay, and I accepted that to protect our rating. I walked the team through the storage cost curve, which was what changed most minds. Revenue per new user tripled in six months and our rating held at 4.7.

## g09

**Question:** Tell me about a time data changed your mind about a product decision.

> We were going to build dark mode for our budgeting app because it was the most requested feature. Then I looked at the support tickets and usage, and the real problem was people not understanding why their budget categories showed red. I changed course and we redesigned the category screen instead. I decided that because only a small group asked for dark mode but almost everyone opened the category screen every week. We didn't build dark mode that quarter.

## g10

**Question:** Tell me about a time you had to choose between two important things and could only do one.

> I had to choose between a referral program and fixing slow load times on our event ticketing site, and I chose load times. Here's how I thought about it. The referral program was a growth bet, and the sales team was excited about it, but our data showed that 25 percent of people who reached the checkout page left before it finished loading on mobile. That means we were already losing people who wanted to buy. So I decided to fix the leak before pouring more people in. I looked at two fixes: compress images and scripts on the existing pages, or rebuild checkout as a lighter separate page. I chose the rebuild, because compression alone only got us about a second in testing, and the rebuild got load time under two seconds. I said no to the referral program for one quarter, and I explained it to sales by showing them the drop-off numbers next to the referral program's forecast. The rebuild took six weeks. After launch, checkout abandonment on mobile dropped from 25 percent to 14 percent, and that added more ticket sales than the referral forecast had promised.
