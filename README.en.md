# Know the Author · 知其人

> When you read advice on Zhihu or Zhihu Zhida, see **who is saying it** at a glance: are they certified, does the certificate fit the question, and do they have a stake.
>
> Zhihu Hackathon S3 entry. **Not an official Zhihu product.**

[中文](README.md) · **English**

Live demo (coming soon) · Video (coming soon) · [Product overview](docs/idea.md) · [MVP test](docs/mvp-test.md) · [Validation](docs/validation/README.en.md)

<!-- TODO(assets): assets/before-after.png — left: original page; right: with the extension -->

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

<!-- Amir: the full overview lives in docs/idea.md; keep a 3–5 line summary here -->

A browser extension that shows **facts** about the author next to Zhihu answers, search results and Zhida sources, with no single trust score:

1. **Expert or not:** certificate, verified workplace, or "claims a title without a certificate".
2. **Right field:** does the certificate's field match the question's field.
3. **Stake:** product cards, or funnelling readers to their own WeChat, official account, clinic or law firm (judged by AI in context, not by keywords).

See [docs/idea.md](docs/idea.md).

## How we validated

| Test | Status | Result |
|---|---|---|
| [Kill-test: trying to disprove the idea](docs/validation/01-kill-test.en.md) | ✅ done | 0 of 4 attacks succeeded (A3 spot-checked 2 / 10) |
| [Expert badges: medicine and law](docs/validation/02-expert-badges.en.md) | ✅ done | badges are rare, hidden in search, sometimes off-topic |
| [MVP test](docs/mvp-test.md) | in progress | — |
| [Accuracy and user tests](docs/validation/README.en.md#planned-tests) | thresholds fixed | — |

Rule: write the threshold and "what we do if it fails" first, then run the test. Publish results either way.

## Zhihu APIs used

| Endpoint | Purpose |
|---|---|
| `/api/v4/search_v3` | authors and badges (`badge_v2`) in search results |
| `/api/v4/questions/{id}/answers` | author, badge and follower count per answer |
| Zhida web page | list of sources cited by an answer |

<!-- TODO: align with the final MVP; Amir to confirm -->

## Limitations

- Small samples: 6 questions and 3 searches for medicine and law; 20 shopping questions with 1 deep dive.
- No field test on real user decisions yet.
- We cannot verify a certificate itself, only what Zhihu publicly shows.
- "Right field" and "stake" are AI judgements whose accuracy is not tested yet; we do not present them as findings until it passes.

## Team

| Member | Role |
|---|---|
| Amir | Product and MVP |
| Tarlan | Validation and repository |
| Ilya | — |

<!-- TODO: roles to be confirmed by the team -->

## License

[MIT](LICENSE). Not affiliated with Zhihu. Zhihu and related marks belong to their owners.
