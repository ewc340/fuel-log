// Render the app icon SVG to the PNG sizes iOS and Android need. Run: node scripts/make-icons.cjs
// Uses Playwright's Chromium (npx playwright install chromium, if it isn't installed).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const svg = fs.readFileSync(path.join(__dirname, '../assets/icon-full.svg'), 'utf8');
const out = [
  ['public/apple-touch-icon.png', 180],
  ['public/icon-192.png', 192],
  ['public/icon-512.png', 512],
];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [file, size] of out) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await p.screenshot({ path: path.join(__dirname, '..', file), omitBackground: false });
    console.log('wrote', file);
  }
  await b.close();
})();
