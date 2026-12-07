#!/usr/bin/env bash
# Atur arsip Telegram secara terpandu. Terpasang sebagai /usr/local/bin/kantor-telegram.  Pakai: sudo kantor-telegram
set -euo pipefail
ENVF=/home/kantor/kantor-digital/.env
[ "$(id -u)" = 0 ] || { echo "Jalankan dengan sudo: sudo kantor-telegram"; exit 2; }

# Token tidak pernah muncul di daftar proses (dikirim ke curl lewat stdin).
tg() {
  local body='{}'; [ $# -ge 2 ] && body=$2
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TOKEN" "$1" | curl -sS --max-time 20 -K - -H 'Content-Type: application/json' -d "$body"
}
js() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const r=JSON.parse(d);$1})"; }

cat <<'EOF'

📦 ARSIP TELEGRAM — 3 langkah di aplikasi Telegram:
  1. Chat @BotFather → kirim /newbot → beri nama (mis. "Arsip Kantor") → salin TOKEN.
  2. Buat Channel baru → pilih PRIVATE (mis. "Arsip Kantor Digital").
  3. Buka channel → Administrators → Add Admin → cari bot Anda → izinkan "Post Messages" & "Pin Messages".
EOF
read -r -s -p "  Tempel TOKEN bot (tidak terlihat saat diketik): " TOKEN </dev/tty; echo
[[ "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "  ✘ Format token tidak valid"; exit 1; }
BOT=$(tg getMe | js 'if(!r.ok)throw new Error(r.description);console.log(r.result.username)') || { echo "  ✘ Token ditolak Telegram"; exit 1; }
echo "  ✔ Bot dikenali: @$BOT"

echo "  4. Sekarang kirim pesan apa saja (mis. 'halo') DI CHANNEL tersebut."
read -r -p "  ↳ tekan Enter setelah pesan terkirim… " _ </dev/tty
CHAT=""
for _ in 1 2 3 4 5; do
  CHAT=$(tg getUpdates '{"allowed_updates":["channel_post"],"timeout":5}' \
    | js 'const p=(r.result||[]).map(u=>u.channel_post).filter(Boolean).pop();console.log(p?p.chat.id+"\t"+p.chat.title:"")')
  [ -n "$CHAT" ] && break; sleep 2
done
[ -n "$CHAT" ] || { echo "  ✘ Pesan channel tidak terbaca. Pastikan bot sudah ADMIN di channel, lalu ulangi."; exit 1; }
CHAT_ID=${CHAT%%$'\t'*}; TITLE=${CHAT#*$'\t'}
echo "  ✔ Channel ditemukan: $TITLE ($CHAT_ID)"

tg sendMessage "{\"chat_id\":$CHAT_ID,\"text\":\"✅ Kantor Digital terhubung. Arsip video & file kerja akan dikirim ke sini.\"}" \
  | js 'if(!r.ok)throw new Error(r.description)' || { echo "  ✘ Bot tidak bisa mengirim pesan ke channel (cek izin admin)"; exit 1; }
echo "  ✔ Pesan uji terkirim ke channel"

sed -i '/^TELEGRAM_BOT_TOKEN=/d; /^TELEGRAM_CHAT_ID=/d; /^ARCHIVE_ENABLED=/d' "$ENVF"
printf 'TELEGRAM_BOT_TOKEN=%s\nTELEGRAM_CHAT_ID=%s\nARCHIVE_ENABLED=1\n' "$TOKEN" "$CHAT_ID" >> "$ENVF"
chown kantor:kantor "$ENVF" && chmod 600 "$ENVF"
systemctl restart kantor-digital
echo "  ✔ Disimpan di .env & kantor di-restart. Job yang selesai mulai sekarang otomatis diarsipkan."
