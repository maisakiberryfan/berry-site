// 驗證 matcher 修復的本地測試（連 production API 讀 songlist/aliases，唯讀）
// 涵蓋：多歌手括號切分、おじゃま虫Ⅱ(exact)、おじゃま虫2(序號感知)、無時間戳尾行過濾
process.env.BERRY_SITE_API_URL = 'https://m-b.win'
const { handler } = await import('./src/handler.js')

const comment = [
  '00:20:44 ~ 00:24:43 02| なぜ？謎？！ANSWER(Naze? Nazo?! ANSWER) | 熊田茜音(Kumada Akane) & 増井優花(Masui Yuka)',
  '01:13:56 ~ 01:18:22 13| おじゃま虫Ⅱ | DECO*27',
  '01:20:00 ~ 01:24:00 14| おじゃま虫 | DECO*27',
  '01:25:00 ~ 01:28:00 15| おじゃま虫2 | DECO*27',
  '01:29:00 ~ 01:32:00 16| おじゃま虫II | DECO*27',
  '01:33:00 ~ 01:36:00 17| ハロ/ハワユ(Hello/ how are you) | ほえほえP',  // 「/ 」在括號內不可切
  '01:37:00 ~ 01:40:00 ハロ/ハワユ(Hello/ how are you)',  // 無 | 行：主分隔裸 / 曾把曲名切爆
  '今日も最高だったよ～！',   // 無時間戳感想行 → 應被過濾，不出現在結果
].join('\n')

const expect = [
  { id: '1029', ajp: '熊田茜音 & 増井優花', aen: 'Kumada Akane & Masui Yuka' },
  { id: '142' },   // Ⅱ 全形 → exact
  { id: '141' },   // 無印不受影響
  { id: '142' },   // 半形 2 → 序號感知（與Ⅱ同序號、與無印不同序號）
  { id: '142' },   // 半形 II → 序號感知
  { id: '618' },   // 括號內斜線+空格不切（曾被切成「ハロ/ハワユ(Hello」判成新曲）
  { id: '618' },   // 無 | 行：主分隔 ' / ' 需兩側空格，含斜線曲名整行交給括號感知切分
]

const res = await handler({ httpMethod: 'POST', body: JSON.stringify({ setlistComment: comment }) })
const body = JSON.parse(res.body)
if (!body.success) { console.error('FAIL:', body.error); process.exit(1) }

let pass = true
body.matches.forEach((m, i) => {
  const e = expect[i]
  const okId = e && String(m.finalSongID) === e.id
  if (!okId) pass = false
  console.log(`${okId ? 'OK ' : 'NG '} [${i}] songID=${m.finalSongID} (期望 ${e?.id ?? '不應出現'})`,
    '|', m.parsed.titleJP, '/', m.parsed.artistJP,
    '| match:', m.match.dbTitle ?? '*', m.match.score?.toFixed(3))
  if (e?.ajp && m.parsed.artistJP !== e.ajp) { pass = false; console.log(`    ^^ artistJP 期望「${e.ajp}」`) }
  if (e?.aen && m.parsed.artistEN !== e.aen) { pass = false; console.log(`    ^^ artistEN 期望「${e.aen}」`) }
})
if (body.matches.length !== expect.length) {
  pass = false
  console.log(`NG 行數 ${body.matches.length}，期望 ${expect.length}（感想行應被過濾）`)
}
// --- 方括號讀音註記「曲名[Romaji]」（2026-12 合作歌枠 da8ufE9Qzo4 的留言寫法）---
// 前 4 行＝視同圓括號的讀音註記；後 4 行＝方括號的其他用法，解析結果必須維持原樣。
// 後 4 行不比 songID（曲目在不在庫會隨時間變），只比解析出來的欄位有沒有被改寫
const bracketComment = [
  '00:11:20 01. キラキラ[Kirakira] / aiko',
  '00:56:01 06. 深愛 [Shin Ai] / 水樹奈々[Mizuki Nana]',                          // 隔一個空格＋歌手段也帶讀音
  '01:40:56 10. 地球最後の告白を［Chikyuu Saigo no Kokuhaku o］ / kemu',           // 全形方括號
  '01:45:00 ~ 01:49:00 11| あんなに一緒だったのに[Annani issyo datta noni] | See-Saw',  // 豎線格式混用
  '01:50:00 COSMOS［混三］ / 富澤裕',       // 括號內是漢字＝曲名的一部分
  '01:55:00 ワタリドリ / [Alexandros]',     // 段首方括號＝歌手名本身
  '02:00:00 おじゃま虫[2] / DECO*27',       // 純數字不是讀音（轉了會讓序號跑去英文欄、命中無印版）
  '02:05:00 [New] キラキラ / aiko',         // 段首標籤
].join('\n')

const bracketExpect = [
  { id: '219', tjp: 'キラキラ', ten: 'Kirakira' },
  { id: '376', tjp: '深愛', ten: 'Shin Ai', ajp: '水樹奈々', aen: 'Mizuki Nana' },
  { id: '485', tjp: '地球最後の告白を' },
  { id: '34', tjp: 'あんなに一緒だったのに' },
  { id: '1015', tjp: 'COSMOS［混三］' },
  { tjp: 'ワタリドリ', ajp: '[Alexandros]' },
  { tjp: 'おじゃま虫[2]' },
  { tjp: '[New] キラキラ' },
]

const bRes = await handler({ httpMethod: 'POST', body: JSON.stringify({ setlistComment: bracketComment }) })
const bBody = JSON.parse(bRes.body)
if (!bBody.success) { console.error('FAIL（方括號案例）:', bBody.error); process.exit(1) }

console.log('\n--- 方括號讀音註記 ---')
const FIELDS = [['tjp', 'titleJP'], ['ten', 'titleEN'], ['ajp', 'artistJP'], ['aen', 'artistEN']]
bBody.matches.forEach((m, i) => {
  const e = bracketExpect[i]
  const wrong = []
  if (!e) wrong.push('多出來的行')
  if (e?.id && String(m.finalSongID) !== e.id) wrong.push(`songID 期望 ${e.id}`)
  for (const [k, field] of FIELDS) {
    if (e?.[k] !== undefined && m.parsed[field] !== e[k]) wrong.push(`${field} 期望「${e[k]}」`)
  }
  if (wrong.length) pass = false
  console.log(`${wrong.length ? 'NG ' : 'OK '} [${i}] songID=${m.finalSongID}`,
    '|', m.parsed.titleJP, '/', m.parsed.artistJP, wrong.length ? `  ^^ ${wrong.join('、')}` : '')
})
if (bBody.matches.length !== bracketExpect.length) {
  pass = false
  console.log(`NG 行數 ${bBody.matches.length}，期望 ${bracketExpect.length}`)
}

console.log(pass ? '\n=== PASS ===' : '\n=== FAIL ===')
// 非零 exit code：CI（deploy.yml 的 deploy-matcher job）據此擋下部署
process.exit(pass ? 0 : 1)
