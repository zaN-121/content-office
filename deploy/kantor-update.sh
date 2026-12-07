#!/usr/bin/env bash
# Terpasang sebagai /usr/local/bin/kantor-update (milik root). Dipanggil GitHub Actions lewat user `deployer`,
# atau manual:  sudo kantor-update update   |   sudo kantor-update "update force"
# Exit: 0 = berhasil, 75 = ditunda (ada video sedang dikerjakan), lainnya = gagal.
set -euo pipefail
APP_DIR=/home/kantor/kantor-digital

case "${1:-}" in
  update)         FORCE=0 ;;
  "update force") FORCE=1 ;;
  *) echo "Perintah tidak dikenal. Gunakan: update | \"update force\""; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || { echo "Harus dijalankan lewat sudo"; exit 2; }
exec 9>/run/kantor-update.lock
flock -n 9 || { echo "Update lain sedang berjalan"; exit 75; }

app() { sudo -u kantor -H bash -c "cd $APP_DIR && $1"; }
OLD=$(app 'git rev-parse --short HEAD')
app 'git fetch -q origin main && git reset -q --hard origin/main'
NEW=$(app 'git rev-parse --short HEAD')
echo "Kode: $OLD → $NEW"

# File yang dijalankan sebagai root TIDAK diperbarui otomatis (agar akses GitHub ≠ akses root ke server).
for pair in "deploy/kantor-digital.service:/etc/systemd/system/kantor-digital.service" \
            "deploy/kantor-update.sh:/usr/local/bin/kantor-update" \
            "deploy/cek-kesehatan.sh:/usr/local/bin/kantor-cek" \
            "deploy/atur-telegram.sh:/usr/local/bin/kantor-telegram"; do
  cmp -s "$APP_DIR/${pair%%:*}" "${pair#*:}" || echo "::notice::${pair%%:*} berubah — terapkan dengan: ssh kantor-vps sudo kantor-setup"
done

BUSY=$(app "node -e '
  const s = JSON.parse(require(\"fs\").readFileSync(\"data/state.json\", \"utf8\"));
  console.log((s.jobs || []).filter((j) => [\"running\", \"restoring\"].includes(j.status)).length);
' 2>/dev/null || echo 0")
if [ "$BUSY" != 0 ] && [ "$FORCE" = 0 ]; then
  echo "Ditunda: $BUSY video sedang dikerjakan. Restart akan menghentikannya."
  echo "Kode baru sudah diunduh. Jalankan ulang workflow nanti, atau pilih 'force' untuk memaksa."
  exit 75
fi

systemctl restart kantor-digital
PORT=$(grep -E '^PORT=' $APP_DIR/.env | cut -d= -f2); PORT=${PORT:-8787}
[[ "$PORT" =~ ^[0-9]{1,5}$ ]] || PORT=8787  # .env bisa ditulis user kantor: jangan percaya isinya
for _ in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/me" || true)
  if [ "$code" = 401 ] || [ "$code" = 200 ]; then echo "✔ Kantor hidup kembali (versi $NEW)"; exit 0; fi
  sleep 1
done
echo "✘ Kantor tidak merespons setelah restart. Log terakhir:"
journalctl -u kantor-digital -n 30 --no-pager
exit 1
