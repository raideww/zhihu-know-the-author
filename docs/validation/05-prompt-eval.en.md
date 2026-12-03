# 05 Prompt evaluation: 26 demo cases + 19 live authors (2026-12-03)

[中文](05-prompt-eval.md) · **English** · [Back to validation](README.en.md)

**Question:** Does the new prompt agree with the human labels better than the old prompt deployed on the proxy? What happens after removing "can't tell" and writing down confidence rules? Does it hold on authors the prompt was not edited on?

Types: 普通用户 ordinary user, 专业人士 professional, 商家或品牌 seller or brand, 疑似机构 likely agency, 无法判断 can't tell.

## Rules in the current prompt

- **Four author types only:** ordinary user, professional, seller or brand, likely agency. **"Can't tell" is no longer offered to the model** (team decision). In the code it only marks a broken model reply: the card shows 分析失败，请重试 ("analysis failed, try again") with a retry button and does not cache it. A failed history load shows 作者历史没有加载出来，请重试 ("the author's history did not load, try again").
- Selling signals beat a credential. Exception: a licensed professional whose paid consulting is only in their own field, with no product cards, no repeated brand or institution and no recommendation of others' courses in the current answer, stays "professional", and the explanation says 提供付费咨询 ("offers paid consulting").
- The explanation and signals state facts only and do not mention the prompt's rules ("exception", "rule", "condition").
- Fewer than 5 recent answers and no selling signals: with a credential or clear professional background "professional" (medium); otherwise "ordinary user" (low), saying it is a new user with few answers.
- **Confidence:**
  - high: at least two different hard facts (product cards, a cooperation contact in the signature, an organisation account, a repeated brand, a professional credential; "no selling signals in 10 or more recent answers" also counts as one) agree, with at least 10 recent answers;
  - medium: only one hard fact, or facts contradict each other, or 5–9 recent answers;
  - low: fewer than 5 recent answers (except a new user with a credential), or only soft cues such as tone;
  - under 5 answers the maximum is medium. Contradicting data also caps at medium, and both facts are named.
- `max_tokens` raised from 2000 to 4000 (reason below).

## Method

- **26 demo cases** (`demo/site/cases.json`): `node demo/tools/eval-prompt.js low`. "Seller or brand" and "likely agency" are one bucket; other types must match.
- **19 live authors** (the 18 of [04](04-live-ilya-topics.en.md) plus the UNILINK consultant): same payload as the extension (up to 20 answers and 10 articles), script `demo/tools/eval-live.js`. Labels were written from page facts before any AI verdict. Here only "promotional" against "not promotional" is scored, so "professional" and "ordinary user" both count as not promotional. The author data holds real accounts and is kept out of the repo.
- `deepseek-flash`, reasoning `low`, temperature 0.2. "Before" went through the proxy, everything else directly with a key.

## Results

| 26 demo cases | Agree | Broken replies | Field names in Chinese text |
|---|---|---|---|
| Before (old prompt on the proxy) | 20 / 26 | 0 | 7 cases |
| Five-type version (with "can't tell"), two runs | 25 / 26, 25 / 26 | 0 | 0 |
| Four types + confidence rules, `max_tokens` 2000 | 23 / 26 | **3** | 0 |
| Four types + confidence rules, `max_tokens` 4000 | 26 / 26 | 0 | 0 |
| **Final version (current)** | **26 / 26** | 0 | 0 |

| 19 live authors | Agree | Promotional | Not promotional |
|---|---|---|---|
| `max_tokens` 2000 | 18 / 19 | 13 / 13 | 5 / 6 |
| `max_tokens` 4000 | 18 / 19 | 13 / 13 | 5 / 6 |
| **Final version (current)** | **18 / 19** (see below) | 13 / 13 | 5 / 6 |

**About 18 / 19:** in the one disagreement, the AI found a paid service in the text that labelling by page features had missed: in the answer the author says they work as a study-abroad agent, mentions a 500-yuan price and invites readers to come to them to have materials written. The label ("ordinary user") was set on 2026-12-02 from hard facts only. We think the label is what is wrong, but we **did not change it**, and the score stays 18 / 19.

The verdicts recorded on the demo site are now those of this run of the current version.

### Confidence (current version)

| | high | medium | low |
|---|---|---|---|
| 26 cases (agree / total) | 20 / 20 | 6 / 6 | 0 |
| 19 authors (agree / total) | 15 / 15 | 3 / 4 | 0 |

## What got fixed, what broke

- **`max_tokens` was too small.** Longer rules made the model reason longer. In the run with 2000, three cases got no usable reply (c05 timed out, c10 and c16 had broken JSON); on a re-check, c16 spent all 2000 tokens on reasoning and returned nothing. With 4000, none of the 90 requests in the two rounds since failed.
- c17 (labelled "ordinary user") was always called promotional before; the current version calls it ordinary: no credential, no contacts, no product cards, no named institution. Its confidence was low, high and high in the three runs of the four-type versions, so it stays a borderline case (the text reads like a hidden ad).
- **The AI found a paid service the label missed:** see above; that author was called "seller or brand" (medium).
- One live author labelled ordinary was called "professional" because of a credential; that counts as agreement in this scoring.
- The jargon 属例外 ("falls under the exception") is gone: none of the 45 verdicts of this run mentions a rule. c25's explanation now says 提供付费咨询.

## Still wrong

- **Wording.** c04's explanation says 简介提供专业付费咨询 ("the profile offers professional paid consulting"): the meaning is there, the required exact phrase is not.
- The English text sometimes calls an author of unknown gender "his".
- Confidence is what the model reports from the rules; the code does not check it.

## Limits

- **The prompt was edited repeatedly on the 26 demo cases**, so 26 / 26 is optimistic and is not the accuracy on new authors.
- The 19 live authors were not used to edit the prompt, but the sample is small and not random, the promotional ones are obvious (most visibly so on the open page), and the page facts behind the labels largely overlap with what the model sees.
- Every author in both sets has at least 20 items, so **the new-user rule (under 5) and low confidence were not tested**.
- The last prompt edits (new-user rule, no rule talk, a clean history counts as a hard fact) were made after seeing the results of both sets.
- One run per set for the current version; two runs of an earlier prompt differed in wording and in single types.
- Only reasoning `low` was tested.

## Next

- Redeploy the proxy after merging (`proxy/build.sh`, then upload the zip to Alibaba Cloud FC), or the jury build keeps the old prompt and the old `max_tokens`.
- Redeploy the demo site, or it keeps the old verdicts.
- Check the new-user rule on accounts with very few answers.
