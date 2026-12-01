# MVP test: author type (2026-12-01)

[中文](mvp-test.md) · **English** · [Back to home](../README.en.md)

**Question:** does the author type the extension gives (ordinary user / professional / business or brand / likely organisation / cannot tell) match labels we wrote beforehand, and how long does it take?

## Method

- **Sample:** 17 real Zhihu authors.
  - 6 commercial authors: 4 accounts tied to the UNILINK study-abroad agency, 2 Australian migration consultants.
  - 8 ordinary users from non-commercial threads such as "How to use Zhihu properly?".
  - 3 borderline cases: a university teacher, a screenwriter and a researcher whose profiles mention an official account or an MCN agency.
- **Labels:** "commercial / ordinary" was written before running the model; borderline cases have no label, we only check that the result is reasonable.
- **Data:** each author's profile and last 20 answers, read through Zhihu's web API from a logged-in browser. About 60 requests, no 403.
- **Judgement:** exactly the extension's code (`lib.js` counting + `deepseek.js`), model `deepseek-flash`, `reasoning_effort: low`. No data from the current answer page this time.
- Authors are anonymised.

## Results

| Metric | Threshold in the MVP spec | Result |
|---|---|---|
| Commercial authors typed as anything but "ordinary user" | ≥ 8 / 10 (spec sample: Ilya's 12 topics, not run yet) | **6 / 6** |
| Ordinary users typed as commercial (business or brand / likely organisation) | ≤ 2 / 10 | **0 / 8** |
| UNILINK accounts typed as business or brand / likely organisation | all | **4 / 4** |
| UNILINK reasons quoting concrete numbers | all | **1 / 4** |
| Time to result without cache | ≤ 8 s | median **6.7 s**; 6 of 17 over 8 s, max 15.7 s |

### Commercial authors

| Author | Extension says | Reason (model's words, contacts removed) |
|---|---|---|
| UNILINK consultant A | business or brand · high | WeChat in profile; 17 of 20 answers link the same form, UNILINK mentioned 17 times |
| UNILINK organisation account | business or brand · high | verified organisation account, WeChat and phone in profile, topics concentrated on studying abroad |
| UNILINK assistant B | business or brand · high | consultation account and WeChat in profile, employer UNILINK, answers concentrated on applications |
| UNILINK assistant C | business or brand · high | official account and WeChat in headline, all 20 answers about study-abroad applications |
| Migration consultant D | business or brand · high | WeChat and company promotion in profile |
| Migration consultant E (1 answer) | professional · medium | profile says consultant at a migration company; only 1 answer |

### Ordinary users and borderline cases

| Author | Extension says |
|---|---|
| Ordinary users 1–8 | all 8 "ordinary user" (5 high, 3 medium) |
| University teacher (official account in 7 / 20 answers) | ordinary user · medium (first run: professional) |
| Screenwriter (MCN agency, product cards for own books in 5 answers) | professional · medium |
| Researcher (official account in profile) | ordinary user · medium |

## Findings

- Only consultant A's reason has numbers ("17 / 20 answers link the same form"). The other three UNILINK accounts show their business only in the profile; their answers have no links or cards, so the model relied on the profile.
- In the first run 1 / 17 responses was broken JSON. After adding one automatic retry, the second run had 0 / 17.
- Results can change between runs: the university teacher was "professional" then "ordinary user"; a film reviewer was "cannot tell" then "ordinary user".
- The API sometimes returns 37–39 answers instead of 20; the extension now cuts to 20.
- Waiting time is mostly model reasoning (300–1250 reasoning tokens per call). `deepseek-v4-pro` is not faster (8–19 s). While waiting, the card shows the locally computed numbers first.

## Limitations

- 17 authors, not a random sample; all commercial authors are from study abroad / migration.
- Medical / legal certificates and "does the certificate fit the question" were not tested.
- No data from the current answer page (product cards, contacts on the page).
- The spec's "10 hidden commercial authors from Ilya's 12 topics" is not tested yet.

## Reproduce

See [development notes](dev/README.md#live-e2e-test): `test/bridge.py` receives data from a logged-in browser, `test/e2e.js` calls DeepSeek with the extension's code.
