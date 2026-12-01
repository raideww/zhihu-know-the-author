# Expert badges: medicine and law (2026-12-01)

[中文](02-expert-badges.md) · **English** · [Back to validation](README.en.md)

**Question:** when a doubting user looks for advice on a medical or legal question, how easily can they find a certified expert, and does the certificate tell them what they need?

Zhihu shows certificates as `badge_v2` (for example "医师执业证持证人", physician licence holder, or "法律职业资格证持证人", legal qualification holder). We read them through Zhihu's public web API from a logged-in browser. Authors are anonymised; question titles are public.

## Part 1. Five cases written before the run

Sample: Zhihu search for 3 medical questions, 17 results each (51 results), plus Zhida for 2 medical questions.

| Case | Result |
|---|---|
| 1. Is the certificate visible where the user decides? | On the answer page: yes. In search results: **no**. In Zhida's source panel: **no** (only title, site, date) |
| 2. Authors calling themselves doctors without a certificate | about 10 / 51, **more than the certified ones** |
| 3. A certified author with a stake in the advice | Found: the head of a private thyroid specialty practice advising against surgery; a urologist who promotes implants answering about H. pylori; a pharmacist offering paid consultations |
| 4. Share of certified authors | **4 / 51** (~8%) |
| 5. Zhihu authors among Zhida's sources for medical questions | H. pylori 0 / 20, child fever 0 / 12; with an earlier run, **2 / 64** in total |

**Verdict:** for medicine, the badge belongs in Zhihu search and threads, not in Zhida (Zhida rarely cites Zhihu there). Shopping remains the main demo.

## Part 2. Question threads through a doubting user's eyes

Method: the first 40 answers in Zhihu's default order (API), plus reading the page as a user would. Self-claimed titles were matched with keywords on the author's headline, so those counts are approximate.

### Medicine

| Thread | Answers | Certified authors | What a doubting user sees |
|---|---|---|---|
| 甲状腺结节必须手术吗 (must a thyroid nodule be operated on?) | 326 | top-5: 1 (#1, an oncologist); top-20: 3; #21–40: 4 | two certified TCM doctors promote their own official account; 6 authors claim to be doctors without a certificate |
| 胃炎到胃癌会经历哪些阶段 (stages from gastritis to gastric cancer) | 10 | #3 and #6 | #6 is a proctologist: certified, but **not in this field** |
| 大家失眠都吃什么安眠药好 (which sleeping pills do you take?) | 33 | API: #8 a criminal lawyer (drug cases), #14 a doctor, #26 a CPA | the web page showed **no badge** in the first 25 answers; the top answers are anonymous personal stories naming prescription drugs |

### Law

| Thread | Answers | Certified authors | What a doubting user sees |
|---|---|---|---|
| 没签劳动合同拖欠工资 劳动仲裁 (unpaid wages, no contract) | 90 | top-5: 2; top-20: 4 by API, 10+ badges on the page | #1 is a "top writer" in workplace topics, not a lawyer; lawyers' profiles sell services ("taking cases", "add me on WeChat"); 11 authors claim to be lawyers without a certificate |
| 辞退怎么拿N+1 (how to get N+1 severance) | 10 | #1 is a certified lawyer | the profile offers consultations |
| 房东不退押金 (landlord keeps the deposit) | 40 | first certified author only at **#15**; none in top-5 | one author has a lawyer's licence badge but calls themself a law student |

## Conclusions

1. **"Certificate in the wrong field" is a key signal.** A lawyer and a CPA on sleeping pills, a proctologist on gastric cancer: Zhihu gives all of them the same check mark.
2. In law, a certificate often works as a sales funnel to the author's own services.
3. Self-claimed experts without a certificate are common in both fields.
4. The API's default answer order can differ from the page order (seen on the sleeping pills thread).

## Lessons on method

- **Our keyword rule could not detect a stake.** Our rule for funnelling (WeChat, consultation, etc.) gave 5 false positives out of 5. Stake and call-to-action are classified by AI in context.
- **Behaviour patterns matter beyond badges.** One uncertified author published 28 articles in about 70 minutes on one topic, repeating one brand. Zhihu marks such accounts in no way.

## Limitations

- 6 threads and 3 searches; no random sampling of questions.
- Self-claim counts are approximate (keyword matching on headlines).
- We read only what Zhihu publicly shows; we did not verify licences in external registries.
