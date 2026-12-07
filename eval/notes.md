## Reading run 1

Adaptive won under the declared rule, so the prompt was not changed and there is no run 2. Read the headline with these caveats:

- **The fixed baseline is close to zero by definition.** The judge (and the hand labels) count a follow-up as generic if it "would fit almost any answer". Every fixed probe is a stock question, so the judge labeled all 12 generic. In one case the stock question did point at the real hole: a02 is missing a result, and its fixed probe was "How did you measure success?". A looser reading puts fixed at 1/12. The rotation sent the result-shaped probes ("What was the impact?", "How did you measure success?") mostly to answers that already had a clear result, which is the cost of asking the same question every time.
- **Both tradeoff misses are a gap in the test set, not the prompt.** a04 and a12 were written to be missing a tradeoff, with the result marked strong. The interviewer instead asked whether the lift was measured against a control group. The judge agreed that this was a real weakness: the result was not clearly tied to the action, and result comes before tradeoff in the probe order. So the interviewer followed its rules on answers that turned out to have two gaps.
- **One real miss.** a08 was written to be missing clarity (fan-out, p99, QPS and hot shard are never explained). The interviewer dug into a detail of an approach that was already strong, and the judge labeled it generic. Clarity is last in the probe order, and a technical answer full of jargon is where that order hurts most.
- **The known-gap hit rate is 9/12 by code and 9/12 by the judge, and the judge's named gap matched the interviewer's own targeted_gap on 12/12.** So the interviewer reports the gap it is actually chasing.

## Reading the agreement

**Follow-ups.** The judge agrees with the hand labels on 19 of 20. The one split is the a08 adaptive follow-up, which asks how the follower threshold was chosen. The hand label counts it as targeting approach; the judge calls it generic because that answer's approach was already strong. By hand, adaptive targets a real gap on 10/10 and fixed on 0/10, so the headline holds under human labels too. Two hand notes say a stock probe ("How did you measure success?", "What would you do differently?") is still a fair question a real interviewer would ask. "Generic" here means it doesn't aim at this answer's hole, not that it's a bad question.

**Grading.** Exact agreement is 45/70 (64%). Criteria under 70% are approach (50%), headline, structure and tradeoff (60% each). The pattern is one-directional:

- **The grader is about one level more lenient.** Of 25 disagreements, the model is higher than the hand label on 21 and lower on 4. Hand labels used "missing" 18 times; the grader used it 5 times. Only 2 of 70 cells are strong vs missing.
- **Most of the gap sits in the four weaker answers.** g03 (a long, rambling setup) differs on all 7 criteria, g06 (dense jargon) on 5, and g07 and g09 (thin answers) on 3 each. The strong answers (g01, g08) and the clearly weak g02 agree on all but 2 cells. The grader separates good from bad but softens the bottom end.
- **Likely cause: the "missing" anchor.** The rubric defines strong and partial for each criterion, but missing is only "neither of the above". With nothing concrete to match, the grader falls back to partial. A fix to try in a later ticket is a specific missing anchor per criterion in the guide (for example, own_decision missing: "only 'we' and 'the team'; no personal call stated"), then re-run `npm run eval -- grading` against the same labels.
- **Some splits are judgment calls in the labels.** A few hand labels are stricter than the rubric's wording (for example g03 own_decision is "missing" though the answer says "I chose the listing tool", and g04 result is "missing" though it gives a 20 percent lift). The labels were not changed after seeing the model's grades, so the numbers above are as labeled.

**Commit IDs.** Run 1 and the grading run record commit `fb463ad`, the branch before it was rebased onto main. The same eval code and data are `6e64dba` on main; the rebase only merged `package.json` with T3.
