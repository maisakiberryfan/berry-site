# Claude Code 專案設定

## 語言偏好

- **思考語言**：繁體中文
- **回應語言**：繁體中文
- **程式碼註釋**：中文或英文

---

## 專案概述

VTuber「苺咲べりぃ」非官方粉絲網站。

> **歷史**：本 repo 整合自四個獨立 repo（前端靜態網站、歌單解析 Worker、YouTube 影片代理、資料庫 API），皆已封存。
> 前端在 2026-08 重寫（`fansite-v2/`），舊前端的程式已於 2026-11-14 自 repo 移除。

```
berry-site/
├── fansite-v2/                # 前端（Vite＋Svelte 5）；維護手冊在 fansite-v2/CLAUDE.md
│   ├── src/                   # 頁面、資料層、共用元件
│   ├── scripts/               # 快照、OG 快照、路由白名單檢查
│   └── dist/                  # build 產物（gitignored）——三條部署路線發布的都是它
├── fansite/                   # 只剩內容檔，路徑不可搬動（見「前端」章）
│   ├── img/                   # 站上所有圖片與音訊
│   ├── pages/history.md       # 年表
│   └── changelog.json         # 首頁「最近更新」
├── src/                       # 後端共用程式碼（Hono app）
│   ├── app.js                 # 主應用程式 + 路由 + handleCronTrigger
│   ├── config.js              # CORS 設定
│   ├── platform.js            # 平台抽象（CF/Lambda/本地）
│   ├── routes/                # API 路由模組
│   ├── cron-jobs/             # 排程工作（auto-update.js / snapshot.js）
│   └── utils/                 # database.js（DB 連線＋ping 保護）、cache.js、
│                              # data-processor.js、thumbnail.js…
├── entry-worker.js            # CF Workers 入口
├── entry-lambda.js            # AWS Lambda 入口
├── entry-node.js              # 單機（VPS）正式入口：重用 entry-worker 的 fetch＋內建排程／比對
├── entry-dev.js               # 本機開發入口（不可當正式環境）
├── template.yaml              # AWS SAM 模板
├── wrangler.toml              # CF Workers 設定
└── lambda/setlist-matcher/    # Lambda 歌單模糊比對（獨立部署）
```

---

## 架構

### 雙平台（同一份 Hono app）

| | AWS（主站 m-b.win） | Cloudflare（備用站 www.m-b.win） |
|--|---------------------|-------------------------------|
| 入口 | `entry-lambda.js` | `entry-worker.js` |
| 靜態檔案 | S3 + CloudFront | Workers Static Assets |
| API | Lambda (Node.js 24, arm64) | CF Worker |
| DB 連線 | mysql2 直連 | Hyperdrive 連線池（query cache 已關閉） |
| Cron | EventBridge（主要） | 已停用 |
| CDN | CloudFront TPE edge | CF（免費方案台灣繞 SIN） |

### 第三條路：單機（`entry-node.js`＋Docker，2026-11-13）

給沒有雲端帳號的接手者用，原站沒有跑這條路線（步驟在 `docs/HANDOVER.md` 路線 A）。
`docker-compose.yml`＝網站（`Dockerfile`）＋MariaDB＋Caddy，資料庫與網站都不發布埠。要點：

- **不是第三份入口邏輯**：`entry-node.js` import `entry-worker.js` 的 `fetch`，只把 `env.ASSETS` 換成
  `@hono/node-server` 的 serveStatic（讀 `fansite-v2/dist`、`fansite/img`）。
  ⇒ 改 `entry-worker.js` 的路由、OG、惡意路徑、安全標頭，單機路線會跟著變，**動它之前要想到兩邊**
- **訪客 IP**：入口照 Lambda 的形狀填 `env.requestContext.http.sourceIp`，後端因此走 Lambda 那條判準、
  不採信訪客自己送的 header。對端是 loopback 或在 `TRUSTED_PROXIES`（IPv4／CIDR）內才取 XFF 最後一段
  ——compose 把內部網段 172.28.0.0/24 設進去；沒設而代理在別的容器，全站訪客會共用一個限流桶
- **排程**：程序內每 20 秒對時一次，時間表在 `src/node-runtime.js`、抄自 `template.yaml`——
  **改 EventBridge 的排程要同步改那裡**。`CRON_DISABLED=1` 可關
- **歌單比對**：`LAMBDA_MATCHER_URL` 留空時把 matcher 的 handler 掛在 `/internal/match-setlist`，
  只收本程序自己發的請求（對端 loopback 且沒有 XFF）＋密鑰（沒設就啟動時自動產生）。
  ⚠️ handler 每次回傳同一個 headers 物件，包成 Response 時**必須複製**，否則伺服器層寫回去的
  Content-Length 會留到下一個回應、把它截斷（實測踩到）
- **快照**：排程以子程序跑 `fetch-snapshot.mjs`（`BERRY_API` 指向自己）寫進
  `fansite-v2/public/data/`（compose 掛 volume），入口優先讀那裡；`/data/history.md` 與
  `/data/changelog.json` 直接對應 repo 內的原始檔（compose 以 bind mount 掛進去）
- **`DB_SSL=false`**（`platform.js` → `_noTls`）：資料庫在同一組容器、沒開 TLS 時用；未設＝行為不變
- 純函式測試：`node scripts/test-node-runtime.mjs`（排程表、訪客 IP 判定）
- 實測範圍（2026-11-13，開發機 Docker＋公開備份）：見 HANDOVER 路線 A 末段。**沒測過**：真實網域與憑證、
  YouTube 即時通知、有金鑰時排程的實際抓取
- ⚠️ **測試這條路線時不要讓每日工作真的跑起來，除非 `PUBSUB_CALLBACK_URL` 指向測試環境自己**：
  每日工作會向 YouTube 通知中心續訂。2026-11-13 之前回呼網址有預設值（原站），測試容器因此把
  正式站三個頻道的訂閱密鑰換掉了約 4 分鐘；預設值已移除（未設＝跳過續訂）

### 平台抽象 (`src/platform.js`)

```javascript
getDbConfig(env)  // CF: env.HYPERDRIVE → Lambda: process.env.DB_*
getSecret(env, name)  // CF: env[name] → Lambda: process.env[name]
```

wrangler dev 時 `.dev.vars` 注入到 `c.env`（不是 `process.env`）。

---

## 前端（fansite-v2/）

線上兩站與單機路線發布的都是 `fansite-v2/` 的 build 產物：Vite 7＋Svelte 5（runes）＋Tailwind 4，
表格、下拉、圖表、lightbox 全部自寫，沒有 jQuery／Bootstrap／Tabulator。

**前端的維護手冊是 [`fansite-v2/CLAUDE.md`](fansite-v2/CLAUDE.md)**——資料層、共用元件、各頁的非顯然行為、
鐵則（亮暗主題、手機唯讀、IME、時區…）、新專輯發售時的更新清單都在那裡。
本章只記「跨前後端」或「要同時改 repo 其他位置」的事，不重複那份的內容。

> 名稱對照：目錄叫 `fansite-v2/`，文件裡稱它 v3（v2 指被它取代的舊前端）。舊前端
> （jQuery＋Bootstrap＋Tabulator，原本在 `fansite/`）2026-08-13 下線、2026-11-14 自 repo 移除，
> 要查它的實作看該日之前的 git 歷史。

```bash
cd fansite-v2
npm run dev          # :5173，/api 代理到正式站——唯讀瀏覽用；按「儲存」會寫進正式資料庫
npm run dev:testdb   # :5175，/api 代理到本機後端 :8788（entry-dev.js＋測試庫）——測編輯用這個
npm run build        # → dist/（vite build ＋ 產 dist/og/*.html）
npm run check:routes # 路由／OG 白名單一致性檢查
npm run snapshot     # 資料快照 → public/data/（repo 根的 `npm run snapshot` 是同一支）
```

### `fansite/` 目錄：只剩三樣內容，路徑不可搬動

| 路徑 | 內容 | 發布後的網址 |
|------|------|-------------|
| `fansite/img/` | 站上所有圖片與音訊（衣裝、個人資料、專輯封面、分享卡） | `/img/*` |
| `fansite/pages/history.md` | 年表 | `/data/history.md`（前端讀這份）＋ `/pages/history.md`（原位，AWS 主站與單機路線才有） |
| `fansite/changelog.json` | 首頁「最近更新」，三語各一句 | `/data/changelog.json`（前端讀這份）＋ `/changelog.json`（原位，同上） |

它們不在 `fansite-v2/` 裡是歷史因素，但現在有一串東西認這三個路徑，**搬動任何一個就要全部一起改**：

- `.github/workflows/deploy.yml`（AWS：`img/` 同步到 bucket、後兩支傳到原位並覆蓋快照副本）
- `.github/workflows/deploy-cf.yml`（CF：`img/` 併進 dist、後兩支覆蓋快照副本）
- `Dockerfile`（`COPY`）與 `docker-compose.yml`（後兩支以 bind mount 掛進容器，改完存檔就生效）
- `entry-node.js`、`entry-dev.js`（直接從這三個路徑讀檔）
- `fansite-v2/vite.config.js`（dev 時 `/img` 先讀本機的 `fansite/img`）
- 「原位」網址：`fansite-v2/scripts/fetch-snapshot.mjs` 與快照 cron（`src/cron-jobs/snapshot.js`）
  是從 `/pages/history.md`、`/changelog.json` 抓這兩支再寫進 `/data/`
- repo 以外的自動化工具會直接改寫 `fansite/pages/history.md`——**手動編輯前先 pull**

這個目錄不要再放程式或建置設定。新圖片照既有子目錄放（規格見 `fansite-v2/CLAUDE.md`）。

### CDN 靜態快照（`/data/*.json`）

前端的資料載入是三層瀑布，快照是中間那層：

```
IndexedDB 快取  →  CDN 靜態快照 /data/*.json  →  API 增量校正
（回訪秒開）        （首訪，edge 直出）           （manifest／ETag 比對，只重抓有變的）
```

前端怎麼消費快照見 `fansite-v2/CLAUDE.md` 的「資料層」；這裡記產生端與部署端。

- **輸出契約**（檔名／信封／排序）：`songlist.json`、`streamlist.json`、`yt-latest.json`、
  `manifest.json`、`setlist-{YYYY-MM}.json`（每月一檔）＋`setlist-none.json`（不留檔場），
  外加原樣存檔的 `history.md`／`changelog.json`。**產生端有兩個，輸出必須一致**：
  部署時的 `fansite-v2/scripts/fetch-snapshot.mjs`（逐月抓）與每日兩次的快照 cron
  （`src/cron-jobs/snapshot.js`，一次全量再分桶，見後端章）。改其中一邊的輸出就要改另一邊與前端
- **部署時的產生**：`npm run snapshot`（純 Node 無相依）向正式 API 唯讀 GET，輸出到
  `fansite-v2/public/data/`（**gitignored**，vite build 會連同 `public/` 拷進 `dist/data/`）。
  `BERRY_API=http://localhost:8788` 可改抓本地 API
- **失敗語意**：單檔失敗不中斷但**整支 exit 1**，CI 據此跳過同步（保住線上既有的完整快照）。
  **manifest 形狀不對（缺 months 陣列）與 songlist/streamlist/月度檔非陣列同樣計入 failures**：
  AWS 側的 `s3 sync --delete` 吃這個 exit code，靜默 exit 0 會清空線上 `/data/`
- **快照沒有 ETag**：前端灌入快照後 etag 一律記 null。帶假值會讓 API 回 304、把過時資料鎖死；
  同理，快取缺月份時 manifest 請求不得帶舊 ETag
- **fallback**：快照 404／解析失敗 → 前端完全走 API 路徑，代價只是一個 404 往返
- **CI**：build **之前**跑 `npm run snapshot`（`continue-on-error`——快照抓不全不該擋部署），
  緊接著用 repo 的 `fansite/pages/history.md`／`fansite/changelog.json` 覆蓋快照抓來的線上版
  （快照是從線上抓的，此刻線上還是上一次部署的內容，不覆蓋就永遠落後一次部署）；
  AWS 側 `fansite-v2/dist/data/` 獨立一輪 s3 sync（`max-age=300`＋`--delete`，
  不用 `--size-only`，且 `if: steps.snapshot.outcome == 'success'`），
  CF 側隨 Workers Static Assets 一起上傳。CloudFront 的 `/*` invalidation 已涵蓋 `/data/`
- **新鮮度**：快照跟得上「最近一次部署」與每日兩次的 cron，這是設計的一部分——正確性由 API 校正保證，
  快照只負責讓首訪先有東西看

### ⚠️ SPA 路由白名單（**四份，新增／改名路由必須四處一起改**）
1. `fansite-v2/src/router.svelte.js` 的 `ROUTES` —— 站內連結清單的單一真相
2. `fansite-v2/src/App.svelte` 的 `PAGES` —— 真正決定渲染哪個頁面元件（漏了顯示 NotFound）
3. `template.yaml` `BotBlockerFunction` 的 `spaRoutes`／`spaPrefixes` —— AWS 主站（CloudFront Function）
4. `entry-worker.js` 的 `SPA_ROUTES`／`SPA_PREFIXES` —— CF 備用站

**一致性用 `cd fansite-v2 && npm run check:routes` 驗**（五份清單全比：上列四份
＋ OG id 清單，見下節）——手抄的東西遲早會走鐘。

漏 3／4 的症狀相同且都只在部署後才看得出來：站內點得到，直接輸入網址或 F5 就 404。
兩處比對前都會 `toLowerCase()`（URL 路徑大小寫敏感），清單一律小寫。
非白名單路徑兩站行為**不同**：CF 備用站（worker）回 `index.html` 的 body ＋ **404 狀態碼**
（前端渲染站內 NotFound 頁、不製造 soft 404）；AWS 主站的 Function 對「非白名單、非惡意、
非動態前綴」的路徑不處理、直接交給 S3 ⇒ 不存在的 key 回 **403 AccessDenied XML**
（OAC 無 ListBucket）。2026-09-06 評估過用 CloudFront Custom Error Response 把 403 映射成
404＋`index.html` 對齊兩站，因真人一個月只有 20 筆碰到（全是瀏覽器自動抓的缺圖／`.map`），
且會連帶改寫 API Gateway 與 `/tb/*` 的 403，**裁示不做**。

**動態段路由**（`/clothes/:id`、`/discography/:id`，2026-08-14 詳細頁 path 化）：
前綴命中就一定 rewrite 成站內 HTML —— **認不得的 id 也必須拿到 SPA 殼**，否則直接落到
S3（OAC 無 ListBucket）＝一頁 403 AccessDenied 的 XML。CF 側另外用「OG 快照取不取得到」
判定 id 有效性 ⇒ 未知 id 回 404 狀態碼；AWS 側做不到（CloudFront Function 自產回應就沒有
S3 body），統一回 200。

### per-page OG（分享預覽，2026-08-14）
爬蟲不執行 JS ⇒ SPA 端改 meta 對 Discord／X／LINE 完全無效，只能在伺服器端就送出不同的
HTML。`fansite-v2/scripts/generate-og-html.mjs`（`npm run build` 已串上）在 build 後把
`dist/index.html` 複製成 `dist/og/<slug>.html`，只換 `og:*`／`description`／`twitter:card`：
- 清單＝`scripts/og-config.mjs`（頁級 4 支 ＋ 每張專輯／單曲 ＋ 每套衣裝，**資料來自頁面
  自己的資料模組** ⇒ OG 檔隨 `discographyData.js` 自動產生；但新專輯另有 `ogDisco` 清單、
  頭像、兩張寫死最新作的卡要連動——清單見 `fansite-v2/CLAUDE.md`「新專輯發售時的更新清單」）
- **AWS**：`BotBlockerFunction` 把 `/discography/<id>` rewrite 成 `/og/discography-<id>.html`，
  且**內嵌一份 id 清單**（function 問不到 S3 有沒有物件，機械式 rewrite 會讓未知 id 吃 403）。
  清單漏更新的代價只是該項目退回站台級預覽，不會壞站
- **CF**：`entry-worker.js` 直接向 ASSETS 要同一支檔，取不到就退回 index.html（不需清單）
- 兩站送出的是**同一支檔案**，不存在「兩套 meta 產生器」的分歧；所有訪客拿到的也是同一份
  （不做 UA 分流：CachingOptimized 的快取鍵不含 UA，分流只會變成隨機二選一）
- ⚠️ `clothesData.js`／`discographyData.js` **必須維持裸 Node 可 import**
  （不得 import 吃 `import.meta.env` 的模組或 .svelte 檔）

### CSP：兩側逐字一致

前端要載入新的外部來源（腳本、圖片、字型、連線對象）時，CSP 要改兩處且**字串必須逐字相同**：
`entry-worker.js` 的 `CSP` 常數（CF 備用站與單機路線）與 `template.yaml` 的 `SecurityHeadersPolicy`
（AWS 主站）。各 source 為什麼存在，寫在 `entry-worker.js` 該常數上方的註解。

---

## 後端（src/）

### API 端點（全部加 `/api/` 前綴）

| 路由 | 說明 |
|------|------|
| `/api/songlist` | 歌曲 CRUD |
| `/api/songlist/artists` | 藝人列表 |
| `/api/songlist/optimized` | 優化版歌曲查詢 |
| `/api/songlist.json` | 前端用歌曲 proxy |
| `/api/streamlist` | 直播 CRUD |
| `/api/streamlist/latest` | 最新直播 |
| `/api/streamlist/pending` | 待解析歌枠 |
| `/api/setlist` | 歌單 CRUD（composite key: streamID/segmentNo/trackNo）；GET 支援 `?from=YYYY-MM&to=YYYY-MM` 月度區段、`from=none`＝不留檔場 bucket |
| `/api/setlist/manifest` | 每月 {month, count, maxUpdated} 清單（前端月度增量比對用，與全量端點共用 meta ETag） |
| `/api/setlist/:streamID/:segmentNo/reorder` | PUT 曲序修正，body `{order:[現有 trackNo 的完整排列]}`；⚠️ 寫回後 trackNo **重編為 1..N 連續**（原有空洞被正規化），回應帶該段落重排後完整列供前端整段替換。路由**必須註冊在 `:trackNo` param 路由之前** |
| `/api/aliases` | 別名管理 |
| `/api/yt?id={videoId}` | 單一影片資訊 |
| `/api/yt/latest` | 最新影片（從 DB） |
| `/api/yt/newvideos` | 多頻道新影片查詢 |
| `/api/yt/live-details?id={videoId}` | 直播狀態（isLive, isEnded） |
| `/api/parse-setlist` | 歌單解析（呼叫 Lambda matcher）；需 token（同 `/trigger-*`） |
| `/api/stats/last-updated` | 各表最後更新時間 |

### 基礎設施路由（無 `/api/` 前綴）

| 路由 | 說明 |
|------|------|
| `/health` | 健康檢查 + DB 連線測試 |
| `/webhook/youtube/<key>` | PubSubHubbub webhook（GET 驗證 / POST 通知）。`<key>` 由 TRIGGER_TOKEN 算出、不符即 404；沒有 key 的舊路徑在過渡期仍通，見下方「PubSubHubbub 訂閱」 |
| `/trigger-update` | 手動觸發更新（POST, body: `{mode: "recent"\|"all"}`）需 token |
| `/trigger-setlist-parse?streamID=xx` | 手動解析歌單（GET, 可加 `&force=true`）需 token |
| `/trigger-wiki-verify` | 手動跑 wiki 歌單對照（GET；`?lookbackDays=N`／`?date=YYYY/MM/DD`／`?streamID=xx`，見「Wiki 歌單對照」）需 token |

所有 `/trigger-*` 端點（與 `/api/parse-setlist`）需帶 `X-Trigger-Token` header，由 `TRIGGER_TOKEN`
環境變數驗證。**不支援 `?token=` query**（query string 會留在存取日誌與瀏覽器歷史中）：

```bash
curl -s -H "X-Trigger-Token: $TOKEN" "https://m-b.win/trigger-setlist-parse?streamID=xxx"
curl -s -X POST -H "X-Trigger-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"mode":"recent"}' "https://m-b.win/trigger-update"
```

### Cron Triggers

```
UTC 07:00       = 台灣 15:00     每日備援 runAutoUpdate
UTC 14:00~19:00 = 台灣 22:00~03:00  每 10 分鐘 runPollingCheck
UTC 07:30       = 台灣 15:30     runSnapshot（每日更新後重產 CDN 快照）
UTC 20:00       = 台灣 04:00     runSnapshot（polling 末發 19:50 之後重產 CDN 快照）
```

AWS EventBridge 為主要排程。CF cron 已停用。

**每個排程都以 `Input` 顯式指明工作**，`entry-lambda.js` 依 `event.source` 分流：

| Input | 分流去向 |
|-------|---------|
| `{"source":"cron","job":"daily"}` | `handleCronTrigger` → `runAutoUpdate` |
| `{"source":"cron","job":"polling"}` | `handleCronTrigger` → `runPollingCheck` |
| `{"source":"snapshot"}` | `src/cron-jobs/snapshot.js` 的 `runSnapshot` |
| `{"source":"warmup"}` | 立即回 200（不初始化 Hono／DB） |

⚠️ `handleCronTrigger` **保留 UTC 小時 fallback**（無 `job` 時推斷），兩個理由：
① 部署新 template 前，既有規則觸發的事件不帶 job（兩代並存窗口，CFN 回滾亦然）；
② CF Workers 的 scheduled event 由 wrangler cron 產生，同樣沒有 job 欄位。
`entry-lambda.js` 的分流條件同時認 `source=cron`（新）與 `aws.events`／`detail-type`（舊）。

### CDN 快照 cron（src/cron-jobs/snapshot.js）

`/data/*.json` 靜態快照原本只在部署時產（CI `npm run snapshot`），資料一更新就過期——
前端有 API 背景校正兜底，但首訪體感差，故兩次／日重產：

- 資料源用 Hono `app.request()` **內部調用自家 API**（零網路來回，輸出與前端拿到的一致）；
  `history.md`／`changelog.json` 是現站靜態檔不是 API，走 HTTP 抓（`SNAPSHOT_STATIC_BASE`）
- **取法刻意分歧（2026-08-14）**：cron 版＝一次全量 `/api/setlist` ＋ Node 端
  `bucketSetlistByMonth()` 分桶（77→2 次調用，等價性見該函式註解，73 檔位元組級對照
  驗證過）；CI 版（`fansite-v2/scripts/fetch-snapshot.mjs`）維持逐月抓。**輸出契約
  （檔名／信封／排序）兩處必須一致**（v2 時代的根目錄版已除役刪除）
- 目標站台：`SNAPSHOT_TARGETS`＝`bucket:distributionId,bucket2:distributionId2`
  （由 template 的 SnapshotBucketA/B ＋ SnapshotDistributionA/B 以 `!Sub` 拼成；
  **未設＝整個步驟 skip 並 log**）。CacheControl 固定 `public, max-age=300`，
  與 CI 的快照 sync 逐字一致；每站台寫完發一次 `/data/*` invalidation（1 path）
- **manifest.json 一定最後寫**（commit point）：新 manifest ＋ 尚未更新的月度檔會讓前端
  指紋對得上卻讀到舊資料且不自癒；反過來只是多一輪 API 校正。putAll 因此拆兩批依序
  await（併發池內的完成順序不保證，光排在陣列尾端沒用）
- **時間預算 120s**（Lambda Timeout 180s）：逐月迴圈超時就停止剩餘月份、ok=false，
  且**不寫 manifest**；剩餘月份仍登記進 wanted 清單，免得清理把它們的 S3 舊檔誤刪
- 失敗語意：單檔失敗只記錄不中斷（舊物件留在 S3 比缺檔安全）；某站台一個檔都沒寫成時
  **不執行清理**（只刪不寫是最糟的組合）；清理自帶 try/catch（它拋錯不該連帶跳過
  invalidation）。manifest 失敗／預算用盡／有站台全滅 → 整體 ok=false，
  **並發 Discord 通知**（`type: 'snapshot'`；cron 沒人盯 CloudWatch，靜默＝快照停在舊版
  卻沒人知道。通知失敗不影響 cron 結果）
- 內部調用帶 `MODE: 'dev'`（`apiEnv`）＋失敗時讀 body 的 `error.message`：app.js 的
  onError 只在 dev/test 附上真實錯誤，否則連未捕例外都只剩 "Internal server error"。
  回應不外流（僅進 log／通知）。上限：路由層自己 catch 的錯誤本來就回泛化字串，
  真因得看該路由 console.error 的 CloudWatch log

### 資料庫（MariaDB @ ConoHa 大阪）

- `songlist`：歌曲資訊
- `streamlist`：直播資訊
- `setlist_ori` → `setlist` VIEW（JOIN songlist + streamlist，YTLink 含 `?t=startTime`）
  - `startTime INT NULL`（秒數）、`endTime INT NULL`（秒數）— 從 YouTube 留言回補；
    亦可在站上直接編輯（輸入 h:mm:ss／m:ss／秒；PUT 驗證 null 或 0~360000）
- `aliases`：歌曲/歌手別名
  - title 別名可綁 `songID`（精準對應、同名異曲不互染）；artist 別名為字串表（跨曲共用，設計如此）
  - **UNIQUE = (aliasType, canonicalName, aliasValue, songKey)**，`songKey INT UNSIGNED
    GENERATED ALWAYS AS (COALESCE(songID, 0)) STORED`（純 DB 內部欄位，**API 一律不輸出**——
    各端點明列欄位、不用 `SELECT *`）。語意：同一個別名寫法可綁**不同 songID 並存多筆**
    （同名異曲各自的別名互不覆蓋）；artist 與未綁定 title 別名 songID 皆 NULL ⇒ songKey 0
    ⇒ 防重行為不變。連帶紀律：任何依「(type, canonical, value) 唯一」取單筆的查詢都**必須
    補 songID 條件**（quick-add 的 upsert 回讀踩過這個），聚合展示（grouped／test）則要去重
  - FK `fk_aliases_songID` 為 **ON DELETE RESTRICT**（原 SET NULL）：刪歌改由
    `DELETE /api/songlist/:songID` 在同一事務內顯式 `DELETE FROM aliases WHERE songID = ?`，
    自動解綁留下的無主別名會污染模糊比對
  - 快速新增別名（setlist 右鍵）title 模式自動帶 songID；quick-add 回應的 `alsoBoundTo`
    ＝同寫法綁在其他歌曲上的 songID（純告知，前端顯示資訊色提示）

### Lambda setlist-matcher

- 位置：`lambda/setlist-matcher/`
- 配置：threshold=0.88, titleWeight=0.75, artistWeight=0.25
  - 無歌手行：純 titleScore、門檻 0.95（同名 dedup 兜底）
  - 序號感知（II/Ⅱ/2/弐，數值化比較、ii 前為拉丁字母不視為序號）、日英欄位並比取最高、
    多段括號/三段式行解析；豎線近似字（│￨ǀ∣┃¦）正規化為 `|`；裸斜線「曲/歌手」行於
    第一輪落空時 fallback 切分重比（切過仍落空的行帶 fallbackSplit 標記，主站拒建新曲）
  - 方括號讀音註記（「曲名[Romaji]」，2026-12-09）視同圓括號。條件刻意收窄：括號內有拉丁字母
    且無假名／漢字、緊接在文字後面（至多隔一個半形空格）、括號內不含圓括號；
    其餘用法（「COSMOS［混三］」、歌手名「[Alexandros]」、段首標籤、純數字）維持原判定
  - 無時間戳行過濾（≥3 行帶戳時視為雜訊）；時間戳值域驗證（分/秒<60、0~360000、
    end≤start 丟棄 end）
  - 輸入護欄：行數＋單行 ≤1000 字＋總長 ≤200KB（超限 400）；內部軟時限 20s（超時回
    400 帶已處理行數，不進 APIGW 504 重試迴圈）；Lambda timeout 29s、MemorySize 512（調大要在部署指令明確傳 `FunctionMemory`，
    只改範本 Default 對既有 stack 無效）
  - 效能：查詢變體去重＋每請求記憶化（2026-08-14，~1.9x）
- 環境變數：`BERRY_SITE_API_URL`（指向主站 API）、`MATCHER_SHARED_SECRET`（選配）
- 呼叫者驗證（選配）：matcher 設了 `MATCHER_SHARED_SECRET` 就要求 `X-Matcher-Secret` header 相符，
  否則 401；未設＝不驗證。主站（`src/utils/fuzzy-matcher.js`）有同名設定時自動帶上。
  **兩邊的值必須相同，只設一邊＝歌單解析全數 401**（AWS 側同一個 GitHub secret 同時餵兩個 stack；
  CF 備用站要另外 `wrangler secret put`）。端點網址在公開 repo 裡，正式環境應設上
- 節流：API Gateway stage 每秒 1 次／burst 5（`Globals.Api.MethodSettings`），是沒設密鑰時的費用兜底；
  超過回 429，主站下次輪詢重試
- 部署：push 自動（CI `deploy-matcher` job）；手動 `sam build && sam deploy` 亦可（獨立 SAM stack）
- 測試：`node test-fix.mjs` / `test-regression.mjs` / `test-history.mjs [N]` / `verify-corrections.mjs`
  （連 production API 唯讀；改 matcher 後四支都要綠）

### 歌單解析防護（src/utils/data-processor.js）

- **解析時機**：直播未結束不解析；結束後 6h 內只認 KL（cooldown，留言索引延遲 20~30 分）——
  **以 `preferredAuthorChannelId` 比對頻道 ID**，handle 字串只作 fallback（YouTube API 的
  `authorDisplayName` 回的是 handle，2026-09-12 KL 由 `@KL-gr1my` 改名 `@KLバカ` 後整個 polling
  窗口都在等舊 handle、MH0tVEZPxVk 延誤一天）。換人時 `node scripts/resolve-channel-id.mjs @handle`
  查 ID 填進 config；
  上傳影片直接開放。手動 `/trigger-setlist-parse?force=true` 可 bypass cooldown＋全部防線
- **挑留言三層**：KL ≥3 戳（多篇按時間戳合併）→ ≥5 戳且帶戳行佔比 ≥0.5（擋逐曲感想）→ 關鍵字＋≥2 戳
- **熔斷**：fuzzy 結果 >50% 無法匹配（≥3 行）整場放棄，防垃圾入庫（2026-07-10 由 ≥5 收緊）
- **無戳防線**（2026-07-10）：無時間戳的未匹配行不建新曲（6/15 名言留言 4 行繞過熔斷事件）；
  matcher 端純括號註記行（「25:04 (big dream)」型）直接跳過
- **攔截可觀測**：熔斷/無戳全滅發 Discord 通知（同場只發一次），不靜默

### Wiki 歌單對照（src/utils/wiki-verifier.js）

歌枠入庫之後，拿 seesaawiki 的「全曲リスト（軽量版）」再核對一次曲目。只在每日排程跑（`runAutoUpdate` 的 Step 7）。

- **對象**：歌單已完成、還沒核對過（`streamlist.wikiVerified IS NULL`）、直播時間在 7～14 天前的歌枠。
  相符寫 `wikiVerified = true`；不符寫 `false` 並發 Discord；wiki 還沒填完就跳過，隔天再看。
  **超過 14 天就不會再被每日排程看到**——這一步連續失敗超過一週，就有場次永遠沒核對到，要手動補跑
- ⚠️ **等待上限必須比「冷頁」長**（`WIKI_TIMEOUT_MS`，現為 45 秒）。那一頁約 3.8MB，一陣子沒人讀時
  對方要 16～17 秒才開始回應；對方的快取只維持幾分鐘、這一頁平常又很少人讀，所以每日排程遇到的
  幾乎都是冷的。2026-08-14 加了 15 秒上限，結果有紀錄可查的 2026-11-26～12-25 這 30 天全數逾時
  （更早的紀錄已過期）。11-14 補的「失敗重試一次」救不了這種情況：對方在請求被中斷之後仍會把頁面
  做完並存起來，但緊接著的重試起跑時頁面還沒做好，它自己又是一次完整的冷啟動。
  頁面只增不減，回應會越來越慢——再出現逾時，先量冷頁現在要幾秒
- 失敗不會中斷每日工作（log 一行 `[WIKI] 驗證失敗（非致命）`），也**不會發通知**，要自己看 log。
  正常的一輪會有 `[WIKI] 取得 N 個配信日`
- 手動補跑：`/trigger-wiki-verify`（需 token）。`?lookbackDays=N`（1～365，預設 30）往回找還沒核對的；
  `?date=YYYY/MM/DD`（JST）或 `?streamID=` 指定場次，不受 7 天的等待限制。
  **會寫資料庫，不符的場次會發 Discord**。經 API Gateway 有 30 秒上限，冷頁時光抓頁面就要 17 秒，
  回應可能來不及送回（後端仍會跑完）——看 log，或再打一次
- 測試：`node scripts/test-wiki-fetch.mjs`（不連網；等待上限也會對著 `template.yaml` 的 Lambda Timeout 檢查）

### CloudFront 架構

**Origins**：
- `S3Origin` → FansiteBucket（靜態檔案）
- `ThumbnailOrigin` → ThumbnailBucket（縮圖，key: `tb/{streamID}.jpg`）
- `ApiOrigin` → API Gateway

**CacheBehaviors**：
| 路徑 | Origin | 快取 |
|------|--------|------|
| `/tb/*` | ThumbnailOrigin | CachingOptimized |
| `/api/*` | ApiOrigin | CachingDisabled |
| `/webhook/*` | ApiOrigin | CachingDisabled |
| `/trigger-*` | ApiOrigin | CachingDisabled |
| `/health` | ApiOrigin | CachingDisabled |
| `*`（預設） | S3Origin | CachingOptimized + BotBlockerFunction |

**SecurityHeadersPolicy**（ResponseHeadersPolicy）：掛在預設與 `/tb/*` behavior
（nosniff／X-Frame-Options DENY／HSTS／CSP enforce 等）。
⚠️ CSP 值必須與 `entry-worker.js` 的 CSP 常數**逐字一致**——改任一側必須同步另一側。

**BotBlockerFunction**（CloudFront Function, viewer-request）：
- UA blocklist（Bytespider／AhrefsBot…）→ 403
- `/.well-known/*` → 放行（RFC 8615；**必須排在 `/.` 前綴封鎖之前**，否則憑證續期會 404）
- 惡意路徑（`.php`, `/wp-*`, `/.env`）→ 404
- SPA 路由白名單（比對前 `toLowerCase()`）→ rewrite `/index.html`，
  有 OG 快照的路徑改 rewrite `/og/<slug>.html`（同一份 SPA 殼，只有 meta 不同）
- 動態段前綴（`/clothes/*`、`/discography/*`）→ id 在內嵌清單內就送該項目的
  `/og/<prefix>-<id>.html`，否則 `/index.html`（未知 id 絕不可落到 S3）
- 其他 → 交給 S3（存在=200，不存在=**403 AccessDenied XML**，因 OAC 無 ListBucket；
  POST／OPTIONS 亦為 403 InvalidRequestMethod）。真人打錯網址會看到這頁 XML，
  但站內入口全是白名單路由，實測一個月無人手打到（見上方 SPA 路由白名單節的裁示）

CF 備用站的 `entry-worker.js` 有對應的一份（惡意路徑 404／SPA 白名單），改一側請同步另一側。

**存取日誌**：LogBucket（30 天自動過期）

### 縮圖系統

- 新影片透過 `runAutoUpdate` / PubSub 自動下載到 S3（`src/utils/thumbnail.js`）；每日排程另外重刷近 14 天的
  （VT 換圖），直播結束時再刷一次。上傳前先對 bucket 做 HeadObject 比對指紋，沒變就不重傳
- ⚠️ **後端角色要有縮圖 bucket 的 `s3:ListBucket`**（`template.yaml`）。沒有的話，S3 對「不存在的物件」
  回 403 而不是 404，程式分不出「還沒傳過」和「出錯了」，新影片的縮圖會**全部被跳過**。
  2026-08-15～12-25 實際發生：8/14 把「HeadObject 出任何錯都當成第一次上傳」收緊成「只有 404 才上傳」，
  而角色從來沒有這項權限（收緊之前是每輪都重傳，所以看不出來）。四個多月沒人發現——
  訪客端會退回 YouTube 的圖，後端只留下一行 WARN
- 出問題時怎麼看：log 找 `[THUMBNAIL] HeadObject 失敗`（訊息裡有 HTTP 狀態碼），
  或直接開最近一支影片的 `/tb/{id}.jpg`（200＝有存進去，403＝沒有）
- 補洞：`scripts/backfill-thumbnails.mjs`（預設只列出缺哪些，加 `--apply` 才寫入；用自己的 AWS CLI 身分、
  不經後端）。每日排程只回頭看 14 天，更早缺的要靠它
- 測試：`node scripts/test-thumbnail.mjs`（不連網；範本裡那條權限也一起檢查）
- 前端以 `/tb/{id}.jpg` 取圖，載入失敗改用 YouTube CDN（`fansite-v2/src/lib/table/utils.js` 的 `ytThumbUrl()`）
- 小於 5KB 視為 YouTube 預設佔位圖，跳過上傳
- **CF 備用站沒有縮圖 bucket**：`entry-worker.js` 把 `/tb/{11 碼}.jpg` 直接 302 到
  `https://i.ytimg.com/vi/{id}/mqdefault.jpg`（`Cache-Control: max-age=86400`），
  不再讓每張圖白跑 ASSETS 404 ＋ Hono 一輪；id 格式不符則 404（不做開放轉址）

---

## CI/CD

Push 到 `main` 自動觸發。兩支 workflow 各有 `concurrency` group（**語意刻意相反**）：
AWS 側 `cancel-in-progress: false`（排隊——CloudFormation 拒絕併發 changeset，
中途取消會留下半同步的 S3）；CF 側 `true`（掐掉舊的——Workers 部署是整份取代，
最終狀態必須對應最新 commit）。Node 版本兩支統一 `'24'`。
觸發併發的典型情境：history-bot 的 04:30 push 與人工 commit 相繼落地。

### AWS (`.github/workflows/deploy.yml`)
0. `sam deploy` 前對 `DB_PORT`／`LAMBDA_MATCHER_URL`／`ACM_CERTIFICATE_ARN` 做必填檢核（`: "${VAR:?...}"`）——
   這兩個 secret 若被清空，`Key=""` 會蓋掉 template 的有意義 Default 而**靜默**壞掉
   （NaN port ⇒ 全站 500／歌單解析失效）。其餘參數 Default 就是 `''`，留白合法
1. `npm ci` → `sam build` → `sam deploy`（Lambda + API Gateway + CloudFront + S3）
2. fansite-v2：`npm ci` → `npm run snapshot`（best-effort，`continue-on-error`，
   刻意排在 sam deploy 之後＝快照與新版 API 輸出一致）→ 以 repo 版覆蓋快照中的
   `history.md`／`changelog.json` → `npm run build`
3. Sync S3：`dist/assets/`（`--size-only`＋`immutable`）、`dist/` 頂層（`no-cache`，
   排除 assets/data）、`fansite/img/`、`fansite/pages/history.md`、`fansite/changelog.json`。
   **全程不用全域 `--delete`**（hash 資產只增不刪、img/pages 是 bucket 上的非 dist 內容）
4. 快照獨立一輪：`dist/data/` → `s3://.../data/`（`max-age=300`＋`--delete`，
   `if: steps.snapshot.outcome == 'success'`）
5. 孤兒 hash 資產回收（`continue-on-error`）：只掃 `assets/` 前綴，
   「本地 dist 已無 ∧ S3 LastModified >14 天」兩條件同時成立才刪——第 3 步不帶
   `--delete` 的另一半（邏輯與 `fansite-v2/scripts/deploy-sync.sh` 步驟 4 相同，
   該腳本留給獨立站台的部署用，**改判準要兩邊同步**）
6. Invalidate CloudFront `/*`（1 path）
7. `deploy-matcher` job：僅 `lambda/setlist-matcher/**` 或本 workflow 變更時部署；
   matcher 的 `BerrySiteApiUrl` 取自主站 stack 的 `CloudFrontUrl` 輸出（不寫死，別人照這份 workflow
   部署才不會把 matcher 指到原站），取不到就讓 job 失敗

### Cloudflare (`.github/workflows/deploy-cf.yml`)
1. fansite-v2：`npm ci` → `npm run snapshot`（best-effort）→ 覆蓋 history/changelog
   → `npm run build` → `cp -r fansite/img/. fansite-v2/dist/img/`（同源，CSP 免改）
2. 根 `npm ci` → `npx wrangler deploy`（CF 憑證只注入這一步，不放頂層 env）
3. `wrangler.toml` 的 `[assets] directory` 指向 `fansite-v2/dist`（Vite hash 檔名，
   無 cache-bust sed 步驟）

### Secrets

見 README.md。

---

## 本地開發

```bash
# 後端（Node；唯一能本地連 DB 的路徑——workerd 連不上自簽 TLS DB）
# 先開 tunnel：ssh -N -L 13307:127.0.0.1:<DB 主機上的埠> <DB 主機>（實際值屬各自環境，不進 repo）
DB_HOST=127.0.0.1 DB_PORT=13307 DB_NAME=mbdb_test node entry-dev.js   # → http://localhost:8788

# 前端（另開一個終端機；改前端用這個，有 HMR）
cd fansite-v2 && npm run dev:testdb    # → http://localhost:5175，/api 代理到上面的 8788
cd fansite-v2 && npm run dev           # → http://localhost:5173，/api 代理到正式站（唯讀瀏覽用）

# CF 路徑（wrangler dev；靜態檔來自 fansite-v2/dist，要先 build）
npm run dev                    # → http://localhost:8787

# AWS 路徑（API only）
sam build && sam local start-api --port 3001 --env-vars .env.json
```

`entry-dev.js` 在 `fansite-v2/dist` 存在時也會同源 serve build 後的前端（請求處理重用
`entry-worker.js` 的 fetch，同 `entry-node.js`——路由白名單、OG 快照、安全標頭都和正式環境一樣）；
沒有 build 產物就只提供 API。靜態檔的路徑對應在 `entry-node.js` 與 `entry-dev.js` 各有一份，
**改一邊要同步另一邊**。

| 檔案 | 用途 |
|------|------|
| `.dev.vars` | wrangler dev 環境變數 |
| `.env.json` | SAM local 環境變數 |
| `.env` | 正式環境參考 |

---

## 重要提醒

### 直連後端原始網址的寫入一律拒絕（2026-11-14）
- 後端有兩個入口：站台網域（經 CloudFront，由 CloudFront 帶上 `x-origin-verify`）與 API Gateway
  自動給的原始網址（不經 BotBlocker）。`src/app.js` 的 `isDirectOriginWrite` 讓**會改資料的方法**
  （GET／HEAD／OPTIONS 以外）只能從前者進來，不符回 403
- **沒設 `ORIGIN_VERIFY_SECRET`＝不啟用**；只在 Lambda 鏈路生效，Cloudflare 備用站與內部調用不適用；
  讀取不擋。不經 HTTP 的呼叫（排程直接 invoke、通知的非同步 self-invoke）本來就不走這一層
- ⚠️ 單機路線（`entry-node.js`）也會填 `requestContext.http.sourceIp`，而它前面的代理不帶驗證值——
  **單機部署不要設 `ORIGIN_VERIFY_SECRET`**，設了所有寫入都會被拒
- ⚠️ 之後若再建一個接同一支 API 的 CloudFront（測試站之類），它的 API origin 也要帶同一個
  `X-Origin-Verify`，否則該站只能讀不能寫
- 測試：`node scripts/test-origin-verify.mjs`（不連網）

### API 節流（2026-12-25）
- 主站的 HTTP API 設了全站節流：**每秒 10 次、瞬間最多 40 次**（`template.yaml` 的 `BerryHttpApi` →
  `DefaultRouteSettings`），超過回 429 `{"message":"Too Many Requests"}`。沒設的話是帳號預設的
  每秒 10,000 次；端點在公開 repo 裡，這是請求費的兜底上限
- **不分路徑、不分訪客**：這支 API 只有兩條萬用路由（`ANY /{proxy+}`、`ANY /`），HTTP API 也沒有
  依來源限速的功能，所以 `/api`、`/webhook`、`/trigger-*`、`/health` 共用同一個額度。
  官方文件寫明節流是盡力而為的目標值，不是硬上限
- 和應用層限流（`src/app.js` 的 `RATE_TIERS`：每個訪客每分鐘 N 次，只管寫入與觸發端點）是兩層。
  **讀取的 429 一定來自這一層**；寫入的 429 兩層都有可能
- 配套——少了任何一個，節流就會讓那一處變脆：
  - 前端 `fansite-v2/src/api/client.js`：GET／HEAD 遇 429 退避重試（寫入的 429 不重試）；
    重試間隔帶隨機係數，否則同時被拒的人會在同一刻重試、再撞一次。
    測試：`npm --prefix fansite-v2 run test:client`（不連網）
  - 部署時的快照腳本 `fansite-v2/scripts/fetch-snapshot.mjs`：429／502／503／504 退避重試。
    沒有重試的話，一個 429 就讓整輪 exit 1、CI 跳過快照同步
  - 不必改的：歌單比對 Lambda 抓主站 API 本來就有重試；排程與快照 cron 是直接 invoke／內部調用，
    不經這一層
- 數值依據：約 60 天的實際流量，最忙的單秒 16 次、10 秒 34 次、1 分鐘 102 次，套上這組都不會被擋。
  **要調就改範本那兩個數字再部署**（兩個值一起設）。刻意寫死、不做成部署參數——
  參數的 Default 對既有 stack 不生效（比對服務的記憶體設定踩過）。
  訪客變多、或 log 開始出現讀取的 429 時再放寬
- 另一道牆是帳號的 Lambda 同時執行數上限（帳號內所有函式共用；新帳號的配額可能遠低於預設的 1,000，
  `aws lambda get-account-settings` 可查）。滿了的請求由 API Gateway 回 **503**（不是 429），
  前端對 5xx 本來就會重試。這個上限同時是 Lambda 費用的上限，申請調高會連帶放大最壞帳單
- 節流只管得到 API Gateway 之後的費用，CloudFront 那一段的請求費與流量費不在範圍內
- CF 備用站與單機路線沒有這一層，那兩條路上只有應用層限流
- ⚠️ 本機 `npm run dev`（5173）的 `/api` 代理到正式站，吃的是同一個額度：`fansite-v2/public/data/`
  沒有快照時，每重載一次歌單頁就向正式站逐月抓七十幾個請求。要反覆重載先跑 `npm run snapshot`，
  或改用 `dev:testdb`

### Hyperdrive
- 使用 `connection.query()` 替代 `connection.execute()`（COM_STMT_PREPARE 限制）
- 必須保留 `disableEval: true`
- Query cache 已關閉（避免編輯後顯示舊資料）

### Meta ETag（⚠️ ETAG_VERSION 紀律）
- setlist/songlist/streamlist 的 GET 全量端點以「三表 COUNT + MAX(updatedAt)」生成 ETag
  （`src/utils/cache.js`），304 路徑不查全量；正確性依賴 `updatedAt` 為
  `ON UPDATE CURRENT_TIMESTAMP(6)`（2026-07-24 已實測，`scripts/verify-timestamp-semantics.cjs`）
- **任何改變 API 輸出形狀的修改（setlist VIEW 定義、SELECT 欄位增減、格式轉換、
  manifest 語意）都必須 bump `ETAG_VERSION` 對應項**，否則帶舊 ETag 的客戶端
  會一直拿 304 看不到新格式
- 回填／維護腳本**禁止**：顯式 `SET updatedAt = 舊值`（抑制自動刷新）、寫入 `updatedAt = NULL`
  （欄位 nullable）、TRUNCATE 後重灌保留原 updatedAt 的 dump——三者都讓變更對 ETag 隱形。
  大量修改後最保險的做法：任挑一筆 row 觸碰一下（如 `UPDATE ... SET note=note` 不行——值沒變
  不刷新；要 `SET updatedAt=CURRENT_TIMESTAMP(6)`）強制推進 MAX
- Hyperdrive 的 **query cache 必須保持關閉**——重開會讓 meta 查詢命中快取、產生 TTL 窗口的
  stale 304（與上方 Hyperdrive 節的既有規則同源，但這裡是正確性依賴不只是新鮮度）
- setlist VIEW 欄位清單已自動摻入 ETag（ALTER VIEW 增減欄位免 bump）；欄位不變、
  格式變（如 mysqlToISO8601 修改）仍需人工 bump
- setlist 前端為月度快取（IndexedDB，每月一筆 record＋meta）：manifest 比對 → 只重抓
  指紋變更的月份；不留檔場（佔位 streamID、time NULL）走 `none` bucket；快取不完整
  （缺月 record）時 etag 回 null 停用 If-None-Match——帶舊 etag 會 304 短路擋死自癒路徑

### DB 連線
- `src/utils/database.js` 的 `ping()` 有 3 秒 timeout 保護
- CF Workers TCP socket 行為跟 Node.js 不同，壞連線不會自動偵測
- TLS 加密已啟用（自簽憑證，有效至 2036 年），`root@%` 強制 SSL
- Lambda 直連用 `ssl: { rejectUnauthorized: false }`，Hyperdrive 自動處理 TLS

### Setlist Composite Key
- 路由：`/api/setlist/:streamID/:segmentNo/:trackNo`

### PubSubHubbub 訂閱
- Lease 5 天，由每日排程的 `runAutoUpdate` **每天**自動續訂（`hub.secret`=TRIGGER_TOKEN）。
  `PUBSUB_CALLBACK_URL` **沒有預設值**，未設就跳過續訂；`TRIGGER_TOKEN` 未設同樣跳過
- **回呼網址帶路徑段**（2026-11-14）：實際送給 hub 的是 `<PUBSUB_CALLBACK_URL>/<key>`，key＝
  HMAC-SHA256(TRIGGER_TOKEN, 固定標籤) 的前 32 hex（`src/utils/pubsub.js`）。設定值仍只填
  `https://<網域>/webhook/youtube`，key 由程式接上、不寫進任何設定或文件。
  為什麼：hub 不驗證「誰」發出訂閱，只會回頭問回呼網址要不要。網址若猜得到，任何人都能替它發訂閱、
  指定自己的密鑰，之後真的通知全部簽章不符被拒收，要等下一次每日續訂才復原
  （2026-11-13 測試環境實際造成過，見「第三條路」末段）。key 不符的請求一律 404
- ⚠️ **過渡期還沒結束**：舊路徑 `/webhook/youtube`（沒有 key）仍然照舊收驗證與通知
  （`src/app.js` 的 `LEGACY_PUBSUB_PATH_ENABLED = true`），因為這之前建立的訂閱還指向它。
  續訂已經只訂新路徑，舊訂閱會在 5 天內自然過期。**確認新路徑收得到通知之後把開關改成 false**——
  舊路徑一關，上面那個洞才算補上。過渡期內同一則通知可能從新舊兩個訂閱各來一次，
  入庫是 upsert、只有實際新增的那一方會被算成新影片，不會重複通知
- ⚠️ 請求記錄會印出完整路徑（含 key）。CloudWatch／Workers 的 log 是私有的所以可接受，
  但不要把含這條路徑的 log 貼到公開的地方；**改 TRIGGER_TOKEN 等於換一個 key**，舊訂閱全部失效，
  要等下一次每日續訂（或手動重訂）才恢復
- webhook 安全：GET 驗 `hub.mode=subscribe`＋topic 頻道白名單（拒外人注銷）；
  POST 驗 `X-Hub-Signature` HMAC-SHA1（**無簽名一律拒絕**；2026-06-13 全訂閱已帶 secret）
- Lambda 上 POST 通知改 async self-invoke（立即回 200，防 hub timeout 重試重複處理）
- **DNS 切換、長時間中斷後必須手動重新訂閱**（lease 過期 + callback 不可達 = 訂閱失效）。
  最省事的做法是讓每日工作提前跑一次（它會用正確的回呼網址續訂；`/trigger-update` 不會續訂，
  只有排程路徑會）：
  ```bash
  aws lambda invoke --function-name berry-api --cli-binary-format raw-in-base64-out \
    --payload '{"source":"cron","job":"daily"}' /dev/stdout
  ```
  要手動對 hub 發訂閱的話，回呼網址得自己接上 key：
  ```bash
  KEY=$(node -e "console.log(require('crypto').createHmac('sha256',process.env.TRIGGER_TOKEN).update('pubsub-callback-v1').digest('hex').slice(0,32))")
  for CH in UC7A7bGRVdIwo93nqnA3x-OQ UCBOGwPeBtaPRU59j8jshdjQ UC2cgr_UtYukapRUt404In-A; do
    curl -X POST https://pubsubhubbub.appspot.com/subscribe \
      -d "hub.callback=https://m-b.win/webhook/youtube/$KEY&hub.topic=https://www.youtube.com/xml/feeds/videos.xml?channel_id=$CH&hub.verify=async&hub.mode=subscribe&hub.lease_seconds=432000&hub.secret=$TRIGGER_TOKEN"
  done
  ```
- 驗證：log 應出現 `GET /webhook/youtube/<key>?hub.challenge=...` 回應 200
- 測試：`node scripts/test-pubsub.mjs`（不連網；路徑段、訂閱驗證、通知簽章、續訂送出的內容）

### 部署
- **AWS / CF**：push 到 GitHub 自動部署
- **Lambda matcher**：push 自動部署（deploy.yml 的 `deploy-matcher` job，
  僅在 `lambda/setlist-matcher/**` 或 workflow 變更時執行）；本地 `sam deploy` 仍可用

### Lambda 保溫（EventBridge Keep-Warm）
- EventBridge Rule 每 5 分鐘**直接 invoke Lambda**（`Input: '{"source":"warmup"}'`），
  `entry-lambda.js` 在初始化 Hono／DB **之前**就回 200 ——
  **不經 `/health`、不建立 DB 連線**，目的只是讓執行環境（容器）保持存活。
  想確認 DB 通不通要自己打 `/health`（保溫成功 ≠ DB 健康）
- 避免 cold start（首次請求延遲 ~400ms-5s）
- 完全在免費額度內（8,640 次/月 << 100 萬次免費）
- 設定在 `template.yaml` 的 `BerryApiFunction` → `Events.WarmUp`（`rate(5 minutes)`，
  非獨立資源；SAM 生成的規則邏輯 ID 為 `BerryApiFunctionWarmUp`）

### 費用
- 全部在 AWS/CF 免費額度內（預估 < $0.20/月）
- EventBridge 保溫：免費
- Analytics 全在瀏覽器端（sql.js + 既有快取），無任何查詢類 API／AI 成本

---

## 版本歷史

| 版本 | 日期 | 主要更新 |
|------|------|----------|
| v3.22 | 2026-12-25 | 新增「站外演出」頁（`/events`，導覽列「列表」）：收沒有 YouTube 影片可連的演出（實體活動、他人主辦的 Live、付費配信），首批 7 場 38 首；資料是前端模組 `fansite-v2/src/pages/eventsData.js`、不進資料庫，因此不計入演唱次數（有 YouTube 影片的場次仍走直播列表＋歌單）。路由白名單四處各加一條，沒有專屬分享預覽卡。細節在 `fansite-v2/CLAUDE.md`「功能地圖」 |
| v3.21 | 2026-12-25 | 前端版面：歌曲列表與歌單加「緊湊」顯示（每列一行，一屏 8 首→13 首；羅馬字並排保留，偏好兩頁共用）；導覽列重排斷點（<1024 改漢堡選單、1024～1279 官方連結只留圖示），768 與 1024 附近不再折成兩行，手機英文介面的品牌名改為截斷（原本會把頁面撐寬）；直播列表手機的分類標籤改單行左右滑（原本佔四成螢幕）；沒有影片的場次（`UNKNOW00x` 等佔位代號）不再連到壞掉的 YouTube 頁面與縮圖。細節在 `fansite-v2/CLAUDE.md`「共用元件」 |
| v3.20 | 2026-12-25 | 修復每日的 wiki 歌單對照（有紀錄可查的 11/26～12/25 這 30 天全數逾時、沒有核對也沒有通知）：等待上限由 15 秒改為 45 秒——那一頁冷的時候對方要 16～17 秒才回應，而重試起跑時頁面還沒做好、同樣逾時；新增 `scripts/test-wiki-fetch.mjs`（不連網）；文件補上「Wiki 歌單對照」一節與 `/trigger-wiki-verify` |
| v3.19 | 2026-12-25 | 修復新影片縮圖存不進 S3（2026-08-15 起全部被跳過）：後端角色補上縮圖 bucket 的 `s3:ListBucket`——沒有它，「物件不存在」會回 403 而不是 404，被 8/14 加的判斷當成出錯而跳過；HeadObject 失敗的警告補上 HTTP 狀態碼；新增 `scripts/test-thumbnail.mjs`（不連網，連範本的權限一起檢查）與補洞用的 `scripts/backfill-thumbnails.mjs` |
| v3.18 | 2026-12-25 | 主站 API 加全站節流（API Gateway 每秒 10 次／瞬間最多 40 次，超過回 429；原本是帳號預設的每秒 10,000 次）；配套：前端讀取遇 429 退避重試、重試間隔加隨機係數，部署時的快照腳本遇 429／502／503／504 退避重試；四個列表頁的「寫入太頻繁」訊息改成兩種 429 都適用的說法；新增 `npm run test:client`（前端重試規則的測試，不連網） |
| v3.17 | 2026-11-14 | 後端寫入只收經 CloudFront 的請求（`isDirectOriginWrite`，需設 `ORIGIN_VERIFY_SECRET`、未設不啟用、讀取不擋）；wiki 對照抓取失敗時重試一次（頁面 3.7MB，對方冷的時候第一次會超過 15 秒）；新增 `LICENSE`（The Unlicense，僅涵蓋程式碼）；前端三處表單下拉選單接上欄位標籤、表格工具的空值判斷收成 `isEmptyValue`；移除後端已無使用處的 GitHub token 部署參數（`GithubToken`／`GH_PAT_TOKEN`，使用它的功能早已換成靜態 changelog） |
| v3.16 | 2026-11-14 | 舊前端自 repo 移除：`fansite/` 底下的 jQuery＋Tabulator 程式、建置設定與舊頁面全部刪除，只留 `img/`、`pages/history.md`、`changelog.json` 三樣內容（路徑不變）；`entry-dev.js` 改為重用 `entry-worker.js` 的 fetch 並 serve `fansite-v2/dist`；本檔的前端章節改寫為現況摘要，細節一律以 `fansite-v2/CLAUDE.md` 為準。下表更早的列提到的 `fansite/assets/…`、`tool.js`、Select2、Tabulator 等都是當時的舊前端，檔案已不在 repo 內 |
| v3.15 | 2026-11-14 | YouTube 通知回呼防護（第一階段）：回呼網址改為 `<設定值>/<key>`（key 由 TRIGGER_TOKEN 算出，`src/utils/pubsub.js`），key 不符 404；續訂只訂新路徑、未設 `TRIGGER_TOKEN` 也跳過；沒有 key 的舊路徑以 `LEGACY_PUBSUB_PATH_ENABLED` 暫時保留，待舊訂閱過期並確認新路徑收得到通知後關閉 |
| v3.14 | 2026-11-13 | 單機部署路線：新增 `entry-node.js`（重用 `entry-worker.js` 的 fetch，以本機檔案取代 ASSETS；內建排程、歌單比對與資料快照；訪客 IP 取自連線對端或受信任代理附加的 XFF 末段）＋`Dockerfile`／`docker-compose.yml`（網站＋MariaDB＋Caddy）、`DB_SSL=false`、`TRUSTED_PROXIES`；PubSub 回呼網址移除預設值（未設＝不續訂，避免別的部署蓋掉原站的訂閱）；接手指南改為兩條路線（單機 Docker／AWS＋Cloudflare） |
| v3.13 | 2026-11-13 | 以「能被別人 clone 接手」為前提的整理：新增接手指南 `docs/HANDOVER.md`；matcher 加選配共享密鑰（`MATCHER_SHARED_SECRET`／`X-Matcher-Secret`，未設＝不驗證）＋API Gateway 節流；CloudFront 憑證 ARN 改為必填參數（`ACM_CERTIFICATE_ARN`）、matcher 的主站網址改取自 stack 輸出；文件與腳本中的個人環境識別（主機名、本機路徑、帳號編號、舊 repo 連結）換成佔位字；Claude Code skills 移出版控（`.claude/skills/` 改為忽略） |
| v3.12 | 2026-11-13 | 音樂作品收錄 11th Album『Dear xxx』（專輯 11 張）＋客座新增 SOUND VOLTEX 收錄曲「CAKE,Cake'n Cake!」（新類型 `game`）；個人資料頭像改 11th 無字主插畫圓裁、`og/profile.jpg`／`og/discography.jpg` 換 11th |
| v3.11 | 2026-08-14 | 詳細頁 path 化＋per-page OG：`/clothes#20260611`→`/clothes/20260611`、`/discography#rebirthr`→`/discography/rebirthr`（router 加動態段 `/:id`＋`route.pattern/page/id`，舊 hash 連結 mount 時自動 replace 轉址）；build 後產 `dist/og/<slug>.html` 41 支（頁級 4＋專輯/單曲 21＋衣裝 16，資料源＝各頁資料模組），AWS 由 BotBlockerFunction rewrite、CF 由 worker 向 ASSETS 取同一支檔；白名單一致性檢查 `npm run check:routes`（五份清單全比） |
| v3.10 | 2026-08-13 | 新增「音樂作品」（Discography）頁（v3/fansite-v2）：專輯 10・單曲 11・客座 9 的封面牆＋詳細面板（曲目/staff/特設・BOOTH・配信・XFD 連結/instrumental 註記），曲目 🎤N 鈕就地展開歌枠演唱場次（帶 ?t= 秒數）、`/setlist?song=` 跳轉；封面圖 `fansite/img/albums/`（隨 CI 上線）；dev 圖片改 vite middleware 直讀本地 `fansite/img`；資料權威序＝官方 discography 頁＞BOOTH＞特設頁＞iTunes＞wiki（wiki 累計漏曲 5 處不採信） |
| v3.9 | 2026-08-09 | 表格快速搜尋語法（由 fansite-v2 移植）：四張表頁的進階搜尋卡片首列新增快速搜尋框，支援 `欄位:值`（三語別名表）、引號值、全形冒號／空白／彎引號、`欄位:*`＝非空、空白分隔 AND；認不得的欄位名整串退回全文比對（`12:34` 不誤拆）；「?」語法說明面板（三語＋可點擊套用的範例）；與既有多欄運算子搜尋並存（統一 `applyTableFilters()` 出口合併送 `setFilter`），刪空搜尋框不再誤清 headerFilter |
| v3.8 | 2026-08-09 | Analytics 重寫（由 fansite-v2 移植）：新增統計面板（統計卡＋Top20 曲／Top10 歌手／24 月趨勢，純 JS 聚合既有快取、毫秒級零下載）＋自繪 SVG 圖表；查詢改「選取式建構器」（值全 bind、LIKE 加 ESCAPE）；進階 SQL 引擎 DuckDB-WASM→self-host sql.js；**text-to-sql（AI SQL 助手）全鏈移除**（前端 modal／`/api/text-to-sql`／預算控制／`ANTHROPIC_API_KEY`）；parquet 管線退役 ⇒ CSP 兩側移除 cdn.jsdelivr.net、sqldata.m-b.win，worker-src 收回 'self' |
| v3.7 | 2026-08-09 | CDN 靜態快照資料層（由 fansite-v2 移植）：首訪改「IDB → /data/*.json 快照 → API 增量校正」三層瀑布，setlist 首訪由三段式 API 抓取（4 發、秒級）降為快照灌入＋僅重抓指紋變更的月份；快照由 `npm run snapshot` 於 CI 產生，AWS 側 max-age=300 獨立同步、CF 側隨 Static Assets 上傳；快照缺席無縫 fallback 原 API 路徑 |
| v3.6 | 2026-08-08 | 苺咲べりぃ主題色上線：Bootstrap 改 SCSS 客製編譯（bootstrap-berry.scss，官方 Sass 變數路線），亮=草莓牛奶（預設）／暗=暗莓雙主題＋navbar 切換鈕（theme-init.js 防閃）；裝飾層 theme-berry.css（navbar 漸層線/光暈/h2 hairline/表頭底線）；硬編暗色 class 清理（btn-outline-light、bg-dark modal），色碼取樣自官方 logo・symbol |
| v3.5 | 2026-08-05 | 表格快取遷移 IndexedDB：拆掉 localStorage 壓縮機械（5MB 配額爆掉與壓縮卡頓根治，淨刪 92 行）、setlist 每月一筆 record 增量寫入、缺月快取自癒、IDB 不可用降級直抓 API |
| v3.4 | 2026-07-25 | 安全強化第二輪（批次 A~E 全量上線）：全域錯誤處理集中化＋錯誤回應泛化、CSP 兩側正式 enforce＋/tb/* security headers、matcher 輸入護欄＋timeout 29s、三頁 inline script 外抽、AI 預算原子化、CI matcher 部署偵測修正（改比對 push 全範圍） |
| v3.3 | 2026-06-13 | 歌單辨識大修：挑留言防護（cooldown/佔比/熔斷）、matcher 精度（序號感知/EN 欄位/格式解析）、alias 綁 songID、webhook 驗證＋非同步化 |
| v3.2 | 2026-03-22 | 安全強化：CORS、rate limiting、security headers、DB TLS |
| v3.1 | 2026-03-21 | SPA 路由白名單、縮圖 S3 存儲、Polling 10 分鐘、CloudFront 存取日誌 |
| v3.0 | 2026-03-18 | AWS 遷移完成：CloudFront + Lambda + S3、CI/CD、舊 Workers 停用 |
| v2.9 | 2026-02-26 | PubSub 直播時間修正 |
| v2.8 | 2026-01-20 | Analytics SQL 小幫手 |
| v2.7 | 2025-12-29 | 多語言優化、GitHub commit 代理 |

**最後更新**：2026-12-25
