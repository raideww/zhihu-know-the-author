// zh by default; ?lang=en or the toggle switches. Elements: data-i18n="key".
const I18N = {
  zh: {
    nav_home: "首页", nav_play: "试玩", nav_guide: "教程", lang_btn: "EN",
    you: "你", ai: "AI",
    q_pick: "这是谁的声音？",
    prog: "第 {i} / {n} 题", finish: "结束并看结果", see_result: "看结果 ›",
    pick_hint: "读完这条回答，猜猜作者是哪种身份。要猜准具体是哪一种。",
    "v_普通用户": "最近的回答中未发现卖货或导流", "v_专业人士": "专业视角，有相关职业背景", "v_商家或品牌": "有商业利益，推荐可能有偏向", "v_疑似机构": "机构视角，可能在为某家机构引流",
    ai_said: "AI 判断：", "无法判断": "无法判断",
    strip_title: "AI 看到的：作者最近 {n} 条回答",
    strip_sub: "每格一条回答，带颜色的是推广信号。点格子看是哪道题。",
    strip_empty: "这位作者没有公开的历史回答。",
    f_cards: "商品卡片", f_contact: "联系方式", f_links: "外部链接", f_brand: "反复出现「{name}」", f_none: "最近的回答里没有推广信号。",
    tr_note: "", done_partial: "你答了 {n} 题", done_random: "随机 {n} 题完成", done_traps: "5 道困难陷阱题完成", play_random: "再来一轮（随机 5 题）", play_traps: "困难模式（5 道陷阱题）", play_all: "挑战全部 26 个案例",
    seed_label: "本轮编号 #{seed}", seed_link: "同题链接",
    ai_miss_note: "这里 AI 判断有误：{why}",
    done_cmp: "对照人工标注：都对\u00a0{both} · 只有你对\u00a0{youOnly} · 只有\u00a0AI\u00a0对\u00a0{aiOnly} · 都未中\u00a0{neither}",
    done_peek: "你在作答前查看了 {p} / {n} 位作者的历史记录。",
    peek_btn: "先看作者最近 20 条历史（提示）",
    try_zhihu: "去真实知乎试用（下载插件） →",
    done_ai: "本轮插件答对 {you}/{youN}。以上仅为试玩里的 {n} 个演示案例（插件精确匹配 {ok} 个，{pct}%），与首页的直答作者实测不同（详见首页）。两组数字均在调过规则的同一批数据上测得，非独立新作者测试。",
    by_voice: "你分得清哪些声音",
    ins_all: "四种声音你都分得清。", ins_good: "你很会认出「{a}」。", ins_bad: "最容易骗过你的是「{b}」：你把它当成了「{c}」。",
    done_unsure: "另有 {u} 个案例 AI 没下结论（无法判断），不计入。",
    "普通用户": "普通用户", "专业人士": "专业人士", "商家或品牌": "商家或品牌", "疑似机构": "疑似机构",
    check: "查看作者背景",
    card_note: "下面是插件的真实输出：与插件同一份代码，作者数据为录制。",
    truth: "人工标注：", evidence: "依据：",
    you_right: "你猜对了", you_wrong: "你没猜中", ai_right: "AI 判断正确", ai_wrong: "AI 判断有误", ai_unsure: "AI 没下结论",
    next: "下一个 ›", more: "展开全文", less: "收起",
    cards_n: "这条回答含 {n} 张商品卡片", votes: "{n} 赞同",
    easy: "简单", medium: "中等", tricky: "有陷阱",
    laptop: "笔记本电脑", knee: "膝盖", english: "学英语", ebike: "电动车", kaoyan: "考研",
    done_title: "{n} 个案例全部完成", restart: "再来一轮",
    done_text: "只看一条回答，很难听出是谁在说话。插件读了每位作者最近 20 条回答，告诉你这条回答是亲身经验、专业意见，还是商家或机构的声音。",
    tour_next: "下一步", tour_skip: "跳过", tour_go: "开始",
    tour1: "你好，我是刘看山！这是知乎上一条真实的回答。",
    tour2: "这是作者。名字打了码，简介和认证保留原样。",
    tour3: "先凭直觉猜：这是普通人的亲身经验、专业人士的意见，还是商家或机构的声音？",
    tour4: "选好后会出现「查看作者背景」按钮，点它，看看 AI 从作者最近 20 条回答里发现了什么。有些题专门设了陷阱，祝你好运！",
    load_err: "加载失败，请刷新页面"
  },
  en: {
    nav_home: "Home", nav_play: "Play", nav_guide: "Guide", lang_btn: "中文",
    you: "You", ai: "AI",
    q_pick: "Whose voice is this?",
    prog: "Case {i} of {n}", finish: "Finish and see results", see_result: "See results ›",
    pick_hint: "Read the answer and guess who is speaking. Only the exact voice counts.",
    "v_普通用户": "No selling or funnelling found in recent answers", "v_专业人士": "Expert view, relevant professional background", "v_商家或品牌": "Has a commercial stake; recommendations may be biased", "v_疑似机构": "Agency view, may steer readers to one organisation",
    ai_said: "AI said: ", "无法判断": "Can't tell",
    strip_title: "What the AI saw: the author's last {n} answers",
    strip_sub: "One square per answer; coloured ones carry promo signals. Tap a square to see the question.",
    strip_empty: "This author has no public past answers.",
    f_cards: "Product cards", f_contact: "Contacts", f_links: "External links", f_brand: "Keeps naming '{name}'", f_none: "No promo signals in recent answers.",
    tr_note: "English translation. On Zhihu, and for the AI, the post is in Chinese.", done_partial: "You answered {n}", done_random: "{n} random cases done", done_traps: "5 hard trap cases done", play_random: "Play another random 5", play_traps: "Hard round (5 traps)", play_all: "Try all 26 cases",
    seed_label: "Round #{seed}", seed_link: "link to this round",
    ai_miss_note: "Here the AI missed: {why}",
    done_cmp: "vs. human label: both right\u00a0{both} · only you\u00a0{youOnly} · only AI\u00a0{aiOnly} · both missed\u00a0{neither}",
    done_peek: "You peeked at the author's history before guessing on {p} of {n} cases.",
    peek_btn: "Peek at author's last 20 answers (hint)",
    try_zhihu: "Try on real Zhihu (download extension) →",
    done_ai: "This round the extension got {you}/{youN}. These are only the {n} demo cases in this game (exact voice match on {ok}, {pct}%), separate from the Zhida author check on the home page. Both sets were used to tune the rules (in-sample, not an independent test on unseen authors).",
    by_voice: "Voices you can tell apart",
    ins_all: "You can tell all four voices apart.", ins_good: "You read “{a}” well. ", ins_bad: "The voice that fools you most: “{b}”. You took it for “{c}”.",
    done_unsure: " On {u} more it said it can't tell; those are not counted.",
    "普通用户": "Ordinary user", "专业人士": "Professional", "商家或品牌": "Seller / brand", "疑似机构": "Likely an agency",
    check: "Check the author",
    card_note: "Below is the extension's real output: same code as the extension, recorded author data. The card UI is shown in English.",
    truth: "Human label: ", evidence: "Evidence: ",
    you_right: "You got it", you_wrong: "You missed", ai_right: "AI got it", ai_wrong: "AI missed", ai_unsure: "AI wasn't sure",
    next: "Next ›", more: "Show more", less: "Show less",
    cards_n: "Product cards in this answer: {n}", votes: "{n} upvotes",
    easy: "Easy", medium: "Medium", tricky: "Tricky",
    laptop: "Laptops", knee: "Knee pain", english: "Learning English", ebike: "E-bikes", kaoyan: "Grad exam",
    done_title: "All {n} cases done", restart: "Play again",
    done_text: "One answer rarely tells you whose voice it is. The extension reads each author's last 20 answers and tells you whether you are reading experience, expertise, or a seller or agency.",
    tour_next: "Next", tour_skip: "Skip", tour_go: "Start",
    tour1: "Hi, I'm Liu Kanshan! This is a real answer from Zhihu.",
    tour2: "This is the author. The name is masked; bio and verification are as on Zhihu.",
    tour3: "Trust your gut: an ordinary person's experience, an expert's view, or a seller's or agency's voice?",
    tour4: "Once you pick, a 'Check the author' button appears. Press it to see what the AI found in their last 20 answers. Some cases are traps. Good luck!",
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
  document.querySelectorAll("[data-zh]").forEach((el) => {
    const v = el.dataset[LANG] || el.dataset.zh;
    if (el.tagName === "META") el.setAttribute("content", v); else el.textContent = v;
  });
  document.querySelectorAll("[data-zh-alt]").forEach((el) => { el.alt = el.dataset[LANG + "Alt"] || el.dataset.zhAlt; });
}

function setLang(l) {
  LANG = l;
  try { localStorage.setItem("kta-lang", l); } catch {}
  const u = new URL(location.href); // ?lang would win on reload over the toggle
  if (u.searchParams.has("lang")) { u.searchParams.delete("lang"); history.replaceState(null, "", u); }
  applyLang();
  document.dispatchEvent(new Event("langchange"));
}

document.addEventListener("DOMContentLoaded", () => {
  applyLang();
  const b = document.getElementById("lang");
  if (b) b.addEventListener("click", () => setLang(LANG === "zh" ? "en" : "zh"));
});
