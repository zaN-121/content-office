# Panduan Operasional Kantor Digital

Dokumen ini menjelaskan cara memasang, merawat, dan mengembangkan Kantor Digital di VPS. Bacanya cukup sekali. Setelah itu, cukup buka bagian yang sedang Anda butuhkan.

---

## 1. Peta sistem

```mermaid
flowchart LR
  L[💻 Laptop Anda] -- git push / PR --> G[GitHub private<br>zaN-121/el-contole]
  G -- merge ke main --> A[⚙️ GitHub Actions<br>cek kode → deploy]
  A -- SSH terkunci<br>hanya 'kantor-update' --> V
  subgraph V[🖥️ VPS Sumopod]
    N[nginx + HTTPS<br>firewall, fail2ban] --> K[Kantor Digital<br>user 'kantor']
    K --> C[Claude Code + Lemo-Opuscar<br>render video]
    K --> D[(data/<br>final.mp4 + teks)]
  end
  B[🌐 Browser Anda] -- https://domain --> N
  K -- file kerja .tar.gz --> T[📦 Channel Telegram private<br>arsip + index.json]
  T -- otomatis saat revisi --> K
```

| Bagian | Tugasnya | Yang perlu Anda tahu |
|---|---|---|
| **GitHub (private)** | Menyimpan kode | `main` = versi yang sedang live. Perubahan masuk lewat Pull Request. |
| **GitHub Actions** | Mengecek kode, lalu memasangnya ke VPS | Gratis (2.000 menit/bulan untuk repo private; sekali deploy ±1–2 menit). |
| **nginx** | Pintu masuk dari internet: HTTPS, header keamanan, batas percobaan login | Aplikasi tidak pernah terbuka langsung ke internet. |
| **Kantor Digital** | Aplikasi Anda | Berjalan sebagai user `kantor` tanpa akses admin. RAM dibatasi 1,7 GB. |
| **Telegram** | Gudang arsip file kerja | Gratis tanpa batas total, tapi **tanpa jaminan resmi**. `final.mp4` tetap disimpan di VPS. |

**Tiga user di VPS:**
- `admin` = Anda, punya akses sudo.
- `kantor` = menjalankan aplikasi, tanpa sudo.
- `deployer` = khusus GitHub Actions. Hanya bisa menjalankan update, tidak bisa membuka shell.

---

## 2. Pemasangan & pengaturan: satu file, satu perintah

**Semua pengaturan server ada di satu file:** `deploy/vps.env` di laptop. File ini berisi rahasia dan tidak ikut ke git; contohnya ada di `deploy/vps.env.example`.
**Satu-satunya perintah:** `bash deploy/pasang.sh`. Perintah yang sama dipakai untuk pemasangan pertama dan untuk setiap perubahan pengaturan.

| Isi di `deploy/vps.env` | Dari mana |
|---|---|
| `VPS_IP`, `VPS_USER` | Panel Sumopod (user biasanya `ubuntu`) |
| `DOMAIN`, `EMAIL` | Domain yang A record-nya sudah mengarah ke VPS; email untuk sertifikat HTTPS |
| `ACCESS_TOKEN` | Kosongkan: dibuat otomatis lalu tersimpan di file ini. **Ini token login kantor Anda.** |
| `CLAUDE_CODE_OAUTH_TOKEN` | `claude setup-token` di terminal laptop. Kalau browser tidak terbuka, tekan `c` untuk menyalin link. Hasilnya `sk-ant-oat…`. |
| `TELEGRAM_BOT_TOKEN` | Opsional. Ambil dari @BotFather, buat channel private, jadikan bot admin, lalu kirim 1 pesan di channel. `TELEGRAM_CHAT_ID` diisi otomatis. |

**Yang dikerjakan `pasang.sh` sendiri:** memasang kunci SSH (password VPS diminta sekali saja), mendaftarkan deploy key ke GitHub, memasang dan mengamankan server, mengisi 3 GitHub Secrets untuk CI/CD, dan mendeteksi Chat ID Telegram. Di akhir, ia menampilkan papan skor `kantor-cek`.

**Selesai jika** papan skor di akhir menunjukkan **"Status: SIAP LIVE"** dan `https://DOMAIN` bisa dibuka dengan `ACCESS_TOKEN`.

> Login root dan login dengan password ke server dimatikan. Masuk ke server lewat `ssh kantor-vps`, dengan kunci di `~/.ssh/kantor_vps`. **Cadangkan file kunci ini dan `deploy/vps.env`.** Kalau kunci hilang, masuk lewat konsol web Sumopod.

Kalau koneksi putus, pemasangan tetap berjalan di server. Jalankan lagi perintah yang sama untuk menyambung, dan langkah yang sudah selesai akan dilewati.

---

## 3. Pekerjaan sehari-hari

| Saya ingin… | Caranya |
|---|---|
| **Mengubah kode & memasangnya** | Buat branch → push → buka Pull Request → Actions "Cek kode" hijau → **Merge**. Deploy berjalan otomatis. |
| Melihat hasil deploy | GitHub → tab **Actions**. Hijau = live. Kuning ⚠️ = ditunda karena ada video yang sedang dirender (lihat baris berikut). Merah = gagal, log ada di sana. |
| Deploy yang ditunda | Tunggu render selesai → Actions → **CI/CD** → **Run workflow**. Centang `force` hanya jika rela video yang sedang jalan gagal (bisa diulang). |
| Mengecek kesehatan server | `ssh kantor-vps sudo kantor-cek` |
| Melihat log aplikasi | `ssh kantor-vps sudo journalctl -u kantor-digital -f` |
| Me-restart aplikasi | `ssh kantor-vps sudo systemctl restart kantor-digital` (video yang sedang jalan akan gagal dan bisa di-**Ulangi**) |
| Mengganti token login | Kosongkan `ACCESS_TOKEN` di `deploy/vps.env` → `bash deploy/pasang.sh` (token baru dibuat). Semua sesi otomatis logout. |
| Melihat arsip sebuah video | Buka job di UI → link **"Buka di Telegram ↗"**, atau cari `#job_<id>` di channel |
| Mengambil lagi file kerja | Cukup minta **revisi** di UI; file diambil otomatis. Bisa juga lewat tombol **📥 Pulihkan file kerja**. |
| Memulihkan file tanpa server | Unduh semua part dari Telegram → `cat *.part* > arsip.tar.gz && tar -xzf arsip.tar.gz`. Daftar lengkap ada di `index.json` yang ter-pin. |
| Mengubah pengaturan (token, domain, Telegram) atau menerapkan perubahan file `deploy/` | Edit `deploy/vps.env` → `bash deploy/pasang.sh`. File yang dijalankan sebagai root sengaja tidak ikut ter-update lewat CI. |
| Menghubungkan YouTube (upload otomatis) | Sekali saja: buat OAuth client (Web application) di Google Cloud, aktifkan **YouTube Data API v3**, isi Redirect URI `https://DOMAIN/api/oauth/youtube/callback`. Lalu di aplikasi: tab **CEO → Hubungan eksternal → Mulai setup YouTube** → tempel Client ID & Secret → **Simpan**; lalu **Sosmed → pilih divisi → Akun & Pengaturan → Hubungkan**. `PUBLIC_URL` sudah diisi otomatis oleh `pasang.sh`. Client & token disimpan terenkripsi di `data/secrets/` (ikut backup harian). Jangan isi `GOOGLE_CLIENT_*` di `.env`: nilai `.env` bisa terbaca agen. |

### Mengambil fitur baru dari repo asli (upstream)

Kode aplikasi (`lib/`, `public/`, `server.js`, `README.md`) **milik upstream** [Fauzanmf/content-office](https://github.com/Fauzanmf/content-office): jangan diubah di repo ini. Perbaikan aplikasi dikirim sebagai PR ke upstream lewat remote `fork`, lalu turun saat sinkron. Yang milik kita hanya `deploy/`, `.github/workflows/`, dan `docs/PANDUAN.md`. Karena itu sinkron hampir tidak pernah konflik.

| Saya ingin… | Caranya |
|---|---|
| Sinkron otomatis | Workflow **Sinkron upstream** berjalan tiap Senin. Ada perubahan → muncul **Pull Request** `sync/upstream-…` → tunggu "Cek kode" hijau → **Merge** → deploy otomatis. Konflik → muncul **Issue**; selesaikan manual (baris berikut). |
| Sinkron sekarang | Actions → **Sinkron upstream** → **Run workflow** |
| Sinkron manual (saat konflik) | `git fetch upstream && git switch -c sync/upstream-manual origin/main && git merge upstream/main`. Untuk `lib/ public/ server.js .env.example README.md` ambil versi upstream: `git checkout --theirs -- <file>`. `.github/workflows/ci.yml` dari upstream selalu dihapus (`git rm`). Lalu PR seperti biasa. |
| Setelah sinkron mengubah `.env.example` | Kunci baru di `.env.example` **tidak** otomatis masuk ke `.env` server. Bila PR menyebut kunci baru yang perlu diisi, tambahkan lewat `deploy/setup-vps.sh` lalu `bash deploy/pasang.sh`. |

`deploy/deploy.sh` dan `deploy/sudoers-kantor` berasal dari upstream dan **tidak dipakai** di server kita (kita memakai `kantor-update`); dibiarkan agar sinkron tidak konflik.

### Apa yang terjadi pada sebuah video
1. Brainstorm → Script → Studio (render) → QC. File kerja (±100 MB per video) dibuat di VPS.
2. **Selesai & lolos QC** → file kerja dikompres, diberi nama `divisi__tanggal__judul__id`, dipecah per 19 MB, lalu dikirim ke Telegram beserta videonya.
3. Setelah **semua bagian terkonfirmasi**, file kerja dihapus dari VPS. Yang tetap disimpan: `final.mp4`, semua `.md`, dan log (±3–5 MB).
4. Kalau suatu saat diminta revisi → status **"Memulihkan arsip"** → file diunduh dan dicek (sha256) → dikerjakan ulang → hasil revisi diarsipkan lagi sebagai `__r1`, `__r2`, dan seterusnya.
5. Video dengan QC **"perlu perbaikan"** tidak diarsipkan otomatis, supaya mudah direvisi. Ada tombol **📦 Arsipkan sekarang** kalau video sudah dianggap final.

---

## 3a. Gaya milik kantor & laptop render

**Gaya milik kantor** (Orbit Toon, Orbit CG, Orbit Mix) ada di `deploy/lemo-my-styles/` dan otomatis disalin ke `~/lemo-my-styles/` di server setiap aplikasi mulai. Di form divisi mereka tampil paling atas di kategori **Gaya milik kantor**. Mengubah gaya: ubah di repo → PR → merge; katalog dan posternya dibuat ulang dengan `node scripts/sync-lemo-styles.mjs` (dari laptop yang punya `~/lemo-opuscar`).

**Laptop render** (Dell di rumah, GPU Intel) mengerjakan semua langkah berat Lemo-Opuscar dengan kualitas penuh: render video, gambar diam (`still`), daftar efek suara (`events`), cek waktu baca (`readcheck`), dan mixing akhir (`mux`), lewat `scripts/jarak-jauh.mjs`. Skrip gaya yang bebas isi (`audio.py`, `voice.py`) dan thumbnail tetap di server, supaya laptop tidak menjalankan kode bebas dari server. Server tidak pernah menghubungi laptop: laptop yang menarik pekerjaan dari antrean server `/var/lib/kantor-render` lewat user terbatas `kantorrender` (hanya rsync ke folder itu).

| Situasi | Yang terjadi | Waktu per video 30 detik |
|---|---|---|
| Laptop render menyala | Render di laptop, kualitas penuh (AO, depth of field) | ±3 menit |
| Laptop mati / tidak mengambil dalam 2 menit / gagal / > 40 menit | Server merender sendiri, **mode ringan** otomatis (tanpa AO dan depth of field) | ±26 menit |

Pemasangan (sekali; **jalankan ulang setelah memperbarui repo** supaya worker mengenal tugas baru, aman diulang): di laptop render `bash pasang-dell.sh <IP_VPS>` (dari `deploy/render-worker/`), lalu dari laptop admin `bash deploy/render-vps.sh "<kunci yang dicetak>"`, lalu di laptop render `sudo systemctl restart kantor-render-worker`.

Memantau: di laptop render `journalctl -u kantor-render-worker -f`; di server `ls /var/lib/kantor-render/workers/` (detak tiap 20 detik) dan `ls /var/lib/kantor-render/queue/` (antrean). Matikan render jarak jauh sementara: hentikan worker di laptop (`systemctl stop kantor-render-worker`); server otomatis merender sendiri.

---

## 4. Kalau ada masalah

| Gejala | Kemungkinan penyebab | Perbaikan |
|---|---|---|
| Situs tidak bisa dibuka | Aplikasi mati / DNS salah | `sudo kantor-cek` lalu ikuti tanda → pada item ❌ |
| "Terlalu banyak percobaan" saat login | Salah token > 5×/menit (nginx) atau > 10×/15 menit (aplikasi) | Tunggu 15 menit. Kalau IP Anda diblokir fail2ban: `sudo fail2ban-client unban <IP>` |
| Semua tahap langsung gagal, log menyebut login/auth | Token Claude kedaluwarsa | `sudo -iu kantor claude setup-token` → perbarui `CLAUDE_CODE_OAUTH_TOKEN` di `.env` → restart |
| Tahap gagal karena batas pemakaian | Kuota langganan Claude habis | Tunggu kuota pulih → **Ulangi** |
| Render gagal di tengah jalan, log menyebut killed/OOM | RAM 2 GB tidak cukup untuk gaya itu | Ulangi; pilih gaya yang lebih ringan; atau upgrade ke 4 GB (lihat §6) |
| Job "⏸ Menunggu: sisa disk < 3 GB" | Disk penuh | Pastikan arsip aktif (`kantor-cek`), lalu hapus job lama dari UI |
| "⚠️ Arsip gagal" di job | Internet/Telegram sedang bermasalah | Tombol **📦 Arsipkan ulang**. File kerja tidak hilang. |
| "Gagal memulihkan arsip" | Pesan di channel terhapus / bot dikeluarkan | Periksa bot masih admin channel. Kalau part terhapus, file kerja tidak bisa dipulihkan, tapi `final.mp4` tetap ada. |
| Actions merah di langkah Deploy | Secret salah / VPS mati / aplikasi gagal start | Baca log di Actions. Uji koneksi: `ssh kantor-vps sudo kantor-update update` |
| Tidak bisa SSH ke VPS | Kunci laptop hilang / IP diblokir | Gunakan **konsol web** di panel Sumopod |
| Video Orbit CG/Mix lama (±26 menit), aktivitas menyebut "di server (mode ringan)" | Laptop render mati, tidak terhubung, atau gagal | Di laptop render: `systemctl status kantor-render-worker`; log `journalctl -u kantor-render-worker -n 50` |
| Log laptop: "GPU tidak terpakai (render jatuh ke CPU)" | User belum masuk grup `render` (belum reboot setelah pemasangan) atau `LEMO_ANGLE` salah | Reboot laptop render; pastikan `LEMO_ANGLE=vulkan` di `~/.config/kantor-render/worker.env` |
| Log laptop: "versi library laptop … berbeda dengan server" | `~/lemo-opuscar` di laptop dan server beda commit | Samakan: `git -C ~/lemo-opuscar checkout <commit server>` di laptop |
| Laptop render sangat panas (> 95 °C) | Ventilasi tertutup | Bersihkan kipas, letakkan di permukaan keras; `MAX_TEMP_C` menunda render saat panas |

---

## 5. Angka yang perlu dipantau

Semua angka ini tampil di `sudo kantor-cek` dan di tab **Ruang Server** di aplikasi.

| Angka | Aman | Perlu tindakan | Tindakan |
|---|---|---|---|
| Sisa disk | > 8 GB | < 8 GB ⚠️, < 3 GB ❌ (render berhenti) | Aktifkan arsip, hapus job lama, atau tambah disk |
| Swap terpakai | < 50% | Sering > 50% | Turunkan beban atau upgrade RAM |
| Sertifikat HTTPS | > 14 hari | ≤ 14 hari | `sudo certbot renew` (biasanya diperpanjang otomatis) |
| Arsip gagal | 0 | ≥ 1 | Tombol **Arsipkan ulang** |
| Menit GitHub Actions | < 1.500/bulan | Mendekati 2.000 | GitHub → Settings → Billing. Kurangi push langsung ke `main` |
| Pemakaian Claude | Sesuai rencana | Batas langganan sering tercapai | Turunkan model staf atau pilih model lebih ringan hanya untuk tahap ringan (tab CEO → Model → Model per tahap), atau naikkan paket |

**Kapasitas disk:** tanpa arsip ±99 MB per video (40 GB ≈ 350 video). Dengan arsip ±3–5 MB per video (≈ 8.000 video).

---

## 6. Keputusan berikutnya

| Opsi | Layak diambil jika… | Perkiraan usaha |
|---|---|---|
| **Upgrade VPS ke 4 GB** | Render sering gagal karena RAM, atau swap terus > 50% | Klik di panel Sumopod, lalu ubah `MAX_TOTAL_CONCURRENCY=2` di `.env` |
| **Arsip cadangan kedua (Cloudflare R2, gratis 10 GB)** | Arsip di Telegram mulai dianggap penting dan tidak boleh hilang | ±1 hari (modul `lib/archive.js` sudah dirancang terpisah) |
| **Fitur YouTube Analytics** | Video mulai rutin diunggah | Tidak bergantung pada arsip: cukup tambah `job.youtube.videoId`. `final.mp4` dan record job tetap ada di VPS. |
| **Pemantau uptime gratis** (UptimeRobot / Better Stack) | Ingin diberi tahu jika situs mati | 10 menit: pantau `https://domain/` (harus 200) |
| **Branch protection di `main`** | Ada orang lain yang ikut mengubah kode | GitHub → Settings → Branches → wajib lulus "Cek kode" |
| **Hapus file saat job dihapus dari daftar** | Disk sering penuh oleh job yang sudah dihapus dari UI | Kecil. Saat ini menghapus job dari daftar **tidak** menghapus foldernya. |

---

## 7. Lapisan keamanan yang aktif

| Lapisan | Melindungi dari |
|---|---|
| Firewall (hanya 22/80/443) + aplikasi hanya di 127.0.0.1 | Akses langsung ke aplikasi/port lain |
| SSH hanya dengan kunci, root dimatikan, fail2ban | Tebak password / brute force |
| HTTPS + HSTS + cookie `Secure; HttpOnly; SameSite=Strict` | Penyadapan, pencurian sesi, CSRF |
| CSP, X-Frame-Options, nosniff, Referrer-Policy | XSS, clickjacking |
| Batas login (nginx 5/menit + aplikasi 10/15 menit) + fail2ban | Menebak token login |
| User `kantor` tanpa sudo + sandbox systemd + batas RAM | Agen Claude merusak sistem / menghabiskan RAM |
| Kunci CI terkunci ke `kantor-update`; file root tidak ikut ter-update dari GitHub | Akun GitHub bocor ≠ akses root ke server |
| Laptop render hanya bisa rsync ke `/var/lib/kantor-render` (user `kantorrender`, `rrsync`, `restrict`) | Laptop rumah yang dibobol ≠ akses ke aplikasi, `.env`, atau shell server |
| Hasil render dari laptop diperiksa ukuran + sha256 sebelum dipakai | File setengah terunggah atau rusak |
| Deploy key read-only | Server tidak bisa mengubah repo |
| Update keamanan otomatis harian | Celah keamanan OS yang sudah diketahui |
| Backup harian `state.json` + `.env` (lokal, 14 hari) + `state.json` ke Telegram | Data hilang karena kesalahan |
| Skrip root (`setup-vps.sh`, `kantor-cek`) tidak memercayai isi folder milik `kantor` | Agen yang disusupi menaikkan hak menjadi root |

### Risiko yang masih tersisa (sengaja diterima)
- **Agen Claude berjalan dengan izin penuh sebagai user `kantor`.** Kalau agen membaca konten jahat (prompt injection), ia bisa mengubah atau menghapus data kantor dan membaca `.env`. Token login dan token bot Telegram sudah **tidak** diteruskan ke agen, tetapi agen yang sengaja mencari masih bisa membacanya dari file `.env`. Batasnya: agen **tidak bisa** menjadi root, menyentuh user lain, atau membuka port baru. Kalau ini terjadi: ganti `ACCESS_TOKEN`, cabut token bot di @BotFather (`/revoke`), isi nilai baru di `deploy/vps.env`, lalu `bash deploy/pasang.sh`.
- **Siapa pun yang bisa push ke repo** bisa menjalankan kode sebagai `kantor` dan memicu deploy, tetapi tidak bisa menjadi root. Kalau suatu saat ada orang lain yang punya akses tulis, pindahkan 3 secret ke GitHub **Environment** `production` dengan reviewer wajib (Settings → Environments), lalu tambahkan `environment: production` di job deploy.
- **Koneksi SSH pertama** dari `pasang.sh` memercayai kunci host VPS apa adanya. Kalau ingin lebih ketat, cocokkan sidik jari kunci host dengan yang tertera di konsol Sumopod.
