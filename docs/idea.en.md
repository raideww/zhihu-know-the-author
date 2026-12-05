# Product overview: Know the Author

[中文](idea.md) · **English** · [Back to home](../README.en.md)

## In one line

When reading advice on Zhihu, one click shows **who is saying it**: an ordinary user, a professional, or a business or organisation that sells something, plus the evidence.

## User and scenario

- **User:** someone researching study abroad, shopping, medical or legal questions on Zhihu, where trusting the wrong person costs money or health.
- **Scenario:** a top answer in a thread recommends a study-abroad agency. Is this a former student sharing experience, or the agency's consultant?

## What the MVP does now

1. Under every answer on a Zhihu question page (including answers loaded while scrolling), the extension adds a "查看作者背景" (check the author) button.
2. On click, it reads the author's profile (badges, bio, organisation flag) and last 20 answers.
3. Code counts first: how many answers have product cards, contacts (WeChat / QQ / phone / e-mail) or external links, which brand or organisation names repeat, how concentrated the topics are.
4. DeepSeek gets these numbers and returns the author type, confidence and one-line reason, e.g. "17 of 20 answers link the same form, UNILINK mentioned 17 times".
5. The card shows the type, the reason, 2–4 signals and a link to the profile. Author data and verdicts are not saved locally; they stay in extension memory for 10 minutes.
6. In Zhihu Zhida, every cited author gets a "背景" (background) tag next to their name, and all cited authors are listed under the answer; a click runs the same analysis.

Try it on 26 real cases in the [live demo](https://know-the-author.pages.dev/play); the verdicts come from the same code as the extension.

## Role of AI

Code does the counting. AI does one job: put badges, bio and counts together, decide whether the signals mean a commercial stake, and explain it in one sentence with numbers. A professional background alone is not a stake; the model chooses only among the 4 types (fewer than 5 answers and no commercial signals defaults to "ordinary user" with low confidence if uncertified, never "cannot tell"). Keyword rules gave many false positives in validation (see [expert badges](validation/02-expert-badges.en.md)), so the stake is judged by AI in context.

## Value for Zhihu

- Zhihu already has badges and product cards, but on the answer page users cannot see what the author usually does. The extension condenses the author's public history into one line.
- No single score and no hidden answers: only facts that can be checked, with a link to the author's profile.
- **Not against promotion, against hidden promotion.** Openly commercial accounts and answers with product cards show as usual; the extension only makes identity visible. What gets caught is the ad posing as a "former student" or "self-learner", which drags down trust in every answer, including honest paid partnerships.
- Zhida's answers are built from cited answers. When the source authors are visible, Zhida's answers become more trustworthy too.

## Next steps

1. Certificate fit: does the badge's field match the question's field (a doctor answering a legal question, etc.).
2. Show the same facts next to search results.
3. A summary for a whole thread, e.g. "19 of 35 answers have product cards".
4. Move to authorised Zhihu Open Platform APIs (today we use the web app's internal APIs).
5. Larger accuracy and user tests; thresholds are in [Validation](validation/README.en.md).
