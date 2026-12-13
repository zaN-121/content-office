'use strict';
// Gaya Lemo-Opuscar milik kantor (Orbit Toon, Orbit CG, Orbit Mix) disimpan di repo (deploy/lemo-my-styles/) dan disalin
// ke ~/lemo-my-styles/ saat server mulai: di sana skill lemo-opuscar membacanya sebagai "gaya milik sendiri".
// Gaya lain yang sudah ada di ~/lemo-my-styles/ tidak disentuh; README.md ditimpa dari repo.
const fs = require('fs');
const os = require('os');
const path = require('path');

const SRC = path.join(__dirname, '..', 'deploy', 'lemo-my-styles');

/**
 * @param {{ src?: string, dst?: string }} [o]
 * @returns {string[]} slug yang disalin
 */
function syncMyStyles({ src = SRC, dst = process.env.MY_STYLES_DIR || path.join(os.homedir(), 'lemo-my-styles') } = {}) {
  if (!fs.existsSync(src)) return [];
  fs.mkdirSync(dst, { recursive: true });
  const slugs = fs.readdirSync(src, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(src, e.name, 'style.json'))).map((e) => e.name);
  for (const slug of slugs) {
    // salinan bersih: file yang dihapus dari repo juga hilang di sana (hasil render lokal, mis. test.mp4, tidak ikut repo dan tetap aman di luar demo/)
    fs.rmSync(path.join(dst, slug, 'demo'), { recursive: true, force: true });
    fs.cpSync(path.join(src, slug), path.join(dst, slug), { recursive: true, force: true });
  }
  if (fs.existsSync(path.join(src, 'README.md'))) fs.copyFileSync(path.join(src, 'README.md'), path.join(dst, 'README.md'));
  return slugs;
}

module.exports = { syncMyStyles, SRC };
