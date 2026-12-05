# Team notes — who owns what

Agreed 2026-12-03. Change only by agreement; every change here is a commit everyone's Claude sees.

## Owners

| Who | Area | Files |
|---|---|---|
| **Tarlan** | UI/UX: how the card, landing and demo game look and read | `content.css`, `zhida.css`, `options.html`, `demo/site/style.css`, `demo/site/index.html`, `demo/site/play.html`, `demo/site/img/`, `design/` |
| **Amir + Ilya** | Engineering, logic, concept: what the card says and why | `core.js`, `lib.js`, `deepseek.js`, `background.js`, `options.js`, `manifest.json`, `proxy/`, `test/`, logic in `content.js` / `zhida.js`, `demo/site/*.js`, `demo/site/ext/` (synced copy of the extension), `demo/tools/`, `docs/` |

**Amir + Ilya split** (proposed by Ilya 03.12, Amir to confirm in PR):

| Who | Area | Files |
|---|---|---|
| **Amir** | Plumbing: how data moves, cache, proxy, jury build, demo engine | `core.js`, `background.js`, `manifest.json`, `options.js`, `proxy/`, logic in `content.js` / `zhida.js`, `demo/site/*.js`, `demo/site/ext/` |
| **Ilya** | What the AI is told and what counts as a signal; checks on live authors | `deepseek.js` (prompt, output fields), `lib.js` (facts: contacts, cards, brands, history stats), `test/lib.test.js`, `test/deepseek.test.js`, `docs/validation/`, `docs/idea*.md` |
| **both** | Recording verdicts and cases | `demo/tools/` — Amir runs it, Ilya checks the result (MISS lines, plain words, EN text) |

A change in someone else's file goes in as a PR with a one-line note to the owner.

**Proxy (03.12):** the only DeepSeek proxy is Alibaba Cloud FC in Hong Kong (`proxy/`, Amir's account); the Cloudflare Worker is retired because `*.workers.dev` is blocked in mainland China. URL and `KTA_TOKEN` go in your git-ignored `config.local.json`; ask Amir privately for the token. After a prompt change Amir re-uploads `proxy/dist/kta-proxy.zip`.

## The seam (contract between UI and logic)

The card's HTML is built in `content.js` and `zhida.js`, so this is the shared zone.

- **CSS classes are the contract.** Card on answers: `kta-wrap kta-box kta-card kta-head kta-type kta-t-{pro,org,biz,normal,unknown} kta-conf kta-signals kta-why kta-foot kta-link kta-btn kta-cached kta-loading kta-spinner kta-error`. Zhida panel: `kta-z-*`. Logic does not rename/remove them without a note here; UI does not invent data the logic does not return.
- **Card fields** (what logic returns, what UI shows): author type, confidence, signals, "why" explanation, verdict text (plain language, EN + ZH). Adding/removing a field = commit message `card-contract: …` + line here.
- **Markup changes:** Tarlan may restructure the card's HTML inside `content.js`/`zhida.js` only in the render part, with commit message `ui: card markup …`. Logic changes there → `logic: …`.
- `card-contract:` **no "can't tell" verdict** (team decision, 03.12): the card shows four types. `result.type === "无法判断"` means a broken model reply: `core.js` shows the error "分析失败，请重试" with 重试 and does not cache it. A failed history load shows "作者历史没有加载出来，请重试". Fewer than 5 answers and no selling signals = 普通用户, confidence at most medium (prompt rule).
- `card-contract:` class **`kta-voice`** (04.12, Tarlan): the card's lead line, what kind of voice the author is ("有商业利益，推荐可能有偏向"; was 「卖家视角…自家商品」 until 12-05, #58). Static text per type in `core.js` (`VOICE`), no new field from logic. Confidence now reads "依据：较少 / 一般 / 充分".
- **Where the card is actually built:** the result card itself (`renderResult`, `renderLoading`, `renderError`) is in `core.js`, shared by `content.js` and `zhida.js`. `content.js` builds the button and page chips, `zhida.js` the panel. So the render part of `core.js` is in the shared zone too.

### Contract additions not yet merged to main (from PR #4 and PR #8)

- `card-contract:` field **`badge_fit`**: "对口" | "跨领域" | "无法判断" | null. Does the author's credential match the question. Shown only when the author has a verification, as "认证与问题：…". Experimental, to validate on the test 02 cases before judges see it. (PR #4)
- `card-contract:` fields **`why_en`, `signals_en`**: English copy of `why` / `signals`, used by the demo's EN toggle. Older recorded verdicts may not have them (`demo/tools/translate-verdicts.js` fills them). (PR #4 branch)
- `card-contract:` classes **`kta-chip`** (page facts next to the button: "本回答有 N 张商品卡片", "签名含联系方式或合作信息"; no AI), **`kta-fit`**, **`kta-fit-off`** (the badge_fit label; `-off` = 跨领域). (PR #4)
- Demo game, not the card: tag class **`tag unsure`** ("AI wasn't sure", the AI said 无法判断 and it is not scored). Grey via `var(--unsure, #8a94a6)` until `style.css` styles it. (PR #8)
- PR #8 changes **what the card says** (prompt: selling signals beat a credential; the "无法判断 only with < 5 answers" part is replaced by the decision above), not its fields. Needs to be settled before the 04.12 freeze.

## Research engine (Amir, 04.12, branch `amir/parallel-research`)

- The author research (Zhihu queue, cache, DeepSeek call) runs **once, in the service worker** for all tabs.
  `content.js` and `zhida.js` call `createKtaCore(null, { remote: true })`; `analyzeAuthor` then talks to
  `background.js` over a `kta:research` port (`{step}` messages, then `{ok, entry}` / `{ok:false, code}`).
  The messages `kta:zhihuFetch` and `kta:analyze` are gone. The demo site keeps the local mode (unchanged).
- `analyzeAuthor(token, current, { onStep, force, priority })`, `priority` = `"click"` (default) | `"batch"` | `"prefetch"`.
  Zhihu stays 1 request / 1.5 s (one queue for the whole browser); a click goes ahead of 全部分析.
- Up to 4 DeepSeek calls at once: a batch's AI runs while the next author loads. 全部分析 starts all authors at once.
- No key: the error comes before any Zhihu request.
- Speed (with Tarlan's numbers from validation 06, PR #32: Zhihu ~4.6 s / author, DeepSeek ~4.9 s):
  one click stays ~9.5 s; 10 authors go from ~95 s (old 全部分析, one author after another) to ~53 s.
  What is left is the 1.5 s Zhihu gap. The service worker console logs `timing <token>: zhihu … ms, ai … ms`.
  For the gap test on 2–3 authors: `"zhihuGapMs": 800` in `config.local.json` (300–5000). Default stays 1500.

### Question bar (Amir, 04.12, branch `amir/question-scan`)

- `card-contract:` new classes **`kta-q-bar`**, **`kta-q-line`**, **`kta-q-facts`**, **`kta-q-result`**: a bar above the answers on
  `/question/` pages (prepended to `.Question-mainColumn`). Facts line from the page (no requests), button 全部分析
  (`kta-btn`), result line "已分析 N 位作者：商家或品牌 3 · …". Styles in `content.css` are minimal: Tarlan to restyle.
- 全部分析 sends every loaded answer at batch priority; each answer's card opens in its own `kta-box`.
- `test/mock-question.html`: the bar with a fake Zhihu and DeepSeek, no key needed (open it from a static server at the repo root).
- **More than the loaded answers** (04.12): Zhihu puts ~5 answers on the page and loads more on scroll. 全部分析 first reads
  the question's whole answer list (`/api/v4/questions/{id}/feeds`, older `/answers` as fallback; 20 per request, page after
  page, up to 300 answers per click — 155 answers = 8 requests ≈ 12 s; button shows "读取回答列表… n / N", then "分析中… n / N";
  port message `{op: "question", qid, next}` → `{ok, data: {answers, total, next, end}}`) and analyzes those authors too.
  Answers off the page get their card as soon as Zhihu loads them (same cache key `token + answer id`).
  A 403 on the list (anti-crawl 40362, seen without login) never sets the 15-minute block: the bar says
  "知乎未允许读取更多回答" and works on the loaded answers (a 403 mid-way keeps what was read). **Not yet checked live with a logged-in account.**
  Cost of a full run: one DeepSeek call per author; Zhihu time below.
- **Speed-ups from Ilya's live test (04.12: 58 authors, ~8 s per author with 3 requests):**
  - *Instant layer:* the answer list already carries each answer's full text and the author object (headline, badge_v2,
    is_org, is_advertiser). Right after the first list page the bar counts "N 个机构号或广告主" and lists off-page answers
    with signs as `kta-chip` "预判 · 2 张商品卡片" / "机构号" / "知乎标注广告主" / "签名含联系方式" (no AI; replaced by the
    verdict). Cards = mcn-link-card / ad-link-card only, never the plain link-card.
  - *Light check, 1 request per author:* authors from the list send that author object as `hint` (port message field
    `hint`; `analyzeAuthor(token, current, {hint})`). The engine reads only `/members/{token}/answers`; the profile only
    when something looks commercial (is_org, is_advertiser, signals in this answer, cards / contacts / links / repeated
    names in the 20 answers, contacts in the signature); articles only under 5 answers. Clean authors go to the model
    with the list's author object instead of the full profile (no description, employments, follower count).
    A click on a single answer (no hint) still does the full check.
  - *Zhihu queue:* up to 2 requests in flight, starts still ≥ 1.5 s apart (same rate; the block came at ~70 fast
    requests in a row). An author's follow-up requests keep its place in the queue.
  - *Order:* answers on screen first, then the rest of the page, then the list. Authors start after the first list page
    while later pages load at a higher priority. DeepSeek: up to 6 calls at once (was 4).
  - Not done: verdicts by code without AI (concept change, after the freeze), shared cache on the proxy (later).
  - *Single click:* light check too (hint from the page: name, signature, badge, /org/ link): 1 request for a clean
    author; 重试 does the full check.
  - *Order inside 全部分析:* every author still gets the deep check; answers on screen and authors with signs in the list
    run at priority `batchFirst` and pass clean authors queued earlier. No checks before the click (Amir, 04.12).
- **Pace and cap** (Amir, 04.12, after a live block): 全部分析 on a 157-answer question was blocked after ~100 authors
  (~130 requests at a steady 1 / 1.5 s). Now: the first 40 requests at 1.5 s, then 1 / 3 s until the user pauses
  (credits come back one per 3 s; `zhihuBurst` / `zhihuSlowGapMs` in `config.local.json` to tune). 全部分析 checks at
  most **50 authors per click** (~70 requests, ~2.5 min): on screen first, then authors with signs in the list, then
  the page, then the list. The whole list is still read (pre-labels for all); the button then says
  "继续分析下 50 位作者（剩 N 个回答）". Not yet checked live.
- **Nothing about authors is stored** (Amir, 04.12): no author data and no verdicts in `chrome.storage` (keys from older
  versions, `kta:*` and `ktaPrefetch`, are removed at browser start). Both stay in the service worker's memory for
  10 minutes (second answer by the same author, DeepSeek retry, the "缓存" label, Zhida panel showing a known author).
  The options page loses the demo prefetch and 清空缓存 (they only made sense with the 24 h store).
  - Estimate: ~1.7 s per clean author instead of ~4.5–8 s; 155 answers ≈ 4–5 min instead of ~8–20.
- `card-contract:` new classes **`kta-q-more`** (line "不在本页的回答：" with sellers/agencies whose answers are not on the
  page yet) and **`kta-q-link`** (one link per answer, holding a `kta-type kta-t-*` label + name). Minimal styles: Tarlan to restyle.
- **Paid consultation in the light check** (Amir, 05.12, branch `amir/consult-profile`, for Ilya's `ilya/paid-consult`):
  Zhihu's 付费咨询 block (`widgets`, `author.paid_consult`) is only in the profile. The light check now also reads the
  profile when the author may offer consultations: 咨询 / a profession (律师, 医生/医师, 心理, 会计, 顾问…) in the
  signature or any badge's text, licences in `badge_v2.detail_badges` included (优秀答主 there does not count). Not for everyone: +1 request per author would be
  ~120 requests per 全部分析 click (blocks came at ~100–130). Open: does `data[*].author.widgets` in the answer list
  include return it for free? Ilya to check live.
- **Light check lives in `lib.js` now** (Amir, 05.12, #105): `KTA.lightPlan({ token, hint, history, current })` →
  `{ probe, n, suspicious, few }` decides whether the profile / articles are read, `KTA.lightProfile(fetched, hint, n)`
  picks the profile; helpers `cleanHint`, `hasSignals`, `keepHintBadge`, `mayConsult` moved with them. `core.js`
  `loadLight` calls these, and so does `demo/tools/live-to-payloads.js --light`, which builds the payloads
  全部分析 would send from the validation export (hint cut from the profile, see the tool's header). Ilya runs it
  against 104/117 to see what the light check costs.
- **Fewer Zhihu requests per author:** the profile now asks for `articles_count` (`lib.js` PROFILE_INCLUDE). When the profile
  says 0 articles (or 0 answers) that request is answered empty in the queue, without a call or a gap: most authors cost
  2 requests (~3 s) instead of 3 (~4.5 s), so 20 authors in 全部分析 save ~30 s.

### AI summary in the question bar (Amir, 05.12, branch `amir/panel-summary`, on top of Tarlan's PR #83)

- After the last verdict of a 全部分析 click, **one** DeepSeek call: `KTA_DS.summarize(question, items)` (Ilya, `deepseek.js`).
  `items` = one answer per checked author, `{id: answer id, type, text: first 500 chars of facts.text}` — the author's
  answer **on this question** (already in the bar's state, no extra Zhihu request). Max 50, taken round-robin across the
  groups so a small group is not crowded out after a second click. Same items as last time → no new call.
- Groups: 普通用户 → `independent`, 专业人士 → `professional`, 商家或品牌 + 疑似机构 → `interested` (shown as 品牌与机构).
- Path: content.js → port op `{op: "summarize", question, items}` → background.js (key, or proxy `{"task": "summarize", ...}`,
  timeout 75 s) → `{ok, data}`. Kept in memory only (`s.summary`), never stored. Failed call → no summary, panel as before.
- **Proxy:** re-upload `proxy/dist/kta-proxy.zip` after Ilya's `deepseek.js` is merged; FC function timeout must be ≥ 70 s
  (summarize may take up to 60 s).
- When: a first summary once 10 authors are checked (mid-run), the final one after the last verdict. A failed call keeps
  the earlier summary, if any; with none, nothing is shown.
- `card-contract:` (05.12, names from Tarlan's #88 CSS and `test/panel-summary-states.html`):
  - Headline in `kta-q-bigt`: one sentence "已查看 N 位作者。多数是普通用户（61%）。" ("多数是" only above 50%, else
    "最多的是"; "全部是" for one type; "，还在继续" while running). `kta-q-num` is no longer used.
  - Under the legend, **`kta-q-gsum`**: **`kta-q-ghead`** ("各类作者怎么说" + `kta-q-ai` label "AI 总结 · 仅供参考，点编号看原回答"),
    **`kta-q-groups`** > **`kta-q-grp`** + `kta-q-g-{independent,professional,interested}` > `h6` (`kta-dot kta-t-*` + group name |
    "N 位作者", or "32 / 72 位作者" when the AI read part of the group) + `ul > li` (max 2 points; `title` = English) with
    `span.qs` "来源 " + up to 3 `button.kta-src` "回答 3" (answer position; click scrolls to it, or opens it off-page), then "+N".
    **`kta-q-thin`**: "人数太少，不单独总结：品牌与机构 1 位" (groups under 2 authors get no card). **`kta-q-agree`**: "共同点：…".
    **`kta-q-hint`** before the first summary ("再查几位作者后…") and while it is being written ("正在概括各类作者的说法…").
    Three groups (普通用户 / 专业人士 / 品牌与机构), not five.
  - **`kta-q-prog`** (after the first click): while running `kta-spinner` + `kta-q-pbar` (`div > i` width %, `span`
    "正在查看作者主页 · 8/52" or "正在读取回答列表 · n/N") + the `kta-btn` disabled "分析中…"; when done the `kta-btn`
    ("继续查下 N 个回答" / "继续读取更多回答" / "已全部分析") + `kta-q-thin` "已查 a / b 个回答". The button moves here from `kta-q-line`.
    Spinner, not the `pc.webp` mascot: the image is Zhihu's (rights unclear) and would need `web_accessible_resources`.
  - **`kta-q-by`** (05.12, Tarlan's target page): first line of `kta-q-bar`, "Know the Author · 谁在回答这个问题".
  - Old names `kta-q-ai` (block), `kta-q-ai-wait`, `kta-q-ai-head`, `kta-q-cards`, `kta-q-card`, `kta-q-card-t`, `kta-q-src`, `kta-q-note` are gone.
- Check: `test/mock-question.html` shows a fake summary 2 s after the last verdict; `?nosum=1` makes it fail.

## Group summary on the question panel (05.12, Tarlan's plan: Ilya → Amir → Tarlan)
- **`KTA_DS.summarize(question, items, apiKey)`** (`deepseek.js`, Ilya, PR #85). `items: [{ id, type, text }]`, where `text` = `facts.text`
  of the answer on this question (up to 50 items, 500 chars each). Returns
  `{ independent: [{ text, en, src: [ids] }], professional, interested, counts: {…}, note: { text, en } | null }`.
  Groups: 普通用户 → independent, 专业人士 → professional, 商家或品牌 / 疑似机构 → interested; 无法判断 left out.
  `src` = the item ids, for the clickable source numbers. Code drops points whose sources are not that group's answers.
  A group of one keeps one point marked 唯一一位, and single-answer points are marked 一位作者. Neutral group names.
  It throws on failure → the panel shows nothing.
- **Proxy (Amir):** task `{"task": "summarize", question, items}` → `DS.summarize(...)` + redeploy. Needed before wiring.
- **Wiring (Amir, content.js):** call after ~10 checked authors and again at the end; keep in `s.summary`; include it in `data-key`.
- **Cards (Tarlan, PR #83 + CSS):** count per group, at most 2 short lines (≤ ~20 characters each, Tarlan 05.12), the note line (≤ 30), "AI summary" label, source numbers.
- **Checked** on the 10 直答 questions of validation 06 (`demo/tools/eval-summary.js`): 10/10, 73 points, 0 words outside
  the cited answers, ~13 s per call (5–31 s). Short version (05.12 rerun): 10/10, 40 points, avg 18.5 characters, max 29.
- Groups come from the verdicts, so a wrong verdict means a wrong group. The 专业人士 rule was tightened on 05.12
  (branch `ilya/prompt-pro-wechat`): a stated job without a certificate is 普通用户.

## Open decisions for the rerun (05.12, #105) — vote in #105

Ilya changes the prompt and reruns the 125 authors once these three are decided; the final number (run 6: 109/117, 93% selling vs not, see 06-live-125.md)
goes into README, site and video (#51) before the freeze. Masked ids as in `docs/validation/06-misses.md`.

| # | Question | Proposal (Ilya) | Amir | Decide |
|---|---|---|---|---|
| 1 | Same brand / clinic / site in many answers, no product cards (9 of the 13 misses: A11, B02, B34 bare repetition; B52 own book, B63/B64 one tutorial site everywhere) | Promotion only if in ≥ N answers **and** with a second signal: external link, DM / consultation invite, or the author's own product (book, course, shop). Repetition alone stays 普通用户, why says 「反复提到同一品牌」 | accept, N = 3 | accept? N? |
| 2 | Product cards in an ordinary user's answer (A18: one answer with 3 cards) | 1–2 cards alone → 普通用户, confidence low at most; 3+ cards, or cards with contacts / repeated brand / own shop → 商家或品牌. The history rule (≥ 4 of the last 20 answers with cards) stays | accept, 3 | accept? |
| 3 | 知乎付费咨询 (block in 51 of 125 profiles; 10+: 12 of 18 sellers; 1–9: 15 of 20; 0: mostly 普通用户) | A) a fact that never decides the type (current) or B) a commercial signal. Today the code adds 「开通知乎付费咨询，已有 N 次」 from 10 (#107) | A, threshold 1 (Ilya: A, 1) | A or B? 1 or 10? |

After the vote: Ilya's prompt PR → rerun (also with `live-to-payloads --light`, #108) → Amir re-uploads the proxy → number sweep (#51).

## Timeline

- **04.12** — concept frozen (Amir + Ilya). After that UI is not redrawn because of concept changes.
- **Open PR #4 (`fix/live-test-findings`)** touches `content.css`, `content.js`, `demo/site/index.html`, `play.html`. Tarlan's UI branch starts after it is merged, or from that branch.
- **05–07.12** — submission: freeze **06.12 20:00**, window closes **07.12 10:00** (#106). **19.12** — final.

## UI check (Tarlan)

5-second test: show the card to 5–8 people, ask "can you trust this author?". Count correct answers before and after the redesign — the number goes into the pitch.
