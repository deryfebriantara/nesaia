// Gunakan tombol Lewati yang tersedia tanpa mengubah pemutaran video.
(function () {
  if (!/(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(location.hostname) || window.__mbAdSkip) return;
  window.__mbAdSkip = true;

  var SKIP = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    'button[id^="skip-button"]',
  ].join(',');

  function scan() {
    var players = document.querySelectorAll('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting');
    for (var player of players) {
      for (var button of player.querySelectorAll(SKIP)) {
        if (button.matches(':disabled, [aria-disabled="true"]') || !button.getClientRects().length) continue;
        var style = getComputedStyle(button);
        if (style.visibility !== 'visible' || style.opacity === '0') continue;
        button.click();
        break;
      }
    }
  }

  scan();
  setInterval(scan, 500);
})();
