// 縮圖存檔的測試（不連網、不碰 AWS）：node scripts/test-thumbnail.mjs
//
// AWS SDK 只存在於 Lambda 的執行環境，本機沒有裝——這裡把兩個 SDK 套件換成「記下收到什麼」的
// 假貨，YouTube 的下載換成假的 fetch。假 S3 對 HeadObject 的回應由每個案例自己指定。
//
// 最後一項檢查的是 template.yaml：2026-08～12 那次縮圖全部存不進去，問題不在程式而在權限
// （角色少了 bucket 的 s3:ListBucket），所以範本也要一起看住。
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const fake = (globalThis.__fakeAws = { sent: [], head: null, invalidateError: null })

const S3_SOURCE = `
const fake = globalThis.__fakeAws
export class HeadObjectCommand { constructor(input) { this.kind = 'Head'; this.input = input } }
export class PutObjectCommand { constructor(input) { this.kind = 'Put'; this.input = input } }
export class S3Client {
  async send(command) {
    fake.sent.push(command)
    return command.kind === 'Head' ? fake.head(command.input) : {}
  }
}`
const CLOUDFRONT_SOURCE = `
const fake = globalThis.__fakeAws
export class CreateInvalidationCommand { constructor(input) { this.kind = 'Invalidate'; this.input = input } }
export class CloudFrontClient {
  async send(command) {
    fake.sent.push(command)
    if (fake.invalidateError) throw new Error(fake.invalidateError)
    return {}
  }
}`
const asModule = (source) => 'data:text/javascript,' + encodeURIComponent(source)
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@aws-sdk/client-s3') return { url: asModule(S3_SOURCE), shortCircuit: true }
    if (specifier === '@aws-sdk/client-cloudfront') return { url: asModule(CLOUDFRONT_SOURCE), shortCircuit: true }
    return nextResolve(specifier, context)
  },
})

// 本機若剛好設了這兩個變數，getSecret 會退回去讀它們
delete process.env.THUMBNAIL_BUCKET
delete process.env.CLOUDFRONT_DISTRIBUTION_ID

const { saveThumbnail, flushThumbnailInvalidations } = await import('../src/utils/thumbnail.js')

// ── 假的 YouTube ──
const IMAGE = new Uint8Array(6000).fill(7)
const IMAGE_MD5 = createHash('md5').update(IMAGE).digest('hex')
let youtube = { status: 200, body: IMAGE }
let downloads = 0
globalThis.fetch = async () => {
  downloads++
  return new Response(youtube.status === 200 ? youtube.body : null, { status: youtube.status })
}

// ── 攔下 console，之後用訊息內容判斷程式說了什麼 ──
const realLog = console.log.bind(console)
let logs = []
for (const level of ['log', 'warn', 'error']) console[level] = (...args) => { logs.push(args.join(' ')) }
const logged = (text) => logs.some((line) => line.includes(text))

let failed = 0
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failed++
  realLog(ok ? 'PASS' : 'FAIL', name, ok ? '' : `→ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}

/** SDK 丟出來的錯誤長這樣：名稱＋$metadata 裡的狀態碼。HEAD 沒有回應內容，名稱常常只有 "Unknown" */
const sdkError = (name, status) =>
  Object.assign(new Error(name), { name, $metadata: status ? { httpStatusCode: status } : {} })
const missing = () => { throw sdkError('NotFound', 404) }
const existing = (md5) => () => ({ ETag: `"${md5}"` })

const ENV = { THUMBNAIL_BUCKET: 'test-bucket', CLOUDFRONT_DISTRIBUTION_ID: 'TESTDIST' }
const ID = 'abcDEF12345'

/** 跑一次，回 [回傳值, 依序送給 AWS 的指令] */
async function run({ head = missing, env = ENV, options, id = ID } = {}) {
  fake.sent.length = 0
  fake.head = head
  logs = []
  const result = await saveThumbnail(id, env, options)
  return [result, fake.sent.map((command) => command.kind).join(' > ')]
}
const sentInput = (kind) => fake.sent.find((command) => command.kind === kind)?.input

// ── 第一次上傳：bucket 裡還沒有這張圖 ──
check('物件不存在（404）→ 上傳並清快取', await run(), [true, 'Head > Put > Invalidate'])
{
  const put = sentInput('Put')
  check('  上傳到 tb/<id>.jpg，帶對的類型與快取設定',
    [put.Bucket, put.Key, put.ContentType, put.CacheControl, put.Body.byteLength],
    ['test-bucket', `tb/${ID}.jpg`, 'image/jpeg', 'public, max-age=604800', 6000])
  const inv = sentInput('Invalidate')
  check('  清的是這一張的快取', [inv.DistributionId, inv.InvalidationBatch.Paths.Items], ['TESTDIST', [`/tb/${ID}.jpg`]])
}
check('404 但錯誤名稱只有 Unknown → 仍算不存在',
  await run({ head: () => { throw sdkError('Unknown', 404) } }), [true, 'Head > Put > Invalidate'])
check('NoSuchKey（沒有狀態碼）→ 算不存在',
  await run({ head: () => { throw sdkError('NoSuchKey') } }), [true, 'Head > Put > Invalidate'])

// ── 已經有圖：比對內容 ──
check('圖沒變（指紋相同）→ 不重傳', await run({ head: existing(IMAGE_MD5) }), [false, 'Head'])
check('圖換了（指紋不同）→ 重傳並清快取', await run({ head: existing('0'.repeat(32)) }), [true, 'Head > Put > Invalidate'])

// ── 查不出有沒有圖：跳過，不可當成第一次上傳 ──
check('403（角色沒有 ListBucket 時「不存在」長這樣）→ 跳過',
  await run({ head: () => { throw sdkError('Unknown', 403) } }), [false, 'Head'])
check('  警告裡有狀態碼與 ListBucket 的提示', [logged('HTTP 403'), logged('s3:ListBucket')], [true, true])
check('503 → 跳過', await run({ head: () => { throw sdkError('SlowDown', 503) } }), [false, 'Head'])
check('  警告裡有狀態碼、沒有 ListBucket 的提示', [logged('HTTP 503'), logged('s3:ListBucket')], [true, false])
check('連線層的錯誤（沒有狀態碼）→ 跳過',
  await run({ head: () => { throw sdkError('TimeoutError') } }), [false, 'Head'])

// ── 根本不該碰 S3 的情況 ──
youtube = { status: 200, body: new Uint8Array(1800) }
check('YouTube 給的是佔位圖（不到 5000 bytes）→ 不碰 S3', await run(), [false, ''])
youtube = { status: 404, body: null }
check('YouTube 回 404 → 不碰 S3', await run(), [false, ''])
youtube = { status: 200, body: IMAGE }
downloads = 0
check('沒設 THUMBNAIL_BUCKET → 什麼都不做', [...(await run({ env: {} })), downloads], [false, '', 0])

// ── 清快取 ──
check('沒設 CLOUDFRONT_DISTRIBUTION_ID → 照樣上傳，只是不清快取',
  await run({ env: { THUMBNAIL_BUCKET: 'test-bucket' } }), [true, 'Head > Put'])
fake.invalidateError = 'boom'
check('清快取失敗不影響上傳結果', await run(), [true, 'Head > Put > Invalidate'])
fake.invalidateError = null

// ── 批次模式：整批跑完才清一次 ──
check('一開始沒有待清的', await flushThumbnailInvalidations(ENV), 0)
check('批次模式上傳後不立刻清快取', await run({ options: { defer: true } }), [true, 'Head > Put'])
check('  第二支也一樣', await run({ options: { defer: true }, id: 'zzzZZZ99999' }), [true, 'Head > Put'])
fake.sent.length = 0
check('收尾時兩支合成一次', await flushThumbnailInvalidations(ENV), 2)
check('  清的是整個 /tb/', fake.sent.map((command) => command.input.InvalidationBatch.Paths.Items), [['/tb/*']])
check('清過就沒有了', await flushThumbnailInvalidations(ENV), 0)

// ── 範本：角色對縮圖 bucket 要有 ListBucket ──
{
  const template = readFileSync(new URL('../template.yaml', import.meta.url), 'utf8')
  const granted = /^ +- Effect: Allow\s*\n +Action: s3:ListBucket\s*\n +Resource: !GetAtt ThumbnailBucket\.Arn\s*$/m.test(template)
  check('template.yaml：後端角色有縮圖 bucket 的 s3:ListBucket（沒有的話新影片的縮圖全部存不進去）', granted, true)
}

realLog(failed ? `\n${failed} 項失敗` : '\n全部通過')
process.exit(failed ? 1 : 0)
