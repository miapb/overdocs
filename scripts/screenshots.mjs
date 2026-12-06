// Takes screenshots of a running Overdocs site.
// Usage: node scripts/screenshots.mjs <base url> <out dir> <route[@lang]> ...
// Example: node scripts/screenshots.mjs http://localhost:5173 screenshots / /shop-api/docs/architecture@nb
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [base, outDir, ...routes] = process.argv.slice(2);
if (!base || !outDir || routes.length === 0) {
  console.error('Usage: node scripts/screenshots.mjs <base url> <out dir> <route[@lang]> ...');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

// Falls back to the installed Chrome when Playwright's own browser is not downloaded.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const errors = [];
for (const spec of routes) {
  const [route, lang] = spec.split('@');
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  if (lang) await context.addInitScript((l) => localStorage.setItem('overdocs.lang', l), lang);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${spec}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${spec}: ${m.text()}`));
  await page.goto(base + route, { waitUntil: 'networkidle' });
  await page.waitForSelector('.content');
  await page.waitForTimeout(800);
  const name = (route.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home') + (lang ? `.${lang}` : '');
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  console.log(`saved ${name}.png`);
  await context.close();
}
await browser.close();
if (errors.length) {
  console.error('Page errors:\n' + errors.join('\n'));
  process.exitCode = 1;
}
