// Menyembunyikan kartu bersponsor YouTube di beranda, hasil pencarian, dan
// kolom samping. Iklan video ditangani `youtube_ad_prune.js`; kartu ini datang
// dari respons lain (`/browse`, `/search`, `/next`) dan cukup disembunyikan.
//
// Dipasang di content world terpisah, tanpa menyentuh data atau API halaman.
// Berupa CSS, jadi tetap berlaku saat YouTube berganti halaman tanpa memuat
// ulang. Selector dibatasi ke slot promosi di luar pemutar.
(function () {
  if (!/(^|\.)youtube\.com\.?$/i.test(location.hostname)) return;
  var style = document.createElement('style');
  style.textContent = [
    'ytd-rich-grid-renderer #masthead-ad',
    'ytd-rich-item-renderer:has(> ytd-ad-slot-renderer, > #content > ytd-ad-slot-renderer)',
    'ytd-item-section-renderer ytd-search-pyv-renderer',
    'ytd-item-section-renderer ytd-ad-slot-renderer',
    'ytd-watch-next-secondary-results-renderer ytd-ad-slot-renderer',
    'ytd-watch-flexy #secondary ytd-companion-slot-renderer',
    'ytm-rich-item-renderer:has(> ad-slot-renderer)',
    'lazy-list > ad-slot-renderer',
    'ytm-companion-slot > ytm-companion-ad-renderer',
  ].join(',') + '{display:none!important}';
  (document.head || document.documentElement).appendChild(style);
})();
