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

## 2. Pemasangan pertama (±30 menit)

**Siapkan dulu:** IP VPS dan password root dari Sumopod, domain Anda, dan akun Telegram.

| # | Langkah | Di mana | Bukti selesai |
|---|---|---|---|
| 1 | Buat **A record** domain (mis. `kantor.domainanda.com`) yang mengarah ke IP VPS | Panel DNS domain | `ping kantor.domainanda.com` menampilkan IP VPS |
| 2 | `bash deploy/pasang.sh <IP-VPS>` | Terminal laptop, di folder proyek | Skrip berjalan sampai akhir |
| 3 | Jawab pertanyaan skrip: domain, email, lalu tempel **deploy key** di GitHub (link-nya dicetak) | Browser | Skrip lanjut sendiri |
| 4 | Login Claude: buka link yang muncul, lalu tempel token `sk-ant-oat…` | Browser + terminal | "Token Claude disimpan" |
| 5 | Tempel **3 GitHub Secrets** yang dicetak skrip (`VPS_HOST`, `VPS_KNOWN_HOSTS`, `VPS_SSH_KEY`) | GitHub → Settings → Secrets → Actions | Ketiganya muncul di daftar secret |
| 6 | **Simpan TOKEN LOGIN** yang ditampilkan di akhir ke password manager | — | Bisa login di `https://domain` |
| 7 | `ssh kantor-vps sudo kantor-telegram` → ikuti 4 langkah di Telegram | Terminal + Telegram | Pesan "✅ Kantor Digital terhubung" muncul di channel |
| 8 | `ssh kantor-vps sudo kantor-cek` | Terminal | **SKOR: semua ✅ → "Status: SIAP LIVE"** |

> Setelah langkah 2, login root dan login dengan password dimatikan. Masuk ke server selalu lewat `ssh kantor-vps`. Kuncinya ada di `~/.ssh/kantor_vps` di laptop: **cadangkan file ini**. Kalau hilang, masuk lewat konsol web Sumopod.

Kalau ada langkah yang terputus, jalankan ulang perintah yang sama. Semua skrip aman dijalankan berulang kali.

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
| Mengganti token login | `ssh kantor-vps` → `sudo nano /home/kantor/kantor-digital/.env` → ganti `ACCESS_TOKEN` (`openssl rand -hex 32`) → restart. Semua sesi otomatis logout. |
| Melihat arsip sebuah video | Buka job di UI → link **"Buka di Telegram ↗"**, atau cari `#job_<id>` di channel |
| Mengambil lagi file kerja | Cukup minta **revisi** di UI; file diambil otomatis. Bisa juga lewat tombol **📥 Pulihkan file kerja**. |
| Memulihkan file tanpa server | Unduh semua part dari Telegram → `cat *.part* > arsip.tar.gz && tar -xzf arsip.tar.gz`. Daftar lengkap ada di `index.json` yang ter-pin. |
| Menerapkan perubahan file `deploy/` | Demi keamanan, file yang dijalankan sebagai root tidak ikut ter-update otomatis. Jalankan `ssh kantor-vps sudo kantor-setup`. Perintah ini mengambil versi terbaru langsung dari GitHub dan menampilkan file `deploy/` yang berubah. |

### Apa yang terjadi pada sebuah video
1. Brainstorm → Script → Studio (render) → QC. File kerja (±100 MB per video) dibuat di VPS.
2. **Selesai & lolos QC** → file kerja dikompres, diberi nama `divisi__tanggal__judul__id`, dipecah per 19 MB, lalu dikirim ke Telegram beserta videonya.
3. Setelah **semua bagian terkonfirmasi**, file kerja dihapus dari VPS. Yang tetap disimpan: `final.mp4`, semua `.md`, dan log (±3–5 MB).
4. Kalau suatu saat diminta revisi → status **"Memulihkan arsip"** → file diunduh dan dicek (sha256) → dikerjakan ulang → hasil revisi diarsipkan lagi sebagai `__r1`, `__r2`, dan seterusnya.
5. Video dengan QC **"perlu perbaikan"** tidak diarsipkan otomatis, supaya mudah direvisi. Ada tombol **📦 Arsipkan sekarang** kalau video sudah dianggap final.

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
| Pemakaian Claude | Sesuai rencana | Batas langganan sering tercapai | Turunkan model staf (tab CEO → Model) atau naikkan paket |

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
| Deploy key read-only | Server tidak bisa mengubah repo |
| Update keamanan otomatis harian | Celah keamanan OS yang sudah diketahui |
| Backup harian `state.json` + `.env` (lokal, 14 hari) + `state.json` ke Telegram | Data hilang karena kesalahan |
| Skrip root (`kantor-setup`, `kantor-cek`) tidak memercayai isi folder milik `kantor` | Agen yang disusupi menaikkan hak menjadi root |

### Risiko yang masih tersisa (sengaja diterima)
- **Agen Claude berjalan dengan izin penuh sebagai user `kantor`.** Kalau agen membaca konten jahat (prompt injection), ia bisa mengubah atau menghapus data kantor dan membaca `.env`. Token login dan token bot Telegram sudah **tidak** diteruskan ke agen, tetapi agen yang sengaja mencari masih bisa membacanya dari file `.env`. Batasnya: agen **tidak bisa** menjadi root, menyentuh user lain, atau membuka port baru. Kalau ini terjadi: ganti `ACCESS_TOKEN`, cabut bot di @BotFather (`/revoke`), lalu `sudo kantor-telegram`.
- **Siapa pun yang bisa push ke repo** bisa menjalankan kode sebagai `kantor` dan memicu deploy, tetapi tidak bisa menjadi root. Kalau suatu saat ada orang lain yang punya akses tulis, pindahkan 3 secret ke GitHub **Environment** `production` dengan reviewer wajib (Settings → Environments), lalu tambahkan `environment: production` di job deploy.
- **Koneksi SSH pertama** dari `pasang.sh` memercayai kunci host VPS apa adanya. Kalau ingin lebih ketat, cocokkan sidik jari kunci host dengan yang tertera di konsol Sumopod.
