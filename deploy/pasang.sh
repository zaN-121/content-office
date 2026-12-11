#!/usr/bin/env bash
# SATU-SATUNYA perintah untuk memasang & memperbarui server, dari laptop:
#     bash deploy/pasang.sh
# Semua pengaturan ada di deploy/vps.env (dibuat dari vps.env.example saat pertama kali). Aman dijalankan ulang.
# Yang dikerjakan otomatis: kunci SSH, pemasangan server, deploy key GitHub, GitHub Secrets untuk CI,
# Chat ID Telegram, dan papan skor kesehatan di akhir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CFG="$HERE/vps.env"
KEY="$HOME/.ssh/kantor_vps"

say()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31m✘ %s\033[0m\n' "$*"; exit 1; }

# ---------- 1. Pengaturan ----------
if [ ! -f "$CFG" ]; then
  cp "$HERE/vps.env.example" "$CFG" && chmod 600 "$CFG"
  die "deploy/vps.env dibuat. Isi VPS_IP, DOMAIN, EMAIL (dan token jika ada), lalu jalankan lagi."
fi
get() { { grep -E "^$1=" "$CFG" || true; } | tail -1 | cut -d= -f2- | tr -d '\r'; }
# Ganti nilai di barisnya sendiri (tetap di bawah penjelasannya); tambahkan di akhir jika belum ada.
put() { local t; t=$(mktemp); awk -v k="$1" -v v="$2" 'BEGIN{d=0} index($0,k"=")==1{print k"="v; d=1; next} {print} END{if(!d) print k"="v}' "$CFG" > "$t" && mv "$t" "$CFG"; chmod 600 "$CFG"; }

IP=$(get VPS_IP); U=$(get VPS_USER); U=${U:-ubuntu}
DOMAIN=$(get DOMAIN); EMAIL=$(get EMAIL)
[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die "VPS_IP di deploy/vps.env belum benar: '$IP'"
[[ "$U" =~ ^[a-z_][a-z0-9_-]*$ ]] || die "VPS_USER tidak valid: '$U'"
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "DOMAIN di deploy/vps.env belum benar: '$DOMAIN'"
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "EMAIL di deploy/vps.env belum benar"
[ -n "$(get ACCESS_TOKEN)" ] || { put ACCESS_TOKEN "$(openssl rand -hex 32)"; ok "ACCESS_TOKEN dibuat dan disimpan di deploy/vps.env"; }
CLAUDE=$(get CLAUDE_CODE_OAUTH_TOKEN)
[ -z "$CLAUDE" ] || [[ "$CLAUDE" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]] || die "CLAUDE_CODE_OAUTH_TOKEN harus diawali sk-ant-"
REPO=$(git -C "$HERE/.." remote get-url origin | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
ok "Server $U@$IP · domain $DOMAIN · repo $REPO"

# ---------- 2. Telegram: deteksi Chat ID otomatis ----------
TG=$(get TELEGRAM_BOT_TOKEN)
if [ -n "$TG" ] && [ -z "$(get TELEGRAM_CHAT_ID)" ]; then
  say "Mencari channel Telegram"
  tg() { printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TG" "$1" | curl -sS --max-time 20 -K - -H 'Content-Type: application/json' -d "${2:-"{}"}"; }
  CHAT=$(tg getUpdates '{"allowed_updates":["channel_post"]}' | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const r=JSON.parse(d);const p=(r.result||[]).map(u=>u.channel_post).filter(Boolean).pop();console.log(p?p.chat.id:"")}catch{console.log("")}})')
  if [ -n "$CHAT" ]; then
    put TELEGRAM_CHAT_ID "$CHAT"
    tg sendMessage "{\"chat_id\":$CHAT,\"text\":\"✅ Kantor Digital terhubung. Arsip video akan dikirim ke sini.\"}" >/dev/null
    ok "Channel ditemukan ($CHAT), pesan uji terkirim"
  else
    warn "Channel belum terdeteksi: pastikan bot jadi ADMIN channel, kirim 1 pesan di channel, lalu jalankan lagi. (Lanjut tanpa arsip.)"
  fi
fi

# ---------- 3. GitHub (memakai login git di laptop ini) ----------
say "Menyiapkan akses GitHub"
GH_TOKEN=$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill 2>/dev/null | sed -n 's/^password=//p')
[ -n "$GH_TOKEN" ] || die "Login GitHub tidak ditemukan di laptop. Lakukan sekali: git push (login), lalu ulangi."
export GH_TOKEN
command -v gh >/dev/null || { echo "  Memasang GitHub CLI (sekali saja)…"; brew install -q gh >/dev/null; }
gh repo view "$REPO" --json name >/dev/null || die "Tidak bisa mengakses repo $REPO dengan login GitHub di laptop ini"
ROTATE_CI=0
# grep tanpa -q agar gh tidak terkena SIGPIPE (pipefail) dan memberi hasil palsu
gh secret list -R "$REPO" | grep '^VPS_SSH_KEY' >/dev/null || ROTATE_CI=1
ok "GitHub siap"

# ---------- 4. SSH ke server ----------
say "Menghubungkan ke server"
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "kantor-vps-admin" -f "$KEY"
SSHO=(-o IdentitiesOnly=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=6 -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new -i "$KEY")
r() { ssh "${SSHO[@]}" "$U@$IP" "$@"; }
if ! r -o BatchMode=yes true 2>/dev/null; then
  echo "  Masukkan password VPS (sekali saja):"
  ssh-copy-id "${SSHO[@]}" "$U@$IP" >/dev/null
fi
SUDO="sudo"; [ "$U" = root ] && SUDO=""
ok "Terhubung"

# Kirim pengaturan (root-only di server) + skrip pemasangan + pembantu jalan-di-latar.
{ for k in DOMAIN EMAIL ACCESS_TOKEN CLAUDE_CODE_OAUTH_TOKEN TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID ELEVENLABS_API_KEY; do printf '%s=%s\n' "$k" "$(get $k)"; done
  echo "ROTATE_CI=$ROTATE_CI"; } | r "$SUDO sh -c 'umask 077; mkdir -p /etc/kantor; cat > /etc/kantor/deploy.env'"
r "$SUDO sh -c 'umask 077; cat > /root/setup-vps.sh'" < "$HERE/setup-vps.sh"
r "$SUDO sh -c 'umask 077; cat > /root/kantor-run.sh'" <<'EOF'
#!/bin/bash
# Jalankan setup di latar (tahan putus koneksi) lalu tampilkan lognya sampai selesai.
running() { [ -f /run/kantor-setup.pid ] && kill -0 "$(cat /run/kantor-setup.pid)" 2>/dev/null; }
if [ "${1:-}" = follow ] && ! running; then
  tail -n 40 /var/log/kantor-setup.log; exit "$(cat /var/log/kantor-setup.exit 2>/dev/null || echo 1)"
fi
if ! running; then
  rm -f /var/log/kantor-setup.exit
  setsid nohup bash -c 'bash /root/setup-vps.sh; echo $? > /var/log/kantor-setup.exit' > /var/log/kantor-setup.log 2>&1 < /dev/null &
  echo $! > /run/kantor-setup.pid
  sleep 1
fi
tail -n +1 -f --pid="$(cat /run/kantor-setup.pid)" /var/log/kantor-setup.log
exit "$(cat /var/log/kantor-setup.exit 2>/dev/null || echo 1)"
EOF

# ---------- 5. Pemasangan (otomatis; daftarkan deploy key jika diminta) ----------
say "Memasang server (pertama kali ±15–30 menit; tidak perlu diawasi)"
run_setup() {
  local mode=start rc
  while :; do
    rc=0; r "$SUDO bash /root/kantor-run.sh $mode" || rc=$?
    [ "$rc" = 255 ] || return "$rc"           # 255 = koneksi SSH putus → sambung lagi
    warn "Koneksi putus, menyambung lagi (pemasangan tetap berjalan di server)…"; sleep 5; mode=follow
  done
}
for attempt in 1 2; do
  rc=0; run_setup || rc=$?
  [ "$rc" = 10 ] || break
  echo "  Mendaftarkan deploy key (read-only) ke GitHub…"
  r "$SUDO cat /home/kantor/.ssh/id_deploy.pub" | gh repo deploy-key add - -R "$REPO" --title "kantor-vps $(date +%F)" >/dev/null 2>&1 || true
done
[ "$rc" = 0 ] || die "Pemasangan berhenti (kode $rc). Lihat baris merah di atas, perbaiki, lalu jalankan lagi: bash deploy/pasang.sh"

# ---------- 6. GitHub Secrets untuk CI/CD ----------
if r "$SUDO test -d /etc/kantor/ci"; then
  for n in VPS_HOST VPS_KNOWN_HOSTS VPS_SSH_KEY; do r "$SUDO cat /etc/kantor/ci/$n" | gh secret set "$n" -R "$REPO" >/dev/null; done
  r "$SUDO rm -rf /etc/kantor/ci"
  ok "GitHub Secrets untuk deploy otomatis terpasang (kunci privat dihapus dari server)"
fi

# Pintasan: setelah ini cukup  ssh kantor-vps
if ! grep -q '^Host kantor-vps$' "$HOME/.ssh/config" 2>/dev/null; then
  printf '\nHost kantor-vps\n  HostName %s\n  User admin\n  IdentityFile %s\n  IdentitiesOnly yes\n' "$IP" "$KEY" >> "$HOME/.ssh/config"
fi

say "Selesai"
echo "  Buka:        https://$DOMAIN"
echo "  Token login: nilai ACCESS_TOKEN di deploy/vps.env"
[ -n "$CLAUDE" ] || warn "CLAUDE_CODE_OAUTH_TOKEN masih kosong → agen belum bisa bekerja. Isi di deploy/vps.env lalu jalankan lagi."
[ -n "$(get TELEGRAM_CHAT_ID)" ] || warn "Arsip Telegram belum aktif → isi TELEGRAM_BOT_TOKEN di deploy/vps.env lalu jalankan lagi."
echo "  Ubah pengaturan apa pun: edit deploy/vps.env → bash deploy/pasang.sh"
