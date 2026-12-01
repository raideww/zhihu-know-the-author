# Development notes

[Back to home](../../README.en.md) · [MVP spec (Russian)](mvp-spec.ru.md)

Chrome extension, Manifest V3. Works in any Chromium browser (Chrome, Edge, Helium).

## Files

| File | What it does |
|---|---|
| `manifest.json` | Permission `storage`; hosts `www.zhihu.com` and `api.deepseek.com` |
| `lib.js` | Pure functions: HTML to text, contacts, product cards, links, repeated names, frequent words in question titles, payload building |
| `content.js` | Buttons (MutationObserver), facts from the page, profile and history via the Zhihu API, request queue, cache, card |
| `content.css` | Card styles, all classes prefixed `kta-` |
| `deepseek.js` | System prompt, DeepSeek call (one retry on broken JSON), validation of the model's answer |
| `background.js` | Service worker: reads the key from storage or `config.local.json`, calls `deepseek.js` |
| `options.html/js` | Key, model, authors to prefetch for a demo, clear cache |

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
- Both requests use the tab's cookies, no `x-zse` signature. On 2026-12-01 both returned 200.

## Limits and cache

- Zhihu queue: at most 1 request per 1.5 s.
- After a 403, Zhihu requests stop for 15 minutes (`ktaBlockUntil` in storage, shared across tabs).
- Results per author are cached for 24 hours (`kta:author:{token}`).
- After a DeepSeek error, "重试" retries without refetching Zhihu.
- Demo prefetch: paste profile links on the options page, then open any Zhihu page; the cache fills in the background.

## Tests

```bash
node test/lib.test.js
```

Checks the counting on a synthetic UNILINK-style history (14 of 20 answers promotional).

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
- 403 handling and prefetch were not tested in the browser.
