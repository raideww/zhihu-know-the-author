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

## The seam (contract between UI and logic)

The card's HTML is built in `content.js` and `zhida.js`, so this is the shared zone.

- **CSS classes are the contract.** Card on answers: `kta-wrap kta-box kta-card kta-head kta-type kta-t-{pro,org,biz,normal,unknown} kta-conf kta-signals kta-why kta-foot kta-link kta-btn kta-cached kta-loading kta-spinner kta-error`. Zhida panel: `kta-z-*`. Logic does not rename/remove them without a note here; UI does not invent data the logic does not return.
- **Card fields** (what logic returns, what UI shows): author type, confidence, signals, "why" explanation, verdict text (plain language, EN + ZH). Adding/removing a field = commit message `card-contract: …` + line here.
- **Markup changes:** Tarlan may restructure the card's HTML inside `content.js`/`zhida.js` only in the render part, with commit message `ui: card markup …`. Logic changes there → `logic: …`.

## Timeline

- **04.12** — concept frozen (Amir + Ilya). After that UI is not redrawn because of concept changes.
- **Open PR #4 (`fix/live-test-findings`)** touches `content.css`, `content.js`, `demo/site/index.html`, `play.html`. Tarlan's UI branch starts after it is merged, or from that branch.
- **05–07.12** — submission. **19.12** — final.

## UI check (Tarlan)

5-second test: show the card to 5–8 people, ask "can you trust this author?". Count correct answers before and after the redesign — the number goes into the pitch.
