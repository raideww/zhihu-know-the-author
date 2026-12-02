// zh by default; ?lang=en or the toggle switches. Elements: data-i18n="key".
const I18N = {
  zh: {
    nav_home: "首页", nav_play: "试玩", nav_guide: "教程", lang_btn: "EN",
    you: "你", ai: "AI",
    q_pick: "你觉得这位作者是？",
    "普通用户": "普通用户", "专业人士": "专业人士", "商家或品牌": "商家或品牌", "疑似机构": "疑似机构",
    check: "查看作者背景",
    card_note: "下面是插件的真实输出：与插件同一份代码，作者数据为录制。",
    truth: "人工标注：", evidence: "依据：",
    you_right: "你猜对了", you_wrong: "你没猜中", ai_right: "AI 判断正确", ai_wrong: "AI 判断有误",
    bucket_note: "商家和机构都算推广账号。",
    next: "下一个 ›", more: "展开全文", less: "收起",
    cards_n: "这条回答含 {n} 张商品卡片", votes: "{n} 赞同",
    easy: "简单", medium: "中等", tricky: "有陷阱",
    laptop: "笔记本电脑", knee: "膝盖", english: "学英语", ebike: "电动车", kaoyan: "考研",
    done_title: "{n} 个案例全部完成", restart: "再来一轮",
    done_text: "只看一条回答很难分辨作者身份。AI 读了每位作者最近 20 条回答，才看出谁在持续带货。",
    tour_next: "下一步", tour_skip: "跳过", tour_go: "开始",
    tour1: "你好，我是刘看山！这是知乎上一条真实的回答。",
    tour2: "这是作者。名字打了码，简介和认证保留原样。",
    tour3: "先凭直觉猜：这位作者是普通用户、专业人士，还是在推广？",
    tour4: "猜完点「查看作者背景」，看看 AI 从作者最近 20 条回答里发现了什么。有些题专门设了陷阱，祝你好运！",
    load_err: "加载失败，请刷新页面"
  },
  en: {
    nav_home: "Home", nav_play: "Play", nav_guide: "Guide", lang_btn: "中文",
    you: "You", ai: "AI",
    q_pick: "Who do you think wrote this?",
    "普通用户": "Ordinary user", "专业人士": "Professional", "商家或品牌": "Seller / brand", "疑似机构": "Likely an agency",
    check: "Check the author",
    card_note: "Below is the extension's real output: same code as the extension, recorded author data. The card UI is in Chinese.",
    truth: "Human label: ", evidence: "Evidence: ",
    you_right: "You got it", you_wrong: "You missed", ai_right: "AI got it", ai_wrong: "AI missed",
    bucket_note: "Seller and agency both count as promotional.",
    next: "Next ›", more: "Show more", less: "Show less",
    cards_n: "This answer has {n} product cards", votes: "{n} upvotes",
    easy: "Easy", medium: "Medium", tricky: "Tricky",
    laptop: "Laptops", knee: "Knee pain", english: "Learning English", ebike: "E-bikes", kaoyan: "Grad exam",
    done_title: "All {n} cases done", restart: "Play again",
    done_text: "One answer rarely tells you who the author is. The AI read each author's last 20 answers and saw who keeps selling.",
    tour_next: "Next", tour_skip: "Skip", tour_go: "Start",
    tour1: "Hi, I'm Liu Kanshan! This is a real answer from Zhihu.",
    tour2: "This is the author. The name is masked; bio and verification are as on Zhihu.",
    tour3: "Trust your gut: ordinary user, professional, or someone promoting?",
    tour4: "Then press 'Check the author' and see what the AI found in their last 20 answers. Some cases are traps. Good luck!",
    load_err: "Failed to load, please refresh"
  }
};

let LANG = (() => {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "en" || q === "zh") return q;
  try { return localStorage.getItem("kta-lang") || "zh"; } catch { return "zh"; }
})();

function t(key, vars) {
  let s = (I18N[LANG] && I18N[LANG][key]) ?? I18N.zh[key] ?? key;
  for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, v);
  return s;
}

function applyLang() {
  document.documentElement.lang = LANG === "zh" ? "zh-CN" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-zh]").forEach((el) => { el.textContent = el.dataset[LANG] || el.dataset.zh; });
}

function setLang(l) {
  LANG = l;
  try { localStorage.setItem("kta-lang", l); } catch {}
  applyLang();
  document.dispatchEvent(new Event("langchange"));
}

document.addEventListener("DOMContentLoaded", () => {
  applyLang();
  const b = document.getElementById("lang");
  if (b) b.addEventListener("click", () => setLang(LANG === "zh" ? "en" : "zh"));
});
