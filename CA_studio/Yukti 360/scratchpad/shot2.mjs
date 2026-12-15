import { chromium } from 'playwright';

const outDir = process.argv[2];
const base = 'http://localhost:4173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

// 1) root
await page.goto(base + '/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1200);
console.log('ROOT final:', page.url());
await page.screenshot({ path: outDir + '/preview-root.png', fullPage: true });

// 2) deep-link refresh — proves SPA 404 fallback serves the app, not "Not Found"
const resp = await page.goto(base + '/journal', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1200);
console.log('DEEP status:', resp && resp.status(), 'final:', page.url());
const bodyHasApp = await page.evaluate(() => !!document.querySelector('#root')?.children.length);
console.log('DEEP app mounted:', bodyHasApp);
await page.screenshot({ path: outDir + '/preview-deeplink.png', fullPage: true });

await browser.close();
