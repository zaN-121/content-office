#!/usr/bin/env bash
# Kantor Digital — pemasangan VPS sekali jalan (Ubuntu 22.04/24.04). Aman dijalankan ulang.
# Biasanya dipanggil oleh deploy/pasang.sh dari laptop. Manual:  sudo bash setup-vps.sh
set -euo pipefail

REPO_SSH="${REPO_SSH:-git@github.com:zaN-121/el-contole.git}"
APP_USER=kantor
APP_DIR=/home/$APP_USER/kantor-digital
ADMIN_USER="${ADMIN_USER:-admin}"
CONF_DIR=/etc/kantor
PORT=8787

say()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31m✘ %s\033[0m\n' "$*"; exit 1; }
ask()  { local v; read -r -p "  $1: " v </dev/tty; printf '%s' "$v"; }
pause(){ read -r -p "  ↳ $1 — tekan Enter jika sudah… " _ </dev/tty; }
# Tanpa -i: sudo -i mengubah baris baru menjadi sambungan baris sehingga perintah multi-baris rusak.
as_app(){ sudo -u "$APP_USER" -H bash -lc "cd ~ && $1"; }

[ "$(id -u)" = 0 ] || die "Jalankan sebagai root: sudo bash $0"
# Jangan pernah berhenti diam-diam: sebutkan baris & perintah yang gagal.
trap 'printf "\\n\\033[31m✘ Berhenti di baris %s: %s\\033[0m\\n  Jalankan ulang pasang.sh; langkah yang sudah selesai dilewati.\\n" "$LINENO" "$BASH_COMMAND"' ERR
# SSH harus selalu hidup (Ubuntu 24.04 memakai ssh.socket, 22.04 memakai ssh.service).
ensure_ssh() {
  mkdir -p /run/sshd && chmod 755 /run/sshd
  systemctl enable -q ssh 2>/dev/null || true
  if systemctl list-unit-files ssh.socket >/dev/null 2>&1 && systemctl is-enabled -q ssh.socket 2>/dev/null; then
    systemctl is-active -q ssh.socket || systemctl restart ssh.socket || true
  else
    systemctl is-active -q ssh || systemctl restart ssh || true
  fi
}
grep -qiE 'ubuntu' /etc/os-release || warn "Skrip ini diuji di Ubuntu; OS lain mungkin perlu penyesuaian."
mkdir -p "$CONF_DIR" && chmod 700 "$CONF_DIR"

# ---------- 0. Pertanyaan (disimpan, tidak ditanya lagi saat dijalankan ulang) ----------
say "Data yang dibutuhkan"
[ -s $CONF_DIR/domain ] || ask "Domain untuk kantor (mis. kantor.domainanda.com)" > $CONF_DIR/domain
[ -s $CONF_DIR/email ]  || ask "Email untuk sertifikat HTTPS (pemberitahuan kedaluwarsa)" > $CONF_DIR/email
DOMAIN=$(cat $CONF_DIR/domain); EMAIL=$(cat $CONF_DIR/email)
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { rm -f $CONF_DIR/domain; die "Domain tidak valid: $DOMAIN"; }
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { rm -f $CONF_DIR/email; die "Email tidak valid: $EMAIL"; }
ok "Domain: $DOMAIN   Email: $EMAIL"

# ---------- 1. Paket sistem + update keamanan otomatis ----------
say "1/9 Paket sistem & update keamanan otomatis"
export DEBIAN_FRONTEND=noninteractive
# Jangan biarkan needrestart me-restart sshd di tengah sesi (memutus koneksi pemasangan).
export NEEDRESTART_SUSPEND=1
ensure_ssh   # pulihkan SSH jika upgrade sebelumnya mematikannya
dpkg --configure -a >/dev/null 2>&1 || true   # selesaikan apt yang terputus sebelumnya
apt-get update -qq
apt-get -y -qq -o Dpkg::Options::=--force-confold upgrade
apt-get install -y -qq git curl ca-certificates xz-utils python3 python3-venv nginx certbot python3-certbot-nginx \
  ufw fail2ban unattended-upgrades openssl tar fonts-noto-core fonts-noto-color-emoji >/dev/null
# Pustaka Chromium headless (dipakai render). Ubuntu 24.04 memakai nama ber-akhiran t64.
for p in libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 \
         libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2; do
  apt-get install -y -qq "${p}t64" >/dev/null 2>&1 || apt-get install -y -qq "$p" >/dev/null 2>&1 || warn "lewati $p"
done
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
ok "Paket terpasang; patch keamanan dipasang otomatis setiap hari"

# ---------- 2. Swap ----------
say "2/9 Swap 4 GB"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/99-kantor.conf && sysctl -q -p /etc/sysctl.d/99-kantor.conf
ok "$(swapon --show --noheadings | awk '{print $1" "$3}')"

# ---------- 3. Node 22 + ffmpeg 7 ----------
say "3/9 Node.js 22 & ffmpeg 7"
if ! node -v 2>/dev/null | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null && apt-get install -y -qq nodejs >/dev/null
fi
ok "node $(node -v)"
ffv=$(ffmpeg -version 2>/dev/null | head -1 | sed -E 's/^ffmpeg version n?([0-9]+).*/\1/' || true)
if ! [[ "$ffv" =~ ^[0-9]+$ ]] || [ "$ffv" -lt 7 ]; then
  arch=$(dpkg --print-architecture); [ "$arch" = arm64 ] || arch=amd64
  tmp=$(mktemp -d); curl -fsSL "https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-$arch-static.tar.xz" | tar -xJ -C "$tmp"
  install -m 755 "$tmp"/ffmpeg-*-static/ffmpeg "$tmp"/ffmpeg-*-static/ffprobe /usr/local/bin/ && rm -rf "$tmp"
fi
ok "$(ffmpeg -version | head -1 | cut -c1-40)"

# ---------- 4. User ----------
say "4/9 User: $APP_USER (aplikasi), $ADMIN_USER (Anda), deployer (CI)"
id $APP_USER >/dev/null 2>&1 || adduser --disabled-password --gecos "" $APP_USER >/dev/null
id deployer  >/dev/null 2>&1 || adduser --disabled-password --gecos "" deployer >/dev/null
if ! id "$ADMIN_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$ADMIN_USER" >/dev/null
fi
usermod -aG sudo "$ADMIN_USER"
echo "$ADMIN_USER ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-kantor-admin && chmod 440 /etc/sudoers.d/90-kantor-admin
# Kunci SSH admin = kunci yang sekarang dipakai untuk login root (dipasang oleh pasang.sh).
install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" /home/$ADMIN_USER/.ssh
src_keys=/root/.ssh/authorized_keys; [ -n "${SUDO_USER:-}" ] && src_keys=$(eval echo "~$SUDO_USER")/.ssh/authorized_keys
if [ -s "$src_keys" ]; then
  cat "$src_keys" >> /home/$ADMIN_USER/.ssh/authorized_keys
  sort -u -o /home/$ADMIN_USER/.ssh/authorized_keys /home/$ADMIN_USER/.ssh/authorized_keys
  chown "$ADMIN_USER:$ADMIN_USER" /home/$ADMIN_USER/.ssh/authorized_keys && chmod 600 /home/$ADMIN_USER/.ssh/authorized_keys
fi
ok "User siap (kantor & deployer tanpa sudo; $ADMIN_USER dengan sudo)"

# ---------- 5. Firewall, fail2ban, SSH ----------
say "5/9 Firewall, fail2ban, SSH"
ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
mkdir -p /run/sshd; SSH_PORT=$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}'); ufw allow "${SSH_PORT:-22}/tcp" >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
ok "UFW: hanya 22, 80, 443 yang terbuka"
cat > /etc/fail2ban/jail.d/kantor.local <<'EOF'
[sshd]
enabled = true
maxretry = 5
bantime = 1h

[nginx-limit-req]
enabled = true
port = http,https
logpath = /var/log/nginx/error.log
maxretry = 10
findtime = 10m
bantime = 1h
EOF
systemctl enable -q --now fail2ban && systemctl restart fail2ban
ok "fail2ban aktif (SSH + percobaan login web)"
if [ -s /home/$ADMIN_USER/.ssh/authorized_keys ]; then
  rm -f /etc/ssh/sshd_config.d/99-kantor.conf
  # 00- agar dibaca lebih dulu dari 50-cloud-init.conf (sshd memakai nilai pertama yang ditemukan).
  cat > /etc/ssh/sshd_config.d/00-kantor.conf <<EOF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
MaxAuthTries 6
X11Forwarding no
EOF
  if sshd -t; then
    # Kode keluar reload tidak bisa dipercaya di Ubuntu 24.04 (ssh.socket); periksa hasil akhirnya langsung.
    systemctl reload-or-restart ssh 2>/dev/null || systemctl reload-or-restart sshd 2>/dev/null || true
    ensure_ssh || true
    if sshd -T 2>/dev/null | grep -qx 'passwordauthentication no' && systemctl is-active -q ssh.socket ssh 2>/dev/null; then
      ok "SSH: root & password dimatikan. Login berikutnya:  ssh $ADMIN_USER@$(hostname -I | awk '{print $1}')"
    else
      warn "SSH belum memakai pengaturan baru — akan dicek ulang oleh kantor-cek"
    fi
  else
    rm -f /etc/ssh/sshd_config.d/00-kantor.conf; warn "Konfigurasi SSH tidak valid — tidak diubah"
  fi
else
  warn "Belum ada kunci SSH untuk $ADMIN_USER — SSH TIDAK dikunci agar Anda tidak terkunci. Jalankan lewat pasang.sh."
fi

# ---------- 6. Ambil kode (deploy key read-only) ----------
say "6/9 Ambil kode dari GitHub (private)"
as_app 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && [ -f ~/.ssh/id_deploy ] || ssh-keygen -q -t ed25519 -N "" -C "kantor-vps-deploy" -f ~/.ssh/id_deploy'
as_app 'ssh-keyscan -t ed25519 github.com 2>/dev/null >> ~/.ssh/known_hosts; sort -u -o ~/.ssh/known_hosts ~/.ssh/known_hosts
printf "Host github.com\n  IdentityFile ~/.ssh/id_deploy\n  IdentitiesOnly yes\n" > ~/.ssh/config; chmod 600 ~/.ssh/config'
until GIT_ERR=$(as_app "git ls-remote -q $REPO_SSH 2>&1 >/dev/null"); do
  echo
  echo "  Tempel kunci di bawah ini ke GitHub:"
  echo "  https://github.com/zaN-121/el-contole/settings/keys/new"
  echo "  Title: kantor-vps   •   JANGAN centang 'Allow write access'"
  echo
  echo "  $(cat /home/$APP_USER/.ssh/id_deploy.pub)"
  echo
  [ -n "${GIT_ERR:-}" ] && echo "  (Pesan GitHub: $(echo "$GIT_ERR" | tail -2 | tr '\n' ' '))"
  pause "Sudah ditempel di GitHub"
done
if [ -d $APP_DIR/.git ]; then as_app "cd $APP_DIR && git pull -q --ff-only"; else as_app "git clone -q $REPO_SSH $APP_DIR"; fi
ok "Kode ada di $APP_DIR ($(as_app "cd $APP_DIR && git log --oneline -1"))"
# File yang dijalankan/dipasang sebagai root diambil dari clone baru milik root, BUKAN dari $APP_DIR
# (folder itu bisa diubah oleh user kantor / agen).
[ -s $CONF_DIR/github_known_hosts ] || ssh-keyscan -t ed25519 github.com 2>/dev/null > $CONF_DIR/github_known_hosts
GIT_ROOT_SSH="ssh -i /home/$APP_USER/.ssh/id_deploy -o IdentitiesOnly=yes -o UserKnownHostsFile=$CONF_DIR/github_known_hosts -o StrictHostKeyChecking=yes"
SRC_TMP=$(mktemp -d); trap 'rm -rf "$SRC_TMP"' EXIT
GIT_SSH_COMMAND="$GIT_ROOT_SSH" git clone -q --depth 1 "$REPO_SSH" "$SRC_TMP/r"
SRC=$SRC_TMP/r

# ---------- 7. Claude Code, uv, Lemo-Opuscar, .env ----------
say "7/9 Claude Code, Lemo-Opuscar & .env"
as_app 'mkdir -p ~/.npm-global && npm config set prefix ~/.npm-global >/dev/null
grep -q npm-global ~/.bashrc || echo "export PATH=\$HOME/.npm-global/bin:\$HOME/.local/bin:\$PATH" >> ~/.bashrc'
as_app 'export PATH=$HOME/.npm-global/bin:$HOME/.local/bin:$PATH; command -v claude >/dev/null || npm install -g -s @anthropic-ai/claude-code'
as_app 'command -v uv >/dev/null || [ -x ~/.local/bin/uv ] || curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null'
ENVF=$APP_DIR/.env
if [ ! -f "$ENVF" ]; then
  cp $APP_DIR/.env.example "$ENVF"
  sed -i "s/^ACCESS_TOKEN=.*/ACCESS_TOKEN=$(openssl rand -hex 32)/; s/^COOKIE_SECURE=.*/COOKIE_SECURE=1/; s/^MAX_TOTAL_CONCURRENCY=.*/MAX_TOTAL_CONCURRENCY=1/; s/^MONITOR_SERVICES=.*/MONITOR_SERVICES=nginx,fail2ban/" "$ENVF"
  NEW_TOKEN=1
fi
chown $APP_USER:$APP_USER "$ENVF" && chmod 600 "$ENVF"
PORT=$(grep -E '^PORT=' "$ENVF" | cut -d= -f2); PORT=${PORT:-8787}
[[ "$PORT" =~ ^[0-9]{1,5}$ ]] || PORT=8787  # .env bisa ditulis user kantor: jangan percaya isinya
# Token Claude dibuat di laptop oleh pasang.sh (claude setup-token) lalu dititipkan lewat SSH,
# karena menempel kode login ke layar server sering gagal.
TOKF=""
for f in /root/.kantor-claude-token ${SUDO_USER:+"$(eval echo "~$SUDO_USER")/.kantor-claude-token"}; do
  [ -s "$f" ] && TOKF=$f
done
if [ -n "$TOKF" ]; then
  tok=$(tr -d '[:space:]' < "$TOKF"); shred -u "$TOKF" 2>/dev/null || rm -f "$TOKF"
  if [[ "$tok" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]]; then
    sed -i '/^#\? *CLAUDE_CODE_OAUTH_TOKEN=/d' "$ENVF" && echo "CLAUDE_CODE_OAUTH_TOKEN=$tok" >> "$ENVF"; ok "Token Claude disimpan di .env"
  else warn "Token Claude yang dikirim tidak valid (harus diawali sk-ant-) — jalankan ulang pasang.sh"; fi
elif ! grep -qE '^CLAUDE_CODE_OAUTH_TOKEN=.+' "$ENVF"; then
  warn "Token Claude belum ada — jalankan pasang.sh dari laptop (token dibuat di sana)"
fi
if [ -z "$(find /home/$APP_USER/.claude/plugins -path '*skills/lemo-opuscar/scripts/setup.sh' 2>/dev/null | head -1)" ]; then
  as_app 'export PATH=$HOME/.npm-global/bin:$HOME/.local/bin:$PATH
claude plugin marketplace add lemomo-ai/lemo-opuscar && claude plugin install lemo-opuscar@lemolab' || warn "Plugin Lemo-Opuscar gagal dipasang (butuh login Claude dulu)"
fi
S=$(find /home/$APP_USER/.claude/plugins -path '*skills/lemo-opuscar/scripts/setup.sh' 2>/dev/null | head -1 || true)
if [ -n "$S" ]; then
  as_app "export PATH=\$HOME/.npm-global/bin:\$HOME/.local/bin:\$PATH; sh '$S' >/dev/null && sh '$S' deps voice music" || warn "Sebagian paket Lemo-Opuscar gagal — lihat pesan di atas"
  ok "Lemo-Opuscar siap"
fi

# ---------- 8. systemd + nginx + HTTPS ----------
say "8/9 Layanan, nginx & HTTPS"
install -m 644 $SRC/deploy/kantor-digital.service /etc/systemd/system/kantor-digital.service
systemctl daemon-reload && systemctl enable -q kantor-digital && systemctl restart kantor-digital
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" $SRC/deploy/nginx-kantor.conf > /etc/nginx/sites-available/kantor
ln -sf /etc/nginx/sites-available/kantor /etc/nginx/sites-enabled/kantor
rm -f /etc/nginx/sites-enabled/default
sed -i 's/# *server_tokens off;/server_tokens off;/' /etc/nginx/nginx.conf
nginx -t -q && systemctl reload nginx
myip=$(curl -fsS4 https://api.ipify.org || hostname -I | awk '{print $1}')
dnsip=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
if [ -d /etc/letsencrypt/live/$DOMAIN ]; then
  # Template nginx baru saja ditulis ulang → pasang kembali sertifikat yang sudah ada.
  certbot --nginx -n --redirect -d "$DOMAIN" --reinstall >/dev/null && ok "HTTPS aktif (perpanjangan otomatis oleh certbot.timer)"
elif [ "$dnsip" = "$myip" ]; then
  certbot --nginx -n --agree-tos --redirect -m "$EMAIL" -d "$DOMAIN" && ok "HTTPS aktif"
else
  warn "DNS $DOMAIN → '${dnsip:-belum ada}', seharusnya → $myip. Buat A record lalu jalankan ulang skrip ini."
fi

# ---------- 9. CI/CD, backup, alat bantu ----------
say "9/9 CI/CD, backup & alat bantu"
install -m 755 $SRC/deploy/kantor-update.sh /usr/local/bin/kantor-update
install -m 755 $SRC/deploy/cek-kesehatan.sh /usr/local/bin/kantor-cek
install -m 755 $SRC/deploy/atur-telegram.sh /usr/local/bin/kantor-telegram
# kantor-setup: jalankan ulang setup-vps.sh versi terbaru langsung dari GitHub (bukan dari folder user kantor).
{
  echo '#!/usr/bin/env bash'
  echo 'set -euo pipefail'
  echo 'd=$(mktemp -d); trap '"'"'rm -rf "$d"'"'"' EXIT'
  echo "GIT_SSH_COMMAND='$GIT_ROOT_SSH' git clone -q --depth 1 '$REPO_SSH' \"\$d/r\""
  echo 'echo "Commit terakhir yang mengubah deploy/:"; git -C "$d/r" log -1 --stat --format="%h %s" -- deploy/ || true'
  echo 'bash "$d/r/deploy/setup-vps.sh"'
} > /usr/local/bin/kantor-setup
chmod 755 /usr/local/bin/kantor-setup
cat > /etc/sudoers.d/91-kantor-deployer <<'EOF'
deployer ALL=(root) NOPASSWD: /usr/local/bin/kantor-update update, /usr/local/bin/kantor-update update force
EOF
chmod 440 /etc/sudoers.d/91-kantor-deployer && visudo -cq
install -d -m 700 -o deployer -g deployer /home/deployer/.ssh
if [ ! -s /home/deployer/.ssh/authorized_keys ]; then
  tmp=$(mktemp -d); ssh-keygen -q -t ed25519 -N "" -C "github-actions" -f "$tmp/k"
  # Kunci ini hanya bisa menjalankan kantor-update (tanpa shell, tanpa forwarding).
  echo "restrict,command=\"sudo /usr/local/bin/kantor-update \\\"\$SSH_ORIGINAL_COMMAND\\\"\" $(cat "$tmp/k.pub")" > /home/deployer/.ssh/authorized_keys
  chown deployer:deployer /home/deployer/.ssh/authorized_keys && chmod 600 /home/deployer/.ssh/authorized_keys
  KH=$(for f in /etc/ssh/ssh_host_*_key.pub; do echo "$myip $(cut -d' ' -f1,2 "$f")"; done)
  echo
  echo "  ═══ Tempel 3 nilai ini di GitHub → https://github.com/zaN-121/el-contole/settings/secrets/actions/new ═══"
  echo; echo "  Nama: VPS_HOST";        echo "  $myip"
  echo; echo "  Nama: VPS_KNOWN_HOSTS"; echo "$KH"
  echo; echo "  Nama: VPS_SSH_KEY  (salin SEMUA baris, termasuk BEGIN/END)"; cat "$tmp/k"
  echo
  shred -u "$tmp/k" && rm -rf "$tmp"
  pause "3 secret sudah ditempel (kunci privat sudah dihapus dari server; jika terlewat, hapus /home/deployer/.ssh/authorized_keys lalu jalankan ulang)"
  clear; printf '\033[3J'  # hapus kunci privat dari layar & scrollback
fi
cat > /etc/cron.daily/kantor-backup <<EOF
#!/bin/sh
# Cadangan harian state.json + .env (14 hari). Video & file kerja diarsip ke Telegram oleh aplikasi.
d=/var/backups/kantor; mkdir -p \$d; chmod 700 \$d
tar -czf \$d/kantor-\$(date +%F).tar.gz -C $APP_DIR .env data/state.json 2>/dev/null && chmod 600 \$d/*.tar.gz
find \$d -name 'kantor-*.tar.gz' -mtime +14 -delete
EOF
chmod 755 /etc/cron.daily/kantor-backup && /etc/cron.daily/kantor-backup
ok "kantor-update, kantor-cek, kantor-telegram terpasang; backup harian aktif"

# ---------- Selesai ----------
if [ "${NEW_TOKEN:-}" = 1 ]; then
  echo; echo "  🔑 TOKEN LOGIN KANTOR (simpan di password manager, hanya ditampilkan sekali):"
  echo "     $(grep -E '^ACCESS_TOKEN=' "$ENVF" | cut -d= -f2)"
fi
grep -qE '^TELEGRAM_BOT_TOKEN=.+' "$ENVF" || echo "  📦 Arsip Telegram belum diatur → jalankan:  sudo kantor-telegram"
echo
/usr/local/bin/kantor-cek || true
