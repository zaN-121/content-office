#!/usr/bin/env bash
# Jalankan dari LAPTOP:  bash deploy/pasang.sh <IP-VPS> [user-awal]
# user-awal = user yang diberikan Sumopod (biasanya root). Password-nya diminta SEKALI saja.
set -euo pipefail
IP="${1:?Pakai: bash deploy/pasang.sh <IP-VPS> [user-awal]}"
U="${2:-root}"
KEY="$HOME/.ssh/kantor_vps"
HERE="$(cd "$(dirname "$0")" && pwd)"
# Jaga koneksi tetap hidup selama apt bekerja lama tanpa keluaran.
SSHO=(-o IdentitiesOnly=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=6 -o ConnectTimeout=20)

[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "IP tidak valid: $IP"; exit 1; }
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "kantor-vps-admin" -f "$KEY"

echo "▶ Memasang kunci SSH ke $U@$IP (masukkan password VPS jika diminta)…"
ssh-copy-id -i "$KEY.pub" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new "$U@$IP" >/dev/null

echo "▶ Mengirim skrip & menjalankan pemasangan (±10–20 menit)…"
scp -q "${SSHO[@]}" -i "$KEY" "$HERE/setup-vps.sh" "$U@$IP:setup-vps.sh"
SUDO=""; [ "$U" = root ] || SUDO="sudo"

# Token Claude dibuat DI LAPTOP (browser terbuka otomatis), lalu dititipkan ke server lewat SSH.
if ! ssh "${SSHO[@]}" -i "$KEY" "$U@$IP" "$SUDO grep -qE '^CLAUDE_CODE_OAUTH_TOKEN=.+' /home/kantor/kantor-digital/.env 2>/dev/null"; then
  echo
  echo "▶ Server butuh token Claude (berlaku 1 tahun)."
  echo "  Belum punya? Buka aplikasi Terminal macOS (bukan VS Code), jalankan:  claude setup-token"
  echo "  lalu login di browser dan salin token yang diawali sk-ant-oat…"
  read -r -s -p "  Tempel token di sini (tidak terlihat) — atau Enter kosong untuk login dari sini: " TOK </dev/tty; echo
  TOK=$(printf '%s' "$TOK" | tr -d '[:space:]')
  if [ -z "$TOK" ]; then
    command -v claude >/dev/null || { echo "  ✘ Perintah 'claude' tidak ada di laptop. Pasang dulu: npm i -g @anthropic-ai/claude-code"; exit 1; }
    echo "  Tekan 'c' untuk menyalin link → buka di browser → login → Authorize."
    echo "  Jika browser menampilkan kode, tempel kodenya di sini. Macet? Tutup tab terminal ini lalu pakai cara Terminal macOS di atas."
    claude setup-token </dev/tty || true
    echo
  fi
  until [[ "$TOK" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]]; do
    read -r -s -p "  Tempel token sk-ant-oat… di sini (tidak terlihat), lalu Enter: " TOK </dev/tty; echo
    TOK=$(printf '%s' "$TOK" | tr -d '[:space:]')
    [[ "$TOK" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]] || echo "  ✘ Bukan token Claude (harus diawali sk-ant-). Coba lagi."
  done
  # Dikirim lewat stdin (tidak muncul di daftar proses), disimpan sementara hanya-baca-pemilik.
  printf '%s\n' "$TOK" | ssh "${SSHO[@]}" -i "$KEY" "$U@$IP" 'umask 077; cat > ~/.kantor-claude-token'
  unset TOK
  echo "  ✔ Token dikirim ke server"
fi
# Dijalankan di dalam tmux: kalau koneksi putus, pemasangan tetap berjalan di server.
# Cukup jalankan ulang perintah ini untuk menyambung kembali ke layar yang sama.
ssh -t "${SSHO[@]}" -i "$KEY" "$U@$IP" "command -v tmux >/dev/null || $SUDO apt-get install -y -qq tmux >/dev/null; tmux new-session -A -s kantor-setup '$SUDO bash ./setup-vps.sh; echo; read -p \"Tekan Enter untuk keluar… \" _'"

# Pintasan: setelah ini cukup ketik  ssh kantor-vps
if ! grep -q '^Host kantor-vps$' "$HOME/.ssh/config" 2>/dev/null; then
  printf '\nHost kantor-vps\n  HostName %s\n  User admin\n  IdentityFile %s\n  IdentitiesOnly yes\n' "$IP" "$KEY" >> "$HOME/.ssh/config"
fi
echo
echo "✔ Selesai. Masuk ke server berikutnya dengan:  ssh kantor-vps"
echo "  Cek kesehatan kapan saja:                  ssh kantor-vps sudo kantor-cek"
