# Know the Author: the full cycle and prior art

[中文](cycle-and-prior-art.md) · **English** · [Back to home](../README.en.md)

Date: 03.12.2026. Status: spec plus research notes, before the 05–07.12 submission.

## Pain
On any Zhihu question (knee pain, university admission, a purchase), the reader gets a set of voices but can't tell who is speaking (patient, doctor, clinic, agency, student) or how that author usually answers. For example, one author may steer every answer to the same clinic or brand.

## Ideal cycle
| # | Step | What the user sees | Now |
|---|---|---|---|
| 0 | Ask on Zhihu as usual | nothing new | ✅ |
| 1 | Make-up of the answers | a line above the answers, e.g. "18 answers: 7 personal experience · 4 specialists · 5 tied to clinics/agencies · 2 unclear", plus a badge under each answer | ❌ |
| 2 | Evidence card per author | type + pattern ("leads to the same clinic in 14 of 20 answers", WeChat in bio) + confidence | 🟡 type and reason exist; the pattern is not highlighted |
| 3 | Summary of what's said | what independent voices say vs. interested ones, and where they disagree | ❌ |
| 4 | The user decides | we show whose voice it is; we don't give advice | ✅ by design |
| 5 | Feedback | a "model got it wrong" button that adds the case to the case set | ❌ |

Before submission:
- Highlight the pattern line in the card.
- Build step 1 only if there's time (cache plus parallel calls).
- Pitch the whole cycle: steps 0–2 live, steps 1 and 3 as the roadmap.
- Use 3 cases from different domains.

## Research: verdicts
Rungs: 1 = our data, 2 = primary source, 3 = practitioner with numbers, 4 = consensus, 5 = one person's opinion.

1. **The pain is real: soft ads crowd out real answers on Zhihu.** Verdict: *consensus, unmeasured at scale*.
   - A 24.08.2026 write-up found that a Lucidchart question on Zhihu had no real answers, only competitors' promotional posts. https://post.m.smzdm.com/p/agg4rdo3/ (rung 3, one case)
   - Zhihu threads on the 315 "AI投毒" / GEO story say there is an industry that makes paid placement in AI answers look organic. https://www.zhihu.com/question/2016626718161465398 , https://www.zhihu.com/question/2016981407864414269 (rung 4; the primary CCTV source was not checked)
   - Our own data: 26 real cases, 23 called correctly (rung 1).

2. **The law requires an "ad" label, but it depends on the author declaring it.** Verdict: *proven (the rule exists)*.
   - 互联网广告管理办法, art. 9, in force since 01.05.2023: an ad must be identifiable as an ad. https://www.shyp.gov.cn/shypq/yshj-zcjd/20230403/425405.html (rung 2)
   - Undeclared ads are exactly the gap our tool targets.

3. **Does Zhida / Zhihu AI already do this?** Verdict: *no data that it does*.
   - Since 27.11.2026, AI answers built on Zhihu content (the Zhihu × DeepSeek partnership) show the source, title, snippet and creator info, and link to the original. https://www.zhihu.com/question/2109594972236112069/answer/2109693772074440342 (rung 4, users' description of the feature)
   - So Zhida shows **who** by name. I found nothing showing that it flags an author's **interest** (ties to a brand, clinic or agency) or the author's pattern across their own answers.
   - Absence in search ≠ proof. Check by hand in Zhida (see below).
   - An opinion piece argues that AI picks up repeated soft ads as "consensus". https://zhuanlan.zhihu.com/p/2088576644713803791 (rung 5, hypothesis)

4. **Prior art in other places.**
   - **Ground News** shows how coverage splits across sources by bias ("blindspot"). It's the closest analogue to step 1, it's still running, and it charges a subscription. https://ground.news/app/rating-system
     - Main criticism: "who covered it ≠ what's true". https://matthewfacciani.substack.com/p/why-i-no-longer-recommend-ground
     - This fits our step 4: we don't judge truth, we show the voices.
   - **Fakespot** analysed the authenticity of reviews and was shut down on 01.07.2025. Mozilla cites an unsustainable model. https://blog.mozilla.org/en/mozilla/building-whats-next/ (rung 2)
     - Lesson: a free tool with an expensive per-request pipeline dies. We need caching per author.
   - **Community Notes on X**: after a context note is attached, reposts drop 46.1% and likes 44.1% (PNAS 2025). https://www.pnas.org/doi/10.1073/pnas.2503413122 (rung 2)
     - So a context label next to a post does change behaviour.
   - I found no Zhihu-specific author-check tool. Verdict: *no data*, which doesn't prove the niche is empty.

## So what to do
- **The concept is needed, and it doesn't duplicate Zhida.** Zhida answers "who wrote this"; we answer "what is this author's interest and pattern". The pitch line: "Zhida cites sources, we show which of them are interested."
- **Strongest move for Zhihu judges:** put our badge on the sources Zhida cites (`zhida.js` already exists). That turns us from a competitor into a missing layer of their product.
- **A check before 05.12, by hand, ~30 min:** take 5 shopping or medical questions in Zhida and run our model on every cited author.
  - If ≥1 cited source per question comes out as seller or agency, that number is the headline argument for the pitch.
  - If almost none do, the Zhida angle is weak: pitch only the question page.
  - **Already partly done (rung 1):**
    - Validation 04 covered 5 Zhida questions on headphones, a laptop, an air fryer, a UK master's agency, and grad school vs. a job. Of the 18 cited authors, 12 were commercial by page facts. 9 of those 12 had ≥4 product cards in their last 20 answers; the 6 controls had 0. `docs/validation/04-live-ilya-topics.md`
    - Validation 05 ran the model on 19 real authors and got 18/19 right, including 13/13 promotional authors. `docs/validation/05-prompt-eval.md`
    - Gaps:
      - No per-question split, so "≥1 per question" is not proven.
      - No medical questions.
      - The data covers shopping and education only.
- After the hackathon: the step 5 button and the case set, which also guard against the model hallucinating.

## To decide at the team meeting (04.12, 11:00)
1. **Pitch framing:** Do we position ourselves as "the missing layer of Zhida" (our badge on the sources Zhida cites), or only as the question page?
2. **Scope before 05.12:**
   - Highlight the pattern line in the card (step 2). This one is small.
   - The composition line above the answers (step 1): build it now (cache + parallel calls), or leave it on the roadmap?
3. **Medical check:**
   - Run 2–3 health questions in Zhida (~30 min, needs a DeepSeek key in `config.local.json`), or
   - Drop the knee example and use headphones or the agency case, which 04/05 cover.
4. **Per-question count:** Recount 04 by question so we can say "≥1 interested source in every question", or keep the overall 12/18?
5. **Three demo cases from different domains:** which ones?
6. **Who does what** before 05.12, and who records the pitch.
7. **Demo game score pill (`play.js`, Ilya's file):**
   - Picking "Likely an agency" when the answer is "Seller / brand" shows a green "You got it".
   - That is correct by the rule (both count as promoting), but it looks like a bug.
   - Keep the scoring and change the pill to "Promoting ✓ · exact type ✗"?
