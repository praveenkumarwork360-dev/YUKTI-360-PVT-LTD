/**
 * Yukti Agent — Express server on localhost:7360
 *
 * Portal automation companion for Yukti 360 web app.
 * Runs Playwright scripts locally to interact with government portals
 * (IT, GST, TRACES, MCA) on behalf of the CA.
 */
import express from 'express';
import { createServer } from 'node:http';
import { attachProgressSocket } from './bridge/progress.js';
import { allSessions } from './bridge/session.js';
import { storeCredentials, loadCredentials, listPortals } from './bridge/auth.js';
import * as itPortal from './portals/itPortal.js';
import * as gstPortal from './portals/gstPortal.js';
import * as tracesPortal from './portals/tracesPortal.js';

const PORT = 7360;
const app = express();
app.use(express.json());

// CORS — allow the Yukti 360 web app
app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (_req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ── Health ──────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    version: '0.1.0',
    portals: allSessions(),
  });
});

// ── Portal Login ────────────────────────────────────────────────────
app.post('/api/portal/login', async (req, res) => {
  const { portal, credentials } = req.body;
  if (!portal || !credentials?.username || !credentials?.password) {
    return res.status(400).json({ success: false, error: 'Missing portal or credentials' });
  }

  // Store credentials in encrypted vault
  storeCredentials(portal, credentials);

  if (portal === 'it') {
    const result = await itPortal.login(credentials.username, credentials.password);
    return res.json(result);
  }
  if (portal === 'gst') {
    const result = await gstPortal.login(credentials.username, credentials.password);
    return res.json(result);
  }
  if (portal === 'traces') {
    const result = await tracesPortal.login(credentials.username, credentials.password);
    return res.json(result);
  }

  return res.status(400).json({ success: false, error: `Portal "${portal}" not yet supported` });
});

// ── Portal Download ─────────────────────────────────────────────────
app.post('/api/portal/download', async (req, res) => {
  const { portal, action } = req.body;
  if (!portal || !action) {
    return res.status(400).json({ success: false, error: 'Missing portal or action' });
  }

  if (portal === 'it') {
    switch (action) {
      case 'ais': return res.json(await itPortal.downloadAis());
      case '26as': return res.json(await itPortal.download26as());
      case 'prefill': return res.json(await itPortal.downloadPrefill(req.body.itrForm, req.body.ay));
      default: return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
    }
  }
  if (portal === 'gst') {
    switch (action) {
      case 'gstr2b': return res.json(await gstPortal.downloadGstr2b(req.body.retPeriod));
      default: return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
    }
  }
  if (portal === 'traces') {
    switch (action) {
      case 'form16': return res.json(await tracesPortal.downloadForm16(req.body.fy, req.body.pan));
      case 'form16a': return res.json(await tracesPortal.downloadForm16A(req.body.fy, req.body.quarter, req.body.pan));
      case 'justification': return res.json(await tracesPortal.downloadJustification(req.body.fy, req.body.quarter));
      default: return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
    }
  }

  return res.status(400).json({ success: false, error: `Portal "${portal}" not yet supported` });
});

// ── Portal OTP (GST) ───────────────────────────────────────────────
app.post('/api/portal/otp', async (req, res) => {
  const { portal, otp } = req.body;
  if (portal === 'gst' && otp) {
    return res.json(await gstPortal.submitOtp(otp));
  }
  return res.status(400).json({ success: false, error: 'Missing portal or otp' });
});

// ── Portal File (upload) ────────────────────────────────────────────
app.post('/api/portal/file', async (req, res) => {
  const { portal, action, data } = req.body;
  if (!portal || !action) {
    return res.status(400).json({ success: false, error: 'Missing portal or action' });
  }

  if (portal === 'it' && action === 'itr-upload') {
    return res.json(await itPortal.uploadItr(data));
  }
  if (portal === 'gst') {
    switch (action) {
      case 'gstr1-save': return res.json(await gstPortal.saveGstr1(req.body.retPeriod, data));
      case 'gstr1-file': return res.json(await gstPortal.fileGstr1(req.body.retPeriod));
      case 'gstr3b-file': return res.json(await gstPortal.fileGstr3b(req.body.retPeriod, data));
      default: return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
    }
  }
  if (portal === 'traces' && action === 'upload-return') {
    return res.json(await tracesPortal.uploadReturn(req.body.formType, req.body.fvuFilePath));
  }

  return res.status(400).json({ success: false, error: `Unsupported: ${portal}/${action}` });
});

// ── Portal Status ───────────────────────────────────────────────────
app.get('/api/portal/status', (_req, res) => {
  res.json({ sessions: allSessions() });
});

// ── Credential Management ───────────────────────────────────────────
app.get('/api/credentials', (_req, res) => {
  res.json({ portals: listPortals() });
});

app.post('/api/credentials', (req, res) => {
  const { portal, username, password } = req.body;
  if (!portal || !username || !password) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  storeCredentials(portal, { username, password });
  res.json({ success: true });
});

// ── Start ───────────────────────────────────────────────────────────
const server = createServer(app);
attachProgressSocket(server);

server.listen(PORT, () => {
  console.log(`\n  Yukti Agent v0.1.0`);
  console.log(`  ─────────────────────────────────`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Health:  http://localhost:${PORT}/api/health`);
  console.log(`  WS:      ws://localhost:${PORT}/ws/portal/progress`);
  console.log(`  ─────────────────────────────────\n`);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await Promise.all([itPortal.close(), gstPortal.close(), tracesPortal.close()]);
  server.close();
  process.exit(0);
});
