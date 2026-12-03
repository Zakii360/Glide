const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path'); const os = require('os'); const { execFileSync } = require('child_process');
const EXT = path.resolve(__dirname, '../dist/chrome');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<body style="margin:0;height:700px"><textarea id=ta style="position:absolute;left:600px;top:50px"></textarea>'); }).listen(8124);
(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'glide-')), { headless: false, timeout: 60000, ignoreDefaultArgs: ['--disable-extensions'], args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-sandbox'], viewport: { width: 900, height: 600 } });
  const p = await ctx.newPage(); await p.goto('http://localhost:8124/'); await p.waitForTimeout(500);
  const pop = await ctx.newPage(); const id = (await (async () => { await pop.goto('chrome://extensions'); await pop.waitForTimeout(600); return pop.evaluate(() => [...document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelectorAll('extensions-item')].find(i => /Glide/.test(i.shadowRoot.querySelector('#name').textContent)).id); })());
  await pop.goto(`chrome-extension://${id}/popup/popup.html`); await pop.waitForTimeout(400);
  await pop.evaluate(() => Glide.load().then(s => { s.pointer.on = true; s.pointer.skin = 'classic'; s.halo.on = true; s.trail.mode = 'comet'; s.click.ripple = true; s.focus.glide = true; s.caret.glow = true; return Glide.save(s); }));
  await p.bringToFront(); await p.waitForTimeout(300);
  await p.click('#ta');
  for (const [x, y] of [[200, 300], [150, 480]]) {
    await p.mouse.move(x - 30, y - 30); await p.mouse.move(x, y, { steps: 5 }); await p.waitForTimeout(800);
    await p.screenshot({ path: 'seq.png' });
    const py = execFileSync('python3', ['-c', `
from PIL import Image
im=Image.open('seq.png').convert('RGB'); w,h=im.size
d=[(x,y) for x in range(${x}-5,${x}+40) for y in range(${y}-5,${y}+45) if sum(im.getpixel((x,y)))<120]
print(min(d)[0] if d else None, min(y for x,y in d) if d else None, len(d))`]).toString().trim();
    const n = +py.split(' ')[2]; console.log((n > 20 ? 'PASS' : 'FAIL') + ` real Chrome draws the custom pointer at ${x},${y} (${n} dark pixels)`); if (n <= 20) process.exitCode = 1;
  }
  await ctx.close(); srv.close();
})();
