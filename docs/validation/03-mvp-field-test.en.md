# 03 MVP field test: new threads (2026-12-01)

[中文](03-mvp-field-test.md) · **English** · [Back to validation](README.en.md)

**Question:** on threads the MVP was not tuned on (shopping, education, health), does the author type follow the facts on the page, how fast is it, and does the UI hold?

The plan below, with thresholds, was written before the run. We ran the extension (v0.1.0, commit 779f8b0) in a logged-in Chrome by clicking its own button; we did not call DeepSeek directly.

## Plan (fixed before the run)

- **Sample:** 5 of Ilya's threads: laptops for students (2009988326397080976), e-bike brands (482982682), spoken English (46744845), knee pain after running (627437685), work or master's (570403902). First 8 loaded answers per thread, anonymous answers skipped.
- **Ground truth** (computed by our own script from the answer on the page, not by the extension):
  - commercial: the answer has ≥ 1 product card, or the answer text / author headline has a contact (微信, VX, QQ, 加我, 私信我, 公众号) or a sales word (咨询, 课程, 代理, 店铺, 优惠, 下单);
  - ordinary: none of the above and no external links in the answer;
  - anything else: not scored.

| # | Metric | Pass | If it fails |
|---|---|---|---|
| T1 | commercial typed as not "普通用户" | ≥ 80% | do not claim "spots hidden sellers" |
| T2 | ordinary typed as 商家或品牌 / 疑似机构 | ≤ 20% | tighten the prompt before the demo |
| T3 | button under every loaded answer, incl. after scrolling | 100% | fix the observer |
| T4 | time to card without cache | median ≤ 8 s | prefetch every demo author |
| T5 | product cards on the page counted by the extension when our script sees them | 100% | fix CARD_SELECTOR |
| T6 | errors / broken cards | 0 | fix before demo |

## Results

32 authors (5 + 6 + 5 + 8 + 8; some threads loaded fewer than 8 answers). 3 had no button, 29 got a card.

| # | Result | Pass | Verdict |
|---|---|---|---|
| T1 | **8 / 10** commercial authors typed as not ordinary (95% CI 49–94%) | ≥ 80% | ✅ passes, right at the line |
| T2 | **1 / 18** ordinary authors typed as organisation (6%) | ≤ 20% | ✅ passes |
| T3 | first answer lost its button after scrolling in **3 / 5** threads | 100% | ❌ fails, cause found |
| T4 | median **7.5 s** (4.0–32.2 s); **13 / 29** over 8 s | median ≤ 8 s | ✅ passes, but the tail is long |
| T5 | all 5 authors with real cards were counted; **4 / 5** laptop-thread authors over-counted | 100% | ✅ by the letter, ⚠ over-count |
| T6 | 0 errors, 0 broken cards among 29 | 0 | ✅ passes |
| — | cache: same author after reload, **0.1 s**, card marked "缓存" | — | ✅ works |

### Details

**T1 misses (2):** both typed 普通用户 with low confidence. One laptop-thread author with 6 product links in the current answer was judged by their 20 older answers, which have no cards. One English-thread author points readers to a WeChat official account (公众号), but the model called it "no repeated brand".

**T2 (1 false positive?):** an e-bike answer with no cards was typed 疑似机构 because all 20 of the author's older answers push one shaver brand. Our ground truth sees only the current answer, so this may be a correct catch, not an error. Another author got 无法判断 (cannot tell), which we do not count as commercial.

**T3 cause:** Zhihu re-renders the inside of the first answer after scrolling. The extension's button is removed, but the `data-kta` mark on `.AnswerItem` stays, so `scan()` never adds it again. Fix: decide by "is there a `.kta-wrap` inside", not by the mark (`content.js`, `attach()` / `scan()`).

**T5 over-count:** in the laptop thread the extension's selector counted 5–10 "cards" per answer where our selector for real cards (`[data-draft-type="mcn-link-card"]`, `.CPSCommonCard`, `.GoodsRecommendCard`) found 0–4. The extra hits are empty `.RichText-MCNLinkCardContainer` wrappers. The model then wrote "current answer has 5 product cards" for an author with 0 real cards. In the other 4 threads the counts matched. Caveat: our "real card" selector may itself miss a card format.

**Not scored:** 1 author with an external link and no cards (typed 商家或品牌: 18 of 20 older answers link to a WeChat account).

## Conclusion

- Author type follows the facts well enough on new topics: T1 and T2 pass. T1 sits exactly on the line with n = 10, so "spots hidden sellers" needs a bigger sample before the pitch says it.
- Two bugs to fix before the demo: the lost button (T3) and the card over-count (T5), which puts wrong numbers into the reason text.
- Speed: half the authors take over 8 s, one 32 s. Prefetch the demo authors.
- The card shows "可信度：高/中/低" (confidence). Users will read it as a trust score, which our pitch promises not to show.

**Limitations:** ground truth uses keywords and only the current answer, not a human label. 29 authors, 1 run, so model variance between runs is not measured here. Anonymous answers were skipped.
