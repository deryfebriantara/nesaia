// Pemblokir iklan YouTube: memangkas data iklan (`adPlacements`, `adSlots`,
// `playerAds`) dari respons pemutar sebelum pemutar membacanya, sehingga iklan
// video tidak pernah dijadwalkan. Teknik ini sama dengan filter `json-prune`
// uBlock Origin untuk YouTube.
//
// Kenapa tidak memblokir request atau mempercepat video iklan:
// - Video iklan datang dari host yang sama dengan video utama (googlevideo.com),
//   dan request iklan yang gagal adalah sinyal utama anti-adblock YouTube.
// - Menggeser `currentTime`, `playbackRate` 16x, atau membisukan video iklan
//   terlihat sebagai pemutaran tidak wajar oleh pemutar YouTube.
//
// Dipasang di main world pada awal dokumen (harus, karena data pemutar hanya
// terlihat di sana). Semua patch memakai `Proxy` di atas fungsi asli, sehingga
// `String(JSON.parse)` tetap memuat "[native code]" dan `fetch`, XHR, serta
// `sendBeacon` tidak disentuh sama sekali. Tidak ada variabel global baru.
(function () {
  if (!/(^|\.)(youtube\.com|youtube-nocookie\.com)\.?$/i.test(location.hostname)) return;

  var AD_KEYS = ['adPlacements', 'adSlots', 'playerAds'];
  var hasOwn = Object.prototype.hasOwnProperty;
  var isArray = Array.isArray;
  var reflectApply = Reflect.apply;
  var defineProperty = Object.defineProperty;

  function isObject(v) {
    return v !== null && typeof v === 'object';
  }

  // Menghapus kunci iklan dari satu objek respons pemutar.
  function strip(obj) {
    if (!isObject(obj)) return;
    for (var i = 0; i < AD_KEYS.length; i++) {
      if (hasOwn.call(obj, AD_KEYS[i])) {
        try { delete obj[AD_KEYS[i]]; } catch (e) {}
      }
    }
  }

  function isShortsAd(entry) {
    var reel = isObject(entry) && isObject(entry.command) && entry.command.reelWatchEndpoint;
    return !!(isObject(reel) && isObject(reel.adClientParams) && reel.adClientParams.isAd);
  }

  // Lokasi data iklan yang dikenal di respons YouTube:
  // - `/youtubei/v1/player` dan `ytInitialPlayerResponse`: di akar objek;
  // - `/next`, `/get_watch`, playlist: di `playerResponse` atau array dari itu;
  // - prefetch: `endpoint.watchEndpoint.unserializedPrefetchData.playerResponse`;
  // - Shorts: entri `entries[]` yang ditandai `adClientParams.isAd`.
  function prune(data) {
    if (!isObject(data)) return data;
    if (isArray(data)) {
      for (var i = 0; i < data.length; i++) {
        if (isObject(data[i])) strip(data[i].playerResponse);
      }
      return data;
    }
    strip(data);
    strip(data.playerResponse);
    var watch = isObject(data.endpoint) && data.endpoint.watchEndpoint;
    if (isObject(watch) && isObject(watch.unserializedPrefetchData)) {
      strip(watch.unserializedPrefetchData.playerResponse);
    }
    var entries = data.entries;
    if (isArray(entries)) {
      for (var j = entries.length - 1; j >= 0; j--) {
        if (isShortsAd(entries[j])) entries.splice(j, 1);
      }
    }
    return data;
  }

  // Bungkus fungsi asli dengan Proxy: nama, panjang, dan toString-nya tetap
  // milik fungsi asli.
  function wrap(owner, name, after) {
    var original = owner[name];
    if (typeof original !== 'function') return;
    var proxy = new Proxy(original, {
      apply: function (target, thisArg, args) {
        return after(reflectApply(target, thisArg, args));
      },
    });
    try {
      defineProperty(owner, name, { value: proxy, writable: true, configurable: true, enumerable: false });
    } catch (e) {}
  }

  // Respons XHR dan sebagian besar data halaman dibaca lewat JSON.parse.
  wrap(JSON, 'parse', prune);

  // Respons fetch `/youtubei/v1/*` dibaca lewat Response.json().
  if (typeof Response !== 'undefined') {
    wrap(Response.prototype, 'json', function (promise) {
      return promise && typeof promise.then === 'function' ? promise.then(prune) : promise;
    });
  }

  // Data pemutar awal ditulis sebagai literal di script inline
  // (`var ytInitialPlayerResponse = {...}`), tidak lewat JSON.parse. Setter
  // ini dipanggil oleh penugasan itu dan memangkas objeknya.
  var initial;
  try {
    defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      enumerable: true,
      get: function () { return initial; },
      set: function (value) { initial = prune(value); },
    });
  } catch (e) {}
})();
