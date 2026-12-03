# Demo site · Know the Author

Live: **https://know-the-author.pages.dev** (Cloudflare Pages, project `know-the-author`).
Built by Tarlan & Amir; Amir and Ilya take it from here.

## What it is
- `site/index.html`: landing page.
- `site/play.html` + `play.js`: the game. A judge sees a real Zhihu answer, guesses who the author is
  (普通用户 / 专业人士 / 商家或品牌 / 疑似机构), then sees the AI verdict. The sandbox (`sandbox.js`) runs the real
  extension code (`site/ext/core.js`, `lib.js`) on recorded API data (`site/api/cXX.json`).
- `site/cases.json`: 26 cases with the human label, the recorded AI verdict and the EN translation. Built, do not edit by hand.
- `play.js` → `TRAPS`: the 5 default cases (mixed on purpose: 2 pros, 1 ordinary user, 1 seller, 1 agency).
- `site/i18n.js`: all UI strings, zh + en.
- Current score: AI agrees with the human label (commercial vs not) on **23/26**. Misses: c01, c14, c17.

## Run locally
```bash
cd demo/site && python3 -m http.server 8765
```
Open http://localhost:8765. After changing JS/CSS or cases.json, bump `?v=N` in `index.html`, `play.html` and the
`fetch("cases.json?v=N")` in `play.js`, or browsers keep the old file.

## Rebuild cases.json
Needs `demo/labels.json` and `demo/cases-raw/` (gitignored: they hold real Zhihu url_tokens and names; ask Tarlan for them).
```bash
node demo/tools/build-cases.js
```
Without `KTA_PROXY_URL`/`KTA_PROXY_TOKEN`/`DEEPSEEK_API_KEY` it keeps the recorded AI verdicts and only refreshes labels,
text and translations (`demo/translations.json`). With them it records fresh verdicts. Never commit tokens.

## After PR #4 (prompt v2)
- The prompt now asks for plain words (no field names like `with_product_cards`) and an English copy (`why_en`, `signals_en`).
- Recorded verdicts in `cases.json` are from the old prompt: the card shows them as they were, and in EN mode adds
  "AI explanation in Chinese only". Re-record once with a key (`DEEPSEEK_API_KEY=... node demo/tools/build-cases.js`)
  to get both fixes. The 23/26 score may change: check the MISS lines it prints.
- `site/ext/` is a copy of the extension's `core.js`, `lib.js`, `content.css`. After changing those, copy them again:
  `cp core.js lib.js content.css demo/site/ext/` and bump `?v=N`.

## Deploy
```bash
npx wrangler pages deploy demo/site --project-name know-the-author --branch main
```
The Pages project is in Tarlan's Cloudflare account: ask him to add you as a member, or deploy to your own account
under a new project name (you get `<name>.pages.dev`).

## Score the prompt / add English to verdicts
Both tools go through the Cloudflare Worker (set `KTA_PROXY_URL` + `KTA_PROXY_TOKEN`, or `proxyUrl` / `proxyToken`
in `config.local.json`), or use `DEEPSEEK_API_KEY` directly. Through the Worker they use the prompt that is deployed
there, so redeploy `proxy/dist/worker.js` first.
```bash
node demo/tools/eval-prompt.js low      # 26 cases: agreement with human labels, fixed / broken vs recorded, median time
node demo/tools/eval-prompt.js medium   # same with more reasoning, to compare
node demo/tools/eval-prompt.js low --write   # also save the new verdicts into site/cases.json (refused if any case failed or the score drops)
node demo/tools/translate-verdicts.js   # English why / signals for recorded verdicts that have none
```
