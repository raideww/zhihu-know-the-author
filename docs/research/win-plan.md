# Research plan: how to raise our chances in Zhihu Hackathon S3

Date: 2026-12-04 (concept freeze). Submission 05–07.12, final 19.12.
Main question: **what should we change in the product, the evidence and the pitch, in the time we have, to score higher with this jury?**

Each line below is one research question, handled by one agent (Haiku). Results: `docs/research/findings.md`.

## A. The competition itself (web)
| # | Question | Where to look |
|---|---|---|
| 1 | What are the official S3 rules: tracks, judging criteria and their weights, what goes in a submission, how the 19.12 final works? | Zhihu event page, 知乎 posts/columns, WeChat articles, news |
| 2 | Who won Zhihu Hackathon S1/S2 (and similar Chinese AI hackathons), and why? | 知乎, 36kr, 机器之心, 量子位, GitHub |
| 3 | Who is on the S3 jury, and what do they write and care about? | 知乎 profiles, interviews, talks |
| 4 | What is Zhihu's strategy now (Zhida, AI search, trust, 好物推荐, 认证), and which priorities can we tie our idea to? | earnings calls, Zhihu blog, press 2025–26 |
| 5 | What do Zhihu's own rules say about 软广/带货 disclosure, 认证 and "利益相关"? Does our product enforce what they already want? | 知乎社区规范, 认证 help pages, 知乎好物 rules |
| 6 | What else is entered in S3 or in our track, and how do we stand out? | 知乎 #知乎黑客松 posts, GitHub, Bilibili |

## B. Market, research, regulation (web)
| # | Question | Where to look |
|---|---|---|
| 7 | What tools already flag sponsored content or check source credibility (小红书, 知乎 extensions, Community Notes, NewsGuard, Fakespot), and how are we different? | Chrome Web Store, GitHub, product sites |
| 8 | What does research say about credibility cues and ad disclosure (does labelling change trust and decisions)? Which numbers can we cite? | Google Scholar, CNKI abstracts |
| 9 | Which Chinese laws back us up (互联网广告管理办法 2023, medical and legal advertising rules)? | gov.cn, SAMR, law firm summaries |

## C. Product and demo (repo + live site)
| # | Question | Where to look |
|---|---|---|
| 10 | What will a judge reading the repo trip on: TODOs, missing assets/video, empty team roles, broken links, zh/en mismatches? | README*, docs/, demo/ |
| 11 | Is the live demo fast, working and usable on mobile, and can it be reached from mainland China? | know-the-author.pages.dev, demo/site |
| 12 | Where is our validation weak: sample sizes, claims vs evidence, what will a skeptical judge attack? | docs/validation, docs/mvp-test* |
| 13 | How hard is it for a judge to try it: DeepSeek key, proxy, Chrome in China? What is the zero-setup path? | README, options.js, proxy/, docs/dev |
| 14 | How do we cut the 7.5 s median wait and raise accuracy (streaming, prefetch, model choice, caching)? | core.js, deepseek.js, background.js, docs/validation/05 |
| 15 | Which unfinished feature (badge fit, search labels, thread summary) gives the most effect per hour of work before 19.12? | NOTES.md, docs/idea*, code |

## D. Pitch and value
| # | Question | Where to look |
|---|---|---|
| 16 | What structure do winning hackathon pitches and 3-minute demo videos use, especially for Chinese juries? | Devpost winners, YC demo day advice, Chinese hackathon recaps |
| 17 | How do we speak Zhihu's own language (利益相关, 谢邀, 认真你就输了 culture, famous 软广 scandals) to make the story land? | 知乎 culture articles, well-known cases |
| 18 | How do we run a quick, believable user test with Chinese users before 19.12 (5-second test, A/B on decisions)? | UX research guides, our design/research.md |
| 19 | Why would Zhihu want this: how it fits into Zhida and 认证, a business case, and the risk of upsetting creators and advertisers? | Zhihu business model, creator economy reports |
| 20 | What risks and objections will judges raise (ToS/scraping, rate limits, privacy, defamation from a wrong "商家" label, false positives), and how do we answer them? | Zhihu ToS, PIPL, our code and docs |
