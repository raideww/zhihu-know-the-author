# 06 Speed: how long collecting and the AI verdict take in real conditions (2026-12-04)

[中文](06-speed.md) · **English** · [Back to validation](README.en.md)

**Question:** how long does the extension take to collect an author's data and to produce verdicts and a summary for a whole thread, under the extension's real limits?

## Method

- **Zhihu step:** logged-in Chrome. The extension's own request pattern was used: a global queue with 1.5 s between request starts (`ZHIHU_GAP_MS`), and per author `/api/v4/members/{token}`, the last 20 answers and the last 10 articles. The question feed was `/api/v4/questions/{id}/feeds?limit=20`. Data came from 4 threads on Ilya's topics. Every response was 200 and nothing was blocked.
- **AI step:** DeepSeek `deepseek-flash`, the extension's settings (reasoning_effort low, max_tokens 4000, json_object), `KTA.buildPayload` on the 10 real authors from the laptop thread. Median payload: 7373 chars. Script: [`test/ai-timing.js`](../../test/ai-timing.js).
  - verdicts one by one;
  - all 10 at once;
  - one summary call ("what independent users and interested authors say").

## Results: Zhihu

| Thread | Authors | Total |
|---|---|---|
| Laptop 6000 ¥ (322974536) | 10 | 47.4 s |
| UK master's agency (462278588) | 10 | 48.1 s |
| Headphones for a dorm (2105691269527873057) | 2 | 12.8 s |
| Air fryer (2100602583547122030) | 3 | 14.9 s |

| Request | Median | p90 |
|---|---|---|
| Question feed | 1.3 s | — |
| Profile | 0.2 s | — |
| Answers (20) | 1.36 s | 2.0 s |
| Articles (10) | 1.0 s | 1.8 s |

One author takes 3.7–6.5 s, typically about 4.6 s. The 1.5 s gap dominates: without it the requests alone take about 2.6 s per author.

## Results: AI

| Call | Time |
|---|---|
| One verdict, sequential (10 authors) | median 4.9 s, 3.1–7.0 s |
| 10 verdicts in parallel | 8.3 s wall clock, 0 errors |
| Summary of the thread | 4.2 s |

Raw times in ms: sequential 4873 / 3092 / 3206 / 7046 / 5050 / 3851 / 4081 / 5450 / 5769 / 4368; parallel 8324 / 4043 / 4469 / 7416 / 3837 / 5122 / 2693 / 7795 / 6151 / 6147.

## The full cycle

| Scenario | Zhihu | AI | Total |
|---|---|---|---|
| Click on one author (step 2) | ~4.6 s | ~4.9 s | **~9.5 s** (worst ~13 s) |
| Whole thread, 10 authors, as the code works now | ~48 s | last verdict ~5 s + summary 4.2 s | **~57 s** |
| Repeat visit (24 h cache) | 0 | 0 | instant |

**Bottleneck: Zhihu, not the AI.** About 48 s of the 57 s goes to collecting data. A faster model saves at most about 5–9 s per thread, because DeepSeek already handles 10 parallel calls.

## What to do

1. **Step 1 ("6 of 7 are sellers") with no requests.** Use what is already on the open page: product cards and the author's signature. In [04](04-live-ilya-topics.en.md) this caught 10 of 12 commercial authors. Load the full history only on a click.
2. **Step 2: show progress** while the ~10 s runs: "reading profile → answers → AI".
3. **Speeding up Zhihu is unverified.** A smaller gap, or the 3 requests per author in parallel, would bring one author to about 1.4 s. That figure is a calculation, not a measurement, and it risks a 403 block. Test it on 2–3 authors before changing `ZHIHU_GAP_MS`.
4. **Faster model:** compare it against these numbers: one verdict 4.9 s median, 10 in parallel 8.3 s, with the same payloads, run with `test/ai-timing.js`.

## Limits

- 4 threads, 25 authors, one account, one time of day (about 12:00, Shenzhen).
- AI timing ran from a laptop, not from the extension's service worker. Network latency may differ slightly.
- The 1.4 s per author with no gap is a calculation, not a measurement.

## Demo

[`docs/demo/cycle-demo.html`](../demo/cycle-demo.html): a click-through English demo of the full cycle (laptop thread, because the repo has no author data for headphones). Open the file in a browser.
