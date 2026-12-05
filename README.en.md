# Know the Author · 知其人

> When you read advice on Zhihu or Zhihu Zhida (now AI Kanshan in the Zhihu app), see **who is saying it** at a glance: are they certified, does the certificate fit the question, and do they have a stake.
>
> Zhihu Hackathon S3 entry. **Not an official Zhihu product.**

[中文](README.md) · **English**

[Live demo](https://know-the-author.pages.dev) · [Demo video](https://know-the-author.pages.dev/know-the-author-demo.mp4) · [Product overview](docs/idea.en.md) · [MVP test](docs/mvp-test.en.md) · [Validation](docs/validation/README.en.md)

**Track:** AI × Knowledge & Exploration · **Team:** Hollows

<p align="center"><img src="demo/site/img/on-zhihu.jpg" width="560" alt="The author card under a Zhihu answer: business or brand, with the product card and the WeChat contact in the bio as evidence"></p>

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

**The rules require disclosure; the page doesn't show it.** China's *Online Review Activity Rules* (《网络测评活动规范》, CAC and SAMR, June 2026), Art. 3: reviewers who are commissioned, sponsored, or have an interest in the reviewed product must disclose it prominently ([Xinhua](https://www.news.cn/20260608/d07a75611643461c89963889783f8d5f/c.html)). When there is no disclosure, readers have to dig through the author's profile themselves; Know the Author does that for them and shows the evidence.

**Users have asked for this.** In the repo of the popular 知乎增强 userscript, a user asked for a way to "filter out marketing accounts' answers" with hand-written keyword rules (e.g. hide authors whose bio contains 考研) ([XIU2/UserScript #431](https://github.com/XIU2/UserScript/issues/431), 2024-02-13). Keywords also hit students and doctors; we hide nothing and show the evidence instead. This is evidence of demand, not of effect.

## Solution

A browser extension that shows **facts** about the author next to Zhihu answers, search results and Zhida sources, with no single trust score:

1. **Expert or not:** certificate, verified workplace, or "claims a title without a certificate".
2. **Right field:** does the certificate's field match the question's field.
3. **Stake:** product cards, or funnelling readers to their own WeChat, official account, clinic or law firm (judged by AI in context, not by keywords).

**How this differs from other credibility tools:** they check whether *the statement* is right; we check whether *the person saying it* is selling. A content check reads the passage; Know the Author reads the author's last 20 answers for product cards, funnels and repeated brands, right on the Zhihu or Zhida page you are reading, with no copy-paste into another app. The two stack: a well-written answer can still come from someone with a stake.

**Status (2026-12-05):** Zhihu question pages: every answer gets a "查看作者背景" (check the author) button, and "全部分析" (analyse all) at the top checks every author at once: it shows the share of each author type, and 「各类作者怎么说」 (what each type says) summarises the views per author type, every point linking to the original answer. The extension reads the author's profile and last 20 answers, counts product cards, contacts, external links and repeated brands in code, then DeepSeek returns the author type (ordinary user / professional / business or brand / likely organisation), a one-line reason with numbers, and whether the certificate fits the question. **Zhihu Zhida:** every cited author's name gets a "背景" (background) tag, and a panel under the answer lists all cited authors; clicking runs the same analysis. Labels in search results are not built yet.

<p align="center"><img src="demo/site/img/voices-demo.jpg" width="560" alt="Analyse all on a question page: the share of each author type and what each type says, every point linking to the original answer"></p>

See [docs/idea.en.md](docs/idea.en.md).

## Try it

**Jury build (no API key needed):**

1. Download `know-the-author.zip` from [know-the-author.pages.dev](https://know-the-author.pages.dev/#install) and unzip it; you get a `know-the-author` folder with `manifest.json` directly inside.
2. Chrome: open `chrome://extensions`, turn on Developer mode, click "Load unpacked". Edge: open `edge://extensions`, turn on Developer mode, click "Load unpacked". Pick the `know-the-author` folder. Keep Developer mode on while you try it.
3. Log in to Zhihu, open any question and click "查看作者背景" under an answer or "全部分析" at the top; or ask a question on [Zhida](https://zhida.zhihu.com) and click the "背景" tag next to a cited author. The jury build calls DeepSeek through our server.

No install? The [Play page](https://know-the-author.pages.dev/play.html) runs the same extension code on recorded verdicts.

**From source (developers):** `git clone` the repository, load the folder as in step 2, and enter your own DeepSeek API key ([platform.deepseek.com](https://platform.deepseek.com)) on the extension's options page.

Development notes: [docs/dev/README.md](docs/dev/README.md).

## How we validated

| Test | Status | Result |
|---|---|---|
| [Kill-test: trying to disprove the idea](docs/validation/01-kill-test.en.md) | ✅ done | 0 of 4 attacks succeeded (A3 spot-checked 2 / 10) |
| [Expert badges: medicine and law](docs/validation/02-expert-badges.en.md) | ✅ done | badges are rare, hidden in search, sometimes off-topic |
| [MVP test: author type](docs/mvp-test.en.md) | ✅ first round done | 17 authors: commercial 6 / 6 caught, ordinary 0 / 8 mislabelled; median wait 6.7 s |
| [MVP field test: 5 new threads](docs/validation/03-mvp-field-test.en.md) | ✅ done | 29 authors: commercial 8 / 10 caught, ordinary 1 / 18 mislabelled; median 7.5 s; 2 bugs found |
| [Live check: 125 authors cited by Zhida](docs/validation/06-live-125.md) | ✅ done | 117 scored: with the fixed rules (run 6, 05.12) the AI agrees with the hand check on whether the author sells for 109 (93%) and catches 48 of 49 sellers; the first run was 98 (84%). The rules were tuned on these same authors, so 93% is optimistic and new authors are not tested yet. Of the 8 disagreements left, a hand review found 4 where the AI was right and our label was wrong. Note: the test read the full cited answer; on Zhida the extension currently reads only the citation snippet |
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
- No test on real user decisions yet.
- Professionals who sell their own courses or services may be labelled as promotion (1 / 18 ordinary users misjudged in the field test); the card always shows its signals and a profile link so users can check.
- We use the Zhihu web app's internal APIs (including Zhida's non-public one); a real launch needs authorised Zhihu Open Platform APIs.
- The MVP takes 2–16 s per author (median 6.7 s), mostly model reasoning; nothing about an author is saved: data and verdicts stay in the extension's memory for 10 minutes.
- We cannot verify a certificate itself, only what Zhihu publicly shows.
- "Right field" is judged by the AI and not validated separately; the "stake" judgement is tested on 163 authors (17 + 29 + 117), see [Validation](docs/validation/README.en.md).

## Team

| Member | Role |
|---|---|
| Amir | Product and extension: Zhihu / Zhida data, analysis flow, jury proxy |
| Tarlan | UI and site: card design, landing page, Play page, demo video |
| Ilya | Prompt and validation: AI rules, signal counting, the 125-author live check |

## License

[MIT](LICENSE). Not affiliated with Zhihu. Zhihu and related marks belong to their owners.
