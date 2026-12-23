# Tampilan Minimal dengan Rona Tipis

Tanggal: 2026-12-23 · Ukuran: perubahan kecil–sedang (gaya tampilan saja) · Branch: `feat/minimal-chrome`

## Maksud

Pengguna ingin tampilan Nesaia "lebih oke" tanpa menambah RAM. Dari tiga arah yang
dibandingkan di mockup (Rapi, Arc + grain, Minimal), pengguna memilih **Minimal**.
Untuk membedakan Space, pengguna memilih **rona tipis**: latar arang yang diberi
sedikit warna Space, ditambah garis aksen di atas sidebar.

Alasannya adalah tampilan yang tenang dan rapi. Personal dan Work tetap harus bisa
dibedakan sekilas, karena login keduanya terpisah dan salah Space berarti salah akun.

## Tujuan, non-tujuan, anti-tujuan

- **Tujuan:** latar arang dengan rona Space; satu warna aksen per Space menggantikan
  biru sistem; komponen sidebar dan command bar bergaya garis tipis, bukan blok terisi.
- **Non-tujuan:**
  - tema atau opsi baru;
  - mode terang;
  - perubahan logika tab, Space, atau data;
  - halaman HTML internal (History, Passwords, DevTools, Ask Claude).
- **Anti-tujuan (gagal walau berjalan):**
  - RAM aplikasi naik, misalnya karena `drawRect`, bitmap per view, blur tambahan, atau animasi terus-menerus;
  - Space tidak bisa dibedakan;
  - kontras teks turun di bawah WCAG AA (4,5:1).

## Pendekatan

| Pendekatan | Untung rugi | Keputusan |
|---|---|---|
| Ubah gaya komponen yang ada; warna diturunkan dari tema Space | Satu gaya; 8 tema dan Space pengguna tetap; RAM tetap | **Dipilih** |
| Tombol pilihan Klasik/Minimal | Dua gaya harus dirawat selamanya | Ditolak |
| Menggambar manual atau blur tambahan | Dulu `drawRect` menambah 44 MB IOSurface; blur membebani GPU terus | Ditolak |

## Rancangan

Semua elemen tetap memakai properti `CALayer`: warna latar, warna garis tepi,
`cornerRadius`, dan `CAGradientLayer`. Tidak ada `drawRect` dan tidak ada view yang
butuh bitmap sendiri.

1. **Warna turunan tema** (`crates/core/src/theme.rs`)
   - `CHARCOAL: [Rgb; 3] = [[0x12,0x12,0x16], [0x15,0x15,0x1a], [0x18,0x17,0x1d]]`.
   - `TINT: f64 = 0.08`.
   - `pub fn tinted_stops(t: &Theme) -> [Rgb; 3]`: tiap stop = `blend(t.dot, CHARCOAL[i], TINT)`.
   - `pub fn accent(t: &Theme) -> Rgb`: mengembalikan `t.dot`.
   - Data tema tidak berubah. Obsidian (titik abu-abu) dengan sendirinya menjadi arang
     netral. Private memakai aturan yang sama.
2. **Latar** (`backdrop.rs`). `apply_theme` memakai `tinted_stops` sebagai ganti
   `theme.stops`, baik untuk latar jendela maupun sidebar melayang. Alpha (0,78/0,94),
   transisi 200 ms, Reduce Motion, Reduce Transparency, dan Increase Contrast tetap
   seperti sekarang. Increase Contrast memakai warna polos `tinted_stops[0]`.
3. **Garis aksen.** Garis 2 pt berwarna aksen (alpha 0,9, sudut bulat) di bawah baris
   traffic light, selebar area isi sidebar. Warnanya ikut berganti saat Space berganti.
4. **Kolom alamat**
   - Isian pill dihapus, diganti garis bawah 1 pt putih alpha 0,10.
   - Teks memakai `attributedTitle`: host semibold putih penuh, sisa jalur regular putih 0,6.
   - Saat hover: latar putih 0,05.
5. **Baris tab** (`sidebar_row.rs`, `RowStyle` non-ubin)
   - Aktif: latar putih 0,07, tanpa garis tepi, ditambah titik aksen 4×4 pt di tepi kiri baris.
   - Hover: latar putih 0,04.
   - Alpha teks tidak berubah, supaya penanda tab tidur (`SECONDARY_ALPHA`) tetap terbaca.
6. **Ubin favorit**
   - Biasa: tanpa isian, garis tepi putih 0,10.
   - Hover: latar 0,05, garis tepi 0,16.
   - Aktif: latar 0,07, garis tepi aksen alpha 0,6.
   - `TILE_HEIGHT` turun dari 40 ke 34 pt.
7. **Pemilih Space** (footer)
   - Space aktif: titik aksen dan nama penuh (medium, warna aksen; terpotong bila sempit).
   - Space lain: titik warnanya sendiri, alpha 0,5, tanpa nama. Nama dan ⌃N tetap ada di tooltip.
   - Petunjuk ⌃N dihapus dari pill.
   - Hover pill: latar putih 0,06.
   - Logika lebar yang sekarang melipat pill tidak lagi dipakai.
   - Jendela privat tetap menampilkan "Private".
8. **Command bar** (`command_bar.rs`). Seleksi baris diubah dari
   `selectedContentBackgroundColor` menjadi latar putih 0,06 dengan bilah aksen 2 pt di
   kiri. Teks judul baris terpilih putih, detail 0,7. Aksen diambil dari tema Space
   jendela aktif saat `open`.
9. **Aksen di kartu** (`card.rs`). Bilah progres, lencana, dan ikon empty state memakai
   aksen Space, bukan `controlAccentColor`. `MainWindow::set_theme` meneruskan tema ke
   kartu.
10. **Tidak berubah:**
    - outline dan label oranye "Claude can interact" (tanda keamanan);
    - traffic light dan ikon toolbar;
    - bentuk kartu halaman;
    - menu Theme.

## Verifikasi

- **Unit test core:**
  - `tinted_stops` semua preset dan Private lolos 4,5:1 untuk teks putih dan untuk `SECONDARY_ALPHA`;
  - `tinted_stops(PERSONAL) != tinted_stops(WORK)`;
  - `accent` sama dengan `dot`.
- **Uji smoke dan layout yang ada tetap hijau.** Uji yang memeriksa ukuran ubin
  disesuaikan dengan 34 pt.
- **Screenshot instance uji** (Personal dan Work, dengan command bar terbuka),
  dibandingkan dengan mockup `minimal-space.html` pilihan 2.
- **Memori:** `scripts/measure-memory.sh` sebelum dan sesudah. Proses aplikasi tidak
  boleh naik lebih dari 1 MB, dan IOSurface di `footprint` tetap 0.
- **`scripts/check.sh` hijau.**

## Diserahkan ke pembangun

- Posisi piksel persis selain angka di atas.
- Cara meneruskan tema ke command bar dan kartu.
- Apakah garis aksen ikut animasi 200 ms saat berpindah Space. Bila mudah, ikuti latar.
- `TINT` boleh disetel ±0,02 bila hasil screenshot terlalu samar atau terlalu kuat.
  Catat alasannya.
