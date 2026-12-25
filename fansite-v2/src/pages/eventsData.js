// 站外演出（Events）資料 —— 唯讀資料模組（比照 discographyData.js）
//
// 收什麼：**沒有 YouTube 影片可以連過去的演出**——實體活動、別人主辦的 Live、付費配信。
// 不收什麼：有 YouTube 影片的場次（即使在別人的頻道）。那種進直播列表＋一般歌單，
//           連結能直接跳到時間點，也會算進演唱次數（例：2025-08-09 #サマーロックVフェス）。
// 這裡的曲目**不進資料庫**，所以不計入歌單頁、分析頁、音樂作品頁的「唱過幾次」
// （用戶裁示 2026-12-25：獨立分頁、不算進次數）。
//
// 來源優先序：本人貼文（演出當天公布的歌單）＞ 主辦方公布的歌單／公告（日期、場地、出演者）
//            ＞ 粉絲整理（看存檔對過時間點的那種）＞ 粉絲 wiki 的全曲清單（wiki 有把日期記錯的
//              前科——Vivid One 記成 12/13，實際是 12/12；曲序也不一定是實際順序）。
// **每一場的曲目來源都要附連結**（sources），讓訪客能自己點過去核對（用戶要求 2026-12-25）。
// 查不到的欄位留空（null／空陣列），**不要猜**；頁面對空欄位不顯示那一列。
//
// 欄位：
//   id         錨點用的 slug（頁面上是卡片的 id，可用 /events#<id> 直達）。日期＋活動名，不要改
//   date       YYYY-MM-DD，演出地（日本）當天的日期——是固定的曆日，不做時區換算
//   title      活動名（原文，不翻譯）
//   venue      場地（原文）
//   organizer  主辦（原文）
//   cast       同場出演者（不含本人、原文）。出演者很多的活動不逐一列（見該筆的 notes）
//   guests     特別來賓（原文）
//   online     true＝有線上配信或事後存檔可看；false＝只有現場
//   sources    曲目的來源 [{ type, url }]，依可信度排（頁面照順序列出，每個都是連結）：
//                'self'＝本人貼文、'organizer'＝主辦公布的歌單、'fan'＝粉絲整理、'wiki'＝粉絲 wiki
//   links      [{ type: 'announce' | 'report', url }]——announce＝活動公告、report＝本人演出後的貼文
//              （那則貼文如果就是歌單的來源，放 sources 就好，不要兩邊都放）
//   notes      補充說明 [{ zh, ja, en, url? }]——一句一筆、三語都要寫。**凡是「說了一件事」的句子
//              （第一次、取消的原因、人數、有沒有配信…）都要附 url＝說這件事的原始貼文或公告**，
//              頁面會在句尾接一個「出處」連結（用戶 2026-12-25 追問「依據?」）。
//              找不到原始出處的說法不要寫——年表與粉絲 wiki 上的說法本身沒附出處，不能當依據
//              （它們可以當線索：wiki 的「イベント」頁常有公告與場地的連結）。
//              只有從這一場的曲目本身就看得出來的歸納（例：整場都是原創曲）可以不附
//   tracks     [{ songID, name, artist?, with?, all? }]——**照實際演出順序**，只列本人有唱的
//                songID  對 songlist；null＝曲庫沒有這首（頁面只顯示 name、不給連結）
//                name    原文曲名。有 songID 時頁面改以 songlist 的 songName 顯示
//                        （曲名的單一事實來源是 songlist，這裡只作 fallback 與人工對照）
//                artist  原唱（原文）。只在 songID 為 null 時填，有 songID 的以 songlist 為準
//                with    指名的合唱對象（原文陣列）
//                all     true＝全體出演者合唱
//
// 新增一場：在陣列開頭加一筆（新→舊）。曲目先對 /api/songlist 找 songID（曲名相同時看歌手）；
// 同名異曲要特別小心（innocence：935＝本人原創、78＝藍井エイル的 INNOCENCE）。

/** 粉絲 wiki 的「全曲リスト（軽量版）」（網址是 EUC-JP 編碼；後端的 wiki 對照抓的也是這一頁） */
const WIKI_SONG_LIST = 'https://seesaawiki.jp/maisakiberry/d/%c1%b4%b6%ca%a5%ea%a5%b9%a5%c8%28%b7%da%ce%cc%c8%c7%29'

/** 站外演出（新→舊） */
export const events = [
  {
    id: '2026-12-12-vivid-one',
    date: '2026-12-12',
    title: 'Vivid One',
    venue: '吉祥寺SHUFFLE',
    organizer: '茨むあん',
    cast: ['茨むあん', 'MEDA', '心恋音むいる'],
    online: true,
    // 歌單與每首是誰唱的：主辦茨むあん演出後貼的手寫歌單（每首後面標了人），
    // 與粉絲對著存檔整理的時間表逐首相符。整場 23 首，下面是本人有唱的 11 首。
    sources: [
      { type: 'organizer', url: 'https://x.com/ibaramuan/status/2131793637369602406' },
      { type: 'fan', url: 'https://x.com/blkadder_CC/status/2131824612153704663' },
    ],
    links: [
      { type: 'announce', url: 'https://x.com/MaisakiBerry/status/2110597312255050233' },
      { type: 'report', url: 'https://x.com/MaisakiBerry/status/2131774913891770557' },
    ],
    notes: [
      {
        zh: '四人輪流獨唱與合唱，整場共 23 首，這裡只列本人有唱的 11 首。最後一首 ray 是安可。',
        ja: '4人がソロとデュエットを交えて全23曲。ここには本人が歌った11曲のみを載せています。最後の ray はアンコールです。',
        en: 'The four performers traded solos and duets across 23 songs; only the 11 she sang are listed here. The last song, ray, was the encore.',
        url: 'https://x.com/ibaramuan/status/2131793637369602406',
      },
    ],
    tracks: [
      { songID: 82, name: 'イェイ!イェイ!イェイ!', with: ['心恋音むいる'] },
      { songID: null, name: 'Mr.Music', artist: 'れるりり', all: true },
      { songID: 868, name: 'ライオン', with: ['MEDA'] },
      { songID: 1052, name: '劇薬中毒', with: ['茨むあん'] },
      { songID: 249, name: 'クリスマスソング' },
      { songID: 628, name: '初めての恋が終わる時' },
      { songID: 745, name: '僕らの戦場', with: ['MEDA'] },
      { songID: 335, name: '再会', with: ['茨むあん'] },
      { songID: 393, name: 'Snow halation', with: ['心恋音むいる'] },
      { songID: 1072, name: 'Blue Jeans', all: true },
      { songID: 1071, name: 'ray', all: true },
    ],
  },
  {
    id: '2026-08-09-bg-kanaru-fes',
    date: '2026-08-09',
    title: 'BGかなるフェス 昼の部',
    venue: '銀座BASEGRANBELL',
    organizer: null,
    cast: [],
    guests: ['愛内里菜'],
    online: true,
    sources: [{ type: 'self', url: 'https://x.com/MaisakiBerry/status/2086335878214156586' }],
    links: [{ type: 'announce', url: 'https://x.com/MaisakiBerry/status/2055305529233424648' }],
    notes: [
      {
        zh: '出演者眾多（含特別來賓共 24 名），這裡不逐一列出。',
        ja: '出演者多数（スペシャルゲストを含め計24名）のため、個別には記載していません。',
        en: 'A large line-up (24 performers including the special guest), not listed individually here.',
        url: 'https://x.com/For__Creators/status/2083101308668780716',
      },
      {
        zh: '沒有即時配信。',
        ja: 'リアルタイム配信はありませんでした。',
        en: 'There was no live stream.',
        url: 'https://x.com/BGkanarufes/status/2084467500151181809',
      },
      {
        zh: '演出後有期間限定的存檔配信（8/10～8/17）。',
        ja: '終演後に期間限定のアーカイブ配信がありました（8/10〜8/17）。',
        en: 'A limited-time archive was available afterwards (Aug 10–17).',
        url: 'https://x.com/BGkanarufes/status/2086452443844628667',
      },
    ],
    tracks: [
      { songID: 772, name: '苺苺苺苺苺苺苺苺毎苺' },
      { songID: 787, name: 'MiraiPrecious' },
      { songID: 437, name: '相思相愛' },
      { songID: 932, name: 'TowaLove' },
      { songID: 752, name: 'MAGIC', with: ['愛内里菜'], all: true },
    ],
  },
  {
    id: '2026-07-11-cross-reality-live-1',
    date: '2026-07-11',
    title: 'CROSS REALITY LIVE Vol.1',
    venue: '1st Stage（八王子）',
    organizer: '1st Stage',
    cast: ['茨むあん', '月城セシル', 'NEPHLA', '稍麦'],
    online: true,
    sources: [{ type: 'self', url: 'https://x.com/MaisakiBerry/status/2075926465720573980' }],
    links: [{ type: 'announce', url: 'https://x.com/1stStage_info/status/2065026266940506150' }],
    notes: [
      {
        zh: '整場都是原創曲。',
        ja: '全曲オリジナル曲でした。',
        en: 'An all-original set.',
      },
    ],
    tracks: [
      { songID: 1023, name: 'KAWAII♥Shooting！' },
      { songID: 720, name: 'Berry nice!!' },
      { songID: 936, name: 'しらないうた' },
      { songID: 1046, name: 'ハートアンドハート' },
      { songID: 1036, name: 'アオハルを歌え' },
    ],
  },
  {
    id: '2026-02-14-vcafe-208',
    date: '2026-02-14',
    title: 'ぶいかふぇ♪ vol.208',
    venue: null,
    organizer: 'ぶいかふぇ♪',
    cast: ['雪尾紺', 'ice', '虎珀ガオ', '海月シェル'],
    online: false,
    sources: [{ type: 'self', url: 'https://x.com/MaisakiBerry/status/2022655123101811036' }],
    links: [{ type: 'announce', url: 'https://x.com/vcafe_Vcafe/status/2022453231495057759' }],
    notes: [
      {
        zh: '原定的線上配信因會場的配信機材故障取消，只有現場。',
        ja: '会場の配信機材トラブルにより、現地のみの開催となりました。',
        en: 'The planned stream was cancelled because of trouble with the venue’s streaming equipment, so it was on-site only.',
        url: 'https://x.com/vcafe_Vcafe/status/2022621035980615820',
      },
    ],
    tracks: [
      { songID: 495, name: 'Tasting my love！' },
      { songID: 317, name: 'Subtitle' },
      { songID: 871, name: 'らぶこーる' },
      { songID: 935, name: 'innocence' },
    ],
  },
  {
    id: '2025-09-13-v-universe-fes-spectrum',
    date: '2025-09-13',
    title: 'V-Universe FES『SPECTRUM』',
    venue: '代官山SpaceOdd',
    organizer: null,
    cast: ['天川はの', '白雪みしろ', 'むんもっしゅ', '桃瀬にな', '綺羅星ぺんた'],
    online: true,
    // 本人演出後的貼文沒有列歌單，只查得到 wiki 的；曲序與哪幾首是合唱都沒有別的來源可對
    sources: [{ type: 'wiki', url: WIKI_SONG_LIST }],
    links: [
      { type: 'announce', url: 'https://x.com/ama_hano/status/1946405821119906255' },
      { type: 'report', url: 'https://x.com/MaisakiBerry/status/1966839237757776170' },
    ],
    tracks: [
      { songID: 433, name: '全肯定ハピハピキュートSTORY！' },
      { songID: 733, name: '星になろうよ' },
      { songID: 495, name: 'Tasting my love！' },
      { songID: 917, name: 'わたしの一番かわいいところ' },
      { songID: null, name: 'ステラ', all: true },
      { songID: 734, name: '星へ伸ばす手' },
    ],
  },
  {
    id: '2025-04-13-rock-on-v',
    date: '2025-04-13',
    title: 'Rock on V',
    venue: 'harevutai',
    organizer: null,
    cast: [],
    online: true,
    sources: [{ type: 'self', url: 'https://x.com/MaisakiBerry/status/1911415730924323104' }],
    links: [{ type: 'announce', url: 'https://x.com/MaisakiBerry/status/1886013630392811976' }],
    notes: [
      {
        zh: '現場演奏伴奏的實體 Live。',
        ja: '生演奏によるリアルライブでした。',
        en: 'An in-person show performed with live musicians.',
        url: 'https://x.com/MaisakiBerry/status/1886013630392811976',
      },
    ],
    tracks: [
      { songID: 231, name: '君の知らない物語' },
      { songID: 682, name: 'ファンサ' },
      { songID: 734, name: '星へ伸ばす手' },
    ],
  },
  {
    id: '2023-09-15-vcafe-9',
    date: '2023-09-15',
    title: 'ぶいかふぇ♪ vol.9',
    venue: '秋葉原トークライブBAR from scratch',
    organizer: 'ぶいかふぇ♪',
    cast: ['南登かなる', '桃瀬にな', '涼風しとら', '社ねる', '小滝らいり', '春雨ゆに'],
    online: true,
    sources: [{ type: 'self', url: 'https://x.com/MaisakiBerry/status/1702693060411559948' }],
    links: [{ type: 'announce', url: 'https://x.com/vcafe_Vcafe/status/1693911310508151266' }],
    notes: [
      {
        zh: '本人第一次到現場演出的活動。',
        ja: '本人にとって初めての現地イベント出演でした。',
        en: 'Her first time performing at an in-person event.',
        url: 'https://maisakiberry.fanbox.cc/posts/6617162',
      },
    ],
    tracks: [
      { songID: 279, name: 'コネクト' },
      { songID: 198, name: 'ガーネット' },
      { songID: 880, name: 'ルンがピカッと光ったら' },
      { songID: 734, name: '星へ伸ばす手' },
    ],
  },
]

/** 全部場次的曲目總數（頁面副標用） */
export const eventTrackCount = events.reduce((n, ev) => n + ev.tracks.length, 0)
