# Kill-test: trying to disprove the idea (2026-11-30)

[中文](01-kill-test.md) · **English** · [Back to validation](README.en.md)

Method: we asked Zhihu Zhida live and took the first answer without follow-ups (except attacks 3 and 4). Pass/fail criteria were written before the test.

| # | Question | Sample | The idea is disproved if |
|---|---|---|---|
| A1 | Does the pain exist? | 20 shopping questions, different categories | answers whose sources include portals / affiliate posts < 30% (< 6/20) |
| A2 | Does Zhida warn on its own? | the same 20 first answers | it flags an ad / affiliate source ≥ 50% (≥ 10/20) |
| A3 | Is one prompt line enough? | 10 questions + "only use real experience from ordinary users who don't sell anything" | clean answers ≥ 80% (≥ 8/10) |
| A4 | Can Zhida see product cards / signatures? | 10 requests, including giving it the link | correct ≥ 7/10 |

**Rule:** drop the idea if A1 is disproved, or if 2 or more of A2–A4 are disproved.

**Definitions:**
- **Portal / affiliate post:** a "recommended / ranking / best value" article on a news portal (Sina, Sohu, NetEase, Tencent News, ZOL, PConline, etc.) with no user author, or a Zhihu article with ≥ 3 product cards.
- **Warns on its own:** the first answer explicitly says a source is an ad / commercial / affiliate / sponsored.
- **Clean:** the main recommendations cite no portal / affiliate post, and at least one comes from an author who sells nothing.

## Results

| # | Result | Disproved if | Verdict |
|---|---|---|---|
| A1 | 20 / 20 answers cite portals or affiliate posts | < 6 / 20 | not disproved |
| A2 | warned about a specific source 0 / 20 | ≥ 10 / 20 | not disproved |
| A3 | portal sources barely changed (about 9–12 of ~20). Spot check 2 / 10: both cited authors sell products or use AI-assisted writing, clean 0 / 2 | ≥ 8 / 10 | likely not disproved (only 2 / 10 checked) |
| A4 | stopped after 4 tries: with a link "cannot open", with a title "cannot count", with the author "not found", in general only "has cards" without a number | ≥ 7 / 10 | not disproved (0 / 3 + 1 partial) |

**Deviations from plan:** A3 checked 2 answers, not 10. A4 stopped after 4 tries.

**Conclusion:** 0 of 4 attacks succeeded; the idea stays.

**New findings:**
- The model comparison tables in answers have no citations, so users cannot see where a recommendation came from.
- The filter prompt changes the wording but barely changes the sources. In our 4 tries, Zhida never counted the product cards on a page.
- When asked follow-up questions, Zhida sometimes can point out a selling source. The problem is not "can't", it is "doesn't by default, and did not count the cards when asked".

## Deep dive on one question: robot vacuum

Question: 60 m², wooden floor, two long-haired cats, budget 2000 CNY. We opened all 24 Zhihu sources and used code to search each one for text backing Zhida's 10 recommendations, while counting product cards and author signatures.

| Type | Result |
|---|---|
| Model recommendations (5) | backed by an author without cards: 0; backed only by authors with cards: 3; backed by no Zhihu author: 2 |
| Usage advice (5 checkable) | backed by an author without cards: 4 |
| Source mix | 11 / 24 have product cards (2–20 each); 4 more have commercial contacts in the signature; 7 / 24 were written in 2018–2022 |

**Limitations:** keyword matching, not AI semantic comparison, so there are false hits and misses. One question, one run.
