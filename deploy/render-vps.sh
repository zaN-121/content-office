#!/usr/bin/env bash
# Siapkan server untuk render jarak jauh (laptop render menarik pekerjaan dari antrean). Dari laptop admin:
#     bash deploy/render-vps.sh "<kunci publik laptop render>"
# Aman dijalankan ulang. Yang dikerjakan di server (lewat sudo):
#   - grup kantor-render (kantor + kantorrender), folder antrean /var/lib/kantor-render (queue/, workers/), setgid 2770
#   - user kantorrender: tanpa password, hanya rsync ke folder antrean (rrsync), tanpa shell interaktif/forwarding
#   - kunci laptop render didaftarkan untuk user itu saja
# Grup baru berlaku untuk aplikasi setelah restart berikutnya (deploy berikutnya, atau: sudo systemctl restart kantor-digital).
set -euo pipefail
PUB="${1:-}"
[[ "$PUB" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ [A-Za-z0-9@._-]*)?$ ]] || { echo "pemakaian: bash deploy/render-vps.sh \"ssh-ed25519 AAAA... komentar\""; exit 2; }
# Alias kantor-vps (user admin) dibuat oleh deploy/pasang.sh.
grep -q '^Host kantor-vps$' "$HOME/.ssh/config" 2>/dev/null || { echo "Alias kantor-vps belum ada: jalankan dulu bash deploy/pasang.sh"; exit 1; }
SPOOL=/var/lib/kantor-render

# shellcheck disable=SC2087
ssh -o BatchMode=yes -o ConnectTimeout=20 kantor-vps "sudo bash -s" <<EOF
set -euo pipefail
getent group kantor-render >/dev/null || groupadd --system kantor-render
id kantorrender >/dev/null 2>&1 || useradd --system --gid kantor-render --home-dir /var/lib/kantorrender --create-home --shell /bin/sh kantorrender
passwd -l kantorrender >/dev/null
usermod -aG kantor-render kantor
install -d -o kantor -g kantor-render -m 2770 $SPOOL $SPOOL/queue $SPOOL/workers
install -d -o kantorrender -g kantor-render -m 700 /var/lib/kantorrender/.ssh
printf '%s\n' 'command="/usr/bin/rrsync $SPOOL",restrict $PUB' > /var/lib/kantorrender/.ssh/authorized_keys
chown kantorrender:kantor-render /var/lib/kantorrender/.ssh/authorized_keys && chmod 600 /var/lib/kantorrender/.ssh/authorized_keys
# bukti: kantor bisa menulis antrean, kantorrender bisa menulis detak, keduanya bisa membaca milik yang lain
sudo -u kantor sh -c 'umask 002; mkdir -p $SPOOL/queue/.uji && echo a > $SPOOL/queue/.uji/request.json && chmod 2775 $SPOOL/queue/.uji'
sudo -u kantorrender sh -c 'echo b > $SPOOL/queue/.uji/claimed.json && cat $SPOOL/queue/.uji/request.json >/dev/null && echo c > $SPOOL/workers/.uji.json'
sudo -u kantor sh -c 'cat $SPOOL/queue/.uji/claimed.json $SPOOL/workers/.uji.json >/dev/null && rm -rf $SPOOL/queue/.uji $SPOOL/workers/.uji.json'
echo "  ✔ antrean $SPOOL siap; kantorrender hanya bisa rsync ke sana"
id kantor | grep -q kantor-render && echo "  ✔ kantor masuk grup kantor-render (berlaku setelah restart aplikasi berikutnya)"
EOF
echo "Selesai. Uji dari laptop render:  rsync --list-only kantor-render:queue/"
