/**
 * IT Portal automation — Playwright scripts for incometax.gov.in
 *
 * Handles: login, AIS download, 26AS download, pre-fill XML download,
 * ITR upload + e-verify.
 *
 * NOTE: DOM selectors are placeholders — need live portal capture via
 * `npx playwright codegen incometax.gov.in` to get actual selectors.
 */
import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import { emit, emitError, emitDone } from '../bridge/progress.js';
import { createSession, endSession, extendSession } from '../bridge/session.js';
import path from 'node:path';
import os from 'node:os';

const PORTAL = 'it';
const BASE_URL = 'https://eportal.incometax.gov.in';
const DOWNLOAD_DIR = path.join(os.homedir(), '.yukti-agent', 'downloads', 'it');

let browser: Browser | null = null;
let context: BrowserContext | null = null;
let page: Page | null = null;

async function ensureBrowser(): Promise<Page> {
  if (page && !page.isClosed()) return page;
  browser = await chromium.launch({ headless: false, args: ['--disable-blink-features=AutomationControlled'] });
  context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });
  page = await context.newPage();
  return page;
}

export async function login(username: string, password: string): Promise<{ success: boolean; error?: string }> {
  try {
    emit(PORTAL, 'login', 'Opening IT portal...');
    const p = await ensureBrowser();
    await p.goto(`${BASE_URL}/iec/foloaborali498`, { waitUntil: 'networkidle' });
    emit(PORTAL, 'login', 'Entering PAN...');

    // PAN input
    await p.fill('input[id="panAdhaarUserId"]', username);
    await p.click('button:has-text("Continue")');
    await p.waitForTimeout(2000);

    // Password
    emit(PORTAL, 'login', 'Entering password...');
    await p.fill('input[type="password"]', password);
    await p.click('button:has-text("Continue")');
    await p.waitForTimeout(3000);

    createSession(PORTAL);
    emit(PORTAL, 'login', 'Logged in successfully');
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Login failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadAis(): Promise<{ success: boolean; data?: unknown; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'ais', 'Navigating to AIS...');

    await page.goto(`${BASE_URL}/iec/foloaboraliapi`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    // Navigate: e-File → Income Tax Returns → View AIS
    emit(PORTAL, 'ais', 'Opening Annual Information Statement...');

    // Wait for AIS data to load — intercept the JSON response
    const responsePromise = page.waitForResponse(
      resp => resp.url().includes('ais') && resp.status() === 200,
      { timeout: 30000 }
    );

    // Click through to AIS page
    await page.click('text=Annual Information Statement');
    await page.waitForTimeout(3000);

    try {
      const response = await responsePromise;
      const data = await response.json();
      extendSession(PORTAL);
      emitDone(PORTAL, { action: 'ais', records: Array.isArray(data?.tdsDetails) ? data.tdsDetails.length : 0 });
      return { success: true, data };
    } catch {
      emit(PORTAL, 'ais', 'Could not intercept AIS JSON — trying download button...');
      // Fallback: click download button
      const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
      await page.click('button:has-text("Download")');
      const download = await downloadPromise;
      const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
      await download.saveAs(filePath);
      emitDone(PORTAL, { action: 'ais', filePath });
      return { success: true, data: { filePath } };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AIS download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function download26as(): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, '26as', 'Navigating to Form 26AS...');

    // Navigate to 26AS via TRACES redirect
    await page.goto(`${BASE_URL}/iec/foloaboraliapi`, { waitUntil: 'networkidle' });
    await page.click('text=View Form 26AS');
    await page.waitForTimeout(5000);

    emit(PORTAL, '26as', 'Downloading 26AS...');
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Export"), button:has-text("Download")');
    const download = await downloadPromise;
    const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
    await download.saveAs(filePath);

    extendSession(PORTAL);
    emitDone(PORTAL, { action: '26as', filePath });
    return { success: true, filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '26AS download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadPrefill(itrForm: string, ay: string): Promise<{ success: boolean; data?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'prefill', `Downloading pre-fill XML for ${itrForm} AY ${ay}...`);

    await page.goto(`${BASE_URL}/iec/foloaboraliapi`, { waitUntil: 'networkidle' });
    await page.click('text=e-File');
    await page.click('text=Income Tax Returns');
    await page.click('text=File Income Tax Return');
    await page.waitForTimeout(3000);

    // Select AY
    await page.selectOption('select[name="assessmentYear"]', ay);
    await page.waitForTimeout(1000);

    // Select ITR form
    await page.selectOption('select[name="itrForm"]', itrForm);
    await page.waitForTimeout(1000);

    emit(PORTAL, 'prefill', 'Requesting pre-fill data...');
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Pre-fill"), button:has-text("Download")');
    const download = await downloadPromise;
    const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
    await download.saveAs(filePath);

    const { readFileSync } = await import('node:fs');
    const xml = readFileSync(filePath, 'utf-8');
    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'prefill', itrForm, ay });
    return { success: true, data: xml };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Pre-fill download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function uploadItr(jsonData: unknown): Promise<{ success: boolean; ack?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'upload', 'Navigating to ITR upload...');

    await page.goto(`${BASE_URL}/iec/foloaboraliapi`, { waitUntil: 'networkidle' });
    await page.click('text=e-File');
    await page.click('text=Income Tax Returns');
    await page.click('text=File Income Tax Return');
    await page.waitForTimeout(3000);

    // Select "Upload pre-prepared return"
    await page.click('text=Upload pre-prepared');
    await page.waitForTimeout(1000);

    // Write JSON to temp file and upload
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const tmpPath = path.join(DOWNLOAD_DIR, `itr-upload-${Date.now()}.json`);
    writeFileSync(tmpPath, JSON.stringify(jsonData));

    emit(PORTAL, 'upload', 'Uploading return JSON...');
    const fileInput = await page.$('input[type="file"]');
    if (fileInput) await fileInput.setInputFiles(tmpPath);
    await page.waitForTimeout(5000);

    emit(PORTAL, 'upload', 'Validating return...');
    // Wait for validation — the portal shows success/error
    await page.waitForSelector('text=successfully, text=Validation', { timeout: 30000 });

    emit(PORTAL, 'upload', 'Return uploaded — awaiting e-verification');
    emitDone(PORTAL, { action: 'upload', status: 'awaiting_verification' });
    return { success: true, ack: 'awaiting_verification' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'ITR upload failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function close(): Promise<void> {
  if (page && !page.isClosed()) await page.close().catch(() => {});
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  page = null;
  context = null;
  browser = null;
  endSession(PORTAL);
}
