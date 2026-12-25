// 列表頁的列密度：標準（原文／羅馬字上下兩行）或緊湊（併成一行）。
//
// 歌曲列表與歌單共用同一個偏好——在其中一頁切了，另一頁跟著變。
// localStorage key 'tableDensity'（值 'compact'；標準＝不存這個 key）。
// 只影響桌面表格：手機是卡片，本來就不是「一列兩行」的結構，不吃這個設定。

const STORAGE_KEY = 'tableDensity'

/** 緊湊時的列高（px）：一行 16px 字＋上下留白。標準列高由各頁自己傳給 DataTable */
export const COMPACT_ROW_H = 40

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'compact'
  } catch {
    return false // 私密視窗等讀不到：當作沒設定
  }
}

let compact = $state(readStored())

export const density = {
  get compact() {
    return compact
  },
}

export function setCompact(next) {
  compact = !!next
  try {
    if (compact) localStorage.setItem(STORAGE_KEY, 'compact')
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 切換仍生效，只是不記憶 */
  }
}

export function toggleDensity() {
  setCompact(!compact)
}
