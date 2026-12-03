const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 372, height: 640 }, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('PAGEERR', e.message)); page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text()));
    await page.addInitScript(() => {
      const store = {}; const ls = [];
      window.browser = { storage: { local: { get: async k => ({ [k]: store[k] }), set: async o => { for (const [k, v] of Object.entries(o)) { const old = store[k]; store[k] = v; ls.forEach(l => l({ [k]: { oldValue: old, newValue: v } }, 'local')); } } }, onChanged: { addListener: f => ls.push(f) } },
        tabs: { query: async () => [{ url: 'https://example.com/page' }] } };
    });
    await page.goto('file://' + path.resolve(__dirname, '../popup/popup.html'));
    await page.waitForTimeout(500);
    for (const tab of ['caret', 'pointer', 'effects']) {
      await page.click(`.tabs button[data-tab=${tab}]`); await page.waitForTimeout(250);
      if (tab === 'caret') { await page.click('#tryCaret'); await page.keyboard.press('End'); await page.waitForTimeout(300); }
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: 372, height: Math.min(h, 900) });
      await page.screenshot({ path: `popup-${tab}-${scheme}.png` });
      console.log(scheme, tab, 'height', h);
    }
    // interaction: toggles and presets persist
    await page.click('[data-tab=effects]'); await page.click('[data-preset=showcase]'); await page.waitForTimeout(200);
    const s = await page.evaluate(() => Glide.load());
    console.log(scheme, 'showcase ->', s.caret.glow, s.pointer.on, s.trail.mode, s.halo.on);
    await page.click('#sitePause'); await page.waitForTimeout(100);
    console.log(scheme, 'paused sites', JSON.stringify((await page.evaluate(() => Glide.load())).pausedSites));
    await ctx.close();
  }
  await b.close();
})();
