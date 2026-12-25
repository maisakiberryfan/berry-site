<script>
  // 「原文＋羅馬字／英文名」的儲存格內容（曲名欄、歌手欄共用）。
  //
  //   標準：上下兩行，原文在上、羅馬字小一級在下。DataTable 的儲存格是直向 flex，
  //         所以這裡直接吐兩個兄弟 span。
  //   緊湊：併成一行。**羅馬字不能拿掉**——看不懂日文的訪客靠它認歌，而且這群人不少
  //         （用戶 2026-12-25），所以是並排而不是隱藏。欄位窄的時候兩段放不下，
  //         就讓「這位訪客在讀的那一種」排前面、優先給足寬度（最多七成五），
  //         另一種拿剩下的空間、放不下就截斷（滑鼠停留看全文）：
  //           · 英文介面：羅馬字在前，原文在後
  //           · 中文／日文介面：原文在前，羅馬字在後
  //         兩者字面相同（英文歌名）或沒有羅馬字時只顯示一段。
  //
  // main 為 null/undefined 時顯示 fallback（空字串照樣顯示空，與改寫前的行為一致）。
  import { getLang } from '../../i18n.svelte.js'

  let { main = null, sub = '', compact = false, mainClass = '', fallback = '' } = $props()

  const text = $derived(main ?? fallback)

  /** 緊湊模式的兩段：[排前面、優先給足寬度的, 排後面、拿剩餘空間的] */
  const pair = $derived.by(() => {
    if (!sub || sub === main) return [text, '']
    return getLang() === 'en' ? [sub, text] : [text, sub]
  })
</script>

{#if compact}
  <span class="flex min-w-0 items-baseline gap-2">
    <span
      class="truncate {mainClass} {pair[1] ? 'max-w-[75%] shrink-0' : ''}"
      title={pair[0] || undefined}
    >
      {pair[0]}
    </span>
    {#if pair[1]}
      <span class="min-w-0 flex-1 truncate text-sm text-berry-fg-3" title={pair[1]}>{pair[1]}</span>
    {/if}
  </span>
{:else}
  <span class="truncate {mainClass}" title={main || undefined}>{text}</span>
  {#if sub}
    <span class="truncate text-sm text-berry-fg-3" title={sub}>{sub}</span>
  {/if}
{/if}
