// Renders icons/icon.svg to the PNG sizes the manifest and iOS need. Usage: node tools/build-icons.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'icons/icon.svg'), 'utf8');
(async () => {
  const b = await chromium.launch();
  for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0], ['maskable-512.png', 512, 0.1]]) {
    const pg = await b.newPage({ viewport: { width: size, height: size } });
    const inner = Math.round(size * (1 - 2 * pad));
    await pg.setContent(`<body style="margin:0;background:#2a78d6;display:grid;place-items:center;height:${size}px">` +
      svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) + '</body>');
    await pg.screenshot({ path: path.join(root, 'icons', name), omitBackground: false });
    await pg.close();
  }
  await b.close();
  console.log('icons written');
})();
