const { chromium } = require('playwright'); const { setup } = require('./harness');
const FIX = `<!doctype html><meta charset=utf-8><body style="margin:0;font:18px system-ui;background:#fafbff;height:900px">
<p id=txt style="position:absolute;left:40px;top:40px;width:320px;cursor:text">Selectable paragraph text that shows the text cursor.</p>
<a id=lnk href="#" style="position:absolute;left:40px;top:140px;display:inline-block;padding:10px 18px;background:#3b82f6;color:#fff;border-radius:999px;text-decoration:none;cursor:pointer">A link button</a>
<input id=inp value="Type here" style="position:absolute;left:40px;top:220px;width:240px;height:38px;padding:0 12px;font:18px system-ui">`;
(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] }); const page = await b.newPage({ viewport: { width: 620, height: 420 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  const inject = await setup(page, {});
  await page.setContent(FIX); await inject();
  let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
  const set = (patch) => page.evaluate((p) => Glide.load().then(s => Glide.save(Glide.merge(s, p))), patch);
  const st = () => page.evaluate(() => __glidePointer.state());

  // --- caret glide + stretch, sampled per frame
  await page.focus('#inp'); await page.evaluate(() => document.getElementById('inp').setSelectionRange(0, 0)); await page.waitForTimeout(300);
  const samples = await page.evaluate(() => new Promise(res => {
    const out = []; const t0 = performance.now();
    document.getElementById('inp').setSelectionRange(9, 9);
    const f = () => { const s = __glideCaret.state(); out.push([Math.round(performance.now() - t0), +s.head.x.toFixed(1), +s.tail.x.toFixed(1), +s.tgt.x.toFixed(1)]); const el = performance.now() - t0; if (el < 3000 && (el < 520 || Math.abs(s.head.x - s.tgt.x) > 0.2)) requestAnimationFrame(f); else res(out); };
    requestAnimationFrame(f);
  }));
  const xs = samples.map(s => s[1]);
  ok(xs.every((x, i) => i === 0 || x >= xs[i - 1] - 0.01), 'caret head moves monotonically');
  ok(samples.some(s => s[1] > s[3] - 40 && s[1] < s[3] - 1), 'caret is in between start and target at some frame');
  ok(samples.some(s => s[2] < s[1] - 3), 'tail lags head (stretch) at some frame');
  ok(Math.abs(xs[xs.length - 1] - samples[samples.length - 1][3]) < 0.3, 'caret settles on the target');
  console.log('  glide frames', samples.filter((_, i) => i % 5 === 0).map(s => s.join('/')).join('  '));
  await page.mouse.move(500, 380);

  // --- shake
  await page.mouse.move(300, 300);
  for (let i = 0; i < 8; i++) { await page.mouse.move(300 + (i % 2 ? 90 : -90), 300 + (i % 2) * 6, { steps: 3 }); }
  await page.waitForTimeout(120);
  let s1 = await st();
  ok(s1.intensity > 0.3 && s1.drawn && s1.hidden, 'shake detected, pointer drawn, native hidden ' + JSON.stringify({ i: +s1.intensity.toFixed(2), sc: +s1.shakeScale.toFixed(2) }));
  await page.screenshot({ path: 'shake.png', clip: { x: 150, y: 220, width: 320, height: 200 } });
  await page.waitForFunction(() => { const s = __glidePointer.state(); return !s.drawn && Math.abs(s.shakeScale - 1) < 0.05; }, null, { timeout: 6000, polling: 50 }).catch(() => {});
  s1 = await st();
  ok(!s1.drawn && !s1.hidden && Math.abs(s1.shakeScale - 1) < 0.05, 'pointer returns to normal after shaking stops ' + JSON.stringify({ d: s1.drawn, h: s1.hidden, sc: +s1.shakeScale.toFixed(2) }));

  // slow wiggle must not trigger
  for (let i = 0; i < 6; i++) await page.mouse.move(300 + (i % 2 ? 12 : -12), 300, { steps: 10 });
  await page.waitForTimeout(150);
  s1 = await st(); ok(s1.intensity < 0.05, 'small wiggle does not trigger (' + s1.intensity.toFixed(2) + ')');
  // plain big sweeps must not trigger
  await page.mouse.move(50, 300); await page.mouse.move(550, 300, { steps: 20 }); await page.mouse.move(50, 320, { steps: 20 });
  s1 = await st(); ok(s1.intensity < 0.05, 'two slow sweeps do not trigger (' + s1.intensity.toFixed(2) + ')');

  // --- custom pointer: skins on a sheet, plus context morphs
  await set({ shake: { on: false }, pointer: { on: true, size: 1.6 } });
  await page.waitForTimeout(200);
  const shots = [];
  for (const skin of ['arrow', 'classic', 'dot', 'ring', 'orb', 'cross']) {
    await set({ pointer: { skin } }); await page.waitForTimeout(80);
    await page.mouse.move(120, 330); await page.mouse.move(122, 331); await page.waitForTimeout(300);
    const p = `skin-${skin}.png`; await page.screenshot({ path: p, clip: { x: 80, y: 290, width: 90, height: 80 } }); shots.push(p);
  }
  await set({ pointer: { skin: 'arrow' } });
  for (const [name, x, y] of [['hand', 90, 160], ['text', 100, 60]]) {
    await page.mouse.move(x - 5, y - 5); await page.mouse.move(x, y); await page.waitForTimeout(300);
    const k = (await st()).ctxKind; ok(k === name, `arrow skin over ${name} target -> ${k}`);
    await page.screenshot({ path: `ctx-${name}.png`, clip: { x: x - 45, y: y - 40, width: 100, height: 80 } });
  }
  // --- a site that hides the pointer and draws its own
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'ownCur'; d.style.cssText = 'position:fixed;left:380px;top:250px;width:120px;height:80px;cursor:none;background:#ddd'; document.body.appendChild(d); });
  await page.mouse.move(400, 270); await page.mouse.move(405, 272); await page.waitForTimeout(350);
  let own = await st(); ok(own.ctxKind === 'none' && !own.drawn, `steps aside where the site draws its own pointer (${own.ctxKind}, drawn ${own.drawn})`);
  await set({ pointer: { override: true } }); await page.waitForTimeout(150);
  await page.mouse.move(410, 275); await page.mouse.move(415, 277); await page.waitForTimeout(350);
  own = await st(); ok(own.drawn, `override draws ours there too (drawn ${own.drawn})`);
  await set({ pointer: { override: false } });
  await page.evaluate(() => document.getElementById('ownCur').remove());
  await page.mouse.move(300, 330); await page.waitForTimeout(200);
  await set({ pointer: { skin: 'ring' } });
  await page.mouse.move(85, 160); await page.mouse.move(90, 160); await page.waitForTimeout(350);
  await page.screenshot({ path: 'ctx-ring-hand.png', clip: { x: 45, y: 120, width: 100, height: 80 } });

  // --- smoothing lag
  await set({ pointer: { skin: 'dot', smooth: 120 } }); await page.waitForTimeout(150);
  await page.mouse.move(200, 330); await page.waitForTimeout(500);
  await page.mouse.move(500, 330);
  await page.waitForTimeout(60);
  const lag = await st();
  ok(lag.pos.x < lag.real.x - 40, `smoothing lags the pointer behind the real mouse (pos ${lag.pos.x.toFixed(0)} real ${lag.real.x})`);
  await page.waitForFunction(() => { const s = __glidePointer.state(); return Math.abs(s.pos.x - s.real.x) < 1; }, null, { timeout: 6000, polling: 50 }).catch(() => {});
  const sett = await st(); ok(Math.abs(sett.pos.x - sett.real.x) < 1, 'smoothed pointer catches up');

  // --- trail, halo, ripple
  await set({ pointer: { on: false, smooth: 0 }, trail: { mode: 'comet' }, halo: { on: true }, click: { ripple: true } });
  await page.waitForTimeout(200);
  await page.mouse.move(60, 380);
  for (let i = 0; i <= 24; i++) { await page.mouse.move(60 + i * 20, 380 - Math.sin(i / 3) * 40 - i * 3); await page.waitForTimeout(8); }
  await page.mouse.down(); await page.waitForTimeout(120);
  await page.screenshot({ path: 'trail-comet.png', clip: { x: 0, y: 220, width: 620, height: 200 } });
  await page.mouse.up();
  await set({ trail: { mode: 'sparkle' } }); await page.waitForTimeout(150);
  for (let i = 0; i <= 24; i++) { await page.mouse.move(60 + i * 20, 340 + Math.cos(i / 3) * 30); await page.waitForTimeout(8); }
  await page.screenshot({ path: 'trail-sparkle.png', clip: { x: 0, y: 220, width: 620, height: 200 } });
  await set({ trail: { mode: 'dots' } }); await page.waitForTimeout(150);
  for (let i = 0; i <= 24; i++) { await page.mouse.move(60 + i * 20, 340 + Math.cos(i / 3) * 30); await page.waitForTimeout(8); }
  await page.screenshot({ path: 'trail-dots.png', clip: { x: 0, y: 220, width: 620, height: 200 } });

  // --- everything off leaves the page clean
  await set({ enabled: false }); await page.waitForTimeout(300);
  const clean = await page.evaluate(() => ({ ov: document.querySelectorAll('glide-pointer,glide-caret,glide-focus').length, st: [...document.querySelectorAll('style')].some(s => /cursor: none/.test(s.textContent)) }));
  ok(clean.ov === 0 && !clean.st, 'turning Glide off removes every overlay and style ' + JSON.stringify(clean));
  console.log(fail ? fail + ' FAILED' : 'ALL PASSED');
  await b.close(); process.exit(fail ? 1 : 0);
})();
