<script>
  // 篩選 chip 列（單選或多選 OR 語意）。第一顆恆為「全部」。
  //
  // scrollOnMobile：選項多的頁面用（直播列表的 15 個分類在手機上會折成七八行、
  // 吃掉四成螢幕）。開了之後，手機（<768px）改成單行、左右滑動；桌面照樣折行。
  // 右緣淡出是「後面還有」的提示；末端多留一段空白，最後一顆才滑得出淡出區。
  import { t } from '../../i18n.svelte.js'

  /** @type {{ options: {value: string, label: string, count?: number}[], selected: string[], multiple?: boolean, onchange: (next: string[]) => void, max?: number, scrollOnMobile?: boolean }} */
  let {
    options = [],
    selected = [],
    multiple = true,
    onchange,
    max = 14,
    scrollOnMobile = false,
  } = $props()

  const shown = $derived(options.slice(0, max))

  function toggle(value) {
    if (!multiple) {
      onchange(selected[0] === value ? [] : [value])
      return
    }
    onchange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
  }

  // shrink-0：單行滑動時 chip 不能被壓扁（折行模式下不影響）
  const chipBase =
    'shrink-0 rounded-full border px-3 py-1.5 text-sm leading-none transition-colors whitespace-nowrap'
</script>

<div class="flex flex-wrap items-center gap-1.5" class:chips-scroll={scrollOnMobile}>
  <button
    type="button"
    class="{chipBase} {selected.length === 0
      ? 'border-transparent text-berry-fg'
      : 'border-berry-border bg-berry-bg-3 text-berry-fg-2 hover:bg-berry-bg-2'}"
    style={selected.length === 0
      ? 'background: var(--berry-subtle-bg); border-color: var(--berry-subtle-border); color: var(--berry-text-emphasis)'
      : ''}
    onclick={() => onchange([])}
  >
    {t('common.all')}
  </button>

  {#each shown as opt (opt.value)}
    {@const on = selected.includes(opt.value)}
    <button
      type="button"
      class="{chipBase} {on
        ? 'border-transparent'
        : 'border-berry-border bg-berry-bg-3 text-berry-fg-2 hover:bg-berry-bg-2'}"
      style={on
        ? 'background: var(--berry-subtle-bg); border-color: var(--berry-subtle-border); color: var(--berry-text-emphasis)'
        : ''}
      aria-pressed={on}
      onclick={() => toggle(opt.value)}
    >
      {opt.label}{#if opt.count != null}<span class="ml-1 opacity-60">{opt.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  /* 與 MOBILE_MQ（lib/table/utils.js）同一個斷點 */
  @media (max-width: 767px) {
    .chips-scroll {
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
      padding-right: 2rem;
      /* 遮罩只看透明度，與亮暗主題無關 */
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 2rem), transparent);
      mask-image: linear-gradient(to right, #000 calc(100% - 2rem), transparent);
    }
    .chips-scroll::-webkit-scrollbar {
      display: none;
    }
  }
</style>
