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

  return res.status(400).json({ success: false, error: `Portal "${portal}" not yet supported` });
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
  await itPortal.close();
  server.close();
  process.exit(0);
});
