# Demo video (~90 s)

The video is optional in the submission but earns extra points. Judges are Chinese: voice or subtitles in Chinese.
Plan from #51 (beat sheet), updated 05.12 after #112/#113. Questions below were tested live on 05.12 with the
extension on `main` c55ffd1 and the FC proxy.

## Before recording
- **Build.** Install the jury zip *downloaded from the site* once Tarlan has deployed it. The video then shows what a
  judge gets, and recording it doubles as a test of that path.
- **Browser.** A separate Chrome profile, only our extension pinned, bookmarks bar hidden. A Zhihu account whose
  name and avatar may be shown. Window 1920×1080, page zoom 110–125% so the card text is readable on a phone.
- **Warm-up.** Run every question once right before recording, so you know what will appear.
- **Real people.** A named author labelled 商家或品牌 in a public video is a reputation risk (名誉权, see #52).
  Blur names and avatars in the edit. The evidence lines on the card stay readable.
- **Waiting.** One author takes 2–16 s; 全部分析 does about 22 authors in 90 s. Cut the waits and show a small
  「加速」 label, so the speed-up is honest.

## Tested questions
`zhida.zhihu.com/search/…` links belong to one account, so ask the 直答 questions again in the recording profile.
The answer and its cited authors can differ from what we saw; pick whichever run looks closest.

| # | Where | What to do | What we got on 05.12 |
|---|---|---|---|
| 1 | 直答: **蓝牙耳机推荐** | click 背景 next to a cited author, then 全部分析 in 「引用来源的作者」 | 2 cited authors, both 商家或品牌. The strong one: 24 of the last 25 answers/articles carry product cards, one answer says "私信我", 依据：充分 |
| 2 | Question page: [哪款开放式蓝牙耳机更值得购买？](https://www.zhihu.com/question/628936655) (274 answers) | click 全部分析 in the bar above the answers, let it run ~90 s | 22 authors checked: 21 商家或品牌 (95%), 1 专业人士. The 「各类作者怎么说」 summary appears with quotes |
| 3 | 直答: **跑步后膝盖疼还能继续跑吗？** | 全部分析 in 「引用来源的作者」 | 7 cited authors: 6 普通用户, 1 商家或品牌. Cards say "最近20条回答里没有商品卡片…" |

Question 3 is the contrast: without it the video suggests that everyone is a seller.

Avoid on camera: the stats line of question 1's cards says 「DeepSeek」出现在 12 条中. This is real (the earphones
are sold with a "讯飞×DeepSeek" feature and the same ad line repeats), but viewers will confuse it with our AI.

## Beat sheet and subtitles

| Time | Screen | Subtitle (ZH) |
|---|---|---|
| 0–10 s | Q1: 直答 answer with cited authors | 直答告诉你答案出自谁。可你知道，这些答主里谁在卖货吗？ |
| 10–30 s | Click 背景 → the seller card opens; zoom on the evidence lines | 点一下「背景」：最近 25 条回答里 24 条带商品卡片，还写了"私信我"。每条判断都附上依据和主页链接。 |
| 30–45 s | Q2: 全部分析 on the question page (加速), the bar fills up | 整个问题也能一起查：这个耳机问题下，已查的 22 位作者里 21 位在卖货。 |
| 45–55 s | Scroll to 「各类作者怎么说」 | 再按作者类型，把各方的观点分开总结。 |
| 55–65 s | Q3: the running question, mostly 普通用户 | 换个问题，结果就不一样：膝盖问题的 7 位作者里 6 位是普通用户。 |
| 65–80 s | Number card (text on a plain background) | 在直答引用的 125 位作者上，认出 49 位卖家中的 48 位。（规则在这批作者上调整过，新作者尚未测试） |
| 80–90 s | Principles + links | 不打分，不隐藏回答，只给事实和链接。不反对推广，反对隐藏的推广。know-the-author.pages.dev |

English version of the subtitles, if needed: ask Claude to translate this table in one pass.

## The number card
Ilya's rerun (run 6, #117, wording fixed in #120): sellers 48/49 on the 125 authors cited by 直答 (117 scored).
Agreed with Tarlan on 05.12: the card shows **only 48 / 49 sellers**, not the overall 93%, because the rules were tuned
on these same authors and there is no fresh-author test before the demo. The caveat stays on the card and must be
readable, not small print. If someone asks for the overall number: 109/117 (93%) on selling vs not, exact type 98/117.

## Recording and editing
- macOS: Cmd+Shift+5 → "Record Selected Portion", only the browser window. OBS or Screen Studio work too.
- Record silent takes per beat, then put text and voice on top in 剪映 / CapCut.
- Export 1080p, H.264, under 100 MB.

## Upload
- Bilibili (unlisted is fine) or the file straight into the submission form. **Not YouTube**: it does not open
  in mainland China.
- Then replace 「演示视频（即将上线）」 / "Video (coming soon)" in `README.md` and `README.en.md` with the link (#51).

## Order (freeze 06.12 20:00)
1. Tarlan deploys the new zip → install it from the site.
2. Record and edit beats 1–5 and 7 (~1 h).
3. Number card: 48 / 49 sellers with the tuned-on caveat (done, see above).
4. Upload, put the link into both READMEs.
