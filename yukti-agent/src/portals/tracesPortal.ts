/**
 * TRACES Portal automation — Playwright scripts for tdscpc.gov.in
 *
 * Handles: login, Form 16/16A download, 26Q/24Q upload,
 * justification report download.
 */
import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import { emit, emitError, emitDone } from '../bridge/progress.js';
import { createSession, endSession, extendSession } from '../bridge/session.js';
import path from 'node:path';
import os from 'node:os';

const PORTAL = 'traces';
const BASE_URL = 'https://contents.tdscpc.gov.in';
const DOWNLOAD_DIR = path.join(os.homedir(), '.yukti-agent', 'downloads', 'traces');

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

export async function login(tan: string, password: string): Promise<{ success: boolean; error?: string }> {
  try {
    emit(PORTAL, 'login', 'Opening TRACES portal...');
    const p = await ensureBrowser();
    await p.goto(`${BASE_URL}/en/login.html`, { waitUntil: 'networkidle' });

    emit(PORTAL, 'login', 'Entering TAN and password...');
    await p.fill('input[name="userId"], #userId', tan);
    await p.fill('input[type="password"], #password', password);
    await p.click('button[type="submit"], .loginBtn');
    await p.waitForTimeout(3000);

    createSession(PORTAL);
    emit(PORTAL, 'login', 'Logged in');
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Login failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadForm16(fy: string, pan: string): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'form16', `Downloading Form 16 for ${pan} FY ${fy}...`);

    await page.click('text=Downloads');
    await page.waitForTimeout(1000);
    await page.click('text=Form 16');
    await page.waitForTimeout(2000);

    await page.selectOption('select[name="fy"]', fy);
    await page.fill('input[name="pan"]', pan);
    await page.click('button:has-text("Go"), button:has-text("Submit")');
    await page.waitForTimeout(5000);

    const { mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Download")');
    const download = await downloadPromise;
    const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
    await download.saveAs(filePath);

    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'form16', pan, fy, filePath });
    return { success: true, filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Form 16 download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadForm16A(fy: string, quarter: string, pan: string): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'form16a', `Downloading Form 16A for ${pan} FY ${fy} Q${quarter}...`);

    await page.click('text=Downloads');
    await page.waitForTimeout(1000);
    await page.click('text=Form 16A');
    await page.waitForTimeout(2000);

    await page.selectOption('select[name="fy"]', fy);
    await page.selectOption('select[name="quarter"]', quarter);
    await page.fill('input[name="pan"]', pan);
    await page.click('button:has-text("Go"), button:has-text("Submit")');
    await page.waitForTimeout(5000);

    const { mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Download")');
    const download = await downloadPromise;
    const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
    await download.saveAs(filePath);

    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'form16a', pan, fy, quarter, filePath });
    return { success: true, filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Form 16A download failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function uploadReturn(formType: '24Q' | '26Q' | '27Q', fvuFilePath: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'upload', `Uploading ${formType} return...`);

    await page.click('text=Upload');
    await page.waitForTimeout(2000);

    const fileInput = await page.$('input[type="file"]');
    if (fileInput) await fileInput.setInputFiles(fvuFilePath);
    await page.waitForTimeout(3000);

    await page.click('button:has-text("Upload"), button:has-text("Submit")');
    await page.waitForTimeout(5000);

    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'upload-return', formType });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Return upload failed';
    emitError(PORTAL, msg);
    return { success: false, error: msg };
  }
}

export async function downloadJustification(fy: string, quarter: string): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    if (!page || page.isClosed()) return { success: false, error: 'Not logged in' };
    emit(PORTAL, 'justification', `Downloading justification report FY ${fy} Q${quarter}...`);

    await page.click('text=Downloads');
    await page.waitForTimeout(1000);
    await page.click('text=Justification Report');
    await page.waitForTimeout(2000);

    await page.selectOption('select[name="fy"]', fy);
    await page.selectOption('select[name="quarter"]', quarter);
    await page.click('button:has-text("Submit"), button:has-text("Go")');
    await page.waitForTimeout(5000);

    const { mkdirSync } = await import('node:fs');
    mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('button:has-text("Download")');
    const download = await downloadPromise;
    const filePath = path.join(DOWNLOAD_DIR, download.suggestedFilename());
    await download.saveAs(filePath);

    extendSession(PORTAL);
    emitDone(PORTAL, { action: 'justification', fy, quarter, filePath });
    return { success: true, filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Justification report download failed';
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
