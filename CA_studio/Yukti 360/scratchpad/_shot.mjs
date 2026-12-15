import { chromium } from 'playwright';

const url = process.argv[2] || 'http://localhost:3000/';
const out = process.argv[3] || 'home.png';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: out, fullPage: false });

console.log('STATUS', resp && resp.status());
console.log('TITLE', await page.title());
console.log('ERRORS', errors.length ? JSON.stringify(errors.slice(0, 10), null, 2) : 'none');
await browser.close();
