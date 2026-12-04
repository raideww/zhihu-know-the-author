const $ = (id) => document.getElementById(id);
const status = (t) => { $("status").textContent = t; };

async function load() {
  const { deepseekKey = "", deepseekModel = "" } = await chrome.storage.local.get(["deepseekKey", "deepseekModel"]);
  $("key").value = deepseekKey;
  $("model").value = deepseekModel;
}

$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({
    deepseekKey: $("key").value.trim(),
    deepseekModel: $("model").value.trim()
  });
  status("已保存。");
});

load();
