#!/bin/sh
# One command: "Rumah di Jalan Kenari, 1943", the Orbit Kelam test film (30 s, 1080x1920, 24 fps, no voice).
#   sh build.sh                 (OUT=<folder> for the output, WORKERS=2 for fewer render processes)
# tests (choreography, props, actors) -> sound events -> score + foley -> picture -> master (-14 LUFS) -> reading check -> poster.
# The source folder is copied to $OUT/work and built there, so this folder never changes.
LIB=${LIB:-$HOME/lemo-opuscar}   # the Lemo-Opuscar folder; override with LIB=...
set -e
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB at the top of build.sh to the Lemo-Opuscar folder"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-$HOME/orbit-kelam-build}
case "$OUT" in "$HERE"|"$HERE"/*) echo "OUT must be outside $HERE"; exit 1;; esac
W="$OUT/work"; rm -rf "$W"; mkdir -p "$W"; cp -R "$HERE/." "$W/"
PY="$LIB/.venv/bin/python"
(cd "$W" && node --import ./test/register.mjs --test test/choreo.test.mjs && node --import ./test/register.mjs test/props.test.mjs && node --import ./test/register.mjs test/actors.test.mjs)
cd "$LIB"
node core/render/events.mjs "$W" --size 1080x1920
"$PY" "$W/audio.py"
node core/render/video.mjs "$W" --fps 24 --workers "${WORKERS:-4}" --size 1080x1920 --out "$W/out/video.mp4"
sh core/render/mux.sh "$W/out/video.mp4" "$W/out/mix.wav" "$OUT/orbit-kelam-test.mp4" 24 0
node core/render/readcheck.mjs "$W" --size 1080x1920 > "$W/out/readcheck.txt" && echo "readcheck ok" || { cat "$W/out/readcheck.txt"; exit 1; }
ffmpeg -v error -y -ss 5.2 -i "$OUT/orbit-kelam-test.mp4" -frames:v 1 -q:v 3 "$OUT/poster.jpg"   # the thumbnail moment: the push-in on her face
echo "done: $OUT/orbit-kelam-test.mp4"
