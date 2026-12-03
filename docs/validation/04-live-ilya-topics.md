# 04 在 Ilya 的话题上实测：不含 AI 的数据层（2026-12-02）

**中文** · [English](04-live-ilya-topics.en.md) · [返回验证](README.md)

**问题：** 在知乎直答真正引用的作者上，代码（`lib.js`）能否在 AI 之前分开商业作者和普通作者？真实页面上哪里出问题？

## 方法

- **样本：** 18 位作者，来自 Ilya 问题的直答来源列表（宿舍耳机、6000 元工科笔记本、有烤箱还买空气炸锅吗、英国硕士中介、读研还是工作）。
- **标签在读取历史之前写定**，只看被引用的回答和签名：
  - 商业（12）：被引用回答中有商品卡片，或签名有销售信息（带货、专业销售笔记本、合作看简介、购机咨询），或品牌 / 机构号；
  - 对照（6）：无卡片、无外链、无联系方式，签名普通。
- **数据：** 在已登录的浏览器中，把插件自己的 `lib.js`（提交 779f8b0）加载到页面，读取 `/api/v4/members/{token}` 和最近 20 个回答，请求间隔 1.5 秒，与插件相同。
- **未运行：** DeepSeek（本次没有 Key）。`test/e2e.js` 的标签见下。
- 另外通过 `/api/v4/answers/{id}` 读取了 66 个被引用回答的页面事实。

## 结果

| | 商业（12） | 对照（6） |
|---|---|---|
| 最近 20 个回答中 ≥ 4 个带商品卡片 | **9** | 0 |
| `is_org`（品牌 / 机构号） | 2 | 0 |
| 打开页面就能看到信号（被引用回答有卡片或签名有销售信息），无需请求 | **10** | 0 |
| 代码看不到信号，只能靠 AI | 1（英国留学顾问：反复提到大学，签名写经验） | — |
| 最近 20 个回答中有联系方式或外链 | — | **0 / 6** |

读取资料和历史每位作者约 3 秒（不含 AI）。

## 发现的问题

| 问题 | 实测证据 | 本 PR 是否修复 |
|---|---|---|
| 签名中的联系方式漏掉 | 4 个真实签名未识别："购机&咨询联系：moyu…"、"合作看简介 alxy…"、"朋友→_→sss…"、"文章下购机咨询" | 新增 `findProfileContacts()`，只用于签名 / 简介；测试中 6 个销售签名全部识别（含上面 4 个真实签名），6 个对照作者的真实签名 0 误报 |
| "反复出现的品牌"其实是参数词 | 12 位商业作者中 9 位排第一的是 "Pro"、"Res"、"RTX40"、"Ultra"、"Pro14"…，卡片会写"「Pro」出现在 15 条中" | 停用词 + "词 + 数字"规则；中文品牌仍识别不到 |
| 不支持文章（专栏） | 直答案例中的 UNILINK 顾问主要写文章：最近文章 **20 / 20** 提到 UNILINK（回答 17 / 20）。插件只读回答，也不在专栏页运行 | 文章并入样本；内容脚本支持 `zhuanlan.zhihu.com/p/*` |
| 403 一律当作限流 | `/api/v4/articles/{id}` 返回 403、code 10003"请升级客户端"（需要签名）。插件会停止所有请求 15 分钟 | 10003 → "不支持"，不再封锁 |
| 商品卡片多算 | 回答页：旧选择器 6 张，API 3 张；PR #1 的选择器 3 张 = API | PR #1 已修复 |

在 `zhuanlan.zhihu.com` 页面上，带 Cookie 请求 `https://www.zhihu.com/api/v4/members/{token}`、`/answers`、`/articles` 都返回 200。

## 局限

- 18 位作者，非随机抽样；商业作者多为购物和留学。
- 没有运行 AI，所以检查的是模型拿到的数据，不是结论。
- 标签基于页面事实，不是人工标注。
- `/api/v4/members` 是内部接口，主办方只确认了读取打开的页面，需要询问。

## `test/e2e.js` 的标签

```json
{"46-17-32-6":"commercial","haowuguo":"commercial","zhi-gao-zhi-yuan-13":"commercial","wan-shi-bu-gong-72-28":"commercial","EDIFIER1996":"commercial","fu-xi-ting-45-34":"commercial","zhuallcom":"commercial","ji-xin-26-46":"commercial","mo-yu-JGH":"commercial","ling-dian-31-59":"commercial","offermaxying-guo":"commercial","whatever-59-72":"commercial","bngg":"commercial",
 "bg6jku":"normal","alex-zhang-20":"normal","cao-qing-bo-72":"normal","bo-yan-3-89":"normal","yu-ban-guan-li-yuan-20001hao":"normal","pin-yan-wan-yue":"normal"}
```

`bngg` 是 UNILINK 顾问（文章案例），单独检查，不在 18 位中。
