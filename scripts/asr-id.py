"""Cek bacaan suara narasi berbahasa Indonesia dengan faster-whisper (language=id).

core/tts/asr_check.py tidak punya opsi bahasa dan menerjemahkan ke Inggris, jadi narasi Indonesia salah terbaca. Skrip ini
dibuat dari skrip yang dulu ditulis ulang agen di tiap episode.

Pakai dari folder film (python venv Lemo-Opuscar):
  $LIB/.venv/bin/python <path>/asr-id.py [lines.json] [out/voice]
Mencetak baris yang bacaannya menyimpang (LOW rasio teks naskah vs transkrip) dan menulis kata+waktu ke <folder suara>/words.json.
Selisih yang hanya angka ditulis dengan digit ("5" vs "lima") bukan salah suara. Model: env WHISPER_MODEL (default small).
"""
import difflib
import json
import os
import re
import sys

from faster_whisper import WhisperModel

LINES = sys.argv[1] if len(sys.argv) > 1 else 'lines.json'
VOICE = sys.argv[2] if len(sys.argv) > 2 else 'out/voice'
THRESHOLD = 0.75


def norm(text):
    text = re.sub(r'\[[^\]]*\]', '', text.lower())      # buang tag emosi [panicking]
    return re.sub(r'[^a-z0-9 ]', ' ', text).split()


def main():
    lines = json.load(open(LINES, encoding='utf-8'))
    model = WhisperModel(os.environ.get('WHISPER_MODEL', 'small'), compute_type='int8')
    words, low = {}, 0
    for line in lines:
        segments, _ = model.transcribe(os.path.join(VOICE, f"{line['id']}.wav"), language='id', word_timestamps=True, beam_size=5)
        got = []
        words[line['id']] = []
        for seg in segments:
            for w in seg.words:
                words[line['id']].append([w.word.strip(), round(w.start, 3), round(w.end, 3)])
                got.append(w.word)
        ratio = difflib.SequenceMatcher(None, ' '.join(norm(line['text'])), ' '.join(norm(' '.join(got)))).ratio()
        if ratio < THRESHOLD:
            low += 1
            print('LOW', round(ratio, 2), line['id'], '|', line['text'], '->', ' '.join(got))
    json.dump(words, open(os.path.join(VOICE, 'words.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('low:', low)


if __name__ == '__main__':
    main()
