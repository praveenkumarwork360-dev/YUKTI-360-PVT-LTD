import { chromium } from 'playwright';

const outDir = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => console.log('PAGE:', m.type(), m.text()));
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);
const title = await page.title();
const url = page.url();
await page.screenshot({ path: outDir + '/landing.png', fullPage: true });
console.log('TITLE:', title);
console.log('FINAL_URL:', url);
await browser.close();
