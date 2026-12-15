import { chromium } from 'playwright';

const url = process.argv[2] || 'http://localhost:3000/tax-utilities/yukti/itr1/';
const out = process.argv[3] || 'panel.png';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForSelector('#b_import', { timeout: 15000 });

// pretend the extension is installed so the panel shows the "connected" state
await page.evaluate(() => window.postMessage({ type: 'YUKTI_EXT_PRESENT', version: '0.1.0' }, '*'));
await page.waitForTimeout(200);

// open the Import-docs panel
await page.click('#b_import');
await page.waitForSelector('.doc-pop', { state: 'visible', timeout: 8000 });
await page.waitForTimeout(300);

// reveal the YES / NO / CANCEL mode chooser
await page.click('.doc-pop .auto-fetch');
await page.waitForTimeout(300);

const pop = await page.$('.doc-pop');
await pop.screenshot({ path: out });

console.log('ERRORS', errors.length ? JSON.stringify(errors.slice(0, 8), null, 2) : 'none');
await browser.close();
