// Content script for zhida.zhihu.com: a background tag next to every cited author in a Zhida answer,
// and a panel under the answer listing the cited authors.
//
// Zhida's citation chips have no links. The authors come from the session data the page itself loads
// (GET /ai_ingress/session/{id}/list, parsed by KTA.zhidaCitations). Cite order in the answer text
// equals chip order on the page, which is how chips are matched to authors.
/* global KTA, createKtaCore */

(() => {
  const CHIP = '[data-testid="Button:zhida_message_corner_mark_btn"]';
  const MARK = "data-kta-z"; // on .Render-markdown: signature of the chips it was decorated for
  const QUIET_MS = 1500;     // the answer streams in; wait until the page stops changing
  const LIST_GAP_MS = 3000;
  const MAX_TRIES = 10;

  // The research runs in the service worker (core.js remote mode): one Zhihu rate limit for all tabs.
  const core = createKtaCore(null, { remote: true });
  const { h, TYPE_CLASS } = core;

  // token -> { status: idle|loading|done|error, step, entry, code, facts }
  const authors = new Map();

  // ---------- Session data ----------
  let list = null, listAt = 0, listSession = null;

  function sessionId() {
    const m = location.pathname.match(/^\/search\/(\d+)/);
    return m ? m[1] : null;
  }

  async function loadMessages(force) {
    const id = sessionId();
    if (!id) return [];
    if (!force && list && listSession === id) return list;
    if (Date.now() - listAt < LIST_GAP_MS && listSession === id) return list || [];
    listAt = Date.now();
    listSession = id;
    // Long sessions may page (`next`, `is_end`); only the first page is read.
    const res = await fetch(`/ai_ingress/session/${id}/list`, { credentials: "include" });
    if (!res.ok) throw new Error(`Zhida list ${res.status}`);
    list = KTA.zhidaAnswerMessages(await res.json()).map(KTA.zhidaCitations);
    return list;
  }

  // ---------- Matching chips to citations ----------
  function chipsOf(md) {
    return [...md.querySelectorAll(CHIP)].filter((c) => !c.parentElement.closest(CHIP));
  }

  const chipText = (c) => (c.innerText || "").trim();

  // Strict match first (chips and citations line up one to one). From the 3rd try on, when the answer is
  // surely saved, a loose alignment is accepted if at least half of the cited authors found their chip (#66).
  const LOOSE_FROM_TRY = 3;
  const align = (chips, cits) => KTA.zhidaAlign(chips.map(chipText), cits);
  const looseOk = (r) => r.matched > 0 && r.matched * 2 >= r.authors;

  // ---------- Painting ----------
  function state(token) {
    if (!authors.has(token)) authors.set(token, { status: "idle" });
    return authors.get(token);
  }

  function paintTag(tag, st) {
    tag.className = "kta-z-tag";
    if (st.status === "done") {
      tag.classList.add(TYPE_CLASS[st.entry.result.type] || "kta-t-unknown");
      tag.textContent = st.entry.result.type;
    } else if (st.status === "loading") {
      tag.classList.add("kta-z-busy");
      tag.textContent = "分析中…";
    } else if (st.status === "error") {
      tag.classList.add("kta-z-err");
      tag.textContent = "重试";
    } else {
      tag.textContent = "背景";
    }
    tag.title = st.status === "done" ? `AI 判断：${st.entry.result.why || st.entry.result.type}` : "查看作者背景";
  }

  function paintBox(box, token, st) {
    if (st.status === "done") core.renderResult(box, token, st.entry);
    else if (st.status === "loading") core.renderLoading(box, st.step || "准备中…");
    else if (st.status === "error") core.renderError(box, st.code, () => run(token, true));
    else box.replaceChildren();
  }

  function paint(token) {
    const st = state(token);
    const sel = `[data-kta-token="${CSS.escape(token)}"]`;
    document.querySelectorAll(`.kta-z-tag${sel}`).forEach((t) => paintTag(t, st));
    document.querySelectorAll(`.kta-z-box${sel}`).forEach((b) => paintBox(b, token, st));
  }

  // ---------- Analysis ----------
  // priority: "click" for a tag the user pressed, "batch" for 全部分析 (a click jumps ahead of it)
  async function run(token, force = false, priority = "click") {
    const st = state(token);
    if (st.status === "loading") return;
    Object.assign(st, { status: "loading", step: "准备中…" });
    paint(token);
    try {
      st.entry = await core.analyzeAuthor(token, st.facts, {
        force,
        priority,
        onStep: (t) => { st.step = t; paint(token); }
      });
      st.status = "done";
    } catch (e) {
      console.warn("[know-the-author]", e);
      Object.assign(st, { status: "error", code: e.code || "zhihu" });
    }
    paint(token);
    return st;
  }

  function openRow(panel, token, scroll) {
    const box = panel.querySelector(`.kta-z-box[data-kta-token="${CSS.escape(token)}"]`);
    if (!box) return;
    box.hidden = false;
    if (scroll) box.closest(".kta-z-row").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Inline tag: open the author's card in the panel. Tag inside the panel: toggle the card.
  function onTag(ev, panel, token, inPanel) {
    ev.preventDefault();
    ev.stopPropagation();
    const st = state(token);
    if (inPanel && st.status === "done") {
      const box = panel.querySelector(`.kta-z-box[data-kta-token="${CSS.escape(token)}"]`);
      if (box) box.hidden = !box.hidden;
      return;
    }
    openRow(panel, token, !inPanel);
    if (st.status === "idle") run(token);
    else if (st.status === "error") run(token, true);
  }

  // ---------- Decorating one answer ----------
  function clear(md) {
    md.querySelectorAll(".kta-z-tag").forEach((t) => t.remove());
    const p = md.nextElementSibling;
    if (p && p.classList.contains("kta-z-panel")) p.remove();
  }

  function buildPanel(cits) {
    const order = [];
    const cited = new Map();
    for (const c of cits) {
      if (!c.author) continue;
      if (!cited.has(c.author.token)) { order.push(c); cited.set(c.author.token, 0); }
      cited.set(c.author.token, cited.get(c.author.token) + 1);
    }
    const panel = h("div", { class: "kta-z-panel" });
    const allBtn = h("button", { class: "kta-btn", type: "button" }, "全部分析");
    // All authors start at once: the service worker loads them from Zhihu one request at a time and
    // runs DeepSeek for one author while the next one loads. A 403 or a missing key fails all of them fast.
    allBtn.addEventListener("click", async () => {
      allBtn.disabled = true;
      const jobs = [];
      for (const c of order) {
        const st = state(c.author.token);
        if (st.status === "done" || st.status === "loading") continue;
        openRow(panel, c.author.token, false);
        jobs.push(run(c.author.token, st.status === "error", "batch"));
      }
      await Promise.all(jobs);
      allBtn.disabled = false;
    });
    panel.append(h("div", { class: "kta-z-head" },
      h("span", { class: "kta-z-title" }, `引用来源的作者 · ${order.length} 位`), allBtn));

    for (const c of order) {
      const a = c.author;
      const tag = h("button", { class: "kta-z-tag", type: "button", "data-kta-token": a.token });
      tag.addEventListener("click", (ev) => onTag(ev, panel, a.token, true));
      const box = h("div", { class: "kta-z-box", "data-kta-token": a.token });
      box.hidden = true;
      const meta = [a.metrics, a.verification.join("；"), `被引用 ${cited.get(a.token)} 次`].filter(Boolean).join(" · ");
      panel.append(h("div", { class: "kta-z-row" },
        h("div", { class: "kta-z-line" },
          h("a", { class: "kta-z-name", href: `https://www.zhihu.com/${a.user_type === "organization" ? "org" : "people"}/${encodeURIComponent(a.token)}`, target: "_blank", rel: "noopener" }, a.name),
          tag,
          a.headline ? h("span", { class: "kta-z-headline" }, a.headline) : null),
        h("div", { class: "kta-z-meta" }, meta),
        box));
    }
    return { panel, tokens: order.map((c) => c.author.token) };
  }

  function decorate(md, chips, cits, { pairs, matched, authors }) {
    clear(md);
    const { panel, tokens } = buildPanel(cits);
    // Authors whose chip was not found still get their row in the panel, with page facts.
    for (const c of cits) if (c.author && !state(c.author.token).facts) state(c.author.token).facts = KTA.zhidaFacts(c);
    if (matched < authors) {
      panel.querySelector(".kta-z-head").after(h("div", { class: "kta-z-note" },
        `${authors - matched} 处引用没对上页面上的标记，未加标签；作者仍在下方列表中`));
    }
    chips.forEach((chip, i) => {
      const c = cits[pairs[i]];
      const a = c && c.author;
      if (!a) return;
      const tag = h("button", { class: "kta-z-tag", type: "button", "data-kta-token": a.token });
      tag.addEventListener("click", (ev) => onTag(ev, panel, a.token));
      const wrap = chip.closest(".Popover") ? chip.closest(".Popover").parentElement : chip;
      wrap.after(tag);
    });
    if (tokens.length) md.after(panel);
    md.setAttribute(MARK, sig(chips));
    md.setAttribute("data-kta-z-n", tokens.length ? String(md.querySelectorAll(".kta-z-tag").length) : "0");
    tokens.forEach(async (token) => {
      const st = state(token);
      if (st.status === "idle") {
        const hit = await core.getCached(token);
        if (hit && st.status === "idle") Object.assign(st, { status: "done", entry: { ...hit, cached: true } });
      }
      paint(token);
    });
  }

  const sig = (chips) => chips.map(chipText).join("|");

  // Decorated for these chips, and React has not removed our tags or panel since.
  function intact(md, chips) {
    if (md.getAttribute(MARK) !== sig(chips)) return false;
    if (md.getAttribute("data-kta-z-n") === "0") return true;
    const p = md.nextElementSibling;
    return !!(p && p.classList.contains("kta-z-panel")) &&
      md.querySelectorAll(".kta-z-tag").length === Number(md.getAttribute("data-kta-z-n"));
  }

  // ---------- Scan after the page goes quiet ----------
  const tries = new WeakMap();

  async function process() {
    const mds = [...document.querySelectorAll(".Render-markdown")]
      .map((md) => ({ md, chips: chipsOf(md) }))
      .filter(({ md, chips }) => chips.length && !intact(md, chips));
    if (!mds.length) return;

    let msgs;
    try { msgs = await loadMessages(true); } catch (e) { console.warn("[know-the-author]", e); return; }
    const used = new Set();
    let retry = false;
    const left = [];
    for (const { md, chips } of mds) {
      const idx = msgs.findIndex((cits, i) => !used.has(i) && align(chips, cits).strict);
      if (idx < 0) { left.push({ md, chips }); continue; }
      used.add(idx);
      decorate(md, chips, msgs[idx], align(chips, msgs[idx]));
    }
    for (const { md, chips } of left) {
      const n = (tries.get(md) || 0) + 1;
      tries.set(md, n);
      let pick = -1, res = null;
      if (n >= LOOSE_FROM_TRY) {
        msgs.forEach((cits, i) => {
          if (used.has(i)) return;
          const r = align(chips, cits);
          if (looseOk(r) && (!res || r.matched > res.matched)) { pick = i; res = r; }
        });
      }
      if (pick >= 0) { used.add(pick); decorate(md, chips, msgs[pick], res); continue; }
      if (n < MAX_TRIES) retry = true; // the answer may not be saved yet
      else showMiss(md);
    }
    if (retry) setTimeout(schedule, LIST_GAP_MS);
  }

  // Given up: say so under the answer instead of leaving it blank, which reads as "nothing found".
  function showMiss(md) {
    const p = md.nextElementSibling;
    if (p && p.classList.contains("kta-z-miss")) return;
    const again = h("button", { class: "kta-link", type: "button" }, "重试");
    const line = h("div", { class: "kta-z-panel kta-z-miss" }, "知其人：这条回答的引用没对上作者，未加标签 ", again);
    again.addEventListener("click", () => { tries.delete(md); line.remove(); schedule(); });
    md.after(line);
  }

  let timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(process, QUIET_MS);
  }

  // Ignore our own changes (painting tags and cards), so they do not restart the quiet timer.
  const OURS = ".kta-z-tag, .kta-z-panel";
  const inOurs = (n) => {
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    return !!(el && el.closest(OURS));
  };
  const isOurs = (r) => inOurs(r.target) ||
    (r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType === 1 && n.matches(OURS)));

  new MutationObserver((records) => {
    if (!records.every(isOurs)) schedule();
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  schedule();
})();
