// wiki 對照抓頁面的測試（不連網）：node scripts/test-wiki-fetch.mjs
//
// 假的 fetch 照 2026-12-25 實際量到的樣子回應：
//   - 頁面是「冷」的時候，要 17 秒多才開始回應；熱的時候幾乎立刻
//   - 請求被中斷之後，對方仍會把頁面做完並存起來（之後幾分鐘內是熱的）
//   - 冷的期間每個請求各做各的：後到的請求不會搭上前一個的結果
// 2026-11-26～12-25 那 30 天全數失敗，就是等待上限（15 秒）比冷頁短，重試又落在第三點上。
//
// 為了不真的等幾十秒，時間一律縮成 1/50：程式要求的等待上限與假 wiki 的延遲用同一個比例。
// 最後兩項檢查的是數字本身——上限要比量到的冷頁長、兩次合計要在 Lambda 的 Timeout 之內。
import { readFileSync } from 'node:fs'

const SCALE = 50
const scaled = (ms) => ms / SCALE

/** 量到最慢的一次冷頁（2026-11-14）。之後若量到更慢的，改這裡 */
const SLOWEST_COLD_MS = 17_400
const WARM_MS = 200
const CACHE_MS = 3 * 60_000

// AbortSignal.timeout 的計時器不會讓 Node 留著不結束；真的 fetch 有連線撐著，假的沒有。
// 少了這個，「對方完全不回應」的案例會在等逾時的途中直接結束
const keepAlive = setInterval(() => {}, 1000)

// ── 把程式要求的等待上限記下來，並照比例縮短 ──
const realTimeout = AbortSignal.timeout.bind(AbortSignal)
const askedTimeouts = []
AbortSignal.timeout = (ms) => {
  askedTimeouts.push(ms)
  return realTimeout(scaled(ms))
}

// ── 假的 wiki ──
// 內容是 EUC-JP：0xB2 0xCE ＝「歌」。其餘都是 ASCII
const bytes = (text) => [...text].map((ch) => ch.charCodeAt(0))
const PAGE = new Uint8Array([
  ...bytes('<table><tr><th>date</th><th>title</th></tr>'),
  ...bytes('<tr><td>2026/12/01</td><td><a href="#">Song A</a></td><td>edit</td></tr>'),
  ...bytes('<tr><td>2026/12/01</td><td>Rock &amp; Roll@</td></tr>'),
  ...bytes('<tr><td>2026/12/08</td><td>'), 0xb2, 0xce, ...bytes('</td></tr>'),
  ...bytes('<tr><td>not a date</td><td>skip me</td></tr></table>'),
])

const wiki = { requests: 0, warmUntil: 0, plan: [] }
/** 每個案例開始前呼叫：頁面回到冷的狀態；plan 是「前幾個請求要出什麼狀況」，用完之後照常回應 */
function resetWiki(plan = []) {
  wiki.requests = 0
  wiki.warmUntil = 0
  wiki.plan = [...plan]
  askedTimeouts.length = 0
  logs = []
}

globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
  wiki.requests++
  const signal = init.signal
  const fault = wiki.plan.shift()

  if (signal) {
    if (signal.aborted) return reject(signal.reason)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  }
  if (fault === 'hang') return                                   // 完全不回應
  if (fault === 'reset') return reject(new TypeError('fetch failed'))
  if (typeof fault === 'number') return resolve(new Response('oops', { status: fault }))

  const now = performance.now()
  if (now < wiki.warmUntil) {
    setTimeout(() => resolve(new Response(PAGE)), scaled(WARM_MS))
    return
  }
  // 冷：這個請求自己把頁面做一遍。做完就存起來——即使請求的那一方早就放棄了
  setTimeout(() => {
    wiki.warmUntil = performance.now() + scaled(CACHE_MS)
    resolve(new Response(PAGE))
  }, scaled(SLOWEST_COLD_MS))
})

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

const { fetchWikiSongsByDate } = await import('../src/utils/wiki-verifier.js')

/** 跑一次抓取，回傳結果（或錯誤訊息）與花掉的時間（換算回真實的毫秒） */
async function run() {
  const started = performance.now()
  const outcome = await fetchWikiSongsByDate().then(
    (map) => ({ songs: Object.fromEntries(map) }),
    (error) => ({ error: `${error.name}: ${error.message}` }),
  )
  return { ...outcome, tookMs: (performance.now() - started) * SCALE }
}

const EXPECTED = { '2026/12/01': ['Song A', 'Rock & Roll'], '2026/12/08': ['歌'] }

// ── 冷頁：每日排程遇到的常態 ──
resetWiki()
let result = await run()
check('冷頁：抓得到，曲目解析正確', result.songs, EXPECTED)
check('冷頁：一次就成功，沒有動用重試', [wiki.requests, logged('重試一次')], [1, false])

// ── 熱頁 ──
result = await run()   // 接著上一個案例，頁面還是熱的
check('熱頁：抓得到', result.songs, EXPECTED)
check('熱頁：一次就成功', wiki.requests, 2)

// ── 暫時性的錯誤靠重試 ──
resetWiki(['reset'])
result = await run()
check('第一次連線失敗 → 重試後抓得到', [result.songs, wiki.requests, logged('重試一次')], [EXPECTED, 2, true])

resetWiki([503])
result = await run()
check('第一次回 503 → 重試後抓得到', [result.songs, wiki.requests], [EXPECTED, 2])

resetWiki([503, 502])
result = await run()
check('兩次都回錯誤 → 放棄，錯誤訊息帶狀態碼', [result.error, wiki.requests], ['Error: Wiki fetch failed: 502', 2])

// ── 對方完全不回應：只等兩個上限，不會一直掛著 ──
resetWiki(['hang', 'hang'])
result = await run()
const limit = askedTimeouts[0]
check('完全不回應 → 兩次都逾時後放棄', [result.error?.startsWith('TimeoutError'), wiki.requests], [true, 2])
check('完全不回應 → 等待時間約為兩個上限', result.tookMs >= 2 * limit * 0.9 && result.tookMs <= 2 * limit * 1.3, true)

// ── 每次請求都掛了同一個上限 ──
check('每次請求都帶等待上限，而且是同一個值', [askedTimeouts.length, new Set(askedTimeouts).size], [2, 1])

// ── 數字本身 ──
// 上限至少是「量到最慢的冷頁」的兩倍：頁面只增不減，回應會越來越慢
check(
  `等待上限（${limit / 1000} 秒）至少是冷頁（${SLOWEST_COLD_MS / 1000} 秒）的兩倍`,
  limit >= 2 * SLOWEST_COLD_MS,
  true,
)
// 兩次都等到底的最壞情況，還要留 60 秒給每日工作的其他步驟
const template = readFileSync(new URL('../template.yaml', import.meta.url), 'utf8')
const lambdaTimeoutSec = Number(template.match(/^Globals:[\s\S]*?^\s+Timeout:\s*(\d+)/m)?.[1])
check(
  `兩次都等到底（${(2 * limit) / 1000} 秒）＋60 秒，仍在 Lambda 的 Timeout（${lambdaTimeoutSec} 秒）之內`,
  Number.isFinite(lambdaTimeoutSec) && 2 * limit + 60_000 <= lambdaTimeoutSec * 1000,
  true,
)

clearInterval(keepAlive)
realLog(failed ? `\n${failed} 項失敗` : '\n全部通過')
process.exit(failed ? 1 : 0)
