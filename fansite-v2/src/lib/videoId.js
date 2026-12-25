// 是不是真的 YouTube 影片 ID（固定 11 碼）。
//
// 直播列表裡有少數「沒有影片」的場次：影片早已不存在、建檔時用自訂代號佔位
// （UNKNOW001 這種 9 碼的）。它們通過 YT_ID_RE（lib/table/utils.js）——那是輸入驗證，
// 刻意放寬到 9～11 碼好讓這類代號建得進來——但不能拿去組 YouTube 連結或縮圖網址，
// 組出來一定是壞的。凡是要連去 YouTube 或載縮圖的地方都先過這一關。
//
// 獨立成檔、不帶任何相依：資料層（api/store.svelte.js）與表格工具（lib/table/utils.js）
// 都要用，而後者會拉進吃 import.meta.env 的模組。
export function isVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id)
}
