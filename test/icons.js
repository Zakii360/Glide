const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const svg = fs.readFileSync(path.resolve(__dirname, '../icons/icon.svg'), 'utf8');
  const b = await chromium.launch({ channel: 'chromium' }); const page = await b.newPage();
  for (const n of [16, 32, 48, 96, 128]) {
    await page.setViewportSize({ width: n, height: n });
    await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${n}" height="${n}" `)}</body>`);
    await page.screenshot({ path: path.resolve(__dirname, `../icons/icon-${n}.png`), omitBackground: true });
  }
  await b.close();
})();
