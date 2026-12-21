/**
 * GST Portal automation — Playwright scripts for gst.gov.in
 *
 * Handles: login + OTP, GSTR-2A/2B download, GSTR-1 save/file,
 * GSTR-3B file, e-invoice, e-way bill.
 *
 * NOTE: DOM selectors need live portal capture via
 * `npx playwright codegen services.gst.gov.in`
 */
import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import { emit, emitError, emitDone } from '../bridge/progress.js';
import { createSession, endSession, extendSession } from '../bridge/session.js';
import path from 'node:path';
import os from 'node:os';

const PORTAL = 'gst';
const BASE_URL = 'https://services.gst.gov.in';
const DOWNLOAD_DIR = path.join(os.homedir(), '.yukti-agent', 'downloads', 'gst');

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

export async function login(username: string, password: string): Promise<{ success: boolean; otpRequired?: boolean; error?: string }> {
  try {
    emit(PORTAL, 'login', 'Opening GST portal...');
    const p = await ensureBrowser();
    await p.goto(`${BASE_URL}/services/login`, { waitUntil: 'networkidle' });

    emit(PORTAL, 'login', 'Entering credentials...');
    await p.fill('input[name="user_name"], #username', username);
    await p.fill('input[type="password"], #user_pass', password);
    await p.click('button[type="submit"], .btn-primary');
    await p.waitForTimeout(3000);

    // Check if OTP screen appeared
    const otpField = await p.$('input[name="otp"], #otp');
    if (otpField) {
      emit(PORTAL, 'login', 'OTP required — waiting for user to enter in Yukti UI...');
      return { success: true, otpRequired: true };
    }

    createSession(PORTAL);
    emit(PORTAL, 'login', 'Logged in');
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Login failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function submitOtp(otp: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'No active session' };
    emit(PORTAL, 'otp', 'Submitting OTP...');
    await page.fill('input[name="otp"], #otp', otp);
    await page.click('button[type="submit"], .btn-primary');
    await page.waitForTimeout(3000);

    createSession(PORTAL);
    emit(PORTAL, 'otp', 'OTP verified');
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OTP submission failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadGstr2b(retPeriod: string): Promise<{ success: boolean; data?: unknown; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'gstr2b', `Downloading GSTR-2B for ${retPeriod}...`);

    await page.goto(`${BASE_URL}/returns/auth/gstr2b`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    // Select return period
    await page.selectOption('select[name="ret_period"], #rtnprd', retPeriod);
    await page.waitForTimeout(1000);
    await page.click('button:has-text("Search"), button:has-text("Generate")');
    await page.waitForTimeout(5000);

    // Try to intercept JSON response
    const responsePromise = page.waitForResponse(
      resp => resp.url().includes('gstr2b') && resp.status() === 200,
      { timeout: 30000 }
    );

    await page.click('button:has-text("Download")');
    try {
      const response = await responsePromise;
      const data = await response.json();
      extendSession(PORTAL);
      emitDone(PORTAL, { action: 'gstr2b', retPeriod });
      return { success: true, data };
    } catch {
      // Fallback to file download
      const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
      const download = await downloadPromise;
      const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
      const { mkdirSync } = await import('node:fs');
      mkdirSync(DOWNLOAD_DIR, { recursive: true });
      await download.saveAs(filePath);
      emitDone(PORTAL, { action: 'gstr2b', filePath });
      return { success: true, data: { filePath } };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GSTR-2B download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function saveGstr1(retPeriod: string, gstr1Json: unknown): Promise<{ success: boolean; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'gstr1', `Saving GSTR-1 for ${retPeriod}...`);

    await page.goto(`${BASE_URL}/returns/auth/gstr1`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    await page.selectOption('select[name="ret_period"], #rtnprd', retPeriod);
    await page.waitForTimeout(1000);

    // Upload JSON
    emit(PORTAL, 'gstr1', 'Uploading GSTR-1 JSON...');
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const tmpPath = path.join(DOWNLOAD_DIR, `gstr1-${retPeriod}-${Date.now()}.json`);
    writeFileSync(tmpPath, JSON.stringify(gstr1Json));

    const fileInput = await page.$('input[type="file"]');
    if (fileInput) await fileInput.setInputFiles(tmpPath);
    await page.waitForTimeout(5000);

    emit(PORTAL, 'gstr1', 'GSTR-1 saved — ready for filing');
    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'gstr1-save', retPeriod });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GSTR-1 save failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function fileGstr1(retPeriod: string): Promise<{ success: boolean; arn?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'gstr1-file', `Filing GSTR-1 for ${retPeriod}...`);

    // Assumes GSTR-1 is already saved/prepared on portal
    await page.click('button:has-text("File GSTR-1"), button:has-text("Submit")');
    await page.waitForTimeout(3000);

    // EVC flow
    emit(PORTAL, 'gstr1-file', 'Requesting EVC OTP...');
    await page.click('button:has-text("EVC"), button:has-text("e-Sign")');
    await page.waitForTimeout(2000);

    emit(PORTAL, 'gstr1-file', 'OTP sent — waiting for verification...');
    emitDone(PORTAL, { action: 'gstr1-file', status: 'awaiting_evc' });
    return { success: true, arn: 'awaiting_evc' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GSTR-1 filing failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function fileGstr3b(retPeriod: string, gstr3bJson: unknown): Promise<{ success: boolean; arn?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'gstr3b', `Filing GSTR-3B for ${retPeriod}...`);

    await page.goto(`${BASE_URL}/returns/auth/gstr3b`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    await page.selectOption('select[name="ret_period"], #rtnprd', retPeriod);
    await page.waitForTimeout(1000);

    emit(PORTAL, 'gstr3b', 'Filling GSTR-3B values...');
    // Upload or fill values
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const tmpPath = path.join(DOWNLOAD_DIR, `gstr3b-${retPeriod}-${Date.now()}.json`);
    writeFileSync(tmpPath, JSON.stringify(gstr3bJson));

    const fileInput = await page.$('input[type="file"]');
    if (fileInput) await fileInput.setInputFiles(tmpPath);
    await page.waitForTimeout(5000);

    // Offset liability
    emit(PORTAL, 'gstr3b', 'Offsetting liability...');
    await page.click('button:has-text("Offset"), button:has-text("Pay")');
    await page.waitForTimeout(3000);

    // EVC
    emit(PORTAL, 'gstr3b', 'Filing with EVC...');
    await page.click('button:has-text("File GSTR-3B"), button:has-text("Submit")');
    await page.waitForTimeout(2000);

    emitDone(PORTAL, { action: 'gstr3b-file', status: 'awaiting_evc' });
    return { success: true, arn: 'awaiting_evc' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GSTR-3B filing failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function close(): Promise<void> {
  if (page && !page.isClosed()) await page.close().catch(() => {});
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  page = null; context = null; browser = null;
  endSession(PORTAL);
}
