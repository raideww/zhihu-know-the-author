// Runs the extension's core.js on recorded data: no Zhihu login, no DeepSeek key.
/* global createKtaCore, LANG */
const Sandbox = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {};
  const api = {}; // case id -> Promise<{profile, history}>
  let active = null; // case being played; its recorded DeepSeek verdict answers kta:analyze

  window.chrome = {
    storage: { local: {
      get: async (k) => ({ [k]: store[k] }),
      set: async (o) => { Object.assign(store, o); }
    } },
    runtime: { sendMessage: async (msg) => {
      if (msg.type !== "kta:analyze") return null;
      await sleep(1200); // the real DeepSeek call takes a few seconds
      return active && active.ai ? { ok: true, result: active.ai } : { ok: false, error: "deepseek" };
    } }
  };

  // Same contract as the extension's fetchRaw: absolute zhihu.com URL in, {status, contentType, body} out.
  async function fetchRaw(url) {
    const m = url.match(/\/api\/v4\/members\/([^/?]+)(?:\/(answers|articles))?/);
    if (!m) return { status: 404, contentType: "text/plain", body: "" };
    const id = decodeURIComponent(m[1]);
    api[id] = api[id] || fetch(`api/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try {
      const d = await api[id];
      // Recorded cases have no articles yet: an empty list, like an author who writes none.
      const body = m[2] === "answers" ? d.history
        : m[2] === "articles" ? (d.articles || { data: [], paging: { totals: 0 } })
        : d.profile;
      return { status: 200, contentType: "application/json", body: JSON.stringify(body) };
    } catch { delete api[id]; return { status: 500, contentType: "text/plain", body: "" }; }
  }

  const core = createKtaCore(fetchRaw, { lang: typeof LANG === "string" ? LANG : "zh", gapMs: 700, slowGapMs: 700 }); // recorded data: no slow-down
  let shown = null; // { c, box, entry }: the card on screen, redrawn when the language changes

  function draw(c, box, entry) {
    core.renderResult(box, c.id, entry);
    const a = box.querySelector(".kta-foot a"); // real profile link: names are masked here
    if (a) a.remove();
  }
  let seq = 0; // bumps on every new case/attempt: a late answer for an old one is dropped
  return {
    core,
    play(c) { active = c; seq++; shown = null; },
    setLang(l) {
      core.setLang(l);
      if (shown && shown.box.isConnected && shown.box.childElementCount) draw(shown.c, shown.box, shown.entry);
    },
    // true = verdict shown, false = error card shown (retry calls `retry`), null = superseded.
    async analyze(c, box, retry) {
      active = c;
      const my = ++seq;
      core.renderLoading(box, "…");
      try {
        // force: every round replays the real flow (pause + no "缓存" badge), even on a second playthrough.
        const entry = await core.analyzeAuthor(c.id, c.current, { force: true, onStep: (s) => { if (my === seq) core.renderLoading(box, s); } });
        if (my !== seq) return null;
        shown = { c, box, entry };
        draw(c, box, entry);
        return true;
      } catch (e) {
        if (my !== seq) return null;
        core.renderError(box, e.code || "deepseek", retry);
        return false;
      }
    }
  };
})();
