# Validation

[中文](README.md) · **English** · [Back to home](../../README.en.md)

Rule: fix the threshold and "what we do if it fails" first, then run the test. Publish results either way.

| # | Test | Status | Result |
|---|---|---|---|
| 01 | [Kill-test: trying to disprove the idea](01-kill-test.en.md) | ✅ done | 0 of 4 attacks succeeded |
| 02 | [Expert badges: medicine and law](02-expert-badges.en.md) | ✅ done | badges are rare, hidden in search, sometimes off-topic |
| 03 | [MVP field test: 5 new threads](03-mvp-field-test.en.md) | ✅ done | commercial 8 / 10, ordinary mislabelled 1 / 18, median 7.5 s; lost button and card over-count to fix |
| 04 | [Live check on Ilya's topics: data layer](04-live-ilya-topics.en.md) | ✅ done (no AI) | commercial 10 / 12 visible on the open page, control 0 / 6; missed signatures, no articles, wrong 403 block, fixed here |
| 05 | [Prompt evaluation: 26 cases + 19 live authors](05-prompt-eval.en.md) | ✅ done | cases 20 → 26 / 26 (prompt edited on them); live authors 18 / 19; new-user rule not tested |
| 06 | [Speed: collection and AI in real conditions](06-speed.en.md) | ✅ done | one author click ~9.5 s; whole thread of 10 ~57 s, of which Zhihu ~48 s; AI 10 in parallel 8.3 s |
| — | [MVP test: author type](../mvp-test.en.md) | ✅ first round done | commercial 6 / 6 caught, ordinary 0 / 8 mislabelled |
| — | [Accuracy test](#accuracy-test) | thresholds fixed | — |
| — | [User test](#user-test) | thresholds fixed | — |

## Planned tests

<!-- TODO(Amir): if the MVP scope changes (e.g. medical / legal labels), update samples and thresholds here -->

### Accuracy test

**Question:** does the AI correctly judge whether a recommendation is backed by the original text of an author who sells nothing? The user test depends on this step being reliable.

- **Sample:** 50 Zhida recommendations from saved answer snapshots, covering robot vacuums, air purifiers, electric toothbrushes, headphones, e-bikes, air fryers, laptops, learning Python, studying abroad.
- **Labelling:** two Chinese-reading annotators label independently, blind to the AI's output. Labels: backed / partly backed / not backed / contradicted, plus whether the author has product cards.

| Step | Threshold | If it fails |
|---|---|---|
| Agreement between annotators | κ ≥ 0.61 | collapse to two classes and relabel |
| AI agreement with the human consensus | ≥ 85%, 95% CI lower bound ≥ 70% | the demo never shows "backed", only the quotes for users to check |
| False "backed" (the most dangerous error) | ≤ 1 / 50 | "backed" only for verbatim quotes |
| Product card and signature detection (code, not AI) | 100% correct on 24 sources | fix the selectors |

Why 50: the passing count is 43 / 50 (86%), with a Wilson 95% CI of 74–93%, so the lower bound clears 70%; with 30 items the passing count 26 / 30 gives a lower bound of only 70.3%, with almost no margin.

### User test

**Question:** after seeing the label, do users' choices follow the evidence, without losing trust in recommendations that are backed?

- **Design:** each person sees 6 real Zhida shopping scenarios: 3 original (A) and 3 with the label and quotes from independent authors (C), crossed over two questionnaire versions. 2 are control scenarios where the recommendation really is backed by authors who sell nothing.
- **Sample:** 18 people outside the team, at least 9 Chinese students.

| Metric | Threshold | If it fails |
|---|---|---|
| Primary: share who would buy the recommended product in unbacked scenarios, C vs A | ≥ 30 pp lower | the pitch does not claim "changes decisions" |
| Control: choice rate and trust in backed scenarios | drop ≤ 10 pp / 0.5 points | the label scares users; reword and retest |
| "Opened the author link first" | ≥ 30% in C | make the quotes more prominent |
| Label mentioned in free-text answers | ≥ 60% in C | change the interface |

Power (Monte Carlo, one-sided Fisher, α = 0.05): about 0.93 at n = 18 and a 30 pp drop. This assumes one person's answers are independent, so real power is lower.

**Status:** starts after the accuracy test passes.

## References

- Pennycook et al. (2020), implied truth effect: https://doi.org/10.1287/mnsc.2019.3478
- Clayton et al. (2020), specific labels vs general warnings: https://doi.org/10.1007/s11109-019-09533-0
- Aslett et al. (2022), field test of credibility labels, zero average effect: https://doi.org/10.1126/sciadv.abl3844
- Webb & Sheeran (2006), the intention–behaviour gap: https://doi.org/10.1037/0033-2909.132.2.249
- Liu et al. (2023), verifying citations in generative search: https://arxiv.org/abs/2304.09848
