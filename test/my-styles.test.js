'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { syncMyStyles, SRC } = require('../lib/my-styles');

test('repo membawa empat gaya kantor lengkap, tanpa video', () => {
  for (const slug of ['orbit-toon', 'orbit-cg', 'orbit-mix', 'orbit-kelam']) {
    for (const f of ['STYLE.md', 'CHANGES.md', 'DEMO.md', 'ACTORS.md', 'style.json', 'demo/build.sh', 'demo/actors.js', 'demo/film.js']) assert.ok(fs.existsSync(path.join(SRC, slug, f)), `${slug}/${f}`);
    assert.match(fs.readFileSync(path.join(SRC, slug, 'demo', 'build.sh'), 'utf8'), /^LIB=\$\{LIB:-\$HOME\/lemo-opuscar\}/m);
  }
  const mp4 = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : /\.mp4$/.test(e.name) && mp4.push(e.name); };
  walk(SRC); assert.deepStrictEqual(mp4, []);
  // satu actor kit yang sama di keempat gaya
  const kits = ['orbit-toon', 'orbit-cg', 'orbit-mix', 'orbit-kelam'].map((s) => fs.readFileSync(path.join(SRC, s, 'demo', 'actors.js'), 'utf8'));
  assert.ok(kits.every((k) => k === kits[0]));
});

test('sinkron ke ~/lemo-my-styles: salin gaya kantor, biarkan gaya lain, ganti demo lama', () => {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'mystyles-'));
  fs.mkdirSync(path.join(dst, 'gaya-lain'), { recursive: true }); fs.writeFileSync(path.join(dst, 'gaya-lain', 'STYLE.md'), 'punya sendiri');
  fs.mkdirSync(path.join(dst, 'orbit-cg', 'demo'), { recursive: true }); fs.writeFileSync(path.join(dst, 'orbit-cg', 'demo', 'basi.js'), 'lama');
  fs.writeFileSync(path.join(dst, 'orbit-cg', 'test.mp4'), 'render lokal');
  const slugs = syncMyStyles({ dst });
  assert.deepStrictEqual(slugs.sort(), ['orbit-cg', 'orbit-kelam', 'orbit-mix', 'orbit-toon']);
  assert.ok(fs.existsSync(path.join(dst, 'orbit-mix', 'STYLE.md')) && fs.existsSync(path.join(dst, 'README.md')));
  assert.equal(fs.readFileSync(path.join(dst, 'gaya-lain', 'STYLE.md'), 'utf8'), 'punya sendiri');
  assert.ok(!fs.existsSync(path.join(dst, 'orbit-cg', 'demo', 'basi.js')));
  assert.ok(fs.existsSync(path.join(dst, 'orbit-cg', 'test.mp4')));
});
