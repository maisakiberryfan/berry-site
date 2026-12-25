# fansite-v2（v3 站）維護手冊

> 本檔供接手維護的 Claude Code 使用。專案總體規範見 repo 根 `CLAUDE.md`（後端／部署／DB 紀律都在那），本檔只講 v3 前端。
> 版本脈絡：v1＝最初靜態 JSON 版 → v2＝舊前端（jQuery+Bootstrap+Tabulator，原在 `fansite/`）→ **v3＝本目錄**（2026-08 重寫，2026-08-13 起是線上兩站的前端）。v2 的程式已於 2026-11-14 自 repo 移除，`fansite/` 只剩圖片、年表與首頁的「最近更新」三樣內容；下文提到「現站」「v2」的地方，指的都是當時的舊前端。

## 技術棧與指令

Vite 7 + Svelte 5（**runes**：$state/$derived/$effect）+ Tailwind 4 + idb-keyval。無 jQuery/Bootstrap/Tabulator/Select2/DuckDB——表格、下拉、圖表、lightbox、選單全部自寫在 `src/lib/`。

```bash
npm run dev          # :5173，/api 代理 production（唯讀瀏覽安全；「編輯送出」會寫正式庫，測試勿按儲存）
npm run dev:testdb   # :5175，/api 代理本地後端 8788（entry-dev.js + 測試庫）——測編輯用這個
npm run snapshot     # 從 production API 抓資料快照 → public/data/（build 前要跑）
npm run build        # 純靜態產物 → dist/（＝vite build ＋ 產 dist/og/*.html，見下方 OG 節）
npm run check:routes # 路由／OG 白名單五份一致性檢查（改路由或加專輯後跑）
npm run test:client  # API client 重試規則的測試（不連網；改 src/api/client.js 的重試後跑）
```

⚠️ `npm run dev` 打的是正式站的 API，而正式站有全站節流（每秒 10 次，見根 CLAUDE.md「API 節流」）。
`public/data/` 沒有快照時，每重載一次歌單頁就向正式站逐月抓七十幾個請求——
要反覆重載或清快取測試，先跑一次 `npm run snapshot`。

部署到獨立站台（獨立 CloudFront，與 git 無關；原 demo 站 v3.m-b.win 的網域已於 2026-11 停用，留作參考）：
```bash
npm run snapshot && VITE_ASSET_BASE=https://m-b.win npm run build
BUCKET=<bucket> DISTRIBUTION_ID=<distribution-id> bash scripts/deploy-sync.sh
```
（原 demo 站：/api/* 直通主站同一 API Gateway、SPA rewrite 用獨立 function `berry-v3-spa-rewrite`。上線切換的 TODO 見 README.md）

**`scripts/deploy-sync.sh` 取代了裸 `aws s3 sync --delete`**——後者會在部署當下刪光舊
hash chunk，開著舊分頁的人 lazy-load（QueryPanel、sql.js wasm）就吃 404。腳本五步，
上傳順序 **資產 → 資料 → index.html** 是刻意的（入口最後換，避免它指向還沒上傳的資產）：

1. `dist/assets/` **不帶 --delete**，hash 資產只增不刪
2. `dist/data/` 帶 `--delete` 清過期月度快照（本地端 fetch-snapshot.mjs 已先清過），
   並帶 `--cache-control "public, max-age=300"`——**與後端快照 cron
   （`src/cron-jobs/snapshot.js`）寫同一批 key 的值一致**，不然兩邊會讓同一支檔案的快取飄移
3. 其餘根層檔（index.html／favicon／theme-init.js）帶 `--delete --exclude "assets/*"
   --exclude "data/*"`——exclude 同時作用於目的地，assets/ 因此不受 --delete 影響，
   保留窗口就靠這一點成立
4. 回收孤兒 hash 資產：本地已無 ∧ LastModified 早於 `RETENTION_DAYS`（預設 14）天才刪；
   此步失敗不讓部署判失敗（檔案已同步完成，下次再收）
5. invalidation 只清 `/index.html` 與 `/data/*`——**hash 資產免清**（檔名含內容 hash，
   內容變＝URL 變，同 URL 的邊緣快取永遠正確；舊命令的 `"/assets/*"` 是白花額度）

`DRY_RUN=1` 可安全空跑（sync 走 `--dryrun`、刪除與 invalidation 只列印）。
⚠️ 若日後把 `/img`、`/pages` 等現站靜態資源搬進同一 bucket，必須讓它們進 `dist/`
或在步驟 2 加 `--exclude`，否則會被 `--delete` 清掉。

## 架構關鍵

### 資料層（src/api/）——速度的核心，動它前先讀 store.svelte.js 檔頭
三層瀑布：**IndexedDB（回訪秒開）→ CDN 快照 /data/*.json（首訪）→ API 背景增量校正**。
- songlist/streamlist：ETag 304 校驗；setlist：manifest 指紋比對只重抓變更月份
- **缺月時 manifest 請求不得帶舊 ETag**（304 會短路自癒——現站踩過的坑）
- store 介面統一：`.rows`（$state.raw，**不可就地 mutate、不可解構**）、`.load()/.reload()`、寫入成功後 `applyLocal{Insert,Update,Delete}`；setlist 另有 `.months`、`.refreshMonth(m)`
- reorder 後 trackNo 重編、composite key 全變 → 一律 `refreshMonth()` 不要逐列 applyLocal
- 客端 join：`setlistJoined.rows`（補 streamTitle）、`songIndex`/`streamIndex`、`hydrateSetlistRow()`（POST 201 的裸 row 補成 VIEW 形）

### 路由與 per-page OG（2026-08-14）
- **動態段路由**：`router.svelte.js` 的 `ROUTES` 除靜態路徑外收 `/clothes/:id`、
  `/discography/:id`；`route.pattern`（比對到的樣式）／`route.page`（樣式去掉 `/:id`，
  **App.svelte 的 `{#key}` 用它**——拿 `route.path` 當 key 會讓開關面板整頁重建）／
  `route.id`（已 decode 的動態段）。id 合法性不由 router 判斷：認不得就顯示總覽
  （兩頁 `applyRouteId` 會收掉面板，與直接開該網址的結果一致）。
  舊 hash 連結（`/clothes#20260611`／`/discography#rebirthr`）由各頁的 `migrateLegacyHash`
  在 mount／hashchange 時 replace 成 path
- **白名單五份**：ROUTES／App.svelte PAGES／template.yaml（`spaRoutes`＋`spaPrefixes`
  ＋OG 的 `ogPages`/`ogClothes`/`ogDisco`）／entry-worker.js（`SPA_ROUTES`＋`SPA_PREFIXES`
  ＋`OG_PAGES`）／`scripts/og-config.mjs`。**改完一律跑 `npm run check:routes`**
- **OG 快照**：`scripts/og-config.mjs`（清單，資料源＝`discographyData.js`／`clothesData.js`）
  ＋`scripts/generate-og-html.mjs`（build 後把 `dist/index.html` 複製成
  `dist/og/<slug>.html`，只換 og:*／description／twitter:card）。目前 42 支＝頁級 4
  ＋專輯/單曲 22（封面 520x520，twitter:card 用 `summary` 免被裁）＋衣裝 16
  （每套一張專屬卡）
- **OG 卡圖**：`fansite/img/og/`（圖片都放在 repo 根的 `fansite/img/`，隨兩支 workflow 整目錄
  同步上線）——`site.jpg`（站台卡，index.html 與 `/setlist` 共用）／`discography.jpg`／
  `clothes.jpg`／`profile.jpg`／`clothes/{YYYYMMDD}.jpg`（16 套各一張）。
  全部 1200×630 jpg（＝summary_large_image 標準比例，各平台不再裁），
  風格＝草莓牛奶底＋頂端主題色漸層線＋去背立繪。換圖只要覆蓋同名檔；
  **新增衣裝時要補一張同名卡**，否則該套分享出去會是 404 圖
- ⚠️ **`clothesData.js`／`discographyData.js` 必須維持裸 Node 可 import**
  （不得 import `assets.js` 這類吃 `import.meta.env` 的模組）——衣裝的
  `clothesGalleryImages` 因此搬進 Clothes.svelte

### 新專輯發售時的更新清單（11th『Dear xxx』2026-11-13 實作為範本）
素材：官方特設頁（Wix，**曲目是白字透明底的圖片**、機器讀不到，要合成到深色底才看得見）＋
BOOTH 商品頁（`https://booth.pm/ja/items/<id>.json` 有純文字曲目／credits／staff＝權威，curl 可取）。
1. 封面 → `fansite/img/albums/<id>.webp`（ジャケット原圖等比縮到寬 520）
2. `discographyData.js` 的 `albums` 開頭加條目：songID 對 `/api/songlist`（曲名精確相符且
   artist＝苺咲べりぃ；還沒唱過的留 `null`，唱過後回填）、`links.xfd` 對 `/api/streamlist` 搜【XFD】。
   出現新職稱（如 bass／drums）要補 `Discography.svelte` 三語 `roleLabel`
3. `template.yaml` 的 `ogDisco` 加 id（AWS 側內嵌清單）→ `npm run check:routes`
4. 個人資料頭像：**無字主插畫**（封面會帶到標題字）圓裁 540×540 →
   `fansite/img/profile/avatar-<n>th.webp`，改 `Profile.svelte` 的 src
5. 兩張寫死「最新作」的 OG 卡要重製（皆 1200×630）：`fansite/img/og/profile.jpg`
   （NEW RELEASE 卡：封面＋標題＋「Nth Album ・ 日期」）與 `discography.jpg`（最新 8 張拼貼＋LATEST 徽章）
6. `fansite/pages/history.md`：條目照慣例寫成 `[Nth Album 『Title』 発売](<官方特設頁>)`
7. 上方「OG 快照」的支數加一

單曲只做 1～3（條目加在 `singles`）；客座／遊戲收錄曲只在 `guests` 加條目
（`roleKey` 有新類型時補 `guestRole` 三語）。建檔成果一律人確認後才 commit。

### API 契約
`SPEC-api.md` 是唯一依據（三套回應信封、ETag 範圍、rate limit 30 寫入/分）。要點：POST /api/setlist 必帶 `X-Source: user`（client.js 已自動）；編輯 UI 一律「一次儲存」不做逐鍵送出；批次操作用單一陣列 POST（算 1 次限流）。429 有兩種來源：應用層的寫入限流，與主站 API Gateway 的全站節流（讀取也算）。`client.js` 對 GET／HEAD 的 429 會退避重試、寫入的不重試；重試間隔帶隨機係數（`retryDelay`），拿掉會讓同時被拒的人在同一刻重試。

### 共用元件（src/lib/table/）
`DataTable`（虛擬滾動＋欄位篩選列＋欄寬拖拉＋行尾動作欄）、`Drawer`、`Combobox`（id-based 選取，**無自由輸入**——需要自由輸入用 TextInput+datalist，見 SongList artist 欄）、`RowMenu`（⋯＋右鍵共用選單）、`SearchBox`（欄位語法＋?說明）。介面說明都在各檔頭註解。搜尋語法引擎在 `utils.js`（tokenize/matchesQuery——欄位別名表由各頁提供）。

2026-12-25 加的幾樣：
- **緊湊顯示**（`density.svelte.js`＋`DensityToggle`＋`BiText`）：歌曲列表與歌單的工具列有一顆「緊湊」鈕，把每列從兩行
  （原文＋羅馬字）併成一行，列高 64→40（1440×900 下一屏 8 首→13 首）。偏好存 localStorage `tableDensity`、兩頁共用；
  只作用在桌面表格，手機卡片不變、也不出這顆鈕。**羅馬字是並排、不是隱藏**——看不懂日文的訪客靠它認歌，
  不可以為了省空間拿掉；欄位窄時「介面語言在讀的那一種」排前面優先完整（英文介面＝羅馬字在前），規則在 `BiText` 檔頭。
  `DataTable` 在列高改變時會換算捲動位置，讓原本最上面那一列留在原位
- **沒有影片的場次**（`lib/videoId.js` 的 `isVideoId`）：直播列表裡 `UNKNOW001`～`003` 這種自訂代號（影片早已不存在）
  與歌單裡查無場次的列，不給 YouTube 連結、不載縮圖（縮圖位置顯示「無影片」）、選單不出「複製網址／在 YouTube 開啟」。
  **之後凡是要連去 YouTube 或載縮圖的地方都先過 `isVideoId`**（`ytWatchUrl`／`safeYTLink`／`buildYTLink` 已內建，回 null 就不要渲染連結）
- `FilterChips` 的 `scrollOnMobile`：選項多的頁面用（直播列表的 15 個分類），手機改單行左右滑、桌面照樣折行
- 導覽列的三段寬度（<1024 漢堡／1024～1279 只留圖示／≥1280 全顯示）與為什麼這樣切，寫在 `Navbar.svelte` 檔頭；
  改 `nav.js` 的文字後要在 1024 與 1280、三語各看一次有沒有折行

## 鐵則（違反過都出過事）

1. **亮暗主題**：一律 berry tokens（`--berry-*`／`bg-berry-*`），**禁止硬編亮暗前提色**；app.css 的元素選擇器要包 `@layer base`（裸規則會蓋掉 Tailwind utility）
2. **手機唯讀**（用戶裁示）：<768px（`MOBILE_MQ`）不渲染任何編輯入口（鉛筆／＋新增／歌單編輯／排序）；查閱功能（搜尋、查看歌單、KL 複製）保留
3. **IME**：任何自寫輸入元件的改動**必須處理 composition 事件**（組字中間態不觸發過濾/送出/關閉），並請用戶親測日文輸入——SearchBox/Combobox/DataTable 篩選列/TagInput 是現有範本
4. **i18n**：頁面文案用頁內 `msgs = {zh,en,ja}` 局部字典＋`getLang()`；共享字典（src/i18n/）只放跨頁共通 key。語言順序 中→日→英；localStorage key `lang`/`theme` 與 v2 互通勿改
5. **時間**：DB 存 UTC、顯示/編輯/查詢全走使用者本地時區；時間欄標籤帶 `(+08:00)`（`labelWithTz`）；setlist 的 startTime/endTime 是影片內秒數（`parseHmsToSeconds`/`secondsToHms`）
6. **搜尋別名表**：`matchesQuery` 的欄位名查找必須 `Object.hasOwn`＋`Array.isArray` 把關（原型鏈注入）
7. **寫入測試一律接測試庫**（dev:testdb）；5173 的編輯送出會寫 production；測試資料用完要還原

## 功能地圖（每頁的非顯然行為）

- **SongList**：歌手欄自動完成（本地 distinct＋datalist、選定帶日英雙欄）
- **StreamList**：RowMenu（查看歌單→`/setlist?stream=`／快速新增→`?add=`／KL 格式歌單／複製／開 YT，歌單類僅歌枠列）；新增 drawer 貼網址自動查 `/api/yt` 帶標題時間分類（手改不覆蓋；三頻道白名單外→警告＋「仍要新增」確認）
- **SetList**：編輯 drawer 四模式（edit／batch 新增／reorder 曲序／alias 快速新增別名）；
  batch 草稿列有「開始／結束時間」欄（與單列編輯共用 `parseHmsToSeconds`，範圍 0~360000 擋在前端，
  一列格式錯就整批不送）：**批次＝所見即所得的整段狀態替換**（用戶裁示 2026-08-14）——
  payload 每列一律帶齊 songID/note/startTime/endTime，空欄送 `null`＝清空既有值
  （後端 ON DUPLICATE 四欄全 `VALUES(x)` 無條件覆寫，沒有 COALESCE 保護）。
  **例外是曲目**：`setlist_ori.songID` 為 NOT NULL＋FK，沒有「清空」這回事，未選曲的列會讓
  整批 INSERT 在 DB 層失敗 ⇒ 送出前驗證每列必選曲，未選的列 Combobox 標紅＋訊息點名曲序
  （與時間格式驗證同一套 `draftErrors` 呈現，兩類同時發生就兩句一起顯示）。
  **防丟資料全靠 prefill**：草稿列撞到既有 trackNo 時整列帶入既有的曲目／時間戳／備註進 value，
  並在曲序下標「既有」提示這列是覆寫（全空的既有列光看欄位分辨不出來）；時間欄刻意不給
  placeholder（空欄＝清空，灰字舊值會誤導成保留）。**對位一變就整批重灌**：場次／段落／起始曲序
  任一改動都重新編號並重新 prefill（未送出的輸入會被捨棄——舊輸入對新對位已失義，留著會被
  當成「這列現在的內容」寫進別列）；送出後本地狀態以回應的 `entries`（DB 真值）為準；
  reorder 面板有「依時間戳排序」鈕（有戳列升冪填回原位、無戳列不動）＋時間戳矛盾即時警告
  （不阻擋儲存）——不變量：trackNo 順序 ≡ 時間戳順序；`?stream=`/`?add=`/`?songID=`/`?song=`
  query 直達（**`?songID=` 是 Discography 導來的正路**：對 songID 精確等值過濾，與搜尋框／
  欄位篩選 AND 疊加，並在工具列下方出 chip 可清除；`?song=` 是曲名字串的退路，SetList 端組成
  `曲名:"…"` 語法字串走子字串比對——同名異曲會互染，只在沒有 songID 時才用）；月份下拉年份分組；快速新增別名 title 模式自動綁該列 songID（防同名互染——維運核心迴路）
- **Aliases**：quick-add／test 端點接線；信封是 `{success,data}`（client 已統一解包，要 `isNew` 用 `request()` 讀 raw）
- **Analytics**：統計／資料查詢分籤（`#query` 直達）；統計＝客端 JS 聚合；查詢＝建構器（白名單＋bind 防注入）＋進階 SQL（sql.js 659KB lazy self-host）；資料源＝瀏覽器快取攤平的 `berry_data` 寬表（time/month 為本地時區）
- **Discography**：單頁三分節（專輯／單曲封面牆＋客座列表）＋點卡開詳細面板
  （`/discography/<id>` path 直達，開關面板走 `navigate()`（replace）而非裸 replaceState——
  面板狀態綁 `route.id`，導覽列點同頁才關得掉；舊 `#<id>` 連結自動轉址，見上方路由節）；
  **setlist／streamlist 延到第一次開面板才載**（封面牆只要 songlist），骨架由 `load()` promise
  完成時機收掉、空資料顯示「無演唱紀錄」；曲目的 🎤N 鈕就地展開該曲的 setlist 場次
  （客端 songID 索引建在 `setlist.rows`，場次標題展開時才 `streamTitleOf()`，連結帶 `?t=` 秒數，
  最多 20 場），尾端「在歌單中查看」導 `/setlist?songID=<id>`（精確等值，不再用曲名字串以免
  同名異曲互染）；曲名一律以 songlist 為準，
  `discographyData.js` 的 name 只是 fallback（songID 為 null＝未唱過，不顯示 🎤）；
  封面 `/img/albums/{id}.webp`（源：repo `fansite/img/albums/`，dev 由 vite middleware
  直接讀本地）缺圖時走主題色漸層佔位；links.stream＝配信聚合頁、links.xfd 與
  track.youtube 存 YouTube videoId（來源 streamlist DB）；instrumental 版不逐軌列、
  面板尾一行註記（資料權威序見 discographyData.js 檔頭——官方 disco 頁＞BOOTH＞特設頁
  ＞iTunes＞wiki，wiki 有漏曲前科勿直接採信）
- **Events（站外演出，`/events`，2026-12-25）**：收**沒有 YouTube 影片可以連過去**的演出（實體活動、
  別人主辦的 Live、付費配信）。資料是前端的唯讀模組 `eventsData.js`、**不進資料庫**，所以這裡的曲目
  不計入歌單／分析／音樂作品頁的演唱次數（用戶裁示：獨立分頁、不算進次數）。
  **分界線**：有 YouTube 影片的場次——包含在別人頻道的合作——走直播列表＋一般歌單（連結能跳到時間點、
  會算次數），不要收進這裡；同一場不要兩邊都收。
  頁面是一場一張卡（新→舊），左邊是日期／場地／主辦／共演／線上有無，右邊是曲目；曲名與歌手以
  songlist 為準（`eventsData.js` 的 name 只是 fallback，`songID: null`＝曲庫沒有這首，只顯示名字、不給連結，
  原唱用資料檔自己填的 `artist`），曲名連到 `/setlist?songID=`。
  **每首的排法是「曲名與羅馬字同一行、歌手放下一行」**（用戶指定），羅馬字三語介面都顯示；
  合唱對象（`with`／`all`）以標籤接在曲名行。卡片 id 可用 `/events#<id>` 直達。
  活動名、場地、人名一律原文不翻譯；每場的補充說明（`notes`，一句一筆）三語都要寫。
  **說明裡每一句「說了一件事」的話都要附出處連結**（`notes[].url`，頁面在句尾接「出處 ↗」）——
  「第一次」「配信取消的原因」「共幾名出演」這類句子，找到說這件事的原始貼文或公告才寫，找不到就不寫
  （用戶 2026-12-25 對「第一次的實體活動演出」追問「依據?」；那句原本是照站上年表抄的，
  而年表與粉絲 wiki 的說法本身都沒附出處，後來才找到本人當時的 FANBOX 公告）。
  年表與 wiki 可以當線索（wiki 的「イベント」頁常有公告、場地、票務的連結），不能當依據；
  粉絲的說法（例：觀眾稱某場是「バレンタインスペシャル」）也不能當成主辦的說法寫進去。
  只有從該場曲目本身就看得出來的歸納（例：整場都是原創曲）可以不附。
  **曲目來源一定要附連結**（`sources`，用戶要求）：頁面的「曲目來源」每一項都是能點過去核對的連結，
  可以多個、依可信度排（本人貼文＞主辦公布的歌單＞粉絲整理＞粉絲 wiki）。曲目照**實際演出順序**、
  只列本人有唱的（多人輪唱的場次在 `note` 寫明整場幾首）。
  **新增一場**：在 `eventsData.js` 的陣列開頭加一筆，欄位說明在該檔檔頭；查不到的欄位留空不要猜
  （頁面對空欄位不顯示）。本人的歌單貼文通常在演出當天，X 搜尋 `from:MaisakiBerry since:… until:…` 找得到。
  wiki 的全曲清單有把日期記錯的前科（Vivid One 記成隔天、同一場重複列在兩天），曲序也不是實際順序，
  日期一律以公告或本人貼文為準。
  只有一條靜態路由、沒有專屬的分享預覽卡（分享出去是站台卡）；不需要動 OG 清單
- 全列表頁：全域搜尋（`欄位:值`／`欄位:*` 語法）∧ FilterChips ∧ 欄位篩選列，三層 AND；計數統一 cascade 語意（收斂計數、不裁選項）

## 與 repo 其他部分的關係

- repo 只有 `main` 一個分支，前後端在同一份提交裡；後端在 repo 根的 `src/`
- 圖片、年表、首頁「最近更新」的原始檔在 repo 根的 `fansite/`（不在本目錄），路徑不可搬動——
  引用清單見根 CLAUDE.md「`fansite/` 目錄」一節
- CSP 若改必須 `entry-worker.js` 與 `template.yaml` 兩側逐字同步（根 CLAUDE.md 紀律）
- 路由白名單有幾份在本目錄之外（`template.yaml`、`entry-worker.js`），見上方「路由與 per-page OG」

## 文件索引

- `README.md`——預覽方式、速度數據（重寫期間寫的，「上線前 TODO」已全數完成，留作紀錄）
- `DESIGN.md`——設計原則與驗收標準｜`SPEC-api.md`——API 契約｜`SPEC-frontend.md`——重寫前對舊前端的盤點（該前端已移除）
- 專案記憶 `fansite-v2-rebuild.md`——十輪審閱的完整決策史（為什麼長這樣的答案都在裡面）
