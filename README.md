# Berry Site

VTuber「苺咲べりぃ」非官方粉絲網站 — 統一後端 + 靜態前端。

> **程式碼來源**：本 repo 整合自四個原始 repo（前端靜態網站、歌單解析 Worker、YouTube 影片代理、資料庫 API），皆已封存。

## 架構

```
使用者（台灣）
  │
  ├─ 主站 (m-b.win) ─→ CloudFront TPE
  │                      ├─ 靜態檔案 → S3
  │                      ├─ /tb/* → ThumbnailBucket (S3)
  │                      └─ /api/* → Lambda (ap-northeast-1)
  │                                    └─ MariaDB (ConoHa 大阪)
  │
  └─ 備用站 (www.m-b.win) ─→ CF Worker
                                ├─ 靜態檔案 → Workers Static Assets
                                └─ /api/* → Hono
                                             └─ Hyperdrive → MariaDB
```

### AWS（主站）

| 服務 | 用途 |
|------|------|
| CloudFront | CDN + SPA fallback + API 路由（TPE edge） |
| S3 | 靜態檔案 + 縮圖 hosting |
| Lambda (Node.js 24, arm64) | Hono API + Cron |
| EventBridge | Cron triggers + Lambda 容器保溫（每 5 分鐘） |
| ACM | SSL 憑證（us-east-1） |

### Cloudflare（備用站）

| 服務 | 用途 |
|------|------|
| Workers | Hono API |
| Workers Static Assets | 靜態檔案 hosting |
| Hyperdrive | DB 連線池（query cache 已關閉） |

### 單機（一般主機）

不用雲端平台的話，`docker compose up -d --build` 就能在一台 VPS 上把整個站跑起來（網站、MariaDB、
反向代理三個容器）。網站容器跑的是 `entry-node.js`：靜態檔、API、排程、歌單比對都在同一個
Node 程序裡，資料庫不必對外開放。它直接重用
`entry-worker.js` 的請求處理，沒有另一份路由清單。原站沒有用這條路線，
步驟與實測範圍見 [`docs/HANDOVER.md`](docs/HANDOVER.md)。

### 共用

| 服務 | 用途 |
|------|------|
| MariaDB (ConoHa 大阪) | 主資料庫 |
| Lambda (setlist-matcher) | 歌單模糊比對 |

## 技術棧

- **後端**：Hono 4.13（入口：`entry-worker.js` / `entry-lambda.js` / `entry-node.js`）+ mysql2
- **前端**：`fansite-v2/`——Vite 7 + Svelte 5 + Tailwind 4，表格／下拉／圖表都是自寫的；
  Analytics 的進階 SQL 用 self-host 的 sql.js。維護手冊在 [`fansite-v2/CLAUDE.md`](fansite-v2/CLAUDE.md)
- **內容檔**：`fansite/` 只放圖片（`img/`）、年表（`pages/history.md`）與首頁的「最近更新」
  （`changelog.json`），沒有程式
- **建置**：前端 `vite build`；Lambda 由 SAM 以 esbuild 打包
- **平台抽象**：`src/platform.js`（自動偵測 CF Workers / Lambda / 本地開發環境）

> 依賴升級原則：minor/patch 隨 `npm update` 跟進；
> DB driver 升級後需 grep 後端裸 `JSON.parse(DB 欄位)`（mysql2 3.23 曾因
> JSON 欄位自動 parse 造成寫入路徑 500）。

## CI/CD

Push 到 `main` 分支會自動觸發兩個 workflow：

### AWS (`.github/workflows/deploy.yml`)
1. `sam build` → `sam deploy`（Lambda + API Gateway + CloudFront + S3）
2. fansite-v2（v3 前端）：`npm ci` → `npm run snapshot`（best-effort，→ `public/data/`）
   → 以 repo 版覆蓋快照中的 `history.md`／`changelog.json` → `npm run build`
3. Sync `fansite-v2/dist/` 至 S3（快照獨立一輪，`max-age=300`＋`--delete`；
   快照步驟失敗時跳過該輪，保住線上既有快照），另同步 `fansite/img/`、年表與「最近更新」
4. Invalidate CloudFront cache

### Cloudflare (`.github/workflows/deploy-cf.yml`)
1. fansite-v2：`npm ci` → `npm run snapshot`（best-effort）→ 覆蓋 history/changelog
   → `npm run build` → 併入 `fansite/img`
2. `wrangler deploy`（Worker + Static Assets，`[assets] directory` = `fansite-v2/dist`）

### 需要的 Secrets

**GitHub Actions (AWS)**：
| Secret | 說明 |
|--------|------|
| `AWS_ROLE_ARN` | IAM Role ARN（OIDC） |
| `DB_HOST` | MariaDB host |
| `DB_PORT` | MariaDB port |
| `DB_USER` | DB 使用者 |
| `DB_PASSWORD` | DB 密碼 |
| `DB_NAME` | DB 名稱（mbdb） |
| `YOUTUBE_API_KEY` | YouTube Data API v3 |
| `DISCORD_WEBHOOK_URL` | Discord 通知 |
| ~~`DISCORD_SETLIST_WEBHOOK_URL`~~ | ~~Discord 歌單留言通知~~ ⚠️ **MIGRATED to yt-setlist-discord (2026-05-02)** |
| `TRIGGER_TOKEN` | /trigger-* 端點驗證 |
| `LAMBDA_MATCHER_URL` | Lambda setlist-matcher URL（matcher stack 的 `ApiEndpoint` 輸出） |
| `ACM_CERTIFICATE_ARN` | CloudFront 用的 ACM 憑證 ARN（必須在 us-east-1，涵蓋網域與 `www.` 子網域） |
| `MATCHER_SHARED_SECRET` | （選配）主站呼叫 matcher 時帶的共享密鑰，任意長隨機字串。設了 matcher 才驗證呼叫者；未設＝任何人都能直接呼叫 matcher（僅剩節流兜底） |
| `PUBSUB_CALLBACK_URL` | PubSub webhook URL |
| `SNAPSHOT_BUCKET_A` | （選配）CDN 快照 cron 的目標 S3 bucket A（現行主站）。未設＝該站台不處理 |
| `SNAPSHOT_DISTRIBUTION_A` | （選配）站台 A 的 CloudFront distribution ID，寫完後清 `/data/*`。未設＝不發 invalidation |
| `SNAPSHOT_BUCKET_B` | （選配）快照 cron 的第二個目標 bucket（另有第二個站台要同步時才設） |
| `SNAPSHOT_DISTRIBUTION_B` | （選配）站台 B 的 distribution ID |
| `ORIGIN_VERIFY_SECRET` | （選配）CloudFront→API 的 origin 驗證共享值，任意長隨機字串。設了才啟用限流的訪客真實 IP 識別；未設＝限流沿用 CloudFront edge IP（行為與導入前相同）。設了之後另外會拒絕不經 CloudFront、直接打 API Gateway 原始網址的寫入請求（讀取不擋） |

> **四個 `SNAPSHOT_*` 都未設＝快照 cron 整個步驟 skip 並 log**（`/data/*.json`
> 只會在每次部署時更新，不再有每日兩次的保鮮）。bucket 名不寫進 public repo 是刻意的，
> 故由 secret 傳入 → `template.yaml` 以 `!Sub` 拼成 `SNAPSHOT_TARGETS`。

> ⚠️ `DB_PORT`、`LAMBDA_MATCHER_URL`、`ACM_CERTIFICATE_ARN` 留空會讓站台壞掉而且壞得不吵
> （DB 連不上／歌單解析失效／CloudFront 沒有憑證），故 workflow 在 `sam deploy` 前對這三個
> 做必填檢核（缺就讓部署當場失敗）。

**GitHub Actions (Cloudflare)**：
| Secret | 說明 |
|--------|------|
| `CLOUDFLARE_API_TOKEN` | CF API Token |
| `CLOUDFLARE_ACCOUNT_ID` | CF Account ID |

**Cloudflare Worker Secrets**（透過 `wrangler secret put`）：
- `YOUTUBE_API_KEY`, `DISCORD_WEBHOOK_URL`, ~~`DISCORD_SETLIST_WEBHOOK_URL`~~ ⚠️ migrated to yt-setlist-discord (2026-05-02), `TRIGGER_TOKEN`, `PUBSUB_CALLBACK_URL`
- （選配）`MATCHER_SHARED_SECRET`：matcher 那邊設了才需要，值必須相同

## 本地開發

```bash
# 安裝依賴
npm install
cd fansite-v2 && npm install && cd ..

# 後端（Node；唯一能本地連 DB 的路徑）
# 需先建立通往 DB 的 ssh tunnel（連線細節見本地維運文件，不在 repo 內）
node --env-file=.env.dev entry-dev.js   # http://localhost:8788
#   fansite-v2/dist 存在時也會同源 serve build 後的前端；沒有就只提供 API

# 前端（另開一個終端機）
cd fansite-v2 && npm run dev:testdb     # http://localhost:5175，/api 代理到上面的 8788（測編輯用這個）
cd fansite-v2 && npm run dev            # http://localhost:5173，/api 代理到正式站
                                        # （唯讀瀏覽用；按「儲存」會寫進正式資料庫）
cd fansite-v2 && npm run build          # 產物 → fansite-v2/dist/

# CF 路徑（wrangler dev；靜態檔來自 fansite-v2/dist，要先 build；workerd 連不上自簽 TLS DB）
npm run dev          # http://localhost:8787

# AWS 路徑（SAM local）
sam build && sam local start-api --port 3001 --env-vars .env.json

# CDN 靜態快照（首訪資料來源；輸出 fansite-v2/public/data/，gitignored，CI 每次部署重建）
npm run snapshot                       # ＝ node fansite-v2/scripts/fetch-snapshot.mjs
                                       # 來源預設 https://m-b.win，可用 BERRY_API 覆寫
```

### 環境檔案

| 檔案 | 用途 | Git |
|------|------|-----|
| `.dev.vars` | wrangler dev 環境變數 | ignored |
| `.env.dev` | entry-dev.js 連線目標（tunnel + 測試庫） | ignored |
| `.env.json` | SAM local 環境變數 | ignored |
| `.env` | 正式環境變數（參考用） | ignored |

## Cron Triggers

```
UTC 07:00           = 台灣 15:00         每日備援 runAutoUpdate
UTC 14:00~19:00     = 台灣 22:00~03:00   每 10 分鐘 runPollingCheck
UTC 07:30           = 台灣 15:30         runSnapshot（每日更新後重產 CDN 快照）
UTC 20:00           = 台灣 04:00         runSnapshot（polling 末班 19:50 之後重產）
rate(5 minutes)                           Lambda 容器保溫（避免 cold start）
```

AWS EventBridge 為主要排程，CF Worker cron 已停用。

每個排程都以 EventBridge 的 `Input` 顯式指明工作，由 `entry-lambda.js` 分流：
`{"source":"cron","job":"daily"|"polling"}` → `handleCronTrigger`、
`{"source":"snapshot"}` → `runSnapshot`、`{"source":"warmup"}` → 立即回 200。

**保溫的語意**：EventBridge 直接 invoke Lambda（`{"source":"warmup"}`），
`entry-lambda.js` 在初始化 Hono／DB **之前**就回 200 —— 不經 `/health`、不碰資料庫，
目的只是讓執行環境（容器）保持存活。要驗證 DB 連線請自己打 `/health`。

## Public API

以下端點開放給第三方使用，無需驗證。Base URL: `https://m-b.win`

### 端點一覽

| 端點 | 說明 |
|------|------|
| `GET /api/songlist` | 全部歌曲 |
| `GET /api/songlist/artists?q=xxx` | 藝人列表（可搜尋） |
| `GET /api/streamlist` | 全部直播 |
| `GET /api/setlist` | 全部歌單 |
| `GET /api/setlist?streamID={id}` | 單場歌單 |
| `GET /api/setlist?from=YYYY-MM&to=YYYY-MM` | 月度區段（`from=none`＝不留檔場） |
| `GET /api/setlist/manifest` | 每月 {month, count, maxUpdated} 清單（增量比對用） |
| `GET /api/aliases/grouped` | 別名對照表（歌手名/曲名的別名映射） |
| `GET /api/stats/last-updated` | 各表最後更新時間 |

### 回應格式

所有回應為 JSON，格式：

```json
{
  "success": true,
  "data": [ ... ]
}
```

時間格式為 ISO 8601 UTC（如 `"2026-03-22T15:00:00.000Z"`）。

### 回應範例

**`GET /api/songlist`** — 歌曲資料

```json
{
  "songID": 1001,
  "songName": "心做し",
  "songNameEn": "Kokoronashi",
  "artist": "GUMI",
  "artistEn": "GUMI",
  "genre": "ボカロ",
  "tieup": ""
}
```

**`GET /api/streamlist`** — 直播資料

```json
{
  "streamID": "dQw4w9WgXcQ",
  "title": "【歌枠】リクエスト歌枠！",
  "time": "2026-03-22T15:00:00.000Z",
  "categories": ["歌枠"]
}
```

**`GET /api/setlist?streamID=xxx`** — 歌單資料

```json
{
  "streamID": "dQw4w9WgXcQ",
  "segmentNo": 1,
  "trackNo": 1,
  "songID": 1001,
  "songName": "心做し",
  "artist": "GUMI",
  "startTime": 120,
  "endTime": 360
}
```

`startTime` / `endTime` 為秒數（可為 null）。

**`GET /api/aliases/grouped`** — 別名對照

```json
{
  "artistAliases": {
    "釘宮理恵": ["kugimiya rie", "くぎみや"]
  },
  "titleAliases": {
    "心做し": ["こころなし", "kokoronashi"]
  }
}
```

### ETag 快取

`/api/songlist`、`/api/streamlist`、`/api/setlist`（無 `streamID` 參數時）支援 ETag。

```bash
# 首次請求
curl -i https://m-b.win/api/songlist
# → 200 OK, ETag: "abc123"

# 後續請求帶 If-None-Match
curl -H "If-None-Match: \"abc123\"" https://m-b.win/api/songlist
# → 304 Not Modified（資料無變更，節省傳輸）
```

### 注意事項

- 請合理使用，避免高頻率請求。API 有全站節流（每秒 10 次、瞬間最多 40 次，所有人共用），超過回 429，請等一下再試
- 寫入端點（POST/PUT/DELETE）有 rate limiting 保護
- 資料來源為非官方整理，可能有錯誤或遺漏

## 授權

程式碼以 [The Unlicense](LICENSE) 釋出：不保留著作權，任何人都可以自由使用、修改、再發布，
不需要註明出處，也不需要徵求同意。

圖片與音訊不在此授權範圍內。

## 文件

- [`docs/HANDOVER.md`](docs/HANDOVER.md) — 接手指南：從零把這個站架到自己的環境、還原資料、上線後怎麼維護
- [`CLAUDE.md`](CLAUDE.md) — 後端、部署與資料庫的細節與踩過的坑；
  [`fansite-v2/CLAUDE.md`](fansite-v2/CLAUDE.md) — 前端
- `docs/architecture-diagram.html` — 互動式架構圖（排程流程、模組依賴、前端 SPA）
