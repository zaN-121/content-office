#!/bin/sh
# One command: "Bagaimana jika kita bekerja di lantai 1000?", the Orbit Toon test film (30 s, 1080x1920, 24 fps).
#   sh build.sh                 (OUT=<folder> for the output, WORKERS=2 for fewer render processes)
# voices (raw ElevenLabs takes in raw/) -> lip-sync envelopes -> sound events -> score + foley + mix -> prop-kit test
# -> picture -> master (-14 LUFS) -> reading check -> subtitles .srt -> poster.
# The source folder is copied to $OUT/work and built there, so this folder never changes.
# REGEN_VOICE=1 TTS=<path to tts-elevenlabs.mjs> asks ElevenLabs again for every line (needs ELEVENLABS_API_KEY; voices in cast.json).
LIB=${LIB:-$HOME/lemo-opuscar}   # the Lemo-Opuscar folder; override with LIB=...
set -e
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB at the top of build.sh to the Lemo-Opuscar folder"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-$HOME/orbit-toon-build}
case "$OUT" in "$HERE"|"$HERE"/*) echo "OUT must be outside $HERE"; exit 1;; esac
W="$OUT/work"; rm -rf "$W"; mkdir -p "$W"; cp -R "$HERE/." "$W/"
PY="$LIB/.venv/bin/python"
if [ -n "$REGEN_VOICE" ]; then (cd "$W" && node "$TTS" lines.json raw); fi
"$PY" "$W/voice.py"
(cd "$W" && node --import ./test/register.mjs test/props.test.mjs && node --import ./test/register.mjs test/actors.test.mjs)
cd "$LIB"
node core/render/events.mjs "$W" --size 1080x1920
"$PY" "$W/audio.py"
node core/render/video.mjs "$W" --fps 24 --workers "${WORKERS:-4}" --size 1080x1920 --out "$W/out/video.mp4"
sh core/render/mux.sh "$W/out/video.mp4" "$W/out/mix.wav" "$OUT/lantai-1000.mp4" 24 0
node core/render/readcheck.mjs "$W" --size 1080x1920 > "$W/out/readcheck.txt" && echo "readcheck ok" || { cat "$W/out/readcheck.txt"; exit 1; }
node "$W/tools/cues.mjs" "$W" > "$W/out/cues.json"
"$PY" core/render/srt.py "$W/out/cues.json" "$OUT/subtitles_id.srt"   # burned in, so not named like the video
ffmpeg -v error -y -ss 0.45 -i "$OUT/lantai-1000.mp4" -frames:v 1 -q:v 3 "$OUT/poster.jpg"   # the thumbnail moment: the question over him and the clouds
echo "done: $OUT/lantai-1000.mp4"
