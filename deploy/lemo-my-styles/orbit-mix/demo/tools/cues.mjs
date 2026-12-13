// The burned-in subtitle cues as [{t0, t1, text}] for core/render/srt.py. Usage: LIB=<lib> node tools/cues.mjs <film folder>
const { openDemo } = await import(process.env.LIB + '/core/render/page.mjs');
const { browser, page } = await openDemo(process.argv[2], { w: 1080, h: 1920 });
const cues = await page.evaluate(() => window.CUES().map(c => ({ t0: +c.t0.toFixed(3), t1: +c.t1.toFixed(3), text: c.text })));
process.stdout.write(JSON.stringify(cues, null, 1));
await browser.close();
process.exit(0);   // the render server keeps the event loop alive
