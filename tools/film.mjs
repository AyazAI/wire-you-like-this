// Makes the frames of demo.mp4 from the real page. node tools/film.mjs <first> <last> <step> <folder> [card]
// Needs playwright, and pages of a printed guide as /tmp/guide/1.png 2.png 3.png.
import { createRequire } from 'module'; import { writeFileSync, mkdirSync, readFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), [first, last, step, out] = [+process.argv[2], +process.argv[3], +process.argv[4], process.argv[5]];
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => console.log(e.message));
await p.goto(new URL('../index.html#film-still', import.meta.url).href); await p.waitForFunction(() => document.documentElement.dataset.ready);
await p.evaluate(async sheets => {
  const { S, useSample, pace } = wire, C = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), g = C.getContext('2d'), canvas = S.gl.domElement;
  document.querySelector('aside').style.display = 'none';
  canvas.style.cssText = 'width:1280px;height:720px;z-index:-1';
  const im = await Promise.all(sheets.map(async s => { const i = new Image(); i.src = s; await i.decode(); return i; }));
  await document.fonts.load('60px Script'); await document.fonts.load('700 40px UI');
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  // [from, sample, seconds to bend, hold]
  const cast = [[10.6, 1, 1.5], [12.9, 2, 1.5], [15.2, 4, 1.5]]; let on = 0;
  const caps = [[0, 1.0, 'This is one piece of wire'], [1.0, 7.6, 'It bends itself into Amelia Earhart'], [7.8, 10.5, '79 bends. No cuts, no joins'], [10.7, 12.8, 'Albert Einstein'], [13.0, 15.1, 'Edgar Allan Poe'], [15.3, 17.5, 'Abraham Lincoln'], [17.7, 20.9, 'Print the guide and bend your own']];
  window.frame = async t => {
    let who = 0, bent = 1;
    if (t < 1.6) bent = 1 - ease((t - .8) / .55); else if (t < 7.2) bent = pace((t - 1.6) / 5.4 > 1 ? 1 : (t - 1.6) / 5.4);
    for (const [from, i, s] of cast) if (t >= from - .35) { if (t < from) { bent = 1 - ease((t - from + .35) / .35); break; } who = i; bent = pace(Math.min(1, (t - from) / s)); }
    if (who !== on) { await useSample(who, false); on = who; }
    const turn = t > 7.4 && t < 10.3 ? Math.sin(ease((t - 7.4) / 2.9) * Math.PI) : 0;
    const guide = ease((t - 17.6) / .7), end = ease((t - 21) / .5);
    Object.assign(S.view, { az: -turn * .95, el: turn * .12, zoom: 1 + turn * .22 });
    S.gl.setPixelRatio(1); S.gl.setSize(1280, 720, false); S.fit({ x: 30 - guide * 20, y: 24, w: 1220 - guide * 30, h: 610 }); S.draw(bent); S.render();
    g.globalAlpha = 1; g.drawImage(canvas, 0, 0, 1280, 720);
    im.forEach((q, i) => { const e = ease((t - 17.6 - i * .22) / .6); if (!e) return; const h = 500, w = h * q.width / q.height; g.save(); g.translate(190 + i * 150 + (1 - e) * -700, 300 + i * 22); g.rotate(-.07 + i * .06); g.shadowColor = '#0f3a4066'; g.shadowBlur = 26; g.shadowOffsetX = 8; g.shadowOffsetY = 10; g.drawImage(q, -w / 2, -h / 2, w, h); g.restore(); });
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    for (const [a, z, s] of caps) if (t >= a && t < z) { g.globalAlpha = Math.min(1, a ? (t - a) * 6 : 1, (z - t) * 6); g.font = '700 42px UI'; g.fillStyle = '#10272b'; g.fillText(s, 48, 682); }
    g.globalAlpha = 1;
    if (end) {
      g.globalAlpha = end; g.fillStyle = '#b1cdca'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#10272b'; g.textAlign = 'center';
      g.font = '132px Script'; g.lineWidth = 1.4; g.strokeStyle = '#a8481a'; g.fillStyle = '#a8481a'; g.fillText('Wire You Like This', 640, 350); g.strokeText('Wire You Like This', 640, 350);
      g.fillStyle = '#10272b'; g.font = '700 34px UI'; g.fillText('Free and open source. Your photo stays on your device.', 640, 440); g.globalAlpha = 1;
    }
    g.textAlign = 'right'; g.font = '600 19px UI'; g.fillStyle = '#10272b'; g.fillText('3D simulation', 1244, 688);
    return C.toDataURL('image/jpeg', .93);
  };
  window.card = async () => {
    await useSample(0, false); Object.assign(S.view, { az: 0, el: 0, zoom: 1 }); S.gl.setPixelRatio(1); S.gl.setSize(1280, 720, false); S.fit({ x: 60, y: 24, w: 1200, h: 672 }); S.draw(1); S.render();
    g.drawImage(canvas, 0, 0, 1280, 720); g.textAlign = 'left'; g.font = '92px Script'; g.fillStyle = g.strokeStyle = '#10272b'; g.lineWidth = 1.2; g.fillText('Wire You', 60, 580); g.strokeText('Wire You', 60, 580); g.fillText('Like This', 60, 670); g.strokeText('Like This', 60, 670);
    return C.toDataURL('image/png');
  };
}, [1, 2, 3].map(i => 'data:image/png;base64,' + readFileSync(`/tmp/guide/${i}.png`).toString('base64')));
const bytes = d => Buffer.from(d.split(',')[1], 'base64');
if (process.argv[6]) writeFileSync(process.argv[6], bytes(await p.evaluate(() => card())));
else for (let i = first; i <= last; i += step) writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, bytes(await p.evaluate(t => frame(t), i / 30)));
await b.close();
