#!/usr/bin/env bash
# Pasang laptop render (Dell / mesin Linux dengan GPU) sebagai worker render jarak jauh untuk Kantor Digital.
# Jalankan DI LAPTOP RENDER sebagai user biasa (akan meminta password sudo):
#     bash pasang-dell.sh <IP_VPS>
# Aman dijalankan ulang. Butuh lebih dulu: Node 20+ (~/.local/node), ffmpeg, dan ~/lemo-opuscar (versi sama dengan server).
# Yang dikerjakan:
#   1. user masuk grup render + video (GPU tetap terpakai walau tidak ada yang login di desktop)
#   2. kunci SSH khusus ~/.ssh/kantor_render + alias "kantor-render" (user terbatas kantorrender, hanya rsync ke antrean)
#   3. worker.mjs → ~/kantor-render-worker, pengaturan ~/.config/kantor-render/worker.env
#   4. service systemd kantor-render-worker (jalan saat menyala, pulih sendiri bila crash)
#   5. laptop tidak tidur (lid ditutup / idle), karena ini server
# Di akhir mencetak kunci publik: daftarkan di server dengan  bash deploy/render-vps.sh "<kunci>"  dari laptop admin.
set -euo pipefail
IP="${1:-}"
[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "pemakaian: bash pasang-dell.sh <IP_VPS>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
ME="$(id -un)"
say() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()  { printf '  \033[32m✔\033[0m %s\n' "$*"; }
die() { printf '\n\033[31m✘ %s\033[0m\n' "$*"; exit 1; }

say "Memeriksa alat"
NODE="$HOME/.local/node/bin/node"; [ -x "$NODE" ] || NODE="$(command -v node || true)"
[ -n "$NODE" ] && [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 20 ] || die "Node 20+ belum ada (~/.local/node atau PATH)"
FF="$HOME/.local/bin/ffmpeg"; [ -x "$FF" ] || FF="$(command -v ffmpeg || true)"; [ -n "$FF" ] || die "ffmpeg belum ada"
[ -f "$HOME/lemo-opuscar/core/render/video.mjs" ] || die "~/lemo-opuscar belum ada"
[ -d "$HOME/lemo-opuscar/node_modules/playwright-core" ] || die "~/lemo-opuscar belum dipasang (npm ci)"
FFV="$("$FF" -version | sed -n '1s/^ffmpeg version n\{0,1\}\([0-9][0-9]*\)\..*/\1/p')"
[ -z "$FFV" ] || [ "$FFV" -ge 7 ] || echo "  PERINGATAN: ffmpeg $FFV < 7; tugas mux (loudnorm) butuh ffmpeg 7 atau lebih baru, kalau tidak ia gagal dan jatuh ke server"
ok "node $("$NODE" -v), $("$FF" -version | head -1 | cut -d' ' -f1-3), library $(git -C "$HOME/lemo-opuscar" rev-parse --short HEAD)"

say "Akses GPU tanpa login desktop"
sudo usermod -aG render,video "$ME"
ok "$ME masuk grup render dan video"

say "Kunci SSH ke server"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
[ -f "$HOME/.ssh/kantor_render" ] || ssh-keygen -q -t ed25519 -N "" -C "kantor-render-worker@$(hostname)" -f "$HOME/.ssh/kantor_render"
if ! grep -q "^Host kantor-render$" "$HOME/.ssh/config" 2>/dev/null; then
  cat >> "$HOME/.ssh/config" <<EOF

Host kantor-render
  HostName $IP
  User kantorrender
  IdentityFile ~/.ssh/kantor_render
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
  ServerAliveInterval 30
  ControlMaster auto
  ControlPath ~/.ssh/cm-kantor-render
  ControlPersist 10m
EOF
fi
chmod 600 "$HOME/.ssh/config"
ok "alias kantor-render → kantorrender@$IP"

say "Worker"
install -d "$HOME/kantor-render-worker" "$HOME/.config/kantor-render"
install -m 644 "$HERE/worker.mjs" "$HOME/kantor-render-worker/worker.mjs"
TASKS_JS="$HERE/../../lib/remote-tasks.js"; [ -f "$TASKS_JS" ] || TASKS_JS="$HERE/remote-tasks.js"
[ -f "$TASKS_JS" ] || die "lib/remote-tasks.js tidak ditemukan: jalankan skrip ini dari salinan repo (deploy/render-worker/) atau taruh remote-tasks.js di sebelah skrip"
install -m 644 "$TASKS_JS" "$HOME/kantor-render-worker/remote-tasks.cjs"   # daftar tugas yang boleh dijalankan worker
ENVF="$HOME/.config/kantor-render/worker.env"
[ -f "$ENVF" ] || cat > "$ENVF" <<EOF
# Pengaturan worker laptop render. Ubah lalu: sudo systemctl restart kantor-render-worker
WORKER_NAME=$(hostname -s)
RENDER_HOST=kantor-render
LIB=$HOME/lemo-opuscar
LEMO_ANGLE=vulkan
RENDER_WORKERS=1
MAX_TEMP_C=85
POLL_S=15
EOF
ok "~/kantor-render-worker/worker.mjs, pengaturan di $ENVF"

say "Service systemd"
sudo tee /etc/systemd/system/kantor-render-worker.service >/dev/null <<EOF
[Unit]
Description=Kantor Digital: worker laptop render (GPU)
After=network-online.target
Wants=network-online.target

[Service]
User=$ME
SupplementaryGroups=render video
WorkingDirectory=$HOME/kantor-render-worker
EnvironmentFile=$ENVF
Environment=PATH=$HOME/.local/node/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=$NODE $HOME/kantor-render-worker/worker.mjs
Restart=always
RestartSec=15
Nice=5

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable kantor-render-worker >/dev/null 2>&1
ok "kantor-render-worker terpasang (dinyalakan setelah kunci terdaftar di server)"

say "Laptop sebagai server: tidak tidur"
sudo install -d /etc/systemd/logind.conf.d
printf '[Login]\nHandleLidSwitch=ignore\nHandleLidSwitchExternalPower=ignore\nHandleLidSwitchDocked=ignore\n' | sudo tee /etc/systemd/logind.conf.d/kantor-render.conf >/dev/null
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1
ok "lid ditutup tidak membuat tidur; suspend dimatikan (berlaku setelah reboot / login ulang)"

say "Langkah berikutnya"
echo "  Daftarkan kunci ini di server (dari laptop admin: bash deploy/render-vps.sh \"<kunci>\"):"
echo
cat "$HOME/.ssh/kantor_render.pub"
echo
echo "  Setelah itu nyalakan worker:  sudo systemctl restart kantor-render-worker && journalctl -u kantor-render-worker -f"
