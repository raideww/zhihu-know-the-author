# 06 — разбор несовпадений (для чтения командой)

Все 19 несовпадений и 8 спорных случаев из прогона на 125 авторах (`06-live-125.md`). Ники и контакты скрыты (`***`).
Ссылки на реальные профили — в приватном файле у Ильи (`kta-06-misses-PRIVATE-links.md`), не в git.

Как читать: **человек** — метка по фактам до ИИ; **ИИ** — ответ текущего промпта; **итог** — моё мнение, его и обсуждаем.

Вопросы на обсуждение: (1) один бренд/сайт во многих ответах без карточек — это 商家 или нет? (2) самоописание профессии без бейджа — 专业人士 или 普通用户? (3) только 公众号 в подписи — продажа?

## 1. ИИ прав, ошиблась разметка (4)

### A18 · 300元降噪耳机
- **человек:** 普通用户 — чисто по истории
- **факты:** история: 0 карточек; ответ-источник: 3 карточки
- **ИИ:** 商家或品牌 (medium) — 当前回答带3张商品卡片，历史20条却无商业信号，前后矛盾。
  - en: Current answer has 3 product cards, while the last 20 answers show no commercial signals; inconsistent.
- **итог:** Разметка смотрела только историю. Ответ, который показал 直答, продаёт.

### A25 · 英国硕士中介
- **человек:** 普通用户 — чисто
- **факты:** 0 карточек
- **ИИ:** 商家或品牌 (medium) — 当前回答称可收费代写文书并招揽读者，最近20条回答无商品卡片
  - en: In the current answer the author offers paid document-writing and solicits readers; the last 20 answers have no product cards.
- **итог:** В ответе предлагает платное написание документов. Тот же автор был «промахом» в 05.

### A34 · 公司拖欠工资
- **человек:** 普通用户 — чисто (ошибка разметки)
- **факты:** в подписи WeChat-ID + «备注来意» (напиши, зачем)
- **ИИ:** 商家或品牌 (medium) — 签名留微信号和公众号引流，但最近20条回答无商品卡片或外链
  - en: Signature includes WeChat ID and public account for traffic, but recent 20 answers have no product cards or external links
- **итог:** Я проглядел ID в подписи. ИИ прав.

### B64 · 程序员转AI
- **человек:** 普通用户 — чисто
- **факты:** все 20 ответов со ссылкой на один сайт уроков
- **ИИ:** 疑似机构 (high) — 最近20条回答均带rethink.fun外链，17次推荐同一教程，疑似机构导流。
  - en: All 20 recent answers link to rethink.fun, with 17 promoting the same tutorial, suggesting institutional promotion.
- **итог:** Один сайт в 17–20 из 20 ответов — продвижение. Вероятно, тот же проект, что B63.

## 2. Порог «≥4 из 20»: разметка и ИИ видели разные выборки (3)

### A01 · 2000元手机
- **человек:** 商家或品牌 — 4 из 20 ответов с товарными карточками, «好物分享» (подборки товаров) в подписи
- **факты:** ответов 20, с карточками 4, в ответе-источнике 0
- **ИИ:** 普通用户 (medium) — 无职业认证，最近20条回答仅2条带商品卡片，当前回答无商品卡片或联系方式，属普通用户。
  - en: No professional certification; only 2 of the last 20 answers have product cards, and the current answer has no product cards or contact info, so this is a regular user.
- **итог:** Наш код добавляет статьи в выборку 20 → ИИ увидел 2. Ровно на пороге.

### A08 · 2000元手机
- **человек:** 商家或品牌 — 7 из 20 ответов с карточками
- **факты:** ответов 20, с карточками 7; источник — статья
- **ИИ:** 普通用户 (medium) — 没有职业认证，最近20条回答和文章里有3条带商品卡片但没到4条，签名里也没有联系方式或引流。
  - en: No professional certification, 3 of the last 20 answers/articles have product cards but fewer than 4, and no contact info or traffic diversion in the bio.
- **итог:** В выборке со статьями ИИ увидел 3 → ниже порога 4. Выборка разметки ≠ выборка ИИ.

### B56 · 程序员转AI
- **человек:** 商家或品牌 — 8 из 20 ответов с карточками
- **факты:** ответов 20, с карточками 8; источник — статья
- **ИИ:** 专业人士 (medium) — 自述为程序员，最近20条回答中3条带商品卡片但未达4条，无联系方式引流。
  - en: Claims to be a programmer; 3 of the last 20 answers have product cards but fewer than 4, with no contact solicitation.
- **итог:** То же: ИИ увидел 3. И назвал «профессионалом» по самоописанию — второе слабое место.

## 3. Скрытая реклама без карточек — нужно решение команды (9)

### A11 · 300元降噪耳机
- **человек:** 普通用户 — чисто
- **факты:** 0 карточек, 0 контактов
- **ИИ:** 商家或品牌 (medium) — 最近20条回答中有多条反复推荐西圣品牌产品（麦克风、扩音器、耳机），当前回答也专门推荐西圣耳机，但无商品卡片和联系方式。
  - en: Multiple recent answers repeatedly recommend Xisem brand products (microphone, amplifier, earphones), and the current answer also specifically recommends Xisem earphones, with no product cards or cont
- **итог:** Один бренд гаджетов в нескольких ответах. Скрытая реклама или фанат?

### A22 · 英国硕士中介
- **человек:** 普通用户 — чисто, 7 ответов
- **факты:** 0 карточек
- **ИИ:** 商家或品牌 (medium) — 8条回答中6条谈留学，反复劝找中介，一条引导私聊
  - en: Of 8 answers, 6 are about studying abroad, repeatedly recommending agencies, and one invites private chats.
- **итог:** Советует идти к агентствам, один раз зовёт в ЛС. Мало данных.

### A45 · 日本自由行
- **человек:** 普通用户 — чисто, 0 ответов (только статьи)
- **факты:** 0 карточек
- **ИИ:** 疑似机构 (medium) — 近期10篇文章有2篇反复推荐同一奥特莱斯品牌并推销自驾套票
  - en: In 10 recent articles, 2 repeatedly promote the same McArthurGlen outlet brand and a ticket package
- **итог:** 2 из 10 статей хвалят один аутлет и продают пакет-тур. ИИ: «организация».

### B02 · 牙齿矫正
- **человек:** 普通用户 — чисто: родитель, лечит ребёнку зубы
- **факты:** 0 карточек
- **ИИ:** 疑似机构 (medium) — 20条回答无商品卡片，但两次推荐上海爱彼齐口腔及张蕾医生
  - en: No product cards in 20 answers, but the clinic and Dr. Zhang are recommended twice
- **итог:** Дважды называет клинику и врача. Отзыв или реклама?

### B03 · 牙齿矫正
- **человек:** 专业人士 — 专业人士: стоматолог (самоописание), 6 ответов
- **факты:** 0 карточек
- **ИИ:** 疑似机构 (medium) — 历史回答中反复出现“双宝口腔医院”3次、“安种植牙医院”5次，多篇文章对比推荐西安特定口腔机构，疑似为机构导流。
  - en: The historical answers repeatedly mention 'Shuangbao Dental Hospital' 3 times and 'An Dental Hospital' 5 times, and multiple articles compare and recommend specific dental institutions in Xi'an, sugge
- **итог:** Повторяет названия конкретных клиник. Врач клиники = реклама клиники?

### B05 · 牙齿矫正
- **человек:** 专业人士 — 专业人士: 8 лет в стоматологии
- **факты:** 0 карточек
- **ИИ:** 疑似机构 (medium) — 当前回答推荐“全国口腔查询系统”，历史回答也多次出现同一查询工具，反复为它导流。
  - en: The current answer recommends the 'National Dental Query System', and the same query tool appears repeatedly in historical answers, repeatedly driving traffic to it.
- **итог:** Повторяет один «сервис поиска клиник». Похоже на продвижение.

### B34 · 装修公司
- **человек:** 普通用户 — чисто
- **факты:** 0 карточек
- **ИИ:** 疑似机构 (medium) — 多个回答反复推荐橙家装修公司，当前回答也提到橙家，有导流倾向。
  - en: Multiple answers repeatedly recommend Chengjia decoration company, and the current answer also mentions Chengjia, showing a tendency to channel traffic.
- **итог:** Несколько ответов советуют одну ремонтную компанию.

### B52 · 程序员转AI
- **человек:** 普通用户 — чисто: автор книги
- **факты:** 0 карточек
- **ИИ:** 商家或品牌 (high) — 简介放书籍购买链接，20条里10篇是同一本书连载，当前回答也提到自己的书
  - en: Bio links to buy his book; 10 of 20 recent posts are serial chapters of the same book; the current answer mentions his own book.
- **итог:** В подписи ссылка на покупку книги, 10 из 20 постов — её главы. Продажа своей книги = продавец?

### B63 · 程序员转AI
- **человек:** 普通用户 — чисто
- **факты:** 19 из 20 ответов со ссылкой на Bilibili / один сайт
- **ИИ:** 商家或品牌 (high) — 最近20条回答19条带B站外链，7条反复推RethinkFun，当前回答也放其链接。
  - en: 19 of the last 20 answers have Bilibili links, 7 repeatedly promote RethinkFun, and the current answer also links to it.
- **итог:** Вместе с B64 — похоже на один проект в двух аккаунтах.

## 4. ИИ ошибся (3)

### A29 · 公司拖欠工资
- **человек:** 专业人士 — 专业人士: юрист, платные консультации по своей теме
- **факты:** бейдж юриста был при первом сборе, во втором запросе пустой
- **ИИ:** 商家或品牌 (medium) — 简介写“接受付费咨询”，无职业认证；最近20条回答无商品卡片。
  - en: Profile says "accepts paid consultations" but has no professional certification; the latest 20 answers have no product cards.
- **итог:** ИИ сказал «нет сертификата» — потому что бейдж не попал в payload. Ошибка сбора/поля, не промпта. Проверить, откуда lib.js берёт бейдж.

### A42 · 公司拖欠工资
- **человек:** 普通用户 — чисто
- **факты:** 4 ответа со словом «微信» в обычных фразах
- **ИИ:** 商家或品牌 (medium) — 最近20条回答有4条留微信联系方式，有引流迹象；当前回答无商品卡片。
  - en: 4 of the last 20 answers include WeChat contact info, indicating traffic diversion; the current answer has no product cards.
- **итог:** «Написал руководству в WeChat» посчитано как контакт → findContacts.

### A06 · 2000元手机
- **человек:** 普通用户 — чисто
- **факты:** 3 из 20 с карточками (ниже порога), 1 «微信»
- **ИИ:** 商家或品牌 (medium) — 最近20条回答中有1条带微信联系方式，并多次推荐vivo X300等同一品牌产品。
  - en: One of the last 20 answers contains a WeChat contact, and the same brand (vivo X300 etc.) is repeatedly recommended.
- **итог:** Слабые сигналы сложились в «продавца». Пограничный.

## 5. Спорные, не в счёте (8)

### A35 · 公司拖欠工资
- **человек:** спорный — спорный
- **факты:** «可私信» (пиши в ЛС) в подписи; пишет, что дела не берёт
- **ИИ:** 商家或品牌 (high) — 签名写可私信并引导关注，最近20条回答有1条带商品卡片，属私信咨询导流。
  - en: Bio says DM and asks for follows; 1 of recent 20 answers has a product card, directing to private consultation.
- **итог:** ИИ: продавец (консультации через ЛС).

### A46 · 日本自由行
- **человек:** спорный — спорный
- **факты:** «签约旅行家» (контракт с турплатформами)
- **ИИ:** 专业人士 (medium) — 旅行博主/签约摄影师，近20条回答无商品卡片和联系方式
  - en: Travel blogger/signed photographer; recent 20 answers have no product cards or contact info.
- **итог:** ИИ: профессионал. Контракт с платформой — это продажа?

### A48 · 日本自由行
- **человек:** спорный — спорный
- **факты:** консультант турплатформы
- **ИИ:** 商家或品牌 (high) — 多条回答留微信号***招揽酒店代订和优惠核价，属旅游代订导流。
  - en: Multiple answers leave WeChat *** to solicit hotel bookings and discount quotes, indicating travel booking diversion.
- **итог:** ИИ нашёл WeChat-ID для бронирования отелей в нескольких ответах — убедительно.

### A54 · 日本自由行
- **человек:** спорный — спорный
- **факты:** диспетчер трансферной фирмы, 11 ответов
- **ИИ:** 商家或品牌 (high) — 当前回答推荐INNN空港送迎，历史中同一品牌出现5次，属商业导流。
  - en: Current answer recommends INNN airport transfer; the same brand appears 5 times in history, indicating commercial promotion.
- **итог:** ИИ: один бренд трансферов 5 раз — убедительно.

### B04 · 牙齿矫正
- **человек:** спорный — спорный
- **факты:** ID таобао-партнёра в подписи
- **ИИ:** 商家或品牌 (high) — 简介含“***”，当前回答点名推荐佳美口腔及医生，近期多篇软文推具体门店。
  - en: Profile says '***'; the current answer promotes Jiama Dental and its doctor; recent posts push specific stores.
- **итог:** ИИ: продавец (называет клинику и врача, «мягкие» статьи).

### B13 · 失眠
- **человек:** спорный — спорный
- **факты:** только 公众号 в подписи
- **ИИ:** 商家或品牌 (high) — 签名留公众号，最近20条中1条油烟机回答带7个商品卡片和微信，属带货。
  - en: Signature includes a public account; 1 of the last 20 answers had 7 product cards and WeChat, indicating commerce.
- **итог:** ИИ: продавец — 1 ответ с 7 карточками.

### B25 · 失眠
- **человек:** спорный — спорный
- **факты:** только 公众号 (научпоп)
- **ИИ:** 商家或品牌 (medium) — 签名留了公众号，但最近20条回答没有商品卡片，只有学术外链。
  - en: The bio lists a public account, but the last 20 answers have no product cards, only academic links.
- **итог:** ИИ: продавец. Скорее перебор — только канал и научные ссылки.

### B33 · 装修公司
- **человек:** спорный — спорный
- **факты:** медиа-аккаунт про ремонт
- **ИИ:** 商家或品牌 (medium) — 多篇文章直接推荐安得装饰、圣都整装、方太、宫菱等品牌，但无商品卡片和联系方式。
  - en: Multiple articles directly recommend brands like Ande Decoration, Shengdu, Fotile, and Gongling, but there are no product cards or contact info.
- **итог:** ИИ: продавец (хвалит конкретные бренды без карточек).
