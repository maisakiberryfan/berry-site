<script>
  // 列密度切換鈕（標準 ⇄ 緊湊）。狀態與記憶在 density.svelte.js，這裡只是開關。
  // 外觀對齊工具列上的其他鈕；開啟時用與篩選 chip 選中態相同的配色。
  // 只在桌面渲染由各頁負責（手機是卡片，沒有這個設定）。
  import { t } from '../../i18n.svelte.js'
  import { density, toggleDensity } from './density.svelte.js'
</script>

<button
  type="button"
  class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm leading-none transition-colors {density.compact
    ? ''
    : 'border-berry-border bg-berry-bg-3 text-berry-fg hover:bg-berry-bg-2'}"
  style={density.compact
    ? 'background: var(--berry-subtle-bg); border-color: var(--berry-subtle-border); color: var(--berry-text-emphasis)'
    : ''}
  aria-pressed={density.compact}
  title={t('common.compactHint')}
  onclick={toggleDensity}
>
  <!-- 四條等距橫線＝列排得比較密 -->
  <svg
    class="size-3.5"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <path d="M4 5h16M4 9.7h16M4 14.3h16M4 19h16" />
  </svg>
  {t('common.compact')}
</button>
