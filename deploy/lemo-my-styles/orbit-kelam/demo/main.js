// Page contract (core/README.md): window.READY, window.render(t), window.DUR, window.TEXTS(t), window.EV.
// ?cast=1 / ?cast=sil opens the cast check page (U7) instead of the film.
// Math.random is seeded first: three.js's AO denoiser builds its noise texture from it, and every render worker must get
// the same one (or frames differ between workers and between runs).
const { mulberry } = await import('/core/lib.js');
Math.random = mulberry(1000);
const Q = new URLSearchParams(location.search), canvas = document.getElementById('c'), overlay = document.getElementById('o');
if (Q.get('dev')) {
  const D = await import('./lookdev.js'); window.render = await D.init(canvas, overlay, Q.get('dev')); window.DUR = 1;
} else if (Q.get('cast')) {
  window.render = await (await import('./castsheet.js')).init(canvas, Q.get('cast'));
  window.DUR = 1;
} else {
  const M = await import('./film.js');
  await M.init(canvas, overlay);
  window.DUR = M.DUR;
  window.render = t => M.frame(t);
  window.TEXTS = t => M.texts(t);
  window.SUBS = t => M.subBoxes(t).map(b => ({ id: b.c.id, text: b.c.text, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }));
  window.CUES = M.cues;
  window.EV = M.EV;
}
window.READY = true;
