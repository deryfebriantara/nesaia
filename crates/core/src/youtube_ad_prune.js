// Pemblokir iklan YouTube. Permintaan pemutar diberi `params` yang membuat
// server menjawab tanpa iklan, jadi tidak ada iklan terjadwal yang hilang dan
// bisa dikenali anti-adblock. Respons awal yang tertanam di HTML halaman tonton
// (sudah berisi iklan) dipangkas dan segera diganti dengan permintaan itu.
//
// Pemangkasan `adPlacements`, `adSlots`, dan `playerAds` tetap ada sebagai
// cadangan untuk respons yang tidak lewat permintaan itu (mis. prefetch).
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
  var NO_ADS_PARAMS = 'eAFgAQ';
  var PREVIEW_PARAMS = 'YAHIAQ';
  var assign = Object.assign;
  var hasOwn = Object.prototype.hasOwnProperty;
  var isArray = Array.isArray;
  var reflectApply = Reflect.apply;
  var defineProperty = Object.defineProperty;

  function isObject(v) {
    return v !== null && typeof v === 'object';
  }

  // Video yang diminta dengan NO_ADS_PARAMS. Server menjawabnya dengan
  // `muteOnStart`, sehingga setiap video baru mulai tanpa suara.
  var adFree = Object.create(null);

  function keepSound(obj) {
    var id = isObject(obj.videoDetails) && obj.videoDetails.videoId;
    var audio = isObject(obj.playerConfig) && obj.playerConfig.audioConfig;
    if (id && adFree[id] && isObject(audio)) delete audio.muteOnStart;
  }

  // Menghapus kunci iklan dari satu objek respons pemutar.
  function strip(obj) {
    if (!isObject(obj)) return;
    keepSound(obj);
    for (var i = 0; i < AD_KEYS.length; i++) {
      if (hasOwn.call(obj, AD_KEYS[i])) {
        try { delete obj[AD_KEYS[i]]; } catch (e) {}
      }
    }
  }

  function hasAds(obj) {
    return isObject(obj) && AD_KEYS.some(function (key) { return hasOwn.call(obj, key); });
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

  // Minta respons pemutar tanpa iklan sejak dari server. Objek milik halaman
  // tidak diubah: yang diserialisasi adalah salinannya.
  function withoutAds(body) {
    if (!isObject(body)) return body;
    if (isObject(body.playerRequest)) {
      var inner = withoutAds(body.playerRequest);
      return inner === body.playerRequest ? body : assign({}, body, { playerRequest: inner });
    }
    var playback = body.playbackContext;
    if (!isObject(playback) || !isObject(playback.contentPlaybackContext)) return body;
    // Pratinjau saat kursor di atas video memang harus tanpa suara.
    if (typeof body.params === 'string' && body.params.indexOf(PREVIEW_PARAMS) === 0) {
      delete adFree[body.videoId];
      return body;
    }
    requested = body.videoId;
    adFree[body.videoId] = true;
    return assign({}, body, { params: NO_ADS_PARAMS });
  }

  var stringify = JSON.stringify;
  try {
    defineProperty(JSON, 'stringify', {
      value: new Proxy(stringify, {
        apply: function (target, thisArg, args) {
          if (args.length) args[0] = withoutAds(args[0]);
          return reflectApply(target, thisArg, args);
        },
      }),
      writable: true, configurable: true, enumerable: false,
    });
  } catch (e) {}

  // Meminta ulang video dari respons awal begitu pemutar siap. Panggilan yang
  // terlalu dini bisa diabaikan pemutar, jadi diulang sampai permintaannya
  // benar-benar terlihat, paling banyak tiga kali. Berhenti bila pengguna
  // pindah video.
  var requested = null;
  function requestAgain(response) {
    var id = isObject(response.videoDetails) && response.videoDetails.videoId;
    if (!id) return;
    var config = isObject(response.playerConfig) && response.playerConfig.playbackStartConfig;
    var start = (isObject(config) && Number(config.startSeconds)) || 0;
    var ticks = 0, calls = 0, lastCall = 0;
    var timer = setInterval(function () {
      ticks++;
      if (requested === id || ticks > 1200 || new URLSearchParams(location.search).get('v') !== id) {
        return clearInterval(timer);
      }
      var player = document.getElementById('movie_player');
      if (!player || typeof player.loadVideoById !== 'function' || typeof player.getPlayerResponse !== 'function') return;
      // Tunggu sampai pemutar memuat respons awal; tanpa itu playlist
      // menganggap videonya gagal dan melompat ke video berikutnya.
      var current = player.getPlayerResponse();
      if (!isObject(current) || !isObject(current.videoDetails)) return;
      if (calls && ticks - lastCall < 40) return;
      if (calls >= 3) return clearInterval(timer);
      calls++;
      lastCall = ticks;
      player.loadVideoById(id, start);
    }, 25);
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
      set: function (value) {
        // Di halaman tonton, respons awal beriklan dibuang utuh supaya
        // halaman memintanya sendiri lewat permintaan tanpa iklan di atas.
        if (location.pathname === '/watch' && hasAds(value)) requestAgain(value);
        initial = prune(value);
      },
    });
  } catch (e) {}
})();
