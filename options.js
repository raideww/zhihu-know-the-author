const $ = (id) => document.getElementById(id);
const status = (t) => { $("status").textContent = t; };

async function load() {
  const { deepseekKey = "", deepseekModel = "", ktaPrefetch = [] } =
    await chrome.storage.local.get(["deepseekKey", "deepseekModel", "ktaPrefetch"]);
  $("key").value = deepseekKey;
  $("model").value = deepseekModel;
  $("prefetch").value = ktaPrefetch.join("\n");
}

$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({
    deepseekKey: $("key").value.trim(),
    deepseekModel: $("model").value.trim()
  });
  status("已保存。");
});

function toToken(line) {
  const s = line.trim();
  if (!s) return null;
  const m = s.match(/zhihu\.com\/(?:people|org)\/([^/?#\s]+)/);
  return m ? decodeURIComponent(m[1]) : s.replace(/^@/, "");
}

$("savePrefetch").addEventListener("click", async () => {
  const tokens = [...new Set($("prefetch").value.split("\n").map(toToken).filter(Boolean))];
  await chrome.storage.local.set({ ktaPrefetch: tokens });
  status(`已加入 ${tokens.length} 位作者。打开任意知乎页面后开始预加载。`);
});

$("clearCache").addEventListener("click", async () => {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith("kta:") || k === "ktaBlockUntil");
  await chrome.storage.local.remove(keys);
  status(`已清空 ${keys.length} 条缓存。`);
});

load();
