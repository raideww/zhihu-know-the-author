# Team notes — who owns what

Agreed 2026-12-03. Change only by agreement; every change here is a commit everyone's Claude sees.

## Owners

| Who | Area | Files |
|---|---|---|
| **Tarlan** | UI/UX: how the card, landing and demo game look and read | `content.css`, `zhida.css`, `options.html`, `demo/site/style.css`, `demo/site/index.html`, `demo/site/play.html`, `demo/site/img/` |
| **Amir + Ilya** | Engineering, logic, concept: what the card says and why | `core.js`, `lib.js`, `deepseek.js`, `background.js`, `options.js`, `manifest.json`, `proxy/`, `test/`, logic in `content.js` / `zhida.js`, `demo/site/*.js`, `demo/site/ext/` (synced copy of the extension), `demo/tools/`, `docs/` |

**Amir + Ilya: split your part between you and write it here** (who owns which files). Two people in the same file = conflicts.

### Amir / Ilya split — DRAFT, Ilya to confirm

Proposed from who has worked where so far. Not agreed until Ilya confirms (edit this section, drop "DRAFT").

| Who | Area | Files |
|---|---|---|
| **Amir** | AI side: prompt, what the model says, proxy, demo game logic and data | `deepseek.js`, `proxy/`, `demo/tools/`, `demo/site/play.js`, `demo/site/sandbox.js`, `demo/site/i18n.js`, `demo/site/cases.json`, `demo/README.md` |
| **Ilya** | Extension side: data collection, signals, cache, card logic | `lib.js`, `core.js`, `background.js`, `options.js`, `manifest.json`, logic in `content.js` / `zhida.js`, `test/`, `docs/validation/` |

- `demo/site/ext/` is a copy of Ilya's files: only re-synced (`cp core.js lib.js content.css demo/site/ext/`), never edited by hand. Whoever syncs it says so in the commit.
- Cross-owner changes (e.g. Amir needs a new field from `core.js`) go through the owner's review or a PR, not a direct edit.
- `docs/dev/` is shared: each edits the part about their own files.

## The seam (contract between UI and logic)

The card's HTML is built in `content.js` and `zhida.js`, so this is the shared zone.

- **CSS classes are the contract.** Card on answers: `kta-wrap kta-box kta-card kta-head kta-type kta-t-{pro,org,biz,normal,unknown} kta-conf kta-signals kta-why kta-foot kta-link kta-btn kta-cached kta-loading kta-spinner kta-error`. Zhida panel: `kta-z-*`. Logic does not rename/remove them without a note here; UI does not invent data the logic does not return.
- **Card fields** (what logic returns, what UI shows): author type, confidence, signals, "why" explanation, verdict text (plain language, EN + ZH). Adding/removing a field = commit message `card-contract: …` + line here.
- **Markup changes:** Tarlan may restructure the card's HTML inside `content.js`/`zhida.js` only in the render part, with commit message `ui: card markup …`. Logic changes there → `logic: …`.
- **Where the card is actually built:** the result card itself (`renderResult`, `renderLoading`, `renderError`) is in `core.js`, shared by `content.js` and `zhida.js`. `content.js` builds the button and page chips, `zhida.js` the panel. So the render part of `core.js` is in the shared zone too.

### Contract additions not yet merged to main (from PR #4 and PR #8)

- `card-contract:` field **`badge_fit`**: "对口" | "跨领域" | "无法判断" | null. Does the author's credential match the question. Shown only when the author has a verification, as "认证与问题：…". Experimental, to validate on the test 02 cases before judges see it. (PR #4)
- `card-contract:` fields **`why_en`, `signals_en`**: English copy of `why` / `signals`, used by the demo's EN toggle. Older recorded verdicts may not have them (`demo/tools/translate-verdicts.js` fills them). (PR #4 branch)
- `card-contract:` classes **`kta-chip`** (page facts next to the button: "本回答有 N 张商品卡片", "签名含联系方式或合作信息"; no AI), **`kta-fit`**, **`kta-fit-off`** (the badge_fit label; `-off` = 跨领域). (PR #4)
- Demo game, not the card: tag class **`tag unsure`** ("AI wasn't sure", the AI said 无法判断 and it is not scored). Grey via `var(--unsure, #8a94a6)` until `style.css` styles it. (PR #8)
- PR #8 changes **what the card says** (prompt: selling signals beat a credential; 无法判断 only with < 5 answers), not its fields. Needs to be settled before the 04.12 freeze.

## Timeline

- **04.12** — concept frozen (Amir + Ilya). After that UI is not redrawn because of concept changes.
- **Open PR #4 (`fix/live-test-findings`)** touches `content.css`, `content.js`, `demo/site/index.html`, `play.html`. Tarlan's UI branch starts after it is merged, or from that branch.
- **05–07.12** — submission. **19.12** — final.

## UI check (Tarlan)

5-second test: show the card to 5–8 people, ask "can you trust this author?". Count correct answers before and after the redesign — the number goes into the pitch.
