// API client 重試規則的測試（不連網）：node scripts/test-client-retry.mjs
//
// fetch 換成照劇本回狀態碼的假貨；退避等待縮成 0 並記下「原本要等多久」，
// 所以整支在一秒內跑完，又驗得到等待時間的範圍。
import assert from 'node:assert/strict'

// 退避等待都在 2 秒內；請求逾時的計時器是 30 秒，原樣保留（請求一結束就被 clear）
const realSetTimeout = globalThis.setTimeout
let waits = []
globalThis.setTimeout = (fn, ms, ...rest) => {
  if (ms >= 5000) return realSetTimeout(fn, ms, ...rest)
  waits.push(ms)
  return realSetTimeout(fn, 0, ...rest)
}

let calls = 0
/** 照 statuses 依序回應；用完就一直回最後一個 */
function script(statuses) {
  calls = 0
  waits = []
  globalThis.fetch = async () => {
    const status = statuses[Math.min(calls, statuses.length - 1)]
    calls++
    if (status === 304) return new Response(null, { status, headers: { ETag: '"v2"' } })
    const body =
      status === 200 ? { data: [1, 2, 3] }
      : status === 429 ? { message: 'Too Many Requests' } // API Gateway 節流的回應長這樣
      : { error: 'boom' }
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }
}

const { request, apiGet, ApiError } = await import('../src/api/client.js')

let failed = 0
function check(name, got, want) {
  let ok = true
  try {
    assert.deepEqual(got, want)
  } catch {
    ok = false
    failed++
  }
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `→ got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}
/** 跑一次請求，回 [結果或錯誤碼, fetch 次數] */
async function run(path, options) {
  try {
    const res = await request(path, options)
    return [res.notModified ? 'notModified' : res.data, calls]
  } catch (err) {
    return [err instanceof ApiError ? `${err.code}/${err.status}` : `非 ApiError：${err}`, calls]
  }
}
/** 第 n 次重試的等待應落在 400·n × [0.5, 1.5) */
const inRange = (list) => list.every((ms, i) => ms >= 200 * (i + 1) && ms < 600 * (i + 1))

// ── 讀取被節流（429）：重試 ──
script([429, 429, 200])
check('GET 遇 429 兩次後成功', await run('/api/songlist'), [[1, 2, 3], 3])
check('  等了兩次，時間在範圍內', [waits.length, inRange(waits)], [2, true])

script([429])
check('GET 一直 429：試滿 4 次才放棄，錯誤碼是 RATE_LIMITED', await run('/api/songlist'), ['RATE_LIMITED/429', 4])
check('  等了三次，時間在範圍內', [waits.length, inRange(waits)], [3, true])

script([429, 200])
const viaApiGet = await apiGet('/api/setlist/manifest').then((r) => r.data, (err) => `失敗：${err.code}`)
check('apiGet 也一樣', [viaApiGet, calls], [[1, 2, 3], 2])

// ── 寫入的 429：不重試 ──
script([429, 200])
check('POST 遇 429 立刻失敗', await run('/api/songlist', { method: 'POST', body: {} }), ['RATE_LIMITED/429', 1])
script([429, 200])
check(
  'POST 顯式要求重試也不重試 429',
  await run('/api/setlist', { method: 'POST', body: [], retries: 2 }),
  ['RATE_LIMITED/429', 1],
)
script([429, 200])
check('DELETE 遇 429 立刻失敗', await run('/api/songlist/1', { method: 'DELETE' }), ['RATE_LIMITED/429', 1])

// ── 原有行為不變 ──
script([503, 200])
check('GET 遇 503 重試後成功', await run('/api/songlist'), [[1, 2, 3], 2])
check('  等待時間在範圍內', [waits.length, inRange(waits)], [1, true])
script([500])
check('GET 一直 500：試滿 4 次', await run('/api/songlist'), ['SERVER_ERROR/500', 4])
script([404, 200])
check('GET 遇 404 不重試', await run('/api/songlist/999'), ['NOT_FOUND/404', 1])
script([400, 200])
check('GET 遇 400 不重試', await run('/api/setlist?from=x'), ['VALIDATION_ERROR/400', 1])
script([503, 200])
check('POST 遇 503 預設不重試', await run('/api/songlist', { method: 'POST', body: {} }), ['SERVER_ERROR/503', 1])
script([503, 200])
check(
  'POST 顯式要求重試時 503 會重試',
  await run('/api/setlist', { method: 'POST', body: [], retries: 2 }),
  [[1, 2, 3], 2],
)
script([304])
check('GET 304 照舊回 notModified', await run('/api/songlist', { etag: '"v1"' }), ['notModified', 1])
script([429])
check('retries: 0 的 GET 不重試', await run('/api/songlist', { retries: 0 }), ['RATE_LIMITED/429', 1])

// ── 隨機間隔：同一輪重試的等待不該每次都一樣 ──
const firstWaits = []
for (let i = 0; i < 20; i++) {
  script([429, 200])
  await request('/api/songlist').catch(() => {})
  firstWaits.push(waits[0] ?? -1)
}
check('20 次的第一輪等待都在 200～600ms', firstWaits.every((ms) => ms >= 200 && ms < 600), true)
check('而且彼此不同', new Set(firstWaits.map((ms) => Math.round(ms))).size > 10, true)

console.log(failed ? `\n${failed} 項失敗` : '\n全部通過')
process.exit(failed ? 1 : 0)
