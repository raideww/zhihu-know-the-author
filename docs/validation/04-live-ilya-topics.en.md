# 04 Live check on Ilya's topics: data layer without AI (2026-12-02)

[中文](04-live-ilya-topics.md) · **English** · [Back to validation](README.en.md)

**Question:** On the authors that 知乎直答 actually cites in Ilya's topics, does the code (`lib.js`) separate commercial and ordinary authors before the AI step? What breaks on live pages?

## Method

- **Sample:** 18 authors taken from the source lists of 直答 sessions on Ilya's questions (headphones for a dorm, a 6000 ¥ engineering laptop, air fryer with an oven, UK master's agencies, grad school vs work).
- **Labels set before collecting history**, from the cited answer and the signature only:
  - commercial (12): product cards in the cited answer, or a seller signature (带货, 专业销售笔记本, 合作看简介, 购机咨询), or a brand / agency account;
  - control (6): no cards, no links, no contacts, ordinary signature.
- **Data:** in a logged-in browser, the extension's own `lib.js` (commit 779f8b0) was loaded into the page and run on `/api/v4/members/{token}` and the last 20 answers, 1.5 s between requests, like the extension.
- **Not run:** the DeepSeek step (no key in this session). Expected labels for `test/e2e.js` are below.
- 66 cited answers were also read via `/api/v4/answers/{id}` to get the cited-answer facts.

## Results

| | Commercial (12) | Control (6) |
|---|---|---|
| Product cards in ≥ 4 of the last 20 answers | **9** | 0 |
| `is_org` (brand / agency account) | 2 | 0 |
| Signal already visible on the open page (card in the cited answer or seller signature), no request needed | **10** | 0 |
| No signal the code can see; depends on AI | 1 (UK study consultant: universities repeated, experience in signature) | — |
| Contacts or external links in the last 20 answers | — | **0 / 6** |

Profile + history took about 3 s per author before the AI call.

## What broke

| Problem | Live evidence | Fixed in this PR |
|---|---|---|
| Signature contacts missed | 4 real signatures not found: "购机&咨询联系：moyu…", "合作看简介 alxy…", "朋友→_→sss…", "文章下购机咨询" | `findProfileContacts()` for signature / profile only; in tests all 6 seller signatures found (incl. the 4 real ones above), 0 false hits on the 6 control authors' real signatures |
| Top "repeated brand" is a spec word | for 9 / 12 commercial authors the top repeated name was "Pro", "Res", "RTX40", "Ultra", "Pro14"… The card would say "「Pro」出现在 15 条中" | stop list + "word + number" rule; Chinese brands still not detected |
| Articles (专栏) not covered | The UNILINK consultant from our 直答 case writes mostly articles: **20 / 20** of his latest articles mention UNILINK (and 17 / 20 answers). The extension read answers only and did not run on zhuanlan pages | articles merged into the sample; content script on `zhuanlan.zhihu.com/p/*` |
| 403 treated as rate limit | `/api/v4/articles/{id}` returns 403 with code 10003 "请升级客户端" (needs a signed request). The extension would stop all requests for 15 minutes | 10003 → "not supported", no block |
| Card over-count | answer page: old selector 6 cards, API 3; PR #1 selector 3 = API 3 | already fixed in PR #1 |

From a `zhuanlan.zhihu.com` page, `https://www.zhihu.com/api/v4/members/{token}`, `/answers` and `/articles` all returned 200 with cookies.

## Limits

- 18 authors, not random; commercial ones are mostly shopping and study abroad.
- The AI step was not run, so this checks the data the model gets, not the verdict.
- Labels use page facts, not human annotation.
- `/api/v4/members` is an internal endpoint; the organizers have confirmed only reading open pages. To be asked.

## Labels for `test/e2e.js`

```json
{"46-17-32-6":"commercial","haowuguo":"commercial","zhi-gao-zhi-yuan-13":"commercial","wan-shi-bu-gong-72-28":"commercial","EDIFIER1996":"commercial","fu-xi-ting-45-34":"commercial","zhuallcom":"commercial","ji-xin-26-46":"commercial","mo-yu-JGH":"commercial","ling-dian-31-59":"commercial","offermaxying-guo":"commercial","whatever-59-72":"commercial","bngg":"commercial",
 "bg6jku":"normal","alex-zhang-20":"normal","cao-qing-bo-72":"normal","bo-yan-3-89":"normal","yu-ban-guan-li-yuan-20001hao":"normal","pin-yan-wan-yue":"normal"}
```

`bngg` is the UNILINK consultant (articles case); it was checked separately, not in the 18.
