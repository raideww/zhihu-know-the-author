// Service worker: runs the author research for every tab and talks to DeepSeek.
// The API key is read here and never sent to the page.
/* global KTA_DS, createKtaCore */
importScripts("lib.js", "deepseek.js", "core.js");

// Optional local config (git-ignored) so a demo machine works without typing the key:
// config.local.json = {"deepseekKey": "sk-..."}
async function localConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL("config.local.json"));
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

// Proxy (proxy/index.js on Alibaba Cloud FC, Hong Kong) for builds shared without a DeepSeek key:
// config.local.json = {"proxyUrl": "https://....fcapp.run/", "proxyToken": "..."}
async function analyzeViaProxy(payload, url, token) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 40000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "X-KTA-Token": token },
      body: JSON.stringify({ payload })
    });
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) {
      console.warn("[know-the-author] proxy error:", res.status, data && data.error);
      const err = data && data.error;
      // "limit" = the proxy's daily cap (retrying today won't help); dskey / dsbusy / dstimeout come from DeepSeek
      const code = err === "limit" ? "quota" : ["dskey", "dsbusy", "dstimeout"].includes(err) ? err : "deepseek";
      return { ok: false, error: code, detail: `proxy ${res.status} ${err || ""}` };
    }
    return { ok: true, result: KTA_DS.normalize(data.result) };
  } catch (e) {
    console.warn("[know-the-author] proxy error:", e);
    return { ok: false, error: e && e.name === "AbortError" ? "dstimeout" : "deepseek", detail: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function analyze(payload) {
  const stored = await chrome.storage.local.get(["deepseekKey", "deepseekModel"]);
  const config = await localConfig();
  const deepseekKey = stored.deepseekKey || config.deepseekKey;
  const deepseekModel = stored.deepseekModel;
  if (!deepseekKey && config.proxyUrl && config.proxyToken) {
    return analyzeViaProxy(payload, config.proxyUrl, config.proxyToken);
  }
  if (!deepseekKey) return { ok: false, error: "nokey" };
  try {
    const raw = await KTA_DS.ask(payload, deepseekKey, deepseekModel || KTA_DS.DEFAULT_MODEL);
    return { ok: true, result: KTA_DS.normalize(raw) };
  } catch (e) {
    console.warn("[know-the-author] DeepSeek error:", e);
    const code = (e && e.code) || (e && e.name === "AbortError" ? "dstimeout" : "deepseek");
    return { ok: false, error: code, detail: String((e && e.message) || e) };
  }
}

// Zhihu API: the research runs here for all tabs. zhida.zhihu.com could not read www.zhihu.com/api/v4
// reliably because of CORS (members/{token}/answers was blocked on 2026-12-02); the service worker has
// host permission for www.zhihu.com and sends the user's cookies.
async function zhihuFetch(url) {
  if (typeof url !== "string" || !url.startsWith("https://www.zhihu.com/")) {
    return { status: 0, contentType: "", body: "" };
  }
  try {
    const res = await fetch(url, { credentials: "include" });
    return { status: res.status, contentType: res.headers.get("content-type") || "", body: await res.text() };
  } catch (e) {
    console.warn("[know-the-author] Zhihu fetch failed:", url, e);
    return { status: 0, contentType: "", body: "" };
  }
}

// Nothing about authors is stored any more (core.js keeps it in memory for 10 minutes). Remove what older
// versions saved: kta:data / kta:v / kta:last / kta:author keys and the old demo prefetch list.
async function pruneCache() {
  const all = await chrome.storage.local.get(null);
  const old = Object.keys(all).filter((k) => k.startsWith("kta:") || k === "ktaPrefetch");
  if (old.length) await chrome.storage.local.remove(old);
}
chrome.runtime.onStartup.addListener(pruneCache);
chrome.runtime.onInstalled.addListener(pruneCache);

// No key and no proxy: say so before spending Zhihu requests on an author.
async function preflight() {
  const stored = await chrome.storage.local.get("deepseekKey");
  if (stored.deepseekKey) return;
  const config = await localConfig();
  if (config.deepseekKey || (config.proxyUrl && config.proxyToken)) return;
  throw new research.KtaError("nokey");
}

// One research engine for all tabs: one Zhihu rate limit (1 request / 1.5 s, priority queue), one in-flight
// map (two tabs asking about the same author share the work), up to 4 DeepSeek calls at once.
const research = createKtaCore(zhihuFetch, { analyzeRaw: analyze, preflight });
// Live speed test only (validation 06): config.local.json {"zhihuGapMs": 800}, clamped to 300–5000 ms.
// Default stays 1500 ms until a test on 2–3 authors shows no 403.
// Pace after the burst (live block at ~130 requests in a row, 04.12): {"zhihuBurst": 40, "zhihuSlowGapMs": 3000}.
localConfig().then((c) => {
  if (c.zhihuGapMs) research.setZhihuGap(c.zhihuGapMs);
  if (c.zhihuBurst || c.zhihuSlowGapMs) research.setZhihuPace({ burst: c.zhihuBurst, slowGapMs: c.zhihuSlowGapMs });
});

// Content scripts (core.js, remote mode) open one port per author request.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "kta:research" || !port.sender || port.sender.id !== chrome.runtime.id) return;
  let open = true;
  port.onDisconnect.addListener(() => { open = false; });
  const send = (m) => { if (open) port.postMessage(m); };
  port.onMessage.addListener(async (m) => {
    // Zhida panel: a verdict from the last 10 minutes, if any
    if (m && m.op === "cached") {
      send({ ok: true, entry: typeof m.token === "string" ? await research.getCached(m.token) : null });
      if (open) port.disconnect();
      return;
    }
    // 全部分析 on a question page: the question's answer list (more than the page has loaded)
    if (m && m.op === "question") {
      try {
        const data = await research.questionAnswers(m.qid, {
          next: m.next, limit: Math.min(20, Math.max(5, Number(m.limit) || 20)), title: m.title, priority: m.priority
        });
        send({ ok: true, data });
      } catch (e) {
        console.warn("[know-the-author] question answers failed", m.qid, e);
        send({ ok: false, code: (e && e.code) || "zhihu", detail: String((e && (e.detail ?? e.message)) || "") });
      }
      if (open) port.disconnect();
      return;
    }
    if (!m || typeof m.token !== "string" || !m.token) return send({ ok: false, code: "zhihu", detail: "no token" });
    try {
      const entry = await research.analyzeAuthor(m.token, m.current || null, {
        force: !!m.force,
        priority: m.priority,
        hint: m.hint && typeof m.hint === "object" ? m.hint : null,
        onStep: (step) => send({ step })
      });
      send({ ok: true, entry });
    } catch (e) {
      console.warn("[know-the-author] research failed", m.token, e);
      send({ ok: false, code: (e && e.code) || "deepseek", detail: String((e && (e.detail ?? e.message)) || "") });
    }
    if (open) port.disconnect();
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg && msg.type === "kta:openOptions") {
    chrome.runtime.openOptionsPage();
  }
  return false;
});
