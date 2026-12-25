// 補傳縮圖：找出「資料庫裡有這支影片、縮圖 bucket 裡卻沒有圖」的，從 YouTube 抓來補上。
//
//   THUMBNAIL_BUCKET=<bucket 名稱> node scripts/backfill-thumbnails.mjs            # 只列出缺哪些，不寫入
//   THUMBNAIL_BUCKET=<bucket 名稱> node scripts/backfill-thumbnails.mjs --apply    # 真的補傳
//   選項：--since=2026-08-01   只看這一天（UTC）之後的影片
//         BERRY_API=https://…  影片清單的來源，預設正式站（只讀一次 /api/streamlist）
//
// 什麼時候用：平常不用——新影片入庫時後端會自己存（src/utils/thumbnail.js），每日排程還會重刷
// 近 14 天的。這支是給「那條路壞了一陣子」之後補洞用的，例如 2026-08-15～12-25 角色少了
// s3:ListBucket、新影片的縮圖全部沒存進去那次。更早的影片排程不會回頭補。
//
// 用的是你自己的 AWS CLI 身分（要能列出與寫入那個 bucket），不經後端。bucket 名稱在主站 stack 的
// 輸出 `ThumbnailBucketName`。
//
// 寫進去的物件和後端寫的一樣（單次 PUT、image/jpeg、同一個 Cache-Control），所以之後後端比對
// 指紋時會認得、不會重傳。補完不必清 CDN 快取：CloudFront 對「沒有這張圖」的錯誤只記 10 秒左右。
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BUCKET = process.env.THUMBNAIL_BUCKET
const API = (process.env.BERRY_API || 'https://m-b.win').replace(/\/+$/, '')
const APPLY = process.argv.includes('--apply')
const SINCE = process.argv.find((arg) => arg.startsWith('--since='))?.slice('--since='.length) || ''
const MIN_BYTES = 5000 // 與 thumbnail.js 相同：再小就是 YouTube 的佔位圖
const CACHE_CONTROL = 'public, max-age=604800' // 與 thumbnail.js 相同

if (!BUCKET) {
  console.error('請設定 THUMBNAIL_BUCKET（主站 stack 輸出的 ThumbnailBucketName）')
  process.exit(2)
}

const aws = (args) => execFileSync('aws', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 1. 資料庫裡有哪些影片
const res = await fetch(`${API}/api/streamlist`, { headers: { Accept: 'application/json' } })
if (!res.ok) throw new Error(`讀影片清單失敗：HTTP ${res.status}`)
const payload = await res.json()
const streams = (Array.isArray(payload) ? payload : payload.data)
  .filter((row) => /^[\w-]{11}$/.test(row.streamID)) // 不留檔場的佔位代號不是 YouTube 影片
  .filter((row) => !SINCE || String(row.time) >= SINCE)
  .sort((a, b) => (String(a.time) < String(b.time) ? -1 : 1))

// 2. bucket 裡已經有哪些圖（CLI 會自己翻頁）
const keys = JSON.parse(aws(['s3api', 'list-objects-v2', '--bucket', BUCKET, '--prefix', 'tb/', '--query', 'Contents[].Key', '--output', 'json']) || '[]') || []
const have = new Set(keys)
const missing = streams.filter((row) => !have.has(`tb/${row.streamID}.jpg`))

console.log(`影片 ${streams.length} 支${SINCE ? `（${SINCE} 之後）` : ''}，bucket 裡有 ${keys.length} 張圖，缺 ${missing.length} 張`)
if (missing.length === 0) process.exit(0)

const byMonth = {}
for (const row of missing) byMonth[String(row.time).slice(0, 7)] = (byMonth[String(row.time).slice(0, 7)] || 0) + 1
console.log('缺的依月份：', Object.entries(byMonth).map(([month, count]) => `${month}×${count}`).join('、'))

// 3. 逐支從 YouTube 抓；--apply 才寫入
const tmp = mkdtempSync(join(tmpdir(), 'thumb-backfill-'))
let uploaded = 0
let unavailable = 0
let failed = 0
try {
  for (const row of missing) {
    const id = row.streamID
    const day = String(row.time).slice(0, 10)
    try {
      const image = await fetch(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`, { signal: AbortSignal.timeout(8000) })
      const body = image.ok ? new Uint8Array(await image.arrayBuffer()) : null
      if (!body || body.byteLength < MIN_BYTES) {
        // 影片已刪除／轉私人，或 YouTube 只給佔位圖——後端平常也不存這種
        unavailable++
        console.log(`  – ${day} ${id}  YouTube 沒有可用的圖（${image.ok ? `${body.byteLength} bytes` : `HTTP ${image.status}`}）`)
      } else if (!APPLY) {
        uploaded++
        console.log(`  ○ ${day} ${id}  可補（${body.byteLength} bytes）`)
      } else {
        const file = join(tmp, `${id}.jpg`)
        writeFileSync(file, body)
        aws(['s3api', 'put-object', '--bucket', BUCKET, '--key', `tb/${id}.jpg`, '--body', file,
          '--content-type', 'image/jpeg', '--cache-control', CACHE_CONTROL])
        uploaded++
        console.log(`  ✓ ${day} ${id}  已補（${body.byteLength} bytes）`)
      }
    } catch (error) {
      failed++
      console.log(`  ✗ ${day} ${id}  失敗：${String(error.message).split('\n')[0]}`)
    }
    await sleep(100)
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log(APPLY
  ? `\n補了 ${uploaded} 張；YouTube 沒有可用的圖 ${unavailable} 張；失敗 ${failed} 張`
  : `\n可補 ${uploaded} 張；YouTube 沒有可用的圖 ${unavailable} 張；失敗 ${failed} 張。這次沒有寫入，加 --apply 才會補傳`)
if (failed) process.exitCode = 1
