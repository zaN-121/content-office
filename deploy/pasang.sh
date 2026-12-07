#!/usr/bin/env bash
# Jalankan dari LAPTOP:  bash deploy/pasang.sh <IP-VPS> [user-awal]
# user-awal = user yang diberikan Sumopod (biasanya root). Password-nya diminta SEKALI saja.
set -euo pipefail
IP="${1:?Pakai: bash deploy/pasang.sh <IP-VPS> [user-awal]}"
U="${2:-root}"
KEY="$HOME/.ssh/kantor_vps"
HERE="$(cd "$(dirname "$0")" && pwd)"

[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "IP tidak valid: $IP"; exit 1; }
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "kantor-vps-admin" -f "$KEY"

echo "▶ Memasang kunci SSH ke $U@$IP (masukkan password VPS jika diminta)…"
ssh-copy-id -i "$KEY.pub" -o StrictHostKeyChecking=accept-new "$U@$IP" >/dev/null

echo "▶ Mengirim skrip & menjalankan pemasangan (±10–20 menit)…"
scp -q -i "$KEY" "$HERE/setup-vps.sh" "$U@$IP:/tmp/setup-vps.sh"
SUDO=""; [ "$U" = root ] || SUDO="sudo"
ssh -t -i "$KEY" "$U@$IP" "$SUDO bash /tmp/setup-vps.sh; rm -f /tmp/setup-vps.sh"

# Pintasan: setelah ini cukup ketik  ssh kantor-vps
if ! grep -q '^Host kantor-vps$' "$HOME/.ssh/config" 2>/dev/null; then
  printf '\nHost kantor-vps\n  HostName %s\n  User admin\n  IdentityFile %s\n  IdentitiesOnly yes\n' "$IP" "$KEY" >> "$HOME/.ssh/config"
fi
echo
echo "✔ Selesai. Masuk ke server berikutnya dengan:  ssh kantor-vps"
echo "  Cek kesehatan kapan saja:                  ssh kantor-vps sudo kantor-cek"
