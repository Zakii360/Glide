// Loads the built Chrome extension into real Chromium and checks it end to end.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path'); const os = require('os');
const EXT = path.resolve(__dirname, '../dist/chrome');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(path.join(__dirname, 'site/index.html'))); }).listen(8123);
(async () => {
  let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'glide-')), {
    headless: false, timeout: 60000, ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-sandbox'], viewport: { width: 900, height: 600 }
  });
  let sw = ctx.serviceWorkers()[0];
  const id = await new Promise(async (res) => {
    // no service worker in this extension: read the id from the extensions page instead
    const p = await ctx.newPage(); await p.goto('chrome://extensions'); await p.waitForTimeout(800);
    const v = await p.evaluate(() => { const m = document.querySelector('extensions-manager'); const l = m.shadowRoot.querySelector('extensions-item-list'); return [...l.shadowRoot.querySelectorAll('extensions-item')].map(i => [i.id, i.shadowRoot.querySelector('#name').textContent]); });
    await p.close(); res((v.find(x => /Glide/.test(x[1])) || [])[0]);
  });
  ok(!!id, 'Chrome loads the extension (id ' + id + ')');
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(600);
  await page.click('#ta'); await page.keyboard.press('End'); await page.waitForTimeout(400);
  let n = await page.evaluate(() => ({ caret: document.querySelectorAll('glide-caret').length, cc: document.getElementById('ta').style.caretColor }));
  ok(n.caret === 1 && n.cc === 'transparent', 'content script draws the caret on a real page ' + JSON.stringify(n));
  await page.screenshot({ path: 'real-caret.png', clip: { x: 20, y: 90, width: 700, height: 160 } });

  // open the popup page and flip a setting; the page must react
  const pop = await ctx.newPage();
  pop.on('pageerror', e => console.log('POPERR', e.message));
  await pop.goto(`chrome-extension://${id}/popup/popup.html`); await pop.waitForTimeout(500);
  ok(await pop.evaluate(() => !!document.querySelector('.tabs')), 'popup opens');
  await pop.click('[data-tab=effects]'); await pop.click('[data-preset=showcase]'); await pop.waitForTimeout(500);
  await page.bringToFront(); await page.mouse.move(300, 300); await page.mouse.move(320, 320); await page.waitForTimeout(400);
  n = await page.evaluate(() => ({ ptr: document.querySelectorAll('glide-pointer').length, hidden: [...document.querySelectorAll('style')].some(s => /cursor: none/.test(s.textContent)) }));
  ok(n.ptr === 1 && n.hidden, 'changing a setting in the popup updates the open page live ' + JSON.stringify(n));
  await page.mouse.move(100, 300);
  for (let i = 0; i <= 20; i++) { await page.mouse.move(100 + i * 18, 330 + Math.sin(i / 2) * 30); await page.waitForTimeout(10); }
  await page.mouse.move(300, 300, { steps: 4 }); await page.waitForTimeout(700);
  await page.screenshot({ path: 'real-pointer.png', clip: { x: 250, y: 260, width: 120, height: 100 } });
  await page.mouse.down(); await page.waitForTimeout(100);
  await page.screenshot({ path: 'real-showcase.png', clip: { x: 0, y: 200, width: 700, height: 250 } });
  await page.mouse.up();

  // pause on this site
  await pop.bringToFront();
  await pop.evaluate(() => Glide.load().then(s => { s.pausedSites.push('localhost'); return Glide.save(s); }));
  await page.bringToFront(); await page.waitForTimeout(500);
  n = await page.evaluate(() => ({ ov: document.querySelectorAll('glide-caret,glide-pointer,glide-focus').length, hidden: [...document.querySelectorAll('style')].some(s => /cursor: none/.test(s.textContent)), cc: document.getElementById('ta').style.caretColor }));
  ok(n.ov === 0 && !n.hidden && n.cc === '', 'Pause here removes every trace from the page ' + JSON.stringify(n));
  console.log(fail ? fail + ' FAILED' : 'ALL PASSED');
  await ctx.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
