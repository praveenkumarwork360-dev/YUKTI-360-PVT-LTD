import { chromium } from 'playwright';
const OUT = process.env.OUT_DIR;
const base = 'https://yukti-360.onrender.com';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1.5 });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push(e.message));

// 1) Boot the app — seeding runs on load if the review build flag is on
await p.goto(base, { waitUntil: 'networkidle', timeout: 45000 });
await p.waitForTimeout(3500);
const seeded = await p.evaluate(() => {
  try {
    const db = JSON.parse(localStorage.getItem('ca_offline_db_v2') || '{}');
    const list = db.companies || [];
    const arr = Array.isArray(list) ? list : Object.values(list);
    return { count: arr.length, names: arr.map(c => c.name).slice(0, 5) };
  } catch (e) { return { error: String(e) }; }
});
console.log('SEEDED COMPANIES:', JSON.stringify(seeded));

// 2) Simulate the friend: sign up, then view the companies page
try {
  await p.goto(`${base}/auth`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  // switch to Sign Up if there's a link
  const signUp = await p.$('text=/sign up/i');
  if (signUp) { await signUp.click(); await p.waitForTimeout(800); }
  await p.fill('input[type=email], input[placeholder*="Email" i]', 'reviewer@example.com').catch(()=>{});
  const pws = await p.$$('input[type=password]');
  for (const pw of pws) { await pw.fill('Review@123').catch(()=>{}); }
  // submit
  const btn = await p.$('button:has-text("Sign Up"), button:has-text("Sign in"), button[type=submit]');
  if (btn) { await btn.click().catch(()=>{}); }
  await p.waitForTimeout(3000);
  console.log('after signup url:', p.url());
} catch (e) { console.log('signup flow note:', String(e).slice(0,120)); }

// 3) Force into the app if still on auth (set the offline flag) and open companies
await p.evaluate(() => { try { localStorage.setItem('ca_signed_in','1'); } catch {} });
await p.goto(`${base}/companies`, { waitUntil: 'networkidle' });
await p.waitForTimeout(3000);
console.log('companies url:', p.url());
await p.screenshot({ path: `${OUT}/live-companies.png` });
console.log('pageerrors:', errs.length, errs.slice(0,3).join(' | '));
await b.close();
