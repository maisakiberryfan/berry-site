<script>
  // 站外演出（Events）頁
  //
  // 收的是「沒有 YouTube 影片可以連過去」的演出（實體活動、別人主辦的 Live、付費配信）。
  // 有 YouTube 影片的場次不在這裡——那種進直播列表＋一般歌單。分界線與資料來源的優先序
  // 寫在 eventsData.js 檔頭。
  //
  // 資料是前端的唯讀模組、不進資料庫，所以這裡的曲目**不計入**歌單／分析／音樂作品頁的
  // 演唱次數（用戶裁示 2026-12-25）。要把某一場算進次數，就得讓它成為直播列表的一筆。
  //
  // 曲名與歌手的單一事實來源是 songlist（同 Discography）：有 songID 一律顯示曲庫的寫法，
  // 資料模組的 name 只在沒有 songID、或 songlist 還沒載入時作 fallback。
  // 只載 songlist（幾百 KB）；setlist／streamlist 這頁用不到。
  //
  // 活動名、場地、人名一律原文，不翻譯。
  // 手機：本頁全是瀏覽功能（無編輯入口），天然符合「手機唯讀」鐵則。
  import Page from '../lib/Page.svelte'
  import { t, getLang } from '../i18n.svelte.js'
  import { songlist, songIndex } from '../api/store.svelte.js'
  import { events, eventTrackCount } from './eventsData.js'
  import { formatReleaseDate } from './discographyData.js'

  const msgs = {
    zh: {
      summary: (n, s) => `${n} 場 · ${s} 首`,
      intro: '這裡收的是沒有 YouTube 影片可以連過去的演出：實體活動、別人主辦的 Live、付費配信。曲目不計入歌單與分析頁的演唱次數。',
      seeAlsoPre: '有 YouTube 影片的場次（包含在別人頻道的合作）收在',
      seeAlsoMid: '與',
      seeAlsoPost: '，會算進演唱次數。',
      venue: '場地',
      organizer: '主辦',
      cast: '共演',
      guests: '特別來賓',
      online: '線上',
      onlineYes: '當時有配信或期間限定存檔',
      onlineNo: '無（僅現場）',
      tracks: (n) => `曲目（${n} 首）`,
      sourceLabel: '曲目來源：',
      noteSource: '出處',
      source: {
        self: '本人貼文',
        organizer: '主辦公布的歌單',
        fan: '粉絲整理的時間表',
        wiki: '粉絲 wiki（本人未公布歌單）',
      },
      link: { announce: '活動公告', report: '演出後貼文' },
      collab: (names, all) =>
        names.length ? `與 ${names.join('、')}${all ? '、全體出演者' : ''} 合唱` : '全體出演者合唱',
      notInLibrary: '曲庫未收錄',
      openInSetlist: '在歌單中查看這首歌的歌枠紀錄',
      sep: '、',
    },
    en: {
      summary: (n, s) => `${n} shows · ${s} songs`,
      intro: 'Performances that have no YouTube video to link to: in-person events, shows hosted by others, and paid streams. These songs are not counted in the sing counts on the Set List and Analytics pages.',
      seeAlsoPre: 'Shows that do have a YouTube video (including collabs on other channels) are in the ',
      seeAlsoMid: ' and the ',
      seeAlsoPost: ', and count toward sing counts.',
      venue: 'Venue',
      organizer: 'Organizer',
      cast: 'With',
      guests: 'Guest',
      online: 'Online',
      onlineYes: 'Streamed or archived for a limited time',
      onlineNo: 'None (on-site only)',
      tracks: (n) => `Set list (${n} songs)`,
      sourceLabel: 'Set list source: ',
      noteSource: 'Source',
      source: {
        self: 'her own post',
        organizer: 'set list posted by the organizer',
        fan: 'fan-made timetable',
        wiki: 'fan wiki (she did not post a set list)',
      },
      link: { announce: 'Announcement', report: 'Post-show post' },
      collab: (names, all) =>
        names.length ? `with ${names.join(', ')}${all ? ' & the full cast' : ''}` : 'full cast',
      notInLibrary: 'not in the song list',
      openInSetlist: 'See when this song was sung on stream',
      sep: ', ',
    },
    ja: {
      summary: (n, s) => `${n} 公演 · ${s} 曲`,
      intro: 'YouTube に動画が残っていない出演をまとめています（リアルイベント、他の方が主催するライブ、有料配信など）。ここの曲は、セットリスト・分析ページの歌唱回数には含まれません。',
      seeAlsoPre: 'YouTube に動画がある公演（他チャンネルでのコラボを含む）は',
      seeAlsoMid: 'と',
      seeAlsoPost: 'に掲載しており、歌唱回数に含まれます。',
      venue: '会場',
      organizer: '主催',
      cast: '共演',
      guests: 'ゲスト',
      online: '配信',
      onlineYes: '当時、配信または期間限定アーカイブあり',
      onlineNo: 'なし（現地のみ）',
      tracks: (n) => `セットリスト（${n}曲）`,
      sourceLabel: '出典：',
      noteSource: '出典',
      source: {
        self: '本人のポスト',
        organizer: '主催者が公開したセットリスト',
        fan: 'ファンによるタイムテーブル',
        wiki: 'ファン wiki（本人からのセットリスト発表なし）',
      },
      link: { announce: '告知ポスト', report: '出演後のポスト' },
      collab: (names, all) =>
        names.length ? `${names.join('・')}${all ? '・出演者全員' : ''}と` : '出演者全員で',
      notInLibrary: '楽曲リスト未登録',
      openInSetlist: 'この曲の歌枠での記録を見る',
      sep: '・',
    },
  }
  const m = $derived(msgs[getLang()] ?? msgs.zh)

  songlist.load()

  /** 曲庫裡的那一筆（沒有 songID 或 songlist 還沒載入時為 null） */
  function songOf(track) {
    return track.songID == null ? null : (songIndex.map.get(track.songID) ?? null)
  }

  /**
   * 一首歌要顯示的三段字：曲名（原文）／羅馬字／歌手。
   * 版面是「曲名與羅馬字同一行、歌手放下一行」（用戶指定 2026-12-25）。
   * 羅馬字與曲名相同（英文曲名）就不重複顯示。看不懂日文的訪客靠羅馬字認歌，所以三語介面都顯示；
   * 歌手在英文介面優先用羅馬字，其餘用原文。曲庫沒有的歌（songID 為 null）用資料檔自己填的原唱。
   */
  function display(track, lang) {
    const song = songOf(track)
    const name = song?.songName || track.name
    const romaji = song?.songNameEn && song.songNameEn.toLowerCase() !== name.toLowerCase() ? song.songNameEn : ''
    const artist = song ? (lang === 'en' ? song.artistEn || song.artist : song.artist) || '' : (track.artist ?? '')
    return { name, romaji, artist }
  }

  /** 合唱註記；沒有合唱資訊回空字串 */
  function collabText(track) {
    const names = track.with ?? []
    return names.length || track.all ? m.collab(names, Boolean(track.all)) : ''
  }

  /** `/events#<id>` 直達：卡片是掛載時才渲染出來的，瀏覽器自己的錨點捲動等不到它 */
  $effect(() => {
    let id = ''
    try {
      id = decodeURIComponent(location.hash.slice(1))
    } catch {
      return // 壞掉的 %XX：當作沒有錨點
    }
    if (id && events.some((ev) => ev.id === id)) document.getElementById(id)?.scrollIntoView()
  })
</script>

<Page title={t('page.events')} subtitle={m.summary(events.length, eventTrackCount)}>
  <div class="mb-5 space-y-1 text-base text-berry-fg-3">
    <p>{m.intro}</p>
    <p>
      {m.seeAlsoPre}<a href="/streamlist">{t('page.streamlist')}</a>{m.seeAlsoMid}<a href="/setlist">{t('page.setlist')}</a>{m.seeAlsoPost}
    </p>
  </div>

  <div class="space-y-4">
    {#each events as ev (ev.id)}
      <article
        id={ev.id}
        class="scroll-mt-16 rounded-lg border border-berry-border p-4 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8"
      >
        <!-- 左：這一場是什麼 -->
        <div>
          <p class="text-sm tabular-nums text-berry-fg-3">{formatReleaseDate(ev.date, getLang())}</p>
          <h2 class="mt-0.5 text-lg font-semibold leading-snug">{ev.title}</h2>

          <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            {#if ev.venue}
              <dt class="text-berry-fg-3">{m.venue}</dt>
              <dd>{ev.venue}</dd>
            {/if}
            {#if ev.organizer}
              <dt class="text-berry-fg-3">{m.organizer}</dt>
              <dd>{ev.organizer}</dd>
            {/if}
            {#if ev.guests?.length}
              <dt class="text-berry-fg-3">{m.guests}</dt>
              <dd>{ev.guests.join(m.sep)}</dd>
            {/if}
            {#if ev.cast?.length}
              <dt class="text-berry-fg-3">{m.cast}</dt>
              <dd>{ev.cast.join(m.sep)}</dd>
            {/if}
            <dt class="text-berry-fg-3">{m.online}</dt>
            <dd>{ev.online ? m.onlineYes : m.onlineNo}</dd>
          </dl>

          <!-- 補充說明：一句一筆；有 url 的句尾接「出處」連結（說了一件事就要能點過去核對） -->
          {#if ev.notes?.length}
            <div class="mt-3 space-y-1 text-sm text-berry-fg-2">
              {#each ev.notes as n (n.zh)}
                <p>
                  {n[getLang()] ?? n.zh}{#if n.url}<a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="ml-1.5 whitespace-nowrap text-xs no-underline hover:underline">{m.noteSource}&nbsp;↗</a
                    >{/if}
                </p>
              {/each}
            </div>
          {/if}

          {#if ev.links?.length}
            <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {#each ev.links as link (link.url)}
                <a href={link.url} target="_blank" rel="noopener noreferrer" class="no-underline hover:underline">
                  {m.link[link.type] ?? link.type}&nbsp;↗
                </a>
              {/each}
            </p>
          {/if}
        </div>

        <!-- 右：唱了什麼 -->
        <div class="mt-4 border-t border-berry-border pt-3 md:mt-0 md:border-t-0 md:pt-0">
          <h3 class="text-sm font-medium text-berry-fg-2">{m.tracks(ev.tracks.length)}</h3>
          <ol class="mt-1.5 space-y-1.5">
            {#each ev.tracks as track, i (i)}
              {@const d = display(track, getLang())}
              {@const collab = collabText(track)}
              <li class="flex gap-2.5">
                <span class="w-5 shrink-0 pt-px text-right text-sm tabular-nums text-berry-fg-3">{String(i + 1).padStart(2, '0')}</span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {#if track.songID != null}
                      <a
                        href={`/setlist?songID=${encodeURIComponent(track.songID)}`}
                        title={m.openInSetlist}
                        class="no-underline hover:underline"
                      >
                        {d.name}
                      </a>
                    {:else}
                      <span>{d.name}</span>
                    {/if}
                    {#if d.romaji}
                      <span class="text-sm text-berry-fg-3">{d.romaji}</span>
                    {/if}
                    {#if track.songID == null}
                      <span class="text-sm text-berry-fg-3">（{m.notInLibrary}）</span>
                    {/if}
                    {#if collab}
                      <span class="rounded-full border border-berry-subtle-border bg-berry-subtle-bg px-2 py-0.5 text-xs text-berry-text-emphasis">
                        {collab}
                      </span>
                    {/if}
                  </div>
                  {#if d.artist}
                    <p class="text-sm text-berry-fg-3">{d.artist}</p>
                  {/if}
                </div>
              </li>
            {/each}
          </ol>
          {#if ev.sources?.length}
            <!-- 每個來源都附連結，讓訪客能點過去核對（用戶要求）；多個來源依可信度排 -->
            <p class="mt-3 text-sm text-berry-fg-3">
              {m.sourceLabel}{#each ev.sources as src, si (src.url)}{#if si > 0}{m.sep}{/if}<a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="no-underline hover:underline">{m.source[src.type] ?? src.type}&nbsp;↗</a
                >{/each}
            </p>
          {/if}
        </div>
      </article>
    {/each}
  </div>
</Page>
