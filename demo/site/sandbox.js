// Runs the extension's core.js on recorded data: no Zhihu login, no DeepSeek key.
/* global createKtaCore */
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
    const m = url.match(/\/api\/v4\/members\/([^/?]+)(\/answers)?/);
    if (!m) return { status: 404, contentType: "text/plain", body: "" };
    const id = decodeURIComponent(m[1]);
    api[id] = api[id] || fetch(`api/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try {
      const d = await api[id];
      return { status: 200, contentType: "application/json", body: JSON.stringify(m[2] ? d.history : d.profile) };
    } catch { delete api[id]; return { status: 500, contentType: "text/plain", body: "" }; }
  }

  const core = createKtaCore(fetchRaw);
  return {
    core,
    play(c) { active = c; },
    async analyze(c, box) {
      active = c;
      core.renderLoading(box, "…");
      try {
        const entry = await core.analyzeAuthor(c.id, c.current, { onStep: (s) => core.renderLoading(box, s) });
        core.renderResult(box, c.id, entry);
        const a = box.querySelector(".kta-foot a"); // real profile link: names are masked here
        if (a) a.remove();
      } catch (e) {
        core.renderError(box, e.code || "deepseek", () => this.analyze(c, box));
      }
    }
  };
})();
