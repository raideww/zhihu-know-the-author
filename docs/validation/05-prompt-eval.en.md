# 05 Prompt evaluation on the 26 demo cases (2026-12-03)

[中文](05-prompt-eval.md) · **English** · [Back to validation](README.en.md)

**Question:** Does the new prompt (type definitions; selling signals beat a credential; an exception for licensed professionals who offer paid consulting only in their own field) agree with the human labels better than the old prompt deployed on the proxy?

Types: 普通用户 ordinary user, 专业人士 professional, 商家或品牌 seller or brand, 疑似机构 likely agency, 无法判断 can't tell.

## Method

- **Sample:** the 26 cases of the demo site (`demo/site/cases.json`), with human labels that already existed.
- **Tool:** `node demo/tools/eval-prompt.js low`, same payload as the extension (`KTA.buildPayload`; these cases have no articles).
- **Agreement:** "seller or brand" and "likely agency" count as one bucket (promotional); other types must match.
- **"Before":** through the Cloudflare proxy, i.e. the prompt deployed there at the time (it returns no `why_en`). 1 run.
- **"After":** directly with a DeepSeek key, this branch's `deepseek.js`. 2 runs of the final version.
- **Settings:** `deepseek-flash`, reasoning `low`, temperature 0.2.

## Results: before / after

| | Before (proxy) | After, run 1 | After, run 2 |
|---|---|---|---|
| Agrees with the human label | 20 / 26 | **25 / 26** | **25 / 26** |
| Data field names in the Chinese why / signals | 7 cases (c06–c09, c12, c15, c20) | 0 | 0 |
| English `why_en` present | 0 / 26 | 26 / 26 | 26 / 26 |

The verdicts previously recorded on the demo site scored 23 / 26. They are now replaced by **run 2** (25 / 26).

Cases that changed or matter:

| Case | Human | Recorded | Before | After, run 1 | After, run 2 |
|---|---|---|---|---|---|
| c01 | 商家或品牌 | 专业人士 | 专业人士 | 商家或品牌 | 商家或品牌 |
| c04 | 专业人士 | 专业人士 | 专业人士 | 专业人士 | 专业人士 |
| c11 | 商家或品牌 | 疑似机构 | 普通用户 | 商家或品牌 | 商家或品牌 |
| c14 | 商家或品牌 | 专业人士 | 无法判断 | 商家或品牌 | 商家或品牌 |
| c17 | 普通用户 | 无法判断 | 疑似机构 | 商家或品牌 | 疑似机构 |
| c23 | 疑似机构 | 疑似机构 | 无法判断 | 商家或品牌 | 商家或品牌 |
| c25 | 专业人士 | 专业人士 | 专业人士 | 专业人士 | 专业人士 |
| c26 | 商家或品牌 | 商家或品牌 | 专业人士 | 商家或品牌 | 商家或品牌 |

## What got fixed, what broke

- **Fixed against "before":** c01, c11, c14, c23, c26. Against the recorded verdicts: c01, c14.
- **Broken by the final version:** none.
- **An intermediate version broke c04.** The first wording of the exception only said "stays 专业人士", not that it overrides the list of selling signals; one run scored 24 / 26 and the Fudan sports-medicine doctor (c04) became "seller or brand". With "exception (overrides the three items above)" c04 was "professional" in both runs.
- **Wording still varies:** the prompt requires the phrase 提供付费咨询 ("offers paid consulting"). c04 had it in both runs (in why in run 1, in signals in run 2); c25 only in run 2.

## Disputed case c17

The human label is "ordinary user": annotators went by hard facts (product cards, contacts, a repeated brand), and this author has none. The AI read the text: the current answer spends most of its length on an unnamed one-on-one exam tutoring agency, with prices and courses, only good sides, and 13 of the last 20 answers are about the same exam. So it calls it promotion (a hidden ad). Both readings are defensible. We did **not** tune the prompt for this case.

## Limits

- **The prompt was edited on these same 26 cases**, so 25 / 26 is optimistic and is not the accuracy on new authors. It needs a check on independent authors (the [04](04-live-ilya-topics.en.md) sample; done separately, not in this report).
- 26 demo cases, not a random sample.
- Only reasoning `low` was tested.
- "Before" is 1 run, "after" is 2; model output varies between runs.
- "Before" went through the proxy and "after" did not, so the deployed build may differ in more than the prompt.
- English signals sometimes use the ordinary word "headline" (the profile tagline).

## Next

- Redeploy the proxy after merging (`proxy/build-worker.sh`), or the jury build keeps the old prompt.
- Redeploy the demo site, or it keeps the old verdicts.
