// Service worker: talks to DeepSeek. The API key is read here and never sent to the page.
/* global KTA_DS */
importScripts("deepseek.js");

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

// Proxy (proxy/index.js on Alibaba Cloud FC) for builds shared without a DeepSeek key:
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
      return { ok: false, error: "deepseek", detail: `proxy ${res.status} ${(data && data.error) || ""}` };
    }
    return { ok: true, result: KTA_DS.normalize(data.result) };
  } catch (e) {
    console.warn("[know-the-author] proxy error:", e);
    return { ok: false, error: "deepseek", detail: String((e && e.message) || e) };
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

// Zhihu API for zhida.js: zhida.zhihu.com cannot read www.zhihu.com/api/v4 reliably because of CORS
// (members/{token} answered, members/{token}/answers was blocked on 2026-12-02).
// The service worker has host permission for www.zhihu.com and sends the user's cookies.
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg && msg.type === "kta:zhihuFetch") {
    zhihuFetch(msg.url).then(sendResponse);
    return true;
  }
  if (msg && msg.type === "kta:analyze") {
    analyze(msg.payload).then(sendResponse);
    return true; // async response
  }
  if (msg && msg.type === "kta:openOptions") {
    chrome.runtime.openOptionsPage();
  }
  return false;
});
