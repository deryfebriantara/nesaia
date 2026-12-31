//! Bantuan khusus YouTube: deteksi host, pemulihan posisi video, dan script
//! pemangkas iklan pemutar.

use url::Url;

/// Script yang mengembalikan posisi video pertama di halaman (detik), atau null.
pub const VIDEO_TIME_JS: &str = "(function(){var v=document.querySelector('video');return v?v.currentTime:null;})()";

/// Script pemblokir iklan YouTube: meminta respons pemutar tanpa iklan dari
/// server (`params` di permintaan pemutar), dan memangkas `adPlacements`,
/// `adSlots`, dan `playerAds` dari respons yang tetap membawa iklan. Harus
/// dipasang di main world pada awal dokumen; script sendiri yang membatasi diri
/// ke domain YouTube.
pub const AD_PRUNE_JS: &str = include_str!("youtube_ad_prune.js");

/// Script yang menyembunyikan kartu bersponsor YouTube di luar pemutar. Hanya
/// menambah CSS, jadi dipasang di content world terpisah (`AD_HIDE_WORLD`).
pub const AD_HIDE_JS: &str = include_str!("youtube_ad_hide.js");
pub const AD_HIDE_WORLD: &str = "mb-ad-hide";

const HOSTS: [&str; 3] = ["youtube.com", "www.youtube.com", "m.youtube.com"];
const YOUTUBE_DOMAINS: [&str; 3] = ["youtube.com", "youtube-nocookie.com", "youtu.be"];

/// Domain YouTube. Daftar aturan EasyList tidak pernah dipasang di sini (request
/// iklan yang gagal memicu anti-adblock); iklan dilewati lewat `AD_PRUNE_JS`.
pub fn is_youtube_host(host: &str) -> bool {
    let host = crate::blocking::normalize_host(host);
    let host = host.trim_end_matches('.');
    YOUTUBE_DOMAINS.iter().any(|d| host == *d || host.strip_suffix(d).is_some_and(|rest| rest.ends_with('.')))
}

/// Halaman tonton YouTube (`/watch?v=...`).
pub fn is_youtube_watch(url: &Url) -> bool {
    url.host_str().is_some_and(|h| HOSTS.contains(&h))
        && url.path() == "/watch"
        && url.query_pairs().any(|(k, _)| k == "v")
}

/// Menyetel parameter `t=<detik>s` (dibulatkan ke bawah), menggantikan `t` lama.
/// Posisi di bawah satu detik tidak mengubah URL.
pub fn with_resume_time(url: &Url, seconds: f64) -> Url {
    if seconds.is_nan() || seconds < 1.0 {
        return url.clone();
    }
    let kept: Vec<(String, String)> =
        url.query_pairs().filter(|(k, _)| k != "t").map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
    let mut out = url.clone();
    out.query_pairs_mut().clear().extend_pairs(kept).append_pair("t", &format!("{}s", seconds.floor() as u64));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn adds_t_param() {
        assert_eq!(
            with_resume_time(&u("https://www.youtube.com/watch?v=abc"), 125.7).as_str(),
            "https://www.youtube.com/watch?v=abc&t=125s"
        );
    }

    #[test]
    fn replaces_existing_t_keeps_others() {
        assert_eq!(
            with_resume_time(&u("https://www.youtube.com/watch?v=abc&t=10s&list=PL1"), 60.0).as_str(),
            "https://www.youtube.com/watch?v=abc&list=PL1&t=60s"
        );
    }

    #[test]
    fn under_one_second_unchanged() {
        assert_eq!(
            with_resume_time(&u("https://www.youtube.com/watch?v=abc"), 0.4).as_str(),
            "https://www.youtube.com/watch?v=abc"
        );
    }

    #[test]
    fn detects_watch_pages_only() {
        assert!(is_youtube_watch(&u("https://m.youtube.com/watch?v=x")));
        assert!(!is_youtube_watch(&u("https://www.youtube.com/")));
        assert!(!is_youtube_watch(&u("https://youtube.com.evil.com/watch?v=x")));
    }

    #[test]
    fn detects_youtube_hosts() {
        for h in [
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "WWW.YOUTUBE.COM.",
            "youtube-nocookie.com",
            "www.youtube-nocookie.com",
            "youtu.be",
        ] {
            assert!(is_youtube_host(h), "seharusnya YouTube: {h}");
        }
        for h in ["example.com", "notyoutube.com", "youtube.com.evil.com", "youtu.be.evil.com", ""] {
            assert!(!is_youtube_host(h), "seharusnya bukan YouTube: {h}");
        }
    }
}
