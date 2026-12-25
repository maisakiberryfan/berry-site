<script>
  // 歌單（核心頁，資料最大：15k+ 列走虛擬滾動）
  // 編輯＝drawer；新增＝「＋新增場次歌單」批次表單（單一陣列 POST，只算 1 次 rate limit）
  import Page from '../lib/Page.svelte'
  import DataTable from '../lib/table/DataTable.svelte'
  import Drawer from '../lib/table/Drawer.svelte'
  import ConfirmDialog from '../lib/table/ConfirmDialog.svelte'
  import SearchBox from '../lib/table/SearchBox.svelte'
  import Toolbar from '../lib/table/Toolbar.svelte'
  import DownloadMenu from '../lib/table/DownloadMenu.svelte'
  import SyncStatus from '../lib/table/SyncStatus.svelte'
  import Combobox from '../lib/table/Combobox.svelte'
  import Button from '../lib/table/Button.svelte'
  import Field from '../lib/table/Field.svelte'
  import TextInput from '../lib/table/TextInput.svelte'
  import Alert from '../lib/table/Alert.svelte'
  import BiText from '../lib/table/BiText.svelte'
  import DensityToggle from '../lib/table/DensityToggle.svelte'
  import { density, COMPACT_ROW_H } from '../lib/table/density.svelte.js'

  import { t, getLang } from '../i18n.svelte.js'
  import { route, navigate } from '../router.svelte.js'
  import {
    setlist,
    setlistJoined,
    songlist,
    streamlist,
    aliases,
    songIndex,
    streamIndex,
    hydrateSetlistRow,
    safeYTLink,
    buildYTLink,
    createSetlistEntry,
    setlistKeyOf,
  } from '../api/store.svelte.js'
  import { request, apiPut, apiDelete } from '../api/client.js'
  import {
    MOBILE_MQ,
    tokenize,
    matchesQuery,
    applySort,
    compileColumnFilters,
    matchesColumnFilters,
    syntaxName,
    labelWithTz,
    fieldErrorMap,
    nullIfBlank,
    formatDate,
    formatDateTime,
    secondsToHms,
    parseHmsToSeconds,
    durationOf,
    parseYouTubeId,
    sortByStartTime,
    countTimestamped,
    hasTimeOrderConflict,
  } from '../lib/table/utils.js'

  songlist.load()
  streamlist.load()
  setlist.load()

  const msgs = {
    zh: {
      searchPlaceholder: '搜尋全部欄位…（歌手:xx 月:2026-07）',
      allMonths: '全部月份',
      noArchive: '不留檔',
      editTitle: '編輯歌單列',
      addTitle: '新增場次歌單',
      deleteTitle: '刪除歌單列',
      deleteMessage: '確定要刪除第 {seg}-{track} 首「{name}」？',
      pickSong: '選擇歌曲',
      pickSongHint: '從歌曲列表搜尋；選定後自動帶入 songID',
      urlLabel: 'YouTube 網址或影片 ID',
      urlHint: '此場次必須已存在於直播列表',
      streamMissing: '直播列表中找不到這場，請先到「直播列表」新增。',
      idInvalid: '無法解析出有效的 YouTube 影片 ID',
      segment: '段落號',
      startTrack: '起始曲序',
      count: '曲數',
      generate: '產生草稿列',
      draftsHint: '逐列選歌後一次送出（單一批次請求）',
      noDrafts: '先填好場次與曲數，再按「產生草稿列」。',
      countRange: '曲數需為 1～50 的整數',
      segmentRange: '段落號需為 1～255 的整數',
      startTrackRange: '起始曲序需為 1～99999 的整數',
      trackOverflow: '起始曲序加上曲數超出上限（最後一首的曲序不得超過 99999）',
      batchChecking: '正在確認這場最新的歌單資料…',
      batchCheckFailed:
        '無法取得這場最新的歌單資料，暫時不能產生草稿列（避免覆蓋自動解析或他人剛寫入的內容）。',
      batchStale: '這段資料在編輯期間已被更新，請重新產生草稿列。',
      batchRecheckFailed: '送出前的重新確認失敗，未送出任何資料，請稍後再試。',
      batchTimeHint:
        '已存在的曲序會帶入現有內容（曲目／時間／備註），可直接沿用或修改；送出以表單所見為準——清空的欄位會清除既有值。時間格式 h:mm:ss、m:ss 或秒數。',
      existingMark: '既有',
      songMissingRows: '請先選擇曲目：第 {n} 首（每列都必須指定歌曲）',
      timeInvalidRows: '時間格式無效或超出範圍：第 {n} 首（例：1:23:45、23:45 或 5025，上限 100 小時）',
      listSep: '、',
      rateLimited: '目前請求太多，請稍候再試（寫入上限為每分鐘 30 次）。',
      discardTitle: '放棄未儲存的變更？',
      discardMessage: '表單有尚未儲存的修改，關閉後將遺失。',
      discardOk: '關閉不儲存',
      filtered: '篩選後 {n} 筆',
      songFilterChip: '曲目：{name}',
      songFilterClear: '清除曲目篩選',
      duration: '時長',
      unmatched: '（未對應歌曲）',
      loadingBig: '歌單資料量大，首次載入需要幾秒…',
      startLabel: '開始時間',
      endLabel: '結束時間',
      timeHint: '影片內時間點，格式 h:mm:ss、m:ss 或秒數；留空＝未知',
      timeInvalid: '格式無效或超出範圍（例：1:23:45、23:45 或 5025，上限 100 小時）',
      timeOrderWarn: '結束時間早於開始時間，請確認是否填錯（仍可儲存）。',
      reorderOpen: '調整此段曲序',
      reorderTitle: '調整曲序：{date} 第 {seg} 段',
      reorderHint: '用 ↑ ↓ 或拖曳調整順序，按「儲存順序」一次送出。儲存後曲序會重新編號為 1…N。',
      reorderSave: '儲存順序',
      reorderReset: '還原',
      sortByTime: '依時間戳排序',
      sortByTimeHint: '有時間戳的列按時間升冪排好，沒有時間戳的列位置不動。',
      sortByTimeNone: '此段落的時間戳不足兩筆，無法依時間戳排序。',
      timeConflict: '此順序與時間戳矛盾',
      timeConflictHint: '曲序應與時間戳同序（＝演唱順序）。仍可儲存，但請先確認這是刻意的。',
      moveUp: '上移',
      moveDown: '下移',
      wasTrack: '原 {n}',
      reorderSingle: '此段落只有一首曲目，沒有可調整的順序。',
      reorderStale: '此段落已被其他人修改，請重新載入。',
      reorderGone: '此段落已不存在（可能已被刪除）。',
      aliasOpen: '新增別名',
      aliasTitle: '快速新增別名',
      aliasHint: '把留言裡被認錯的寫法登記成別名，之後解析歌單就會對應到這一首／這一位。',
      aliasTypeTitle: '曲名',
      aliasTypeArtist: '歌手',
      aliasCanonicalTitleHint: '這一列對應的歌曲；別名會綁定 songID，同名異曲不互染',
      aliasCanonicalArtistHint: '歌手正式名稱（可修改；歌手別名跨曲共用）',
      aliasValueHint: '留言裡出現的錯誤寫法或別寫法',
      aliasPickSong: '改選其他歌曲',
      aliasNoSong: '此列尚未對應歌曲，請先選一首作為正式名稱。',
      aliasCanonicalRequired: '正式名稱為必填',
      aliasValueRequired: '別名為必填',
      aliasSame: '別名與正式名稱相同，不需要新增。',
      aliasAdded: '已新增別名「{v}」',
      aliasUpdated: '已更新別名「{v}」',
      aliasAlsoBound: 'ℹ️ 同樣的別名也綁在其他 {n} 首歌曲上，各自獨立、不會互相取代。',
      aliasSubmit: '新增別名',
      aliasBack: '返回編輯',
    },
    en: {
      searchPlaceholder: 'Search all columns… (artist:xx month:2026-07)',
      allMonths: 'All months',
      noArchive: 'No archive',
      editTitle: 'Edit set list row',
      addTitle: 'Add set list for a stream',
      deleteTitle: 'Delete set list row',
      deleteMessage: 'Delete track {seg}-{track} “{name}”?',
      pickSong: 'Pick a song',
      pickSongHint: 'Search the song list; songID is filled in automatically.',
      urlLabel: 'YouTube URL or video ID',
      urlHint: 'The stream must already exist in the stream list.',
      streamMissing: 'Stream not found. Add it in “Stream List” first.',
      idInvalid: 'Could not parse a valid YouTube video ID',
      segment: 'Segment',
      startTrack: 'Start track no.',
      count: 'Rows',
      generate: 'Generate draft rows',
      draftsHint: 'Pick songs per row, then submit once (single batch request).',
      noDrafts: 'Fill in the stream and row count, then press “Generate draft rows”.',
      countRange: 'Rows must be a whole number between 1 and 50',
      segmentRange: 'Segment must be a whole number between 1 and 255',
      startTrackRange: 'Start track no. must be a whole number between 1 and 99999',
      trackOverflow: 'Start track no. plus row count exceeds the limit (the last track no. must be ≤ 99999)',
      batchChecking: 'Checking this stream’s latest set list data…',
      batchCheckFailed:
        'Could not fetch this stream’s latest set list data, so draft rows are disabled for now (this prevents overwriting entries the parser or someone else just wrote).',
      batchStale: 'This segment changed while you were editing. Please generate the draft rows again.',
      batchRecheckFailed: 'The pre-submit re-check failed. Nothing was submitted — please try again.',
      batchTimeHint:
        'Track numbers that already exist are prefilled with their stored song, times and note — keep or edit them as you like. Submitting writes exactly what the form shows, so a field you clear clears the stored value. Time format: h:mm:ss, m:ss or seconds.',
      existingMark: 'exists',
      songMissingRows: 'Pick a song for track {n} — every row needs one.',
      timeInvalidRows:
        'Invalid or out-of-range time on track {n} (e.g. 1:23:45, 23:45 or 5025; max 100 hours)',
      listSep: ', ',
      rateLimited: 'Too many requests right now. Please retry shortly (writes are limited to 30/min).',
      discardTitle: 'Discard unsaved changes?',
      discardMessage: 'The form has unsaved edits that will be lost.',
      discardOk: 'Close without saving',
      filtered: '{n} filtered',
      songFilterChip: 'Song: {name}',
      songFilterClear: 'Clear song filter',
      duration: 'Length',
      unmatched: '(no song matched)',
      loadingBig: 'Set list is large — the first load takes a few seconds…',
      startLabel: 'Start time',
      endLabel: 'End time',
      timeHint: 'Position in the video: h:mm:ss, m:ss or seconds; blank = unknown',
      timeInvalid: 'Invalid or out of range (e.g. 1:23:45, 23:45 or 5025; max 100 hours)',
      timeOrderWarn: 'End time is earlier than start time — please double-check (you can still save).',
      reorderOpen: 'Reorder this segment',
      reorderTitle: 'Reorder: {date} segment {seg}',
      reorderHint:
        'Use ↑ ↓ or drag to rearrange, then press “Save order” to submit once. Track numbers are renumbered 1…N on save.',
      reorderSave: 'Save order',
      reorderReset: 'Reset',
      sortByTime: 'Sort by timestamp',
      sortByTimeHint:
        'Rows with a timestamp are sorted ascending; rows without one keep their position.',
      sortByTimeNone: 'This segment has fewer than two timestamps to sort by.',
      timeConflict: 'This order conflicts with the timestamps',
      timeConflictHint:
        'Track order should follow the timestamps (that is the performance order). You can still save — just make sure it is intentional.',
      moveUp: 'Move up',
      moveDown: 'Move down',
      wasTrack: 'was {n}',
      reorderSingle: 'This segment has only one track — nothing to reorder.',
      reorderStale: 'This segment was modified by someone else. Please reload.',
      reorderGone: 'This segment no longer exists (it may have been deleted).',
      aliasOpen: 'Add alias',
      aliasTitle: 'Quick add alias',
      aliasHint:
        'Register the spelling the parser got wrong, so future set lists map to this song / artist.',
      aliasTypeTitle: 'Song title',
      aliasTypeArtist: 'Artist',
      aliasCanonicalTitleHint:
        'The song this row maps to. The alias binds its songID so same-name songs stay separate.',
      aliasCanonicalArtistHint: 'Canonical artist name (editable; artist aliases are shared).',
      aliasValueHint: 'The wrong or alternate spelling seen in the comment',
      aliasPickSong: 'Pick another song',
      aliasNoSong: 'This row has no song yet — pick one to use as the canonical name.',
      aliasCanonicalRequired: 'Canonical name is required',
      aliasValueRequired: 'Alias is required',
      aliasSame: 'The alias equals the canonical name — nothing to add.',
      aliasAdded: 'Alias “{v}” added',
      aliasUpdated: 'Alias “{v}” updated',
      aliasAlsoBound: 'ℹ️ The same alias is also bound to {n} other song(s); each binding is independent.',
      aliasSubmit: 'Add alias',
      aliasBack: 'Back to edit',
    },
    ja: {
      searchPlaceholder: '全項目を検索…（アーティスト:xx 月:2026-07）',
      allMonths: 'すべての月',
      noArchive: 'アーカイブなし',
      editTitle: 'セットリスト行を編集',
      addTitle: '配信のセットリストを追加',
      deleteTitle: 'セットリスト行を削除',
      deleteMessage: '{seg}-{track} 曲目「{name}」を削除しますか？',
      pickSong: '曲を選択',
      pickSongHint: '曲リストから検索。選ぶと songID が自動で入ります。',
      urlLabel: 'YouTube の URL または動画 ID',
      urlHint: 'その配信が配信リストに登録済みである必要があります',
      streamMissing: '配信リストに見つかりません。先に「配信リスト」で追加してください。',
      idInvalid: '有効な YouTube 動画 ID を取得できませんでした',
      segment: 'セグメント',
      startTrack: '開始曲順',
      count: '曲数',
      generate: '下書き行を作成',
      draftsHint: '各行で曲を選んでから一括送信します（リクエスト1回）',
      noDrafts: '配信と曲数を入力してから「下書き行を作成」を押してください。',
      countRange: '曲数は 1〜50 の整数で指定してください',
      segmentRange: 'セグメントは 1〜255 の整数で指定してください',
      startTrackRange: '開始曲順は 1〜99999 の整数で指定してください',
      trackOverflow: '開始曲順＋曲数が上限を超えています（最後の曲順は 99999 以下）',
      batchChecking: 'この配信の最新のセットリストを確認しています…',
      batchCheckFailed:
        'この配信の最新データを取得できないため、下書き行は作成できません（自動解析や他の人が書き込んだ内容の上書きを防ぐためです）。',
      batchStale: 'この区間のデータが編集中に更新されました。下書き行を作り直してください。',
      batchRecheckFailed: '送信前の再確認に失敗しました。何も送信されていません。しばらくしてからやり直してください。',
      batchTimeHint:
        '既にある曲順には現在の内容（曲・時間・備考）が読み込まれます。そのままでも編集しても構いません。送信するとフォームの内容がそのまま保存され、空欄にした項目は既存の値が消えます。時間の形式は h:mm:ss・m:ss・秒数。',
      existingMark: '既存',
      songMissingRows: '曲を選択してください：{n} 曲目（各行に曲の指定が必要です）',
      timeInvalidRows:
        '時間の形式が無効または範囲外です：{n} 曲目（例：1:23:45、23:45、5025／上限 100 時間）',
      listSep: '、',
      rateLimited: 'リクエストが集中しています。少し待って再試行してください（書き込みは毎分30回まで）。',
      discardTitle: '未保存の変更を破棄しますか？',
      discardMessage: '保存していない編集内容が失われます。',
      discardOk: '保存せずに閉じる',
      filtered: '絞り込み {n} 件',
      songFilterChip: '曲：{name}',
      songFilterClear: '曲の絞り込みを解除',
      duration: '長さ',
      unmatched: '（曲未対応）',
      loadingBig: 'データ量が多いため、初回の読み込みに数秒かかります…',
      startLabel: '開始時間',
      endLabel: '終了時間',
      timeHint: '動画内の位置。h:mm:ss・m:ss・秒数のいずれか。空欄＝不明',
      timeInvalid: '形式が無効または範囲外です（例：1:23:45、23:45、5025／上限 100 時間）',
      timeOrderWarn: '終了時間が開始時間より前です。入力をご確認ください（保存は可能です）。',
      reorderOpen: 'この区間の曲順を調整',
      reorderTitle: '曲順の調整：{date} 第 {seg} 区間',
      reorderHint:
        '↑ ↓ またはドラッグで並べ替え、「曲順を保存」で一括送信します。保存後は曲順が 1…N に振り直されます。',
      reorderSave: '曲順を保存',
      reorderReset: '元に戻す',
      sortByTime: 'タイムスタンプ順に並べ替え',
      sortByTimeHint:
        'タイムスタンプのある行を昇順に並べ替えます。タイムスタンプのない行は位置を維持します。',
      sortByTimeNone: 'この区間はタイムスタンプが 2 件未満のため、並べ替えできません。',
      timeConflict: 'この順序はタイムスタンプと矛盾しています',
      timeConflictHint:
        '曲順はタイムスタンプ（＝歌唱順）と同じ順序であるべきです。保存は可能ですが、意図した順序かご確認ください。',
      moveUp: '上へ',
      moveDown: '下へ',
      wasTrack: '元 {n}',
      reorderSingle: 'この区間は 1 曲のみのため、並べ替えできません。',
      reorderStale: 'この区間は他の人に変更されました。再読み込みしてください。',
      reorderGone: 'この区間は存在しません（削除された可能性があります）。',
      aliasOpen: 'エイリアス追加',
      aliasTitle: 'エイリアスを追加',
      aliasHint:
        'コメント内の誤った表記をエイリアスとして登録すると、次回の解析からこの曲／この人に対応します。',
      aliasTypeTitle: '曲名',
      aliasTypeArtist: 'アーティスト',
      aliasCanonicalTitleHint: 'この行に対応する曲。songID を紐づけるため同名異曲でも混同しません',
      aliasCanonicalArtistHint: 'アーティストの正式名称（変更可・エイリアスは曲をまたいで共有）',
      aliasValueHint: 'コメントに出てきた誤表記・別表記',
      aliasPickSong: '別の曲を選ぶ',
      aliasNoSong: 'この行はまだ曲に対応していません。正式名称にする曲を選んでください。',
      aliasCanonicalRequired: '正式名称は必須です',
      aliasValueRequired: 'エイリアスは必須です',
      aliasSame: 'エイリアスが正式名称と同じです。追加する必要はありません。',
      aliasAdded: 'エイリアス「{v}」を追加しました',
      aliasUpdated: 'エイリアス「{v}」を更新しました',
      aliasAlsoBound: 'ℹ️ 同じエイリアスは他の {n} 曲にも紐づいています（それぞれ独立しており、上書きされません）。',
      aliasSubmit: 'エイリアスを追加',
      aliasBack: '編集に戻る',
    },
  }
  const m = $derived(msgs[getLang()] ?? msgs.zh)

  /* ---------- 表格 ---------- */
  // filterValue：場次欄的儲存格只印日期、標題在 tooltip，兩者都要能篩；曲名／歌手同時顯示
  // 日英兩行也一起比。段／曲序是數字欄走精確比對（打 1 不該連 10、11 一起撈出來）。
  const columns = $derived([
    {
      key: 'stream',
      label: labelWithTz(t('field.stream')),
      width: '140px',
      sortValue: (r) => r.time ?? '',
      filterValue: (r) => `${r.time ? formatDate(r.time) : m.noArchive} ${r.streamTitle ?? ''}`,
    },
    {
      key: 'segmentNo',
      label: t('field.segmentNo'),
      width: '58px',
      align: 'center',
      filterExact: true,
      filterValue: (r) => String(r.segmentNo ?? 1),
    },
    {
      key: 'trackNo',
      label: t('field.trackNo'),
      width: '74px',
      align: 'center',
      filterExact: true,
      filterValue: (r) => String(r.trackNo ?? ''),
    },
    {
      key: 'songName',
      label: t('field.songName'),
      width: 'minmax(180px, 2fr)',
      filterValue: (r) => `${r.songName ?? ''} ${r.songNameEn ?? ''}`,
    },
    {
      key: 'artist',
      label: t('field.artist'),
      width: 'minmax(120px, 1.4fr)',
      filterValue: (r) => `${r.artist ?? ''} ${r.artistEn ?? ''}`,
    },
    { key: 'note', label: t('field.note'), width: 'minmax(110px, 1fr)' },
    {
      key: 'duration',
      label: m.duration,
      width: '92px',
      align: 'right',
      filter: false,
      sortValue: (r) =>
        r.startTime != null && r.endTime != null ? Number(r.endTime) - Number(r.startTime) : null,
    },
  ])

  const SEARCH_FIELDS = [
    'songName',
    'songNameEn',
    'artist',
    'artistEn',
    'note',
    'streamTitle',
    'streamID',
    (r) => formatDate(r.time),
  ]

  /** 列的月份 bucket（與月份下拉、後端 %Y-%m 同語意） */
  const monthOf = (r) =>
    typeof r.time === 'string' && r.time.length >= 7 ? r.time.slice(0, 7) : 'none'

  // 欄位限定語法（`歌手:xx 月:2026-07`）的別名表：中／英／日都收，key 一律小寫
  const F_SONG = ['songName', 'songNameEn']
  const F_ARTIST = ['artist', 'artistEn']
  const F_STREAM = ['streamTitle']
  const F_MONTH = [monthOf]
  const SEARCH_ALIASES = {
    曲名: F_SONG,
    song: F_SONG,
    songname: F_SONG,
    歌手: F_ARTIST,
    artist: F_ARTIST,
    アーティスト: F_ARTIST,
    場次: F_STREAM,
    stream: F_STREAM,
    title: F_STREAM,
    タイトル: F_STREAM,
    配信: F_STREAM,
    備註: ['note'],
    note: ['note'],
    メモ: ['note'],
    月: F_MONTH,
    月份: F_MONTH,
    month: F_MONTH,
  }

  const searchHelp = $derived.by(() => {
    const lang = getLang()
    const n = (zh, ja, en) => (lang === 'en' ? en : lang === 'ja' ? ja : zh)
    return {
      fields: [
        { syntax: syntaxName(lang, '曲名', '曲名', 'song'), label: t('field.songName') },
        { syntax: syntaxName(lang, '歌手', 'アーティスト', 'artist'), label: t('field.artist') },
        { syntax: syntaxName(lang, '場次', '配信', 'stream'), label: t('field.stream') },
        { syntax: syntaxName(lang, '備註', 'メモ', 'note'), label: t('field.note') },
        { syntax: syntaxName(lang, '月', '月', 'month'), label: 'YYYY-MM' },
      ],
      // 範例可直接點擊套用，值取自實際資料才不會點下去 0 筆
      examples: [
        `${n('歌手', 'アーティスト', 'artist')}:ヨルシカ ${n('月', '月', 'month')}:2026-08`,
        `${n('曲名', '曲名', 'song')}:"secret base"`,
      ],
    }
  })

  /* ---------- 網址參數（StreamList 的列選單／Discography 頁導過來） ----------
     ?stream=<id>   搜尋框預填該 streamID（SEARCH_FIELDS 含 streamID＝篩出該場全部曲目）
     ?songID=<id>   對 songID 做精確等值過濾（Discography 的「在歌單中查看」用這個）
     ?song=<曲名>   搜尋框預填 `曲名:"<值>"`（曲名字串比對，無 songID 可用時的退路）
     ?add=<id>      直接開「新增場次歌單」批次 drawer 並預填網址欄
     都在套用後把 query 從網址移除（replaceState），避免重整/分享時殘留。
     初值同步取用：SearchBox 的輸入值在 mount 時就定案，等 effect 再塞會慢一拍。 */

  /**
   * ?song= 的曲名 → 快速搜尋語法字串。
   * 欄位名跟著介面語言走（別名表三語全收，這裡挑使用者看得懂的那個）；
   * 值加引號才吃得下空白。曲名本身含引號時無法用引號包（tokenize 會提前收尾），
   * 退回全文搜尋——仍篩得出來，只是條件較寬。
   * ⚠️ 這是子字串比對：同名異曲（かくれんぼ 167／優里 cover 168）會一起被撈進來，
   *    所以有 songID 的來源一律改用 ?songID=（精確等值），這條只留給沒有 songID 的情況。
   */
  function songQuery(name) {
    const s = String(name ?? '')
    if (!s) return ''
    if (/["“”]/.test(s)) return s
    return `${getLang() === 'en' ? 'song' : '曲名'}:"${s}"`
  }

  /** ?stream= 與 ?song= 都寫搜尋框，同時出現時以 stream 為準（單場檢視語意較強） */
  function initialSearch(q) {
    const stream = q?.get('stream')
    if (stream) return stream
    return songQuery(q?.get('song'))
  }

  /**
   * ?songID= → 正整數（其餘一律忽略，當作沒帶這個參數）。
   * 純數字字串才收：`Number()` 會把 `1e3`、`0x10`、` 12 `、`Infinity` 都吃下來，
   * 那些不是 songlist 的 songID 形狀（chip 會顯示 `#1000` 這種查不到的假 id）。
   * 0 也擋掉——songID 從 1 起算，`?songID=0` 只會篩出 0 筆並卡一個清不掉語意的 chip。
   */
  function parseSongIDParam(q) {
    const raw = q?.get('songID')
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
    const n = Number(raw)
    return Number.isSafeInteger(n) && n >= 1 ? n : null
  }

  const initialQuery = typeof location === 'undefined' ? null : route.query
  let query = $state(initialSearch(initialQuery))
  /** 曲目精確過濾的 songID（null＝未套用）；與搜尋框、欄位篩選 AND 疊加，chip 可清除 */
  let songFilter = $state(parseSongIDParam(initialQuery))
  let month = $state('')
  let sort = $state(null)
  /** 欄位篩選列的值 { 欄key: 值 }（DataTable 只給值，過濾在這裡疊加） */
  let colFilters = $state({})
  /** 程式化改寫搜尋字串時遞增：SearchBox 內部有 draft 副本，得重建才會跟上 */
  let searchSeq = $state(0)

  /** 月份下拉：70+ 項太長，按年份 optgroup 分組（年降序、月降序） */
  const monthGroups = $derived.by(() => {
    const years = new Map()
    let hasNone = false
    for (const mo of setlist.months) {
      if (mo === 'none') {
        hasNone = true
        continue
      }
      const y = mo.slice(0, 4)
      if (!years.has(y)) years.set(y, [])
      years.get(y).push(mo)
    }
    const list = [...years.entries()].sort((a, b) => b[0].localeCompare(a[0]))
    for (const [, arr] of list) arr.sort((a, b) => b.localeCompare(a))
    return { years: list, hasNone }
  })

  const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  /** optgroup 已標年份，選項只留月（三語各自的寫法） */
  const monthLabel = $derived.by(() => {
    const lang = getLang()
    return (mo) => {
      const n = Number(mo.slice(5, 7))
      if (!Number.isFinite(n) || n < 1 || n > 12) return mo
      if (lang === 'en') return EN_MONTHS[n - 1]
      return lang === 'ja' ? `${n}月` : `${n} 月`
    }
  })

  /**
   * 先排序、再篩選（四頁共用的作法）：排序結果只依賴「資料 ∧ 排序條件」，$derived 會替它
   * 快取——篩選每變一次（欄位篩選列每敲一鍵）都重排 15k 列的成本因此消失。篩選保序、
   * Array#sort 穩定，輸出序列與「先篩後排」逐列相同。sort 為 null 時 applySort 原樣回傳。
   */
  const sorted = $derived(applySort(setlistJoined.rows, sort, columns))

  // 曲目(songID) ∧ 全域搜尋 ∧ 月份 ∧ 欄位篩選（AND 疊加）；15k 列，便宜的條件排前面先淘汰
  const view = $derived.by(() => {
    const tokens = tokenize(query)
    const mo = month
    const sid = songFilter
    const active = compileColumnFilters(colFilters, columns)
    const rows = sorted
    if (!tokens.length && !mo && !active && sid == null) return rows
    const out = []
    for (const row of rows) {
      if (sid != null && row.songID !== sid) continue
      if (mo && monthOf(row) !== mo) continue
      if (active && !matchesColumnFilters(row, active)) continue
      if (tokens.length && !matchesQuery(row, tokens, SEARCH_FIELDS, SEARCH_ALIASES)) continue
      out.push(row)
    }
    return out
  })

  /** 曲目 chip 上的曲名：songlist 為準，還沒載到（或已被刪）就顯示 #id */
  const songFilterName = $derived(
    songFilter == null ? '' : (songIndex.map.get(songFilter)?.songName || `#${songFilter}`),
  )

  const exportCols = $derived([
    { key: 'streamID', label: t('field.streamID') },
    { key: 'time', label: t('field.time'), value: (r) => formatDateTime(r.time) },
    { key: 'streamTitle', label: t('field.stream') },
    { key: 'segmentNo', label: t('field.segmentNo') },
    { key: 'trackNo', label: t('field.trackNo') },
    { key: 'songID', label: t('field.songID') },
    { key: 'songName', label: t('field.songName') },
    { key: 'songNameEn', label: t('field.songNameEn') },
    { key: 'artist', label: t('field.artist') },
    { key: 'artistEn', label: t('field.artistEn') },
    { key: 'startTime', label: t('field.startTime') },
    { key: 'endTime', label: t('field.endTime') },
    { key: 'note', label: t('field.note') },
    { key: 'YTLink', label: 'YTLink', value: (r) => safeYTLink(r) },
  ])

  const subtitle = $derived(
    t('common.rowCount', { n: setlistJoined.rows.length }) +
      (view.length !== setlistJoined.rows.length
        ? ` · ${m.filtered.replace('{n}', view.length)}`
        : ''),
  )

  /** 選歌下拉用的選項（songlist ~1k 筆） */
  const songOptions = $derived(
    songlist.rows.map((s) => ({
      id: s.songID,
      label: s.songName || `#${s.songID}`,
      sub: [s.songNameEn, s.artist].filter(Boolean).join(' · '),
      search: [s.songID, s.songName, s.songNameEn, s.artist, s.artistEn]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    })),
  )

  /** 歌手建議（別名面板 artist 模式的 datalist）：正式名稱打錯就等於白建，給既有值挑 */
  const artistSuggestions = $derived.by(() => {
    const set = new Set()
    for (const s of songlist.rows) if (s.artist) set.add(s.artist)
    return [...set].sort((a, b) => a.localeCompare(b))
  })

  /* ---------- 手機／桌面 ---------- */
  // 用戶裁示 2026-08-08：手機＝查資料、PC＝編輯。曲序調整入口只在桌面出現；
  // 斷點與 DataTable 切卡片模式共用同一條 MOBILE_MQ。
  let isMobile = $state(false)
  $effect(() => {
    const mq = window.matchMedia(MOBILE_MQ)
    const apply = () => (isMobile = mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  })

  /* ---------- Drawer 狀態 ---------- */
  let mode = $state(null) // 'edit' | 'batch' | 'reorder' | 'alias'
  let drawerOpen = $state(false)
  let drawerSeq = $state(0)
  let saving = $state(false)
  let formError = $state('')
  let fieldErrors = $state({})
  /** 後端原文（英文），降級成主訊息下方的小字技術細節 */
  let formErrorDetail = $state('')
  /** detail 所屬的那一則主訊息：本頁有十幾處直接改寫 formError（批次流程的各種提示），
   *  綁定來源才不會讓上一次 API 失敗的英文小字黏在後來的中文提示底下 */
  let formErrorDetailFor = $state('')

  let discardOpen = $state(false)
  let deleteOpen = $state(false)
  let deleting = $state(false)
  let deleteError = $state('')

  // 編輯模式
  let editing = $state(null)
  let form = $state({ songID: null, note: '' })
  let snapshot = $state('')

  // 批次新增模式
  // drafts 元素：{ trackNo, songID, note, startTime, endTime }（時間為輸入字串，送出時才轉秒）
  let batch = $state({ url: '', segmentNo: 1, startTrack: 1, count: 5, drafts: [] })
  let batchSnapshot = $state('')
  /** 草稿列的欄位錯誤：{ [索引]: { songID?: true, startTime?: true, endTime?: true } }
   *  （草稿列沒有 Field 標籤，只標紅框＋在表單頂端的訊息點名曲序） */
  let draftErrors = $state({})

  // 曲序調整模式（同一個 drawer 換內容）
  /** { streamID, segmentNo, month, date, streamTitle } | null */
  let reorderCtx = $state(null)
  /** 草稿順序：整包替換（$state.raw），元素為 setlist 列 */
  let reorderDraft = $state.raw([])
  /** 進入排序模式時的原始 trackNo 序列，用於 dirty 比對與「原 n」標示 */
  let reorderOriginal = $state.raw([])
  /** 集合不一致（400/409）：顯示「請重新載入」＋重新載入鈕 */
  let reorderStale = $state(false)
  let dragIndex = $state(-1)

  // 快速新增別名模式（同一個 drawer 換內容；來源列＝editing）
  let aliasForm = $state({ aliasType: 'title', canonicalName: '', aliasValue: '', songID: null, note: '' })
  /** title 模式改選曲目時展開 Combobox（該列本來就沒對應歌曲時預設展開） */
  let aliasPicking = $state(false)
  /** 送出成功訊息（連續新增時每次覆蓋） */
  let aliasResult = $state('')
  /** 該則訊息是否附帶「同寫法也綁在別首歌」的說明（後端 alsoBoundTo）：資訊色，不是綠色的成功 */
  let aliasAlsoBound = $state(false)

  const batchStreamID = $derived(parseYouTubeId(batch.url))
  const batchStream = $derived(batchStreamID ? (streamIndex.map.get(batchStreamID) ?? null) : null)

  const reorderDirty = $derived(
    reorderDraft.length > 0 &&
      reorderDraft.some((r, i) => Number(r.trackNo) !== Number(reorderOriginal[i])),
  )

  /** 可依時間戳排序＝這段至少有兩筆戳（一筆以下排了也是原樣） */
  const reorderTimedCount = $derived(countTimestamped(reorderDraft))
  /** 不變量檢查：目前排列中有戳的列必須非遞減，否則存出的是矛盾資料（警告不阻擋儲存） */
  const reorderConflict = $derived(hasTimeOrderConflict(reorderDraft))

  /** 別名面板：填了別名值＝有東西可丟，離開前要確認 */
  const aliasDirty = $derived(!!String(aliasForm.aliasValue ?? '').trim())

  const dirty = $derived(
    mode === 'edit' ? JSON.stringify(form) !== snapshot
    : mode === 'reorder' ? reorderDirty
    : mode === 'alias' ? aliasDirty
    : JSON.stringify(batch) !== batchSnapshot,
  )

  const reorderTitle = $derived(
    reorderCtx
      ? m.reorderTitle
          .replace('{date}', reorderCtx.date)
          .replace('{seg}', String(reorderCtx.segmentNo))
      : m.reorderTitle,
  )

  /**
   * 單列編輯：結束時間早於開始時間＝矛盾資料（時長算不出來）。
   * 沿用 reorder 面板的先例——**警告不阻擋儲存**（極少數場景可能真有反常資料），
   * 只在兩欄都解析成功時才判斷（格式／範圍錯誤有各自的欄位紅框，不要兩種訊息打架）。
   */
  const editTimeConflict = $derived.by(() => {
    if (mode !== 'edit') return false
    const s = draftSeconds(form.startTime)
    const e = draftSeconds(form.endTime)
    if (s == null || e == null || Number.isNaN(s) || Number.isNaN(e)) return false
    return e < s
  })

  /** 編輯中這一列所屬段落的曲數（<2 時沒有可調整的順序） */
  const editingSegmentSize = $derived.by(() => {
    if (!editing) return 0
    const seg = editing.segmentNo ?? 1
    let n = 0
    for (const r of setlist.rows) {
      if (r.streamID === editing.streamID && (r.segmentNo ?? 1) === seg) n++
    }
    return n
  })

  function openEdit(row) {
    mode = 'edit'
    editing = row
    form = {
      songID: row.songID ?? null,
      note: row.note ?? '',
      startTime: row.startTime != null ? secondsToHms(row.startTime) : '',
      endTime: row.endTime != null ? secondsToHms(row.endTime) : '',
    }
    snapshot = JSON.stringify(form)
    formError = ''
    fieldErrors = {}
    deleteError = ''
    drawerSeq++
    drawerOpen = true
  }

  /** @param {string|null} prefillId 預填的 streamID（?add= 導過來時用） */
  function openBatch(prefillId = null) {
    mode = 'batch'
    editing = null
    // url 欄吃裸 ID（parseYouTubeId 同時支援 ID 與網址），填進去即觸發既有的解析／場次驗證
    batch = { url: prefillId ?? '', segmentNo: 1, startTrack: 1, count: 5, drafts: [] }
    batchSnapshot = JSON.stringify(batch)
    formError = ''
    fieldErrors = {}
    draftErrors = {}
    // 每次重開都要重新刷新該月：上一次開啟留下的 ready 不能沿用（期間 cron／他人可能已寫入）
    batchFreshTarget = ''
    batchFreshPhase = 'idle'
    // 起始曲序的建議也要重來（上面剛把 startTrack 重設為 1）：留著上一次的 key，
    // 同一場次再開一次時建議值不會重算，使用者得自己回想上次填到第幾首
    lastSuggestKey = ''
    batchExistingSig = new Map()
    drawerSeq++
    drawerOpen = true
  }

  /**
   * 套用網址參數並把它清掉。
   * 已套過的簽章記下來：replaceState 後 route.query 會再變一次，不能又跑一遍。
   */
  let appliedParams = ''
  $effect(() => {
    const q = route.query
    const stream = q.get('stream')
    const add = q.get('add')
    const song = q.get('song')
    const songID = q.get('songID')
    if (!stream && !add && !song && !songID) return
    const sig = `${stream ?? ''}|${add ?? ''}|${song ?? ''}|${songID ?? ''}`
    if (sig === appliedParams) return
    appliedParams = sig

    const sid = parseSongIDParam(q)
    if (sid != null) {
      songFilter = sid
      // 殘留的字串搜尋／月份會 AND 上去把結果洗成 0 筆，一併清掉（chip 保留可清除性）
      query = ''
      month = ''
      searchSeq++
    }

    const search = initialSearch(q)
    if (search) {
      query = search
      month = '' // 月份篩選會與單場／單曲搜尋互斥，先清掉
      searchSeq++
    }
    if (add) openBatch(add)

    navigate(location.pathname, { replace: true, scroll: false })
  })

  /** 確認放棄後要做什麼：關掉 drawer、切進排序／別名模式，或退回編輯（各自的表單有未存內容時） */
  let discardAction = $state('close')

  function requestClose() {
    if (saving) return
    if (dirty) {
      discardAction = 'close'
      discardOpen = true
      return
    }
    drawerOpen = false
  }

  function forceClose() {
    discardOpen = false
    if (discardAction === 'reorder') enterReorder()
    else if (discardAction === 'alias') enterAlias()
    else if (discardAction === 'backToEdit') openEdit(editing)
    else drawerOpen = false
  }

  /* ---------- 快速新增別名 ----------
     維運主迴路：matcher 認錯歌時，把留言裡的那個寫法登記成別名，下次解析就對得上。
     title 模式的正式名稱＝該列對應的歌曲，並帶 songID（同名異曲不互染）；
     artist 模式的正式名稱是字串（歌手別名跨曲共用），可自行修改。 */
  function requestAlias() {
    if (saving || !editing) return
    if (dirty) {
      discardAction = 'alias'
      discardOpen = true
      return
    }
    enterAlias()
  }

  function enterAlias() {
    if (!editing) return
    const hasSong = editing.songID != null
    aliasForm = {
      // 沒對應到歌、但有歌手字串的列（幾乎不會出現）預設從歌手別名開始
      aliasType: hasSong || !editing.artist ? 'title' : 'artist',
      canonicalName: hasSong ? (editing.songName ?? '') : (editing.artist ?? ''),
      aliasValue: '',
      songID: hasSong ? editing.songID : null,
      note: '',
    }
    aliasPicking = aliasForm.aliasType === 'title' && !hasSong
    aliasResult = ''
    aliasAlsoBound = false
    formError = ''
    fieldErrors = {}
    mode = 'alias'
    drawerSeq++
  }

  /** 切換別名類型：兩種模式的正式名稱語意不同，各自重新 seed */
  function setAliasType(type) {
    if (aliasForm.aliasType === type) return
    aliasForm.aliasType = type
    aliasResult = ''
    aliasAlsoBound = false
    fieldErrors = {}
    if (type === 'artist') {
      aliasForm.songID = null
      aliasForm.canonicalName = editing?.artist ?? ''
      aliasPicking = false
    } else {
      aliasForm.songID = editing?.songID ?? null
      aliasForm.canonicalName = editing?.songName ?? ''
      aliasPicking = aliasForm.songID == null
    }
  }

  function pickAliasSong(o) {
    aliasForm.songID = o ? o.id : null
    aliasForm.canonicalName = o ? o.label : ''
    if (o) aliasPicking = false
  }

  /** 返回編輯表單（未送出的別名值會丟掉，先問過） */
  function requestBackToEdit() {
    if (saving || !editing) return
    if (aliasDirty) {
      discardAction = 'backToEdit'
      discardOpen = true
      return
    }
    openEdit(editing)
  }

  async function submitAlias() {
    if (saving) return
    formError = ''
    fieldErrors = {}
    aliasResult = ''
    aliasAlsoBound = false

    const canonicalName = nullIfBlank(aliasForm.canonicalName)
    const aliasValue = nullIfBlank(aliasForm.aliasValue)
    const errs = {}
    if (!canonicalName) {
      errs.canonicalName = aliasForm.aliasType === 'title' ? m.aliasNoSong : m.aliasCanonicalRequired
    }
    if (!aliasValue) errs.aliasValue = m.aliasValueRequired
    else if (canonicalName && aliasValue === canonicalName) errs.aliasValue = m.aliasSame
    if (Object.keys(errs).length) {
      fieldErrors = errs
      return
    }

    const payload = {
      aliasType: aliasForm.aliasType,
      canonicalName,
      aliasValue,
      note: nullIfBlank(aliasForm.note),
    }
    if (aliasForm.aliasType === 'title' && aliasForm.songID != null) payload.songID = aliasForm.songID

    saving = true
    try {
      // quick-add 是 upsert，信封帶 isNew（apiPost 會吃掉信封，故用 request 讀 raw）
      const res = await request('/api/aliases/quick-add', { method: 'POST', body: payload })
      const row = res.data
      const isNew = res.raw?.isNew !== false
      // alsoBoundTo＝同一個別名寫法也綁在其他歌曲上的 songID 清單。DB 的 UNIQUE 含
      // songKey（COALESCE(songID,0)），同名異曲的別名各自並存、不再互搶綁定 ⇒ 這是
      // 純告知（用資訊色），不是「被改綁」的警示。欄位缺席時 alsoCount 為 0。
      const alsoCount = Array.isArray(res.raw?.alsoBoundTo) ? res.raw.alsoBoundTo.length : 0

      // 別名表這一頁沒載入（load 是 Aliases 頁才呼叫的），沒載入就別為了同步硬拉整表
      if (aliases.synced || aliases.rows.length) {
        if (row && typeof row === 'object' && row.aliasID != null) {
          // upsert：一律以「這筆 aliasID 在不在」為準，插入重複 key 會讓別名頁的 {#each} 炸掉
          const exists = aliases.rows.some((r) => r.aliasID === row.aliasID)
          if (exists) await aliases.applyLocalUpdate(row)
          else await aliases.applyLocalInsert(row)
        } else {
          await aliases.reload()
        }
      }

      aliasAlsoBound = alsoCount > 0
      aliasResult =
        (isNew ? m.aliasAdded : m.aliasUpdated).replace('{v}', aliasValue) +
        (alsoCount > 0 ? ` ${m.aliasAlsoBound.replace('{n}', alsoCount)}` : '')
      // 連續新增：保留類型與正式名稱，只清別名值並把游標送回去
      aliasForm.aliasValue = ''
      queueMicrotask(() => document.getElementById('setlist-alias-value')?.focus())
    } catch (err) {
      handleError(err)
    } finally {
      saving = false
    }
  }

  /* ---------- 曲序調整 ---------- */
  /** 取某段落的全部列（依 trackNo 升序）；setlist VIEW 已含 songName/artist，不需 join */
  function segmentRows(streamID, segmentNo) {
    return setlist.rows
      .filter((r) => r.streamID === streamID && (r.segmentNo ?? 1) === segmentNo)
      .sort((a, b) => Number(a.trackNo) - Number(b.trackNo))
  }

  /** 從編輯 drawer 切進排序模式；表單有未存變更時先問要不要放棄 */
  function requestReorder() {
    if (saving || !editing) return
    if (dirty) {
      discardAction = 'reorder'
      discardOpen = true
      return
    }
    enterReorder()
  }

  function enterReorder() {
    if (!editing) return
    const streamID = editing.streamID
    const segmentNo = editing.segmentNo ?? 1
    reorderCtx = {
      streamID,
      segmentNo,
      month: monthOf(editing), // refreshMonth 用；不留檔場＝'none' bucket
      date: editing.time ? formatDate(editing.time) : m.noArchive,
      streamTitle: editing.streamTitle ?? streamID,
    }
    const list = segmentRows(streamID, segmentNo)
    reorderDraft = list
    reorderOriginal = list.map((r) => Number(r.trackNo))
    reorderStale = false
    dragIndex = -1
    formError = ''
    fieldErrors = {}
    mode = 'reorder'
    drawerSeq++
  }

  function resetReorder() {
    if (!reorderCtx) return
    const byTrack = new Map(reorderDraft.map((r) => [Number(r.trackNo), r]))
    reorderDraft = reorderOriginal.map((t) => byTrack.get(t)).filter(Boolean)
    dragIndex = -1
  }

  /**
   * 一鍵「依時間戳排序」：走與 ↑↓／拖曳同一條路（只改本地草稿），
   * 變更高亮與「儲存順序」照舊——這裡不直接送出。
   */
  function sortDraftByTime() {
    if (saving || reorderTimedCount < 2) return
    reorderDraft = sortByStartTime(reorderDraft)
    dragIndex = -1
  }

  /** 排序面板第二行：時間戳 · 歌手（有什麼顯示什麼；時間戳讓矛盾警告看得出所以然） */
  function reorderSubline(row) {
    return [row.startTime != null ? secondsToHms(row.startTime) : null, row.artist || null]
      .filter(Boolean)
      .join(' · ')
  }

  /** ↑ ↓：只動本地草稿，不打 API */
  function moveRow(i, delta) {
    const j = i + delta
    if (j < 0 || j >= reorderDraft.length) return
    const next = [...reorderDraft]
    ;[next[i], next[j]] = [next[j], next[i]]
    reorderDraft = next
  }

  /* HTML5 拖曳排序（盡力而為，↑↓ 是保底） */
  function onDragStart(i, e) {
    dragIndex = i
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      // Firefox 沒有 setData 就不會啟動拖曳
      try {
        e.dataTransfer.setData('text/plain', String(i))
      } catch {
        /* 某些瀏覽器在 dragstart 外會擋，忽略即可 */
      }
    }
  }

  function onDragOver(i, e) {
    if (dragIndex < 0) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    if (dragIndex === i) return
    const next = [...reorderDraft]
    const [item] = next.splice(dragIndex, 1)
    next.splice(i, 0, item)
    reorderDraft = next
    dragIndex = i
  }

  async function saveReorder() {
    if (saving || !reorderCtx || !reorderDirty) return
    saving = true
    formError = ''
    fieldErrors = {}
    reorderStale = false
    try {
      await apiPut(
        `/api/setlist/${encodeURIComponent(reorderCtx.streamID)}/${reorderCtx.segmentNo}/reorder`,
        { order: reorderDraft.map((r) => Number(r.trackNo)) },
      )
      // trackNo 被重編為 1..N，composite key 全變 → 逐列 applyLocal 不可行，整月重抓
      await setlist.refreshMonth(reorderCtx.month)
      drawerOpen = false
    } catch (err) {
      // 400（集合不一致）／409（重寫途中段落被改）都是「別人動過了」
      if (err?.status === 400 || err?.status === 409) {
        reorderStale = true
        formError = m.reorderStale
      } else {
        handleError(err)
      }
    } finally {
      saving = false
    }
  }

  /** 衝突後的「重新載入」：重抓該月 → 用新資料重建草稿 */
  async function reloadSegment() {
    if (!reorderCtx || saving) return
    saving = true
    try {
      await setlist.refreshMonth(reorderCtx.month)
      const list = segmentRows(reorderCtx.streamID, reorderCtx.segmentNo)
      if (!list.length) {
        formError = m.reorderGone
        reorderDraft = []
        reorderOriginal = []
        return
      }
      reorderDraft = list
      reorderOriginal = list.map((r) => Number(r.trackNo))
      reorderStale = false
      formError = ''
    } catch (err) {
      handleError(err)
    } finally {
      saving = false
    }
  }

  /* ---------- 錯誤呈現 ----------
     後端訊息一律是英文，而且多半是 'invalid' / 'Validation failed' 這種機器語彙——
     直接上畫面對三語站的使用者等於沒有訊息。看得懂的那一句由 HTTP status 決定，
     後端原文降級成小字（回報問題時仍找得到）。 */

  /** HTTP status → 三語一句（reorder 的 400/409 有更精確的說法，由呼叫端先攔） */
  function errorText(err) {
    const s = Number(err?.status) || 0
    if (s === 400) return t('common.errValidation')
    if (s === 404) return t('common.errNotFound')
    if (s === 409) return t('common.errConflict')
    if (s === 429) return m.rateLimited
    if (s >= 500) return t('common.errServer')
    if (s === 0) return t('common.errNetwork') // status 0＝逾時／連線失敗（見 client.js）
    return t('common.errUnknown')
  }

  /** 後端原文（與主訊息重複時不顯示） */
  function errorDetail(err) {
    const s = String(err?.message ?? '').trim()
    return s && s !== errorText(err) ? s : ''
  }

  /** 欄位錯誤：後端給的是機器碼（'invalid'／'required'），換成本頁既有的三語訊息 */
  const FIELD_MESSAGES = $derived({
    startTime: m.timeInvalid,
    endTime: m.timeInvalid,
    url: m.idInvalid,
    segmentNo: m.segmentRange,
    trackNo: m.startTrackRange,
    count: m.countRange,
    canonicalName: m.aliasCanonicalRequired,
    aliasValue: m.aliasValueRequired,
  })

  function localizedFieldErrors(err) {
    const out = {}
    for (const key of Object.keys(fieldErrorMap(err))) {
      out[key] = FIELD_MESSAGES[key] ?? t('common.errField')
    }
    return out
  }

  function handleError(err) {
    fieldErrors = localizedFieldErrors(err)
    formError = errorText(err)
    formErrorDetail = errorDetail(err)
    formErrorDetailFor = formError
  }

  /* ---------- 編輯：PUT composite key ---------- */
  async function save() {
    if (saving || !editing) return
    saving = true
    formError = ''
    fieldErrors = {}
    try {
      const note = nullIfBlank(form.note)
      const seg = editing.segmentNo ?? 1

      // 開始/結束時間：h:mm:ss / m:ss / 秒 → 秒；空＝null；格式與範圍都擋在前端。
      // 走與批次同一支 draftSeconds（範圍 0~360000 與後端 PUT 驗證一致）——原本這裡只用
      // parseHmsToSeconds 擋格式，`400000` 這種超範圍值會過關，使用者看到的是後端回的
      // 原字串 "invalid"（fieldErrorMap 直出），而不是本頁的三語訊息。
      const startTime = draftSeconds(form.startTime)
      const endTime = draftSeconds(form.endTime)
      const timeErrs = {}
      if (Number.isNaN(startTime)) timeErrs.startTime = m.timeInvalid
      if (Number.isNaN(endTime)) timeErrs.endTime = m.timeInvalid
      if (Object.keys(timeErrs).length) {
        fieldErrors = timeErrs
        return
      }

      await apiPut(
        `/api/setlist/${encodeURIComponent(editing.streamID)}/${seg}/${editing.trackNo}`,
        { songID: form.songID ?? null, note, startTime, endTime },
      )
      // 回應可能是 setlist_ori 原始 row（缺 join 欄位），本地自行組 VIEW 形狀
      const song = form.songID != null ? songIndex.map.get(form.songID) : null
      await setlist.applyLocalUpdate({
        streamID: editing.streamID,
        segmentNo: seg,
        trackNo: editing.trackNo,
        songID: form.songID ?? null,
        note,
        startTime,
        endTime,
        YTLink: buildYTLink(editing.streamID, startTime),
        songName: song?.songName ?? null,
        songNameEn: song?.songNameEn ?? null,
        artist: song?.artist ?? null,
        artistEn: song?.artistEn ?? null,
      })
      drawerOpen = false
    } catch (err) {
      handleError(err)
    } finally {
      saving = false
    }
  }

  async function remove() {
    if (!editing || deleting) return
    deleting = true
    deleteError = ''
    try {
      const seg = editing.segmentNo ?? 1
      await apiDelete(
        `/api/setlist/${encodeURIComponent(editing.streamID)}/${seg}/${editing.trackNo}`,
      )
      await setlist.applyLocalDelete(editing)
      deleteOpen = false
      drawerOpen = false
    } catch (err) {
      deleteError = errorText(err)
    } finally {
      deleting = false
    }
  }

  /* ---------- 批次新增 ---------- */
  /* 數字欄的界線（三處共用：對位、prefill、payload）
     - segmentNo：段落號（實際資料只到個位數，上界取 DB TINYINT UNSIGNED 級別）
     - trackNo：reorder 端點用 100000 當「高位偏移暫存區」，段落內出現 ≥ 100000 的列
       會讓整段永遠無法重排（後端直接 400），所以曲序上界必須 < 100000
     - count：一次最多 50 列（批次 POST 上限 200，這裡保守） */
  const SEG_MAX = 255
  const TRACK_MAX = 99999
  const COUNT_MAX = 50

  /**
   * 數字欄正規化：整數且落在 [min, max] 才回傳該整數，否則 null（＝不合法）。
   * ⚠️ **絕不可退回 `Number(v) || fallback`**（本檔原本三處都是這樣寫，實測會出事）：
   *   - `1.5` 原樣通過 → 對位鍵拿 1.5 去 `segmentExisting.get()` 必定 miss ⇒ 撞既有列的
   *     草稿列不會 prefill、也不標「既有」，送出後 MySQL 把 1.5 四捨五入落回整數列，
   *     那一列的曲目／時間戳／備註被全欄覆寫（全覆寫語意，無 COALESCE 保護）
   *   - 負數 → 整批 500；`1e5` → trackNo ≥ 100000，該段從此無法 reorder
   */
  function intInRange(v, min, max) {
    if (v === '' || v == null) return null
    const n = Number(v)
    return Number.isInteger(n) && n >= min && n <= max ? n : null
  }

  /** 正規化後的段落／起始曲序／列數（null＝不合法）。
   *  對位（alignKey/segmentExisting）、prefill（makeDraft）、payload 一律只准用這三個值——
   *  「對位用 1.5、寫入用四捨五入」的分裂就是上面那個覆寫既有資料的 bug 的成因。 */
  const batchSeg = $derived(intInRange(batch.segmentNo, 1, SEG_MAX))
  const batchStart = $derived(intInRange(batch.startTrack, 1, TRACK_MAX))
  const batchCount = $derived(intInRange(batch.count, 1, COUNT_MAX))

  /**
   * 三個數字欄的驗證（「產生草稿列」與「儲存」共用同一支——兩個出口擋的條件必須一致）。
   * @param {number} rowCount 這一輪實際會寫入的列數（產生草稿＝曲數欄；送出＝實際草稿列數）
   * @returns {Record<string, string>} 欄位 → 訊息（空物件＝通過）
   */
  function batchNumberErrors(rowCount) {
    const errs = {}
    if (batchSeg == null) errs.segmentNo = m.segmentRange
    if (batchStart == null) errs.startTrack = m.startTrackRange
    if (batchCount == null) errs.count = m.countRange
    // 上界聯動：最後一首（start + 列數 - 1）也必須 ≤ TRACK_MAX，否則寫進去的列無法 reorder
    if (batchStart != null && Number.isInteger(rowCount) && rowCount > 0) {
      if (batchStart + rowCount - 1 > TRACK_MAX) errs.startTrack = m.trackOverflow
    }
    return errs
  }

  /**
   * 該場該段的既有列：trackNo → row。
   * 用途兩個：建議起始曲序（max+1），以及草稿列撞到既有 trackNo 時 **prefill 既有內容**。
   *
   * 批次＝所見即所得的整段狀態替換（用戶裁示 2026-08-14）：後端 ON DUPLICATE 對
   * songID/note/startTime/endTime 一律無條件覆寫，**防丟資料完全靠這份 prefill**——
   * 既有的曲目／時間戳／備註直接進 value（看得到、可改可留），清空欄位＝真的清空。
   * ⚠️ 它讀的是 `setlist.rows`（頁面只載一次的快取），新鮮度由下方 `batchFreshPhase` 那組
   *    機制保證（開表單先 refreshMonth、送出前再比對一次），不可繞過。
   */
  const segmentExisting = $derived.by(() => {
    const map = new Map()
    // 段落號不合法時回空 map：不猜（舊寫法 `Number(x) || 1` 會拿段落 1 的既有列去 prefill
    // 使用者其實打錯的段落，「既有」標記指向錯的一段比沒有標記更危險）
    if (!batchStreamID || batchSeg == null) return map
    const seg = batchSeg
    for (const r of setlist.rows) {
      if (r.streamID !== batchStreamID) continue
      if ((r.segmentNo ?? 1) !== seg) continue
      map.set(Number(r.trackNo), r)
    }
    return map
  })

  /** 建議起始曲序：該場該段既有最大 trackNo + 1 */
  const suggestedStart = $derived.by(() => {
    let max = 0
    for (const n of segmentExisting.keys()) if (n > max) max = n
    return max + 1
  })

  let lastSuggestKey = ''
  $effect(() => {
    // 段落號不合法時整個跳過、連 key 都不更新（segmentExisting 是空的，建議值會退化成 1）：
    // 使用者把段落打錯又改回來（1 → 1.5 → 1）時 key 相同，起始曲序與已填的草稿不會被洗掉
    if (!batchStreamID || batchSeg == null) return
    const key = `${batchStreamID}/${batchSeg}`
    if (key === lastSuggestKey) return
    lastSuggestKey = key
    batch.startTrack = suggestedStart
  })

  /* ---------- 批次：既有列的新鮮度 ---------- */
  /**
   * ⚠️ 全覆寫語意下 prefill 是防丟資料的唯一屏障，而 `setlist.rows` 是頁面生命週期只載一次
   * 的快取——cron（EventBridge 歌單解析、留言回補時間戳）或他人在頁面開著期間寫進來的列
   * 根本不在快取裡：草稿列會顯示成全空，送出就把那幾欄靜默洗成 NULL（無任何提示）。
   * 因此兩道防線：
   *   a) 認得場次後先 `refreshMonth`，**刷新完成前不產生草稿列**；失敗＝不給產生（只能重試）。
   *   b) 送出前再 `refreshMonth` 一次，與「產生草稿列當下的既有列簽章」比對，
   *      有差異就擋下並要求重產（重產會丟掉未送出的輸入——資料安全＞輸入保留）。
   * 成本是每次開表單／每次送出各一發單月端點，可接受。
   */
  let batchFreshPhase = $state('idle') // 'idle'（尚無有效場次）| 'loading' | 'ready' | 'error'
  /** 已啟動刷新的 streamID（非 reactive，純粹擋 effect 重跑） */
  let batchFreshTarget = ''
  /** 產生草稿列當下、該段既有列的簽章：trackNo → JSON([songID, note, startTime, endTime]) */
  let batchExistingSig = new Map()

  /** 這場所屬的月度 bucket（refreshMonth 的單位）；不留檔場（time 為 null）＝ 'none' */
  const batchMonth = $derived(batchStream ? monthOf(batchStream) : null)

  /** 目前該段既有列的簽章快照（比對用；四欄＝批次會覆寫的全部欄位） */
  function segmentSig() {
    const map = new Map()
    for (const [no, r] of segmentExisting) {
      map.set(
        no,
        JSON.stringify([r.songID ?? null, r.note ?? null, r.startTime ?? null, r.endTime ?? null]),
      )
    }
    return map
  }

  function sameSig(a, b) {
    if (a.size !== b.size) return false
    for (const [k, v] of a) if (b.get(k) !== v) return false
    return true
  }

  /** 重抓該場所屬月份；期間換了場次就丟棄本輪結果（新的一輪 effect 會自己跑） */
  async function refreshBatchMonth() {
    const sid = batchStreamID
    const month = batchMonth
    if (!sid || !month) return
    batchFreshPhase = 'loading'
    const staleSuggestion = suggestedStart // 刷新前（舊快取）算出的建議起始曲序
    try {
      await setlist.refreshMonth(month)
      if (batchStreamID !== sid) return
      batchFreshPhase = 'ready'
      // 已有草稿列（中途換場次／換段落）＝ 那些 prefill 出自舊快取，依新鮮資料整批重灌；
      // 還沒產生草稿列時只更新建議起始曲序（cron 可能已經把最大 trackNo 推上去了），
      // 但使用者已自己改過就不搶——只覆蓋「還是刷新前那個建議值」的情況
      if (batch.drafts.length) regenerateDrafts()
      else if (batchStart === staleSuggestion) batch.startTrack = suggestedStart
    } catch (err) {
      if (batchStreamID !== sid) return
      batchFreshPhase = 'error'
      console.warn('[setlist] 批次表單取得該月最新資料失敗', err)
    }
  }

  // 認得場次就刷新一次（?add= 預填與手貼網址走同一條路；換場次＝再刷一次）
  $effect(() => {
    if (!drawerOpen || mode !== 'batch') return
    const sid = batchStream ? batchStreamID : null
    if (!sid) {
      // 場次還沒填／不在直播列表：回到 idle，不留著上一場的 ready
      batchFreshTarget = ''
      batchFreshPhase = 'idle'
      return
    }
    if (batchFreshTarget === sid) return
    batchFreshTarget = sid
    refreshBatchMonth()
  })

  /** 一列草稿：撞到既有 trackNo 就整列帶入既有值（時間戳轉成 h:mm:ss 字串），否則全空 */
  function makeDraft(trackNo) {
    const prev = segmentExisting.get(trackNo)
    return {
      trackNo,
      songID: prev?.songID ?? null,
      note: prev?.note ?? '',
      startTime: prev?.startTime != null ? secondsToHms(prev.startTime) : '',
      endTime: prev?.endTime != null ? secondsToHms(prev.endTime) : '',
    }
  }

  /** 對位鍵：這三者任一改變，「草稿第 i 列 ↔ 哪一列既有資料」的對應就換人了。
   *  段落／曲序不合法時為 null＝「對位未定義」：此時不動草稿（產生與送出兩個出口都已擋下，
   *  值改回原本的合法值時 key 相同、也不會白白重灌一次把輸入丟掉）。 */
  const alignKey = $derived(
    batchSeg == null || batchStart == null
      ? null
      : `${batchStreamID ?? ''}/${batchSeg}/${batchStart}`,
  )

  /**
   * 對位變更 → 整批重新編號並重灌 prefill（使用者尚未送出的輸入會被捨棄）。
   * 理由：全覆寫語意下留著舊輸入更危險——那些值原本對應的是別列，畫面上卻長得像
   * 「這一列現在的內容」，不察覺送出就把 A 列的舊值寫進 B 列。對位一變舊輸入即失義，
   * 整批依新對位重來是唯一能維持「所見＝將寫入」的作法。
   */
  let lastAlignKey = ''
  $effect(() => {
    const key = alignKey
    if (key == null || key === lastAlignKey) return // null＝對位未定義（不合法輸入），草稿原封不動
    lastAlignKey = key
    if (!batch.drafts.length) return
    // 讀 length 之外不碰舊列：重灌＝依新對位重建（寫回 drafts 會讓本 effect 再跑一次，
    // 但 key 已相同、上面就 return 了，不會遞迴）
    regenerateDrafts()
  })

  /** 依目前對位重建全部草稿列（prefill 重灌）＋同步既有列簽章（送出前比對的基準） */
  function regenerateDrafts() {
    const start = batchStart
    if (start == null) return // 對位未定義：不重編（呼叫端只在 alignKey 有效或刷新後才進來）
    batch.drafts = batch.drafts.map((_, i) => makeDraft(start + i))
    batchExistingSig = segmentSig()
    draftErrors = {}
  }

  function generateDrafts() {
    fieldErrors = {}
    draftErrors = {}
    formError = '' // 重產草稿列＝上一輪的驗證結果全失效（紅框已清，訊息不該還留在上面）
    // 沒拿到最新的既有列就不給產生：舊快取上開出來的表單一送出＝靜默覆蓋（見 batchFreshPhase）
    if (batchFreshPhase !== 'ready') {
      formError = batchFreshPhase === 'error' ? m.batchCheckFailed : m.batchChecking
      return
    }
    // 段落／起始曲序／曲數三欄一起驗（與送出同一支 batchNumberErrors）
    const numErrs = batchNumberErrors(batchCount ?? 0)
    if (Object.keys(numErrs).length) {
      fieldErrors = numErrs
      return
    }
    const n = batchCount
    const start = batchStart
    batch.drafts = Array.from({ length: n }, (_, i) => makeDraft(start + i))
    batchExistingSig = segmentSig() // 這批 prefill 的基準狀態，送出前拿來比對有無被改動
    lastAlignKey = alignKey // 這批的對位基準（免得緊接著又被重灌一次）
  }

  /**
   * 時間欄 → 秒。空＝null（批次的 payload 帶 null＝清空既有值）；
   * 格式無效或超出後端允許範圍（0~360000 整數秒）→ NaN。
   * **批次草稿列與單列編輯共用這一支**（`save()` 也走它），範圍與後端 POST／PUT 驗證一致。
   */
  function draftSeconds(v) {
    const n = parseHmsToSeconds(v)
    if (n == null) return null
    if (!Number.isInteger(n) || n < 0 || n > 360000) return NaN
    return n
  }

  async function submitBatch() {
    if (saving) return
    formError = ''
    fieldErrors = {}
    draftErrors = {}

    if (!batchStreamID) {
      fieldErrors = { url: m.idInvalid }
      return
    }
    if (!batchStream) {
      formError = m.streamMissing
      return
    }
    if (!batch.drafts.length) {
      formError = m.noDrafts
      return
    }

    // 數字欄再驗一次（與「產生草稿列」同一支）：產生之後這三欄仍可被改動，
    // 而 payload 的 segmentNo 直接取自這裡——不合法就整批不送（欄位紅框＋訊息）。
    // 列數用實際草稿列數（曲數欄只在產生時決定長度，之後改它不會增減草稿列）。
    const numErrs = batchNumberErrors(batch.drafts.length)
    if (Object.keys(numErrs).length) {
      fieldErrors = numErrs
      return
    }
    const seg = batchSeg

    // 整批前置驗證：一列有問題就整批不送（後端是單一事務，錯了也是整批 rollback，
    // 與其讓 DB 丟通用錯誤訊息，不如在這裡點名是哪一首的哪一格）。
    //   曲目——`setlist_ori.songID` 是 NOT NULL＋FK(fk_setlist_songID)，沒選曲送出去
    //          會在 DB 層炸掉整批（不是寫成 NULL）。「未對應曲」的列在 setlist_ori
    //          根本不存在（matcher 的無戳防線是不建列），所以每列都必須有歌。
    //   時間——格式／範圍（0~360000 秒）與後端驗證一致。
    const rowErrs = {}
    const noSongTracks = []
    const badTimeTracks = []
    batch.drafts.forEach((d, i) => {
      const bad = {}
      if (d.songID == null) bad.songID = true
      if (Number.isNaN(draftSeconds(d.startTime))) bad.startTime = true
      if (Number.isNaN(draftSeconds(d.endTime))) bad.endTime = true
      if (!Object.keys(bad).length) return
      rowErrs[i] = bad
      if (bad.songID) noSongTracks.push(Number(d.trackNo))
      if (bad.startTime || bad.endTime) badTimeTracks.push(Number(d.trackNo))
    })
    if (noSongTracks.length || badTimeTracks.length) {
      draftErrors = rowErrs
      // 兩類同時發生就兩句都給——使用者一輪就能把該修的都修完（Alert 不吃 \n，用空白接）
      formError = [
        noSongTracks.length && m.songMissingRows.replace('{n}', noSongTracks.join(m.listSep)),
        badTimeTracks.length && m.timeInvalidRows.replace('{n}', badTimeTracks.join(m.listSep)),
      ]
        .filter(Boolean)
        .join(' ')
      return
    }

    // 所見即所得：每列都帶齊全欄位，空欄一律送 null＝清空既有值。
    // 「省略欄位」在全覆寫語意下沒有保留效果（後端 `note || null`、`startTime ?? null`
    // 照樣寫成 NULL），所以不做任何條件式省略——表單長什麼樣，DB 就變成什麼樣。
    // 例外只有 songID：NOT NULL 欄位，不存在「清空」，上面已擋掉沒選曲的列。
    // 0 秒是合法值：draftSeconds 回 0，用 `!= null` 判斷不會被當成空。
    const payload = batch.drafts.map((d) => ({
      streamID: batchStreamID,
      segmentNo: seg,
      trackNo: Number(d.trackNo),
      songID: d.songID ?? null,
      note: nullIfBlank(d.note),
      startTime: draftSeconds(d.startTime),
      endTime: draftSeconds(d.endTime),
    }))

    saving = true
    try {
      // 送出前重驗（防線 b，見 batchFreshPhase 註解）：表單開著的期間 cron／他人可能已寫入這段，
      // 沿用舊 prefill 送出＝把那些值靜默洗掉。重抓該月後與產生草稿時的簽章比對，不一致就不送。
      try {
        await setlist.refreshMonth(batchMonth)
      } catch (err) {
        console.warn('[setlist] 批次送出前的重新確認失敗', err)
        formError = m.batchRecheckFailed
        return
      }
      if (!sameSig(batchExistingSig, segmentSig())) {
        formError = m.batchStale
        return
      }

      // 陣列一次送出（≤200）＝ rate limit 只算 1 次
      const res = await createSetlistEntry(payload)

      // 回應優先於 payload：全覆寫下 payload 已等於真值，但 DB 回來的 row 才是最終狀態
      // （型別正規化、觸發器/預設值、以及與並發寫入的實際結果）——能拿就以它為準
      let created = null
      if (Array.isArray(res)) created = res
      else if (res && typeof res === 'object') {
        if (Array.isArray(res.entries)) created = res.entries // 現行批次信封：{message, entries}
        else if (Array.isArray(res.created)) created = res.created
        else if (Array.isArray(res.rows)) created = res.rows
        else if (res.streamID) created = [res]
      }

      const rows = (created ?? payload).map((ori) => hydrateSetlistRow(ori))
      if (typeof setlist.applyLocalBatch === 'function') {
        // store 端一次寫入（自行依 key 分 insert/update）：50 列不再是 50 次
        // republish + IndexedDB persist
        await setlist.applyLocalBatch(rows)
      } else {
        // 相容分支：`applyLocalBatch` 尚未上線（store 端另一 session 正在實作並 export）時，
        // 沿用原本的逐列迴圈。store 端上線後這個 else 可以直接刪掉。
        const existing = new Set(setlist.rows.map((r) => setlistKeyOf(r)))
        for (const row of rows) {
          if (existing.has(setlistKeyOf(row))) await setlist.applyLocalUpdate(row)
          else await setlist.applyLocalInsert(row)
        }
      }
      drawerOpen = false
    } catch (err) {
      handleError(err)
    } finally {
      saving = false
    }
  }
</script>

<Page title={t('page.setlist')} {subtitle} wide>
  {#snippet toolbar()}
    <SyncStatus store={setlist} />
  {/snippet}

  <Toolbar>
    <!-- key：SearchBox 保有自己的 draft，程式化改寫 query 時要重建才會顯示新值 -->
    {#key searchSeq}
      <SearchBox
        bind:value={query}
        placeholder={m.searchPlaceholder}
        helpFields={searchHelp.fields}
        helpExamples={searchHelp.examples}
      />
    {/key}

    <select
      class="rounded-md border border-berry-border bg-berry-bg-3 px-2 py-1.5 text-sm text-berry-fg outline-none focus:border-[var(--berry-primary)]"
      aria-label={t('field.time')}
      bind:value={month}
    >
      <option value="">{m.allMonths}</option>
      {#if monthGroups.hasNone}
        <option value="none">{m.noArchive}</option>
      {/if}
      {#each monthGroups.years as [year, list] (year)}
        <optgroup label={year}>
          {#each list as mo (mo)}
            <option value={mo}>{monthLabel(mo)}</option>
          {/each}
        </optgroup>
      {/each}
    </select>

    {#snippet actions()}
      <!-- 手機唯讀：條件渲染（CSS hidden 會被 Button 的 inline-flex 蓋掉——鐵則 2） -->
      {#if !isMobile}
        <Button variant="primary" onclick={() => openBatch()}>
          <span class="text-base leading-none">＋</span>
          {t('common.add')}
        </Button>
      {/if}
      <!-- 緊湊顯示只作用在桌面表格（手機是卡片），所以手機不出這顆鈕 -->
      {#if !isMobile}
        <DensityToggle />
      {/if}
      <DownloadMenu rows={view} cols={exportCols} basename="setlist" />
    {/snippet}
  </Toolbar>

  <!-- 曲目精確過濾（?songID= 導進來）：搜尋框看不到這個條件，所以用 chip 明示並提供清除 -->
  {#if songFilter != null}
    <div class="mb-3 -mt-0.5 flex flex-wrap items-center gap-1.5">
      <span
        class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm leading-none"
        style="background: var(--berry-subtle-bg); border-color: var(--berry-subtle-border); color: var(--berry-text-emphasis)"
      >
        {m.songFilterChip.replace('{name}', songFilterName)}
        <button
          type="button"
          class="rounded-full leading-none opacity-70 transition-opacity hover:opacity-100"
          aria-label={m.songFilterClear}
          title={m.songFilterClear}
          onclick={() => (songFilter = null)}
        >
          ✕
        </button>
      </span>
    </div>
  {/if}

  <DataTable
    rows={view}
    {columns}
    keyOf={(r) => setlistKeyOf(r)}
    rowHeight={density.compact ? COMPACT_ROW_H : 64}
    mobileRowHeight={110}
    minWidth={960}
    {sort}
    onsort={(s) => (sort = s)}
    columnFilters={colFilters}
    onfilterchange={(next) => (colFilters = next)}
    onedit={openEdit}
    loading={setlist.loading}
    loadingText={m.loadingBig}
  >
    {#snippet cell(row, col)}
      {#if col.key === 'stream'}
        {@const link = safeYTLink(row)}
        {#if link}
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            class="truncate no-underline tabular-nums hover:underline"
            title={row.streamTitle || undefined}
          >
            {row.time ? formatDate(row.time) : m.noArchive}
          </a>
        {:else}
          <span class="truncate tabular-nums" title={row.streamTitle || undefined}>
            {row.time ? formatDate(row.time) : m.noArchive}
          </span>
        {/if}
      {:else if col.key === 'segmentNo'}
        <span class="text-berry-fg-3 tabular-nums">{row.segmentNo ?? 1}</span>
      {:else if col.key === 'trackNo'}
        <span class="text-berry-fg-2 tabular-nums">{row.trackNo}</span>
      {:else if col.key === 'songName'}
        <BiText
          main={row.songName}
          sub={row.songNameEn}
          compact={density.compact}
          fallback={m.unmatched}
        />
      {:else if col.key === 'artist'}
        <BiText
          main={row.artist}
          sub={row.artistEn}
          compact={density.compact}
          mainClass="text-berry-fg-2"
        />
      {:else if col.key === 'duration'}
        <span class="truncate text-sm text-berry-fg-3 tabular-nums">
          {durationOf(row.startTime, row.endTime)}
        </span>
      {:else}
        <span class="truncate text-berry-fg-2" title={row[col.key] || undefined}>
          {row[col.key] ?? ''}
        </span>
      {/if}
    {/snippet}

    {#snippet card(row)}
      <div class="flex h-full flex-col justify-center gap-0.5">
        <div class="truncate text-sm">
          <span class="text-berry-fg-3 tabular-nums">{row.segmentNo ?? 1}-{row.trackNo}</span>
          <span class="ml-1.5">{row.songName ?? m.unmatched}</span>
        </div>
        {#if row.artist}
          <div class="truncate text-sm text-berry-fg-2">{row.artist}</div>
        {/if}
        <div class="truncate text-sm text-berry-fg-3 tabular-nums">
          {row.time ? formatDate(row.time) : m.noArchive}
          {#if row.streamTitle}· {row.streamTitle}{/if}
        </div>
      </div>
    {/snippet}
  </DataTable>
</Page>

<Drawer
  open={drawerOpen}
  title={mode === 'edit' ? m.editTitle
    : mode === 'reorder' ? reorderTitle
    : mode === 'alias' ? m.aliasTitle
    : m.addTitle}
  subtitle={mode === 'edit' && editing
    ? `${editing.streamID} · ${editing.segmentNo ?? 1}-${editing.trackNo}`
    : mode === 'reorder' && reorderCtx
      ? reorderCtx.streamTitle
      : mode === 'alias' && editing
        ? `${editing.segmentNo ?? 1}-${editing.trackNo} · ${editing.songName ?? m.unmatched}`
        : ''}
  width={mode === 'batch' ? '720px' : mode === 'reorder' ? '520px' : '460px'}
  focusSeq={drawerSeq}
  onclose={requestClose}
>
  {#key drawerSeq}
    {#if formError}
      <Alert>
        {formError}
        {#if formErrorDetail && formError === formErrorDetailFor}
          <div class="mt-1 text-sm opacity-70">{formErrorDetail}</div>
        {/if}
        {#if reorderStale}
          <div class="mt-2">
            <Button onclick={reloadSegment} disabled={saving}>{t('common.reload')}</Button>
          </div>
        {/if}
      </Alert>
    {/if}

    {#if mode === 'edit' && editing}
      <div class="mb-4 rounded-md border border-berry-border bg-berry-bg-3 px-3 py-2 text-sm text-berry-fg-2">
        <div class="truncate">{editing.streamTitle ?? editing.streamID}</div>
        <div class="mt-0.5 text-berry-fg-3 tabular-nums">
          {editing.time ? formatDateTime(editing.time) : m.noArchive}
          {#if editing.startTime != null}
            · {secondsToHms(editing.startTime)}{#if editing.endTime != null}–{secondsToHms(editing.endTime)}{/if}
          {/if}
        </div>
      </div>

      <Field label={m.pickSong} hint={m.pickSongHint} error={fieldErrors.songID} forId="setlist-song">
        <Combobox
          id="setlist-song"
          options={songOptions}
          value={form.songID}
          invalid={!!fieldErrors.songID}
          placeholder={m.pickSong}
          onselect={(o) => (form.songID = o ? o.id : null)}
        />
      </Field>

      <div class="grid grid-cols-2 gap-3">
        <Field label={m.startLabel} error={fieldErrors.startTime} forId="setlist-start">
          <TextInput
            id="setlist-start"
            bind:value={form.startTime}
            placeholder="1:23:45"
            invalid={!!fieldErrors.startTime}
          />
        </Field>
        <Field label={m.endLabel} error={fieldErrors.endTime} forId="setlist-end">
          <TextInput
            id="setlist-end"
            bind:value={form.endTime}
            placeholder="1:27:30"
            invalid={!!fieldErrors.endTime}
          />
        </Field>
      </div>
      <p class="-mt-2 mb-3.5 text-sm text-berry-fg-3">{m.timeHint}</p>

      <!-- 不變量：結束時間 ≥ 開始時間。矛盾只警告不擋（同 reorder 面板的時間戳矛盾警告） -->
      {#if editTimeConflict}
        <Alert kind="warn">⚠️ {m.timeOrderWarn}</Alert>
      {/if}

      <Field label={t('field.note')} error={fieldErrors.note}>
        <TextInput multiline rows={3} bind:value={form.note} maxlength={1000} />
      </Field>
    {:else if mode === 'batch'}
      <Field label={m.urlLabel} hint={m.urlHint} error={fieldErrors.url} forId="setlist-url">
        <TextInput
          id="setlist-url"
          bind:value={batch.url}
          placeholder="https://www.youtube.com/watch?v=…"
          invalid={!!fieldErrors.url}
        />
      </Field>

      {#if batchStreamID}
        <div class="mb-3.5 rounded-md border px-3 py-2 text-sm"
          style={batchStream
            ? 'border-color: var(--berry-border); background: var(--berry-bg-3); color: var(--berry-fg-2)'
            : 'border-color: var(--berry-subtle-border); background: var(--berry-subtle-bg); color: var(--berry-text-emphasis)'}
        >
          <span class="font-mono">{batchStreamID}</span>
          {#if batchStream}
            <div class="mt-0.5 truncate">{batchStream.title}</div>
            <div class="text-berry-fg-3 tabular-nums">{formatDateTime(batchStream.time)}</div>
          {:else}
            <div class="mt-0.5">{m.streamMissing}</div>
          {/if}
        </div>
      {/if}

      <!-- 既有列的新鮮度（見 batchFreshPhase）：確認完成前不給產生草稿列，失敗只能重試——
           舊快取上開出來的表單一送出，就會把 cron／他人剛寫入的曲目與時間戳靜默洗掉 -->
      {#if batchStream && batchFreshPhase !== 'ready'}
        {#if batchFreshPhase === 'error'}
          <Alert>
            {m.batchCheckFailed}
            <div class="mt-2">
              <Button onclick={refreshBatchMonth} disabled={saving}>{t('common.reload')}</Button>
            </div>
          </Alert>
        {:else}
          <div class="mb-3.5 flex items-center gap-2 text-sm text-berry-fg-3" role="status">
            <span class="h-3.5 w-3.5 shrink-0 animate-pulse rounded-full bg-berry-bg-3"></span>
            {m.batchChecking}
          </div>
        {/if}
      {/if}

      <!-- 三欄都會被驗證（整數＋範圍＋上界聯動，見 batchNumberErrors）：不合法時紅框＋訊息，
           「產生草稿列」與「儲存」都擋——非整數的段落／曲序會讓 prefill 對位全 miss，
           送出後由 MySQL 四捨五入落到整數列，把那一列的既有資料全欄覆寫 -->
      <div class="grid grid-cols-3 gap-3">
        <Field label={m.segment} error={fieldErrors.segmentNo} forId="setlist-seg">
          <TextInput
            id="setlist-seg"
            type="number"
            min="1"
            max={SEG_MAX}
            step="1"
            bind:value={batch.segmentNo}
            invalid={!!fieldErrors.segmentNo}
          />
        </Field>
        <Field label={m.startTrack} error={fieldErrors.startTrack} forId="setlist-track">
          <TextInput
            id="setlist-track"
            type="number"
            min="1"
            max={TRACK_MAX}
            step="1"
            bind:value={batch.startTrack}
            invalid={!!fieldErrors.startTrack}
          />
        </Field>
        <Field label={m.count} error={fieldErrors.count} forId="setlist-count">
          <TextInput
            id="setlist-count"
            type="number"
            min="1"
            max={COUNT_MAX}
            step="1"
            bind:value={batch.count}
            invalid={!!fieldErrors.count}
          />
        </Field>
      </div>

      <div class="mb-4 flex items-center gap-2">
        <Button onclick={generateDrafts} disabled={!batchStream || batchFreshPhase !== 'ready'}>
          {m.generate}
        </Button>
        <span class="text-sm text-berry-fg-3">{m.draftsHint}</span>
      </div>

      {#if batch.drafts.length}
        <div class="border-t border-berry-border pt-3">
          <p class="mb-2 text-sm text-berry-fg-3">{m.batchTimeHint}</p>

          <!-- 草稿列沒有 Field 標籤（一列五個控制項），欄位名走這一排表頭。
               flex-wrap＋同一組寬度：窄視窗（?add= 深連結在手機開）時表頭與草稿列在同一點折行，
               欄位不會被擠爛也不用橫向捲動容器（overflow 容器會把 Combobox 下拉裁掉） -->
          <div class="mb-1.5 flex flex-wrap items-center gap-2 text-sm text-berry-fg-3">
            <span class="w-10 shrink-0 text-right">#</span>
            <span class="min-w-0 flex-1 basis-56">{m.pickSong}</span>
            <span class="w-24 shrink-0">{m.startLabel}</span>
            <span class="w-24 shrink-0">{m.endLabel}</span>
            <span class="w-28 shrink-0">{t('field.note')}</span>
          </div>

          <div class="space-y-2">
            {#each batch.drafts as draft, i (i)}
              <!-- 撞既有列：內容已 prefill 進 value（見 makeDraft），這裡只標「既有」讓使用者
                   知道這列是覆寫而非新增——全空的既有列（未對應曲、無戳無備註）光看欄位分辨不出來。
                   時間欄刻意不給 placeholder：空欄在全覆寫下就是「清空」，灰字舊值會誤導成保留。 -->
              {@const prev = segmentExisting.get(Number(draft.trackNo))}
              <div class="flex flex-wrap items-start gap-2">
                <div class="w-10 shrink-0 pt-2 text-right">
                  <div class="text-sm text-berry-fg-3 tabular-nums">{draft.trackNo}</div>
                  {#if prev}
                    <div class="text-[10px] leading-tight text-berry-fg-3">{m.existingMark}</div>
                  {/if}
                </div>
                <div class="min-w-0 flex-1 basis-56">
                  <Combobox
                    options={songOptions}
                    value={draft.songID}
                    placeholder={m.pickSong}
                    invalid={!!draftErrors[i]?.songID}
                    onselect={(o) => (batch.drafts[i].songID = o ? o.id : null)}
                  />
                </div>
                <div class="w-24 shrink-0">
                  <TextInput
                    class="tabular-nums"
                    bind:value={batch.drafts[i].startTime}
                    invalid={!!draftErrors[i]?.startTime}
                  />
                </div>
                <div class="w-24 shrink-0">
                  <TextInput
                    class="tabular-nums"
                    bind:value={batch.drafts[i].endTime}
                    invalid={!!draftErrors[i]?.endTime}
                  />
                </div>
                <div class="w-28 shrink-0">
                  <TextInput bind:value={batch.drafts[i].note} placeholder={t('field.note')} maxlength={1000} />
                </div>
              </div>
            {/each}
          </div>
        </div>
      {:else}
        <p class="text-sm text-berry-fg-3">{m.noDrafts}</p>
      {/if}
    {:else if mode === 'reorder'}
      <p class="mb-3 text-sm text-berry-fg-3">{m.reorderHint}</p>

      {#if reorderDraft.length <= 1}
        <p class="text-sm text-berry-fg-3">{m.reorderSingle}</p>
      {:else}
        <!-- 有戳的資料正確順序已寫在戳裡，一鍵排好即可（結果同樣進「變更高亮＋儲存順序」流程） -->
        <div class="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <Button onclick={sortDraftByTime} disabled={saving || reorderTimedCount < 2}>
            {m.sortByTime}
          </Button>
          <!-- 停用時這行說明「為什麼不能按」，不另外掛 title 重複同一句 -->
          <span class="text-sm text-berry-fg-3">
            {reorderTimedCount < 2 ? m.sortByTimeNone : m.sortByTimeHint}
          </span>
        </div>

        <!-- 不變量：trackNo 順序 ≡ 時間戳順序。矛盾只警告不擋（留特殊場景餘地） -->
        {#if reorderConflict}
          <Alert kind="warn">
            <div class="font-medium">⚠️ {m.timeConflict}</div>
            <div class="mt-0.5">{m.timeConflictHint}</div>
          </Alert>
        {/if}

        <!-- keyed each：拖曳/上下移時保留節點，焦點才不會掉 -->
        <ul class="space-y-1.5">
          {#each reorderDraft as row, i (setlistKeyOf(row))}
            {@const moved = Number(row.trackNo) !== Number(reorderOriginal[i])}
            {@const subline = reorderSubline(row)}
            <li
              draggable="true"
              ondragstart={(e) => onDragStart(i, e)}
              ondragover={(e) => onDragOver(i, e)}
              ondragend={() => (dragIndex = -1)}
              ondrop={(e) => {
                e.preventDefault()
                dragIndex = -1
              }}
              class="flex items-center gap-2 rounded-md border px-2 py-1.5 {dragIndex === i
                ? 'opacity-60'
                : ''}"
              style={moved
                ? 'border-color: var(--berry-subtle-border); background: var(--berry-subtle-bg)'
                : 'border-color: var(--berry-border); background: var(--berry-bg-3)'}
            >
              <span class="cursor-grab select-none text-berry-fg-3" aria-hidden="true">⠿</span>
              <span
                class="w-6 shrink-0 text-right text-sm font-medium tabular-nums"
                style={moved ? 'color: var(--berry-text-emphasis)' : ''}
              >
                {i + 1}
              </span>

              <div class="min-w-0 flex-1">
                <div class="truncate text-sm" title={row.songName || undefined}>
                  {row.songName ?? m.unmatched}
                </div>
                {#if subline}
                  <div class="truncate text-sm text-berry-fg-3 tabular-nums" title={subline}>
                    {subline}
                  </div>
                {/if}
              </div>

              {#if moved}
                <span class="shrink-0 text-sm tabular-nums" style="color: var(--berry-text-emphasis)">
                  {m.wasTrack.replace('{n}', String(row.trackNo))}
                </span>
              {/if}

              <div class="flex shrink-0 items-center gap-1">
                <Button
                  size="icon"
                  ariaLabel={m.moveUp}
                  title={m.moveUp}
                  disabled={i === 0}
                  onclick={() => moveRow(i, -1)}
                >
                  <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M12 19V5M5 12l7-7 7 7" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </Button>
                <Button
                  size="icon"
                  ariaLabel={m.moveDown}
                  title={m.moveDown}
                  disabled={i === reorderDraft.length - 1}
                  onclick={() => moveRow(i, 1)}
                >
                  <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M12 5v14M5 12l7 7 7-7" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </Button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    {:else if mode === 'alias' && editing}
      <p class="mb-3 text-sm text-berry-fg-3">{m.aliasHint}</p>

      {#if aliasResult}
        <Alert kind={aliasAlsoBound ? 'info' : 'success'}>{aliasResult}</Alert>
      {/if}

      <Field label={t('field.aliasType')}>
        <div class="flex gap-2">
          {#each ['title', 'artist'] as type (type)}
            <button
              type="button"
              class="rounded-md border px-3 py-1.5 text-sm transition-colors"
              style={aliasForm.aliasType === type
                ? 'background: var(--berry-subtle-bg); border-color: var(--berry-subtle-border); color: var(--berry-text-emphasis)'
                : 'background: var(--berry-bg-3); border-color: var(--berry-border)'}
              onclick={() => setAliasType(type)}
            >
              {type === 'title' ? m.aliasTypeTitle : m.aliasTypeArtist}
            </button>
          {/each}
        </div>
      </Field>

      {#if aliasForm.aliasType === 'title'}
        <Field
          label={t('field.canonicalName')}
          required
          hint={m.aliasCanonicalTitleHint}
          error={fieldErrors.canonicalName}
          forId="setlist-alias-song"
        >
          {#if aliasPicking}
            <Combobox
              id="setlist-alias-song"
              options={songOptions}
              value={aliasForm.songID}
              placeholder={m.pickSong}
              invalid={!!fieldErrors.canonicalName}
              onselect={pickAliasSong}
            />
          {:else}
            <!-- 正式名稱＝該列對應的歌曲（唯讀）；要指到別首歌時才展開選歌下拉 -->
            <div class="flex items-center gap-2">
              <div class="min-w-0 flex-1">
                <TextInput value={aliasForm.canonicalName} readonly class="text-berry-fg-2" />
              </div>
              <Button onclick={() => (aliasPicking = true)}>{m.aliasPickSong}</Button>
            </div>
            {#if aliasForm.songID != null}
              <p class="mt-1 font-mono text-sm text-berry-fg-3">songID #{aliasForm.songID}</p>
            {/if}
          {/if}
        </Field>
      {:else}
        <datalist id="setlist-artist-suggestions">
          {#each artistSuggestions as a (a)}
            <option value={a}></option>
          {/each}
        </datalist>

        <Field
          label={t('field.canonicalName')}
          required
          hint={m.aliasCanonicalArtistHint}
          error={fieldErrors.canonicalName}
          forId="setlist-alias-canonical"
        >
          <TextInput
            id="setlist-alias-canonical"
            bind:value={aliasForm.canonicalName}
            maxlength={500}
            list="setlist-artist-suggestions"
            invalid={!!fieldErrors.canonicalName}
          />
        </Field>
      {/if}

      <Field
        label={t('field.aliasValue')}
        required
        hint={m.aliasValueHint}
        error={fieldErrors.aliasValue}
        forId="setlist-alias-value"
      >
        <TextInput
          id="setlist-alias-value"
          bind:value={aliasForm.aliasValue}
          maxlength={500}
          invalid={!!fieldErrors.aliasValue}
        />
      </Field>

      <Field label={t('field.note')} error={fieldErrors.note}>
        <TextInput multiline rows={2} bind:value={aliasForm.note} maxlength={500} />
      </Field>
    {/if}
  {/key}

  {#snippet footer()}
    {#if mode === 'edit'}
      <Button
        variant="danger"
        onclick={() => {
          deleteError = ''
          deleteOpen = true
        }}
      >
        {t('common.delete')}
      </Button>
      <!-- 手機唯讀裁示：曲序調整／新增別名只在桌面出現 -->
      {#if !isMobile}
        <Button onclick={requestAlias} disabled={saving}>{m.aliasOpen}</Button>
      {/if}
      {#if !isMobile && editingSegmentSize > 1}
        <Button onclick={requestReorder} disabled={saving}>{m.reorderOpen}</Button>
      {/if}
    {:else if mode === 'reorder'}
      <Button onclick={resetReorder} disabled={saving || !reorderDirty}>{m.reorderReset}</Button>
    {:else if mode === 'alias'}
      <Button onclick={requestBackToEdit} disabled={saving}>{m.aliasBack}</Button>
    {/if}
    <div class="flex-1"></div>
    <Button onclick={requestClose} disabled={saving}>{t('common.cancel')}</Button>
    {#if mode === 'edit'}
      <Button variant="primary" busy={saving} onclick={save}>{t('common.save')}</Button>
    {:else if mode === 'reorder'}
      <Button variant="primary" busy={saving} disabled={!reorderDirty} onclick={saveReorder}>
        {m.reorderSave}
      </Button>
    {:else if mode === 'alias'}
      <Button variant="primary" busy={saving} onclick={submitAlias}>{m.aliasSubmit}</Button>
    {:else}
      <Button
        variant="primary"
        busy={saving}
        disabled={!batch.drafts.length || !batchStream || batchFreshPhase !== 'ready'}
        onclick={submitBatch}
      >
        {t('common.save')}
      </Button>
    {/if}
  {/snippet}
</Drawer>

<ConfirmDialog
  open={discardOpen}
  title={m.discardTitle}
  message={m.discardMessage}
  confirmLabel={m.discardOk}
  onconfirm={forceClose}
  oncancel={() => (discardOpen = false)}
/>

<ConfirmDialog
  open={deleteOpen}
  title={m.deleteTitle}
  message={m.deleteMessage
    .replace('{seg}', String(editing?.segmentNo ?? 1))
    .replace('{track}', String(editing?.trackNo ?? ''))
    .replace('{name}', editing?.songName ?? '')}
  confirmLabel={t('common.delete')}
  busy={deleting}
  error={deleteError}
  onconfirm={remove}
  oncancel={() => (deleteOpen = false)}
/>
