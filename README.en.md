# Know the Author · 知其人

> When you read advice on Zhihu or Zhihu Zhida, see **who is saying it** at a glance: are they certified, does the certificate fit the question, and do they have a stake.
>
> Zhihu Hackathon S3 entry. **Not an official Zhihu product.**

[中文](README.md) · **English**

[Live demo](https://know-the-author.pages.dev) · [Product overview](docs/idea.en.md) · [MVP test](docs/mvp-test.en.md) · [Validation](docs/validation/README.en.md)

![Author card under a Zhihu answer: business or brand, medium confidence, a reason with numbers](demo/site/img/on-zhihu.jpg)

*The card after clicking "查看作者背景" under a Zhihu answer (author name and WeChat ID blurred).*

**Track:** AI × Knowledge & Exploration · **Team:** Hollows

---

## Problem

In shopping, medical and legal questions, a wrong answer costs money or health. Users see the answer, not the person behind it. We measured this before writing code (kill-test pass/fail criteria were fixed **before** the test; the expert-badge checks were written before the run):

| Finding | Result | Source |
|---|---|---|
| Zhida shopping answers citing portal rankings or affiliate posts | **20 / 20** answers | [Kill-test](docs/validation/01-kill-test.en.md) |
| Zhida warning on its own that a source is an ad | **0 / 20** | same |
| Robot vacuum: of 5 recommended models, backed by an author without product cards | **0 / 5** | same |
| Medical search results whose author has a physician certificate | **4 / 51** results (~8%) | [Expert badges](docs/validation/02-expert-badges.en.md) |
| Results whose author claims to be a doctor with no certificate | ~**10 / 51**, more than the certified ones | same |
| Certificate outside the question's field (a lawyer and a CPA on sleeping pills, a proctologist on gastric cancer, a urologist on H. pylori) | 2 of 6 threads, plus 1 case in search | same |
| Certificate visible in search results and in Zhida's source panel | **No**, only on the answer page | same |

Zhihu gives every certified author the same check mark. What users actually need, whether the author fits the question and whether they gain from the advice, is not on the page.

## Solution

A browser extension that shows **facts** about the author next to Zhihu answers, search results and Zhida sources, with no single trust score:

1. **Expert or not:** certificate, verified workplace, or "claims a title without a certificate".
2. **Right field:** does the certificate's field match the question's field (experimental, see below).
3. **Stake:** product cards, or funnelling readers to their own WeChat, official account, clinic or law firm (judged by AI in context, not by keywords).

**MVP status (2026-12-04):** the Zhihu question page part works. Every answer gets a "查看作者背景" (check the author) button: the extension reads the author's profile, last 20 answers and last 10 articles, counts product cards, contacts, external links and repeated brands in code, then DeepSeek returns the author type (ordinary user / professional / business or brand / likely organisation), a confidence level and a one-line reason with numbers. If the model's reply is broken, the card shows "分析失败，请重试" (analysis failed, retry) instead of a type. **Zhihu Zhida (2026-12-02):** in a Zhida answer every cited author's name gets a "背景" (background) tag, and a panel under the answer lists all cited authors (headline, followers, times cited). Clicking runs the same analysis; all tags for that author update together. When the author has a certificate, the card shows "认证与问题：对口 / 跨领域" (certificate vs question: fits / other field); this is experimental and its accuracy is not tested separately. Labels in search results are not built yet.

See [docs/idea.en.md](docs/idea.en.md).

## Try it

1. Get the repository: `git clone https://github.com/raideww/zhihu-know-the-author.git`, or Code → Download ZIP and unzip.
2. In Chrome / Edge / Helium open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick the repository folder.
3. On the extension's options page enter your own DeepSeek API key ([platform.deepseek.com](https://platform.deepseek.com)). Judges can use the jury zip from the submission materials instead: it is wired to our proxy and needs no key; unzip it and load it as in step 2.
4. Log in to Zhihu, open any question and click "查看作者背景" under an answer; or ask a question on [Zhida](https://zhida.zhihu.com) and click the "背景" tag next to a cited author.

Development notes: [docs/dev/README.md](docs/dev/README.md).

## How we validated

| Test | Status | Result |
|---|---|---|
| [Kill-test: trying to disprove the idea](docs/validation/01-kill-test.en.md) | ✅ done | 0 of 4 attacks succeeded (A3 spot-checked 2 / 10) |
| [Expert badges: medicine and law](docs/validation/02-expert-badges.en.md) | ✅ done | badges are rare, hidden in search, sometimes off-topic |
| [MVP test: author type](docs/mvp-test.en.md) | ✅ first round done | 17 authors: commercial 6 / 6 caught, ordinary 0 / 8 mislabelled; median wait 6.7 s |
| [MVP field test: 5 new threads](docs/validation/03-mvp-field-test.en.md) | ✅ done | 29 authors: commercial 8 / 10 caught, ordinary 1 / 18 mislabelled; median 7.5 s; 2 bugs found |
| [Live check on Ilya's topics: data layer](docs/validation/04-live-ilya-topics.en.md) | ✅ done (no AI) | commercial 10 / 12 visible on the open page, control 0 / 6; the 3 problems found are fixed |
| [Prompt evaluation: 26 cases + 19 live authors](docs/validation/05-prompt-eval.en.md) | ✅ done | cases 26 / 26 (the prompt was edited on these cases); live authors not used for tuning 18 / 19 |
| [Accuracy and user tests](docs/validation/README.en.md#planned-tests) | thresholds fixed | — |

Rule: write the threshold and "what we do if it fails" first, then run the test. Publish results either way.

## Zhihu APIs used

| Endpoint | Purpose | Used by |
|---|---|---|
| `/api/v4/members/{token}` | author profile, badges (`badge_v2`), organisation flag | extension |
| `/api/v4/members/{token}/answers` | the author's last 20 answers | extension |
| `/api/v4/members/{token}/articles` | the author's last 10 articles (columns) | extension |
| DeepSeek `chat/completions` | author type and reason | extension |
| `/api/v4/search_v3` | authors and badges in search results | validation |
| `/api/v4/questions/{id}/answers` | author, badge and follower count per answer | validation |
| Zhida `/ai_ingress/session/{id}/list` | sources cited by a Zhida answer and their authors (not a public API) | extension |
| Zhida web page | list of sources cited by an answer | validation |

The extension sends requests with the user's logged-in Zhihu account (on Zhida, Zhihu API requests go through the extension's service worker), at most 1 per 1.5 s, and pauses for 15 minutes after a 403.

## Limitations

- Small samples: 6 questions and 3 searches for medicine and law; 20 shopping questions with 1 deep dive.
- No field test on real user decisions yet.
- The MVP takes 2–16 s per author (median 6.7 s), mostly model reasoning; the same author is cached for 24 hours.
- We cannot verify a certificate itself, only what Zhihu publicly shows.
- Author-type accuracy so far comes from development checks only: 26 / 26 is on the same cases the prompt was tuned on, and the 18 / 19 labels were set by one person. An independent test with two blind labellers has not run yet.
- "Right field" accuracy is not tested yet; we do not present it as a finding until it passes.

## Team

| Member | Role |
|---|---|
| Tarlan | UI and design: the card, landing page, demo game |
| Amir | Engineering: data fetching, cache, proxy, demo engine |
| Ilya | AI and validation: prompt, signal rules, checks on live authors |

## License

[MIT](LICENSE). Not affiliated with Zhihu. Zhihu and related marks belong to their owners.
