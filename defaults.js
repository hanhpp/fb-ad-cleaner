// Shared by content.js and popup.js.
globalThis.FBAC_DEFAULTS = {
  enabled: true,
  hideSponsored: true,
  hideRightRail: true,
  hideSuggested: false,
  hideReels: false,
  debug: false,        // outline + label instead of hiding, shows which signal fired
  customLabels: '',    // extra "Sponsored" labels, one per line
  keywordMode: 'off',  // 'off' | 'block' (hide matches) | 'allow' (show only matches)
  keywords: '',        // one per line; /regex/flags lines are regular expressions
  keywordHomeOnly: true,
  uboFilters: true,
  hideUntilChecked: false,
  aggressiveMode: false // hide feed items with no post marker (aria-posinset) until proven real
};

// What Facebook prints instead of a timestamp on an ad, per UI language.
// Non-English entries are best effort: add yours in the popup if one is missing.
globalThis.FBAC_SPONSORED_LABELS = [
  // Late 2026: Facebook switched the English label from "Sponsored" to "Ad".
  'Ad', 'Quảng cáo', 'โฆษณา', 'Anuncio', 'Anúncio', 'Publicité', 'Anzeige', 'Iklan', 'Iklan berbayar',
  'Sponsored',
  'Được tài trợ',        // vi
  'ได้รับการสนับสนุน',     // th
  'Gesponsert',          // de
  'Sponsorisé',          // fr
  'Publicidad',          // es
  'Patrocinado',         // pt
  'Sponsorizzato',       // it
  'Gesponsord',          // nl
  'Sponsorowane',        // pl
  'Sponsorlu',           // tr
  'Bersponsor',          // id
  'Ditaja',              // ms
  'Реклама',             // ru
  '広告',                 // ja
  '贊助',                 // zh-TW
  '赞助内容',              // zh-CN
  '광고'                  // ko
];

globalThis.FBAC_SUGGESTED_LABELS = [
  'Suggested for you', 'Suggested post', 'People you may know',
  'Suggested groups', 'Suggested pages',
  'Gợi ý cho bạn', 'Những người bạn có thể biết', 'Nhóm gợi ý cho bạn',
  'แนะนำสำหรับคุณ', 'ผู้ที่คุณอาจรู้จัก'
];

globalThis.FBAC_REELS_LABELS = [
  'Reels', 'Reels and short videos', 'Thước phim', 'Thước phim và video ngắn'
];
