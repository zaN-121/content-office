#!/usr/bin/env bash
# Papan skor kesehatan Kantor Digital. Terpasang sebagai /usr/local/bin/kantor-cek.  Pakai: sudo kantor-cek
# ✅ = aman  ⚠️ = perlu perhatian (tidak menggagalkan)  ❌ = harus diperbaiki
# Tanpa pipefail: setiap cek memakai status perintah TERAKHIR di pipanya. Dengan pipefail, `grep -q`
# yang berhenti lebih awal membuat perintah di depannya kena SIGPIPE dan cek salah dilaporkan ❌.
set -u
APP_DIR=/home/kantor/kantor-digital
ENVF=$APP_DIR/.env
DOMAIN=$(cat /etc/kantor/domain 2>/dev/null || echo "")
env_get() { grep -E "^$1=" "$ENVF" 2>/dev/null | tail -1 | cut -d= -f2-; }
PORT=$(env_get PORT); PORT=${PORT:-8787}
[[ "$PORT" =~ ^[0-9]{1,5}$ ]] || PORT=8787  # .env bisa ditulis user kantor: jangan percaya isinya
PASS=0; FAIL=0; WARN=0
pass() { printf '  ✅ %s\n' "$1"; PASS=$((PASS+1)); }
fail() { printf '  ❌ %s\n     → %s\n' "$1" "$2"; FAIL=$((FAIL+1)); }
note() { printf '  ⚠️  %s\n     → %s\n' "$1" "$2"; WARN=$((WARN+1)); }
check() { if eval "$2" >/dev/null 2>&1; then pass "$1"; else fail "$1" "$3"; fi; }
[ "$(id -u)" = 0 ] || { echo "Jalankan dengan sudo: sudo kantor-cek"; exit 2; }

echo; echo "🔒 KEAMANAN"
check "Firewall aktif, hanya 22/80/443 terbuka" \
  "ufw status | grep -q 'Status: active' && [ -z \"\$(ufw status | awk 'NR>4 && \$2 ~ /ALLOW/ {print \$1}' | grep -vE '^(22|80|443|OpenSSH)(/tcp)?$')\" ]" \
  "Dari laptop: bash deploy/pasang.sh"
check "Aplikasi hanya mendengar di 127.0.0.1:$PORT (tertutup dari internet)" \
  "ss -tlnH \"sport = :$PORT\" | awk '{print \$4}' | grep -q . && ! ss -tlnH \"sport = :$PORT\" | awk '{print \$4}' | grep -vqE '^(127\\.0\\.0\\.1|\\[::1\\]):'" \
  "Isi HOST=127.0.0.1 di .env lalu: sudo systemctl restart kantor-digital"
check "SSH: login root dimatikan" "sshd -T | grep -qx 'permitrootlogin no'" "Jalankan deploy/pasang.sh dari laptop agar kunci SSH terpasang"
check "SSH: login password dimatikan" "sshd -T | grep -qx 'passwordauthentication no'" "Jalankan deploy/pasang.sh dari laptop agar kunci SSH terpasang"
check "fail2ban aktif (SSH + login web)" "fail2ban-client status sshd && fail2ban-client status nginx-limit-req" "sudo systemctl restart fail2ban"
check "Update keamanan otomatis aktif" "grep -q 'Unattended-Upgrade \"1\"' /etc/apt/apt.conf.d/20auto-upgrades" "Dari laptop: bash deploy/pasang.sh"
check "File .env hanya bisa dibaca user kantor (600)" "[ \"\$(stat -c %a $ENVF)\" = 600 ]" "sudo chmod 600 $ENVF"
ACCESS=$(env_get ACCESS_TOKEN)
check "Token login kuat (≥ 32 karakter)" "[ \${#ACCESS} -ge 32 ]" "Ganti ACCESS_TOKEN di .env: openssl rand -hex 32 → sudo systemctl restart kantor-digital"
check "Cookie hanya lewat HTTPS (COOKIE_SECURE=1)" "[ \"\$(env_get COOKIE_SECURE)\" = 1 ]" "Isi COOKIE_SECURE=1 di .env lalu restart"
check "Mode tanpa login TIDAK aktif" "! grep -qE '^ALLOW_NO_AUTH=(1|true|yes)' $ENVF" "Hapus ALLOW_NO_AUTH dari .env"

echo; echo "🌐 WEB & HTTPS ($DOMAIN)"
if [ -n "$DOMAIN" ]; then
  H=$(curl -sSI --max-time 10 "https://$DOMAIN/" 2>/dev/null || true)
  check "HTTPS bisa dibuka" "echo \"\$H\" | head -1 | grep -qE ' 200'" "Cek DNS A record → IP VPS, lalu dari laptop: bash deploy/pasang.sh"
  check "HTTP otomatis dialihkan ke HTTPS" "curl -sI --max-time 10 http://$DOMAIN/ | head -1 | grep -qE ' 30[18]'" "sudo certbot --nginx --redirect -d $DOMAIN"
  for h in strict-transport-security content-security-policy x-frame-options x-content-type-options; do
    check "Header keamanan: $h" "echo \"\$H\" | grep -qi '^$h:'" "Dari laptop: bash deploy/pasang.sh"
  done
  check "Versi nginx disembunyikan" "! echo \"\$H\" | grep -qiE '^server: nginx/[0-9]'" "Dari laptop: bash deploy/pasang.sh"
  check "API menolak akses tanpa login (401)" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/api/state)\" = 401 ]" "Pastikan ACCESS_TOKEN terisi di .env"
  check "File rahasia tidak bisa diunduh (/.env)" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/.env)\" = 404 ]" "Dari laptop: bash deploy/pasang.sh"
  END=$(echo | openssl s_client -servername "$DOMAIN" -connect "$DOMAIN:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  if [ -n "$END" ]; then
    DAYS=$(( ($(date -d "$END" +%s) - $(date +%s)) / 86400 ))
    if [ "$DAYS" -gt 14 ]; then pass "Sertifikat HTTPS berlaku $DAYS hari lagi (diperpanjang otomatis)"
    else fail "Sertifikat HTTPS tinggal $DAYS hari" "sudo certbot renew"; fi
  fi
else
  fail "Domain belum diatur" "Dari laptop: bash deploy/pasang.sh"
fi

echo; echo "⚙️  LAYANAN"
check "Kantor Digital berjalan" "systemctl is-active -q kantor-digital" "sudo journalctl -u kantor-digital -n 50"
check "Berjalan sebagai user kantor (bukan root)" "[ \"\$(systemctl show -p User --value kantor-digital)\" = kantor ]" "Dari laptop: bash deploy/pasang.sh"
check "nginx sehat" "nginx -t" "sudo nginx -t   (lihat pesan error)"
if ! journalctl -u kantor-digital -n 300 --no-pager 2>/dev/null | grep 'berjalan di' | tail -1 | grep -q 'mode: live'; then
  fail "Claude Code tidak ditemukan oleh aplikasi" "Dari laptop: bash deploy/pasang.sh"
elif [ -z "$(env_get CLAUDE_CODE_OAUTH_TOKEN)" ] && [ ! -s /home/kantor/.claude/.credentials.json ]; then
  fail "Claude Code belum login (agen belum bisa bekerja)" "Isi CLAUDE_CODE_OAUTH_TOKEN di deploy/vps.env (laptop: claude setup-token) → bash deploy/pasang.sh"
else
  pass "Claude Code terpasang & login (mode: live)"
fi
check "ffmpeg versi 7 atau lebih baru" "ffmpeg -version | head -1 | grep -qE 'version n?([7-9]|[1-9][0-9])\\.'" "Dari laptop: bash deploy/pasang.sh"
check "Lemo-Opuscar terpasang" "find /home/kantor/.claude/plugins -path '*skills/lemo-opuscar/scripts/setup.sh' | grep -q ." "Dari laptop: bash deploy/pasang.sh"
VER=$(sudo -u kantor git -C $APP_DIR log -1 --format='%h %cr' 2>/dev/null)
pass "Versi kode: $VER"

echo; echo "💾 SUMBER DAYA"
FREE_GB=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
USED_PCT=$(df --output=pcent / | tail -1 | tr -dc 0-9)
if [ "$FREE_GB" -lt 3 ]; then fail "Disk tersisa ${FREE_GB} GB (${USED_PCT}% terpakai) — render ditolak" "Isi TELEGRAM_BOT_TOKEN di deploy/vps.env → bash deploy/pasang.sh, atau hapus job lama dari UI"
elif [ "$FREE_GB" -lt 8 ]; then note "Disk tersisa ${FREE_GB} GB (${USED_PCT}% terpakai)" "Pastikan arsip Telegram aktif; pertimbangkan upgrade disk"
else pass "Disk tersisa ${FREE_GB} GB (${USED_PCT}% terpakai)"; fi
check "Swap aktif" "swapon --show | grep -q ." "Dari laptop: bash deploy/pasang.sh"
SWAP_PCT=$(free | awk '/Swap/ {if ($2>0) printf "%d", $3*100/$2; else print 0}')
if [ "$SWAP_PCT" -gt 50 ]; then note "Swap terpakai ${SWAP_PCT}%" "RAM sering penuh. Jika terus terjadi: upgrade ke 4 GB"; else pass "Swap terpakai ${SWAP_PCT}%"; fi
JOBS_MB=$(du -sm $APP_DIR/data/jobs 2>/dev/null | cut -f1); pass "Folder video: ${JOBS_MB:-0} MB"

echo; echo "📦 ARSIP & BACKUP"
if [ -n "$(env_get TELEGRAM_BOT_TOKEN)" ] && [ -n "$(env_get TELEGRAM_CHAT_ID)" ]; then
  pass "Arsip Telegram diatur"
  ERR=$(node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const j=(s.jobs||[]).filter(x=>x.archive&&x.archive.status==="error");console.log(j.length)' "$APP_DIR/data/state.json" 2>/dev/null || echo 0)
  if [ "$ERR" != 0 ]; then note "$ERR job gagal diarsipkan" "Buka job di UI → tombol 'Arsipkan ulang'"; else pass "Tidak ada arsip yang gagal"; fi
else
  note "Arsip Telegram belum diatur (file kerja tidak dihapus, disk cepat penuh)" "Isi TELEGRAM_BOT_TOKEN di deploy/vps.env (laptop) → bash deploy/pasang.sh"
fi
LAST=$(ls -t /var/backups/kantor/kantor-*.tar.gz 2>/dev/null | head -1)
if [ -n "$LAST" ] && [ $(( $(date +%s) - $(stat -c %Y "$LAST") )) -lt 172800 ]; then pass "Backup lokal terbaru: $(basename "$LAST")"
else fail "Backup harian tidak berjalan" "sudo /etc/cron.daily/kantor-backup"; fi
check "CI/CD: kunci GitHub Actions terpasang (terkunci ke kantor-update)" \
  "grep -q '^restrict,command=\"sudo /usr/local/bin/kantor-update' /home/deployer/.ssh/authorized_keys" \
  "Hapus /home/deployer/.ssh/authorized_keys lalu dari laptop: bash deploy/pasang.sh"

TOTAL=$((PASS+FAIL))
echo
echo "════════════════════════════════════════════"
printf "  SKOR: %d/%d ✅   %d ❌   %d ⚠️\n" "$PASS" "$TOTAL" "$FAIL" "$WARN"
[ "$FAIL" = 0 ] && echo "  Status: SIAP LIVE" || echo "  Status: perbaiki item ❌ di atas (ikuti → perintahnya)"
echo "════════════════════════════════════════════"
[ "$FAIL" = 0 ]
