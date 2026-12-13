#!/usr/bin/env node
// Nama lama untuk "jarak-jauh.mjs video" (render film). Argumen sama seperti core/render/video.mjs; lihat jarak-jauh.mjs.
process.argv.splice(2, 0, 'video');
await import('./jarak-jauh.mjs');
