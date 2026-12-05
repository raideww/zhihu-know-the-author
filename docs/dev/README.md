# Development notes

[Back to home](../../README.en.md) · [MVP spec (Russian)](mvp-spec.ru.md)

Chrome extension, Manifest V3. Works in any Chromium browser (Chrome, Edge, Helium).

## Files

| File | What it does |
|---|---|
| `manifest.json` | Permission `storage`; hosts `www.zhihu.com` and `api.deepseek.com`; content scripts on `www.zhihu.com` and `zhida.zhihu.com` |
| `lib.js` | Pure functions: HTML to text, contacts, product cards, links, repeated names, frequent words in question titles, payload building, parsing Zhida citations |
| `core.js` | Shared by both pages: Zhihu request queue, profile and history, cache, analysis, card |
| `content.js` | `www.zhihu.com`: buttons under answers (MutationObserver), facts from the page |
| `zhida.js` | `zhida.zhihu.com`: tags next to citation chips, cited-authors panel |
| `zhida.css` | Styles for the Zhida tags and panel |
| `content.css` | Card styles, all classes prefixed `kta-` |
| `deepseek.js` | System prompt, DeepSeek call (one retry on broken JSON), validation of the model's answer |
| `background.js` | Service worker: reads the key from storage or `config.local.json`, calls `deepseek.js`; fetches the Zhihu API for `zhida.js` |
| `options.html/js` | Key, model |

## DeepSeek key

Either enter it on the extension's options page (stored in `chrome.storage.local`), or put `config.local.json` next to `manifest.json`:

```json
{"deepseekKey": "sk-..."}
```

The file is in `.gitignore`. Remove it before sharing the folder or a zip.

Default model: `deepseek-flash` with `reasoning_effort: "low"` and `max_tokens: 2000` (reasoning tokens count towards the limit). On 2026-12-01 `/models` listed only `deepseek-flash` and `deepseek-v4-pro`; `deepseek-chat` hung.

## Zhihu data

- Profile: `/api/v4/members/{token}?include=...`; on failure, `js-initialData` from `/people/{token}`.
- History: `/api/v4/members/{token}/answers?include=data[*].content,question.title,...&limit=20&sort_by=created`. The API sometimes returns more than 20; the payload is cut to 20.
- Articles: `/api/v4/members/{token}/articles?include=data[*].content,title,created&limit=10`. Answers and articles are merged by date and the 20 newest are sent to the model.
- All URLs are absolute (`https://www.zhihu.com/api/v4/...`), so the same calls work from `zhuanlan.zhihu.com` article pages (checked 2026-12-02).
- A 403 with code 10003 ("请升级客户端", signed endpoint such as `/api/v4/articles/{id}`) is reported as not supported and does not trigger the 15-minute block.
- Both requests use the tab's cookies, no `x-zse` signature. On 2026-12-01 both returned 200.

## Zhida

Checked 2026-12-02. Zhida is only available when logged in.

- Citation chips in the answer (`[data-testid="Button:zhida_message_corner_mark_btn"]` inside `.Render-markdown`) are popovers with no links. The rest of the class names are generated.
- The page loads the session from `GET /ai_ingress/session/{id}/list` (same origin, the session id is in `/search/{id}`). Events per message: `Init`, `Cards`, `Answer`, `RecommendQueries`, `End`.
- `Answer.summary` marks citations as `<cite data-id='N'>`; `Answer.cite_dict[N].card_idx` points into `Cards`; `Cards[i].labels[type=author].data` has the author (`url_token`, `name`, `headline`, `badge_info`, `author_metrics`). Non-Zhihu sources have no author label.
- Cite order in `summary` equals chip order on the page. `zhida.js` matches an answer to a message by chip count and author names, so several answers in one session work.
- The answer streams in; `zhida.js` waits until the page has been quiet for 1.5 s, then retries every 3 s (up to 10 times) until the finished answer appears in the list.
- `www.zhihu.com/api/v4` from `zhida.zhihu.com` is blocked by CORS (the answers endpoint failed on 2026-12-02), so `zhida.js` sends Zhihu requests via `background.js` (`kta:zhihuFetch`, only `https://www.zhihu.com/` URLs).
- Test: `node test/zhida.test.js`. Tested in the page by injecting the scripts with a stub `chrome` API: 32 / 32 tags matched the right author across two answers. Not yet tested as an installed extension (service worker cookies, real DeepSeek call).

## Jury build without a key

The jury gets a zip whose `config.local.json` points to a DeepSeek proxy (Alibaba Cloud FC in Hong Kong, reachable from mainland China) instead of holding a key. See [proxy/README.md](../../proxy/README.md).

## Limits and cache

- Zhihu queue: at most 1 request per 1.5 s and 2 in flight; after a burst of 40 requests, 1 per 3 s until the user pauses (credits come back one per 3 s). Tunable in `config.local.json`: `zhihuGapMs`, `zhihuBurst`, `zhihuSlowGapMs`.
- 全部分析: at most 50 authors per click (answers on screen and authors with signs first); the next click does the next 50.
- After a 403, Zhihu requests stop for 15 minutes (`ktaBlockUntil` in storage, shared across tabs).
- Nothing about authors is stored in `chrome.storage`: author data (profile + answers + articles) and AI verdicts stay in the service worker's memory for 10 minutes and are gone when it stops. A second answer by the same author or a DeepSeek retry reuses the data; 重试 loads it fresh. Verdicts are kept per answer (`{token}:{answer or article id}`); one made without page context (`:profile`) is reused only when the current answer has no seller signals; page context without an id gets a hash key (`:h…`). A 403 on the articles request never triggers the block. Keys saved by older versions (`kta:*`, `ktaPrefetch`) are removed when the browser starts.
- After a DeepSeek error, "重试" retries without refetching Zhihu.

## Tests

```bash
for f in test/*.test.js; do node "$f" || echo "FAILED: $f"; done
```

No dependencies, plain Node 18+. `lib.test.js` checks the counting on a synthetic UNILINK-style history (14 of 20 answers promotional); `deepseek.test.js` the prompt's post-processing; `core.test.js` the cache and card; `zhida.test.js` matching citations to authors; `proxy.test.js` the jury proxy; `live-to-payloads.test.js` the full and light payloads.

### Live e2e test

Node gets 403 from Zhihu, and Zhihu's CSP blocks requests from the page to localhost. So a logged-in tab collects raw API data and navigates to `http://127.0.0.1:8765/recv#<data>`; the bridge page saves it.

1. Start the bridge:

```bash
python3 test/bridge.py /tmp/kta-payloads
```

2. Put the tokens into the last line of `test/collect.js`, paste it into the DevTools console of a logged-in zhihu.com tab. Repeat in batches of 3–5 authors.
3. Copy `test/expected.example.json` to `test/expected.json` (git-ignored) and label the tokens `commercial` or `normal`.
4. Run DeepSeek with the extension's own code:

```bash
DEEPSEEK_API_KEY=... node test/e2e.js /tmp/kta-payloads test/expected.json
```

Results of the 2026-12-01 run: [MVP test](../mvp-test.en.md).

## Known gaps

- Product card selectors (`mcn-link-card`, `MCNLinkCard`, `data-mcn-id`) are not yet checked on an answer that surely has a product card.
- Frequent title words are character bigrams, so some are noise (e.g. "国留").
- 403 handling was not tested in the browser.
