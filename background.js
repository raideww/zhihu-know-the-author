// Service worker: talks to DeepSeek. The API key is read here and never sent to the page.
/* global KTA_DS */
importScripts("deepseek.js");

// Optional local config (git-ignored) so a demo machine works without typing the key:
// know-the-author/config.local.json = {"deepseekKey": "sk-..."}
async function localConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL("config.local.json"));
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

async function analyze(payload) {
  const stored = await chrome.storage.local.get(["deepseekKey", "deepseekModel"]);
  const deepseekKey = stored.deepseekKey || (await localConfig()).deepseekKey;
  const deepseekModel = stored.deepseekModel;
  if (!deepseekKey) return { ok: false, error: "nokey" };
  try {
    const raw = await KTA_DS.ask(payload, deepseekKey, deepseekModel || KTA_DS.DEFAULT_MODEL);
    return { ok: true, result: KTA_DS.normalize(raw) };
  } catch (e) {
    console.warn("[know-the-author] DeepSeek error:", e);
    return { ok: false, error: "deepseek", detail: String((e && e.message) || e) };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "kta:analyze") {
    analyze(msg.payload).then(sendResponse);
    return true; // async response
  }
  if (msg && msg.type === "kta:openOptions") {
    chrome.runtime.openOptionsPage();
  }
  return false;
});
