/**
 * Encrypted credential vault — stores portal credentials in a local SQLite DB
 * with AES-256-GCM encryption at rest.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';

const VAULT_DIR = path.join(os.homedir(), '.yukti-agent');
const VAULT_DB = path.join(VAULT_DIR, 'vault.db');
const ALGO = 'aes-256-gcm';

function deriveKey(): Buffer {
  const seed = `yukti-agent-${os.hostname()}-${os.userInfo().username}`;
  return crypto.scryptSync(seed, 'yukti-vault-salt', 32);
}

function ensureDb(): Database.Database {
  const { mkdirSync } = require('node:fs');
  mkdirSync(VAULT_DIR, { recursive: true });
  const db = new Database(VAULT_DB);
  db.exec(`CREATE TABLE IF NOT EXISTS credentials (
    portal TEXT PRIMARY KEY,
    encrypted TEXT NOT NULL,
    iv TEXT NOT NULL,
    tag TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  )`);
  return db;
}

export function storeCredentials(portal: string, creds: { username: string; password: string }): void {
  const db = ensureDb();
  const key = deriveKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  let encrypted = cipher.update(JSON.stringify(creds), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');

  db.prepare(`INSERT OR REPLACE INTO credentials (portal, encrypted, iv, tag) VALUES (?, ?, ?, ?)`)
    .run(portal, encrypted, iv.toString('hex'), tag);
  db.close();
}

export function loadCredentials(portal: string): { username: string; password: string } | null {
  const db = ensureDb();
  const row = db.prepare('SELECT encrypted, iv, tag FROM credentials WHERE portal = ?').get(portal) as
    { encrypted: string; iv: string; tag: string } | undefined;
  db.close();
  if (!row) return null;

  const key = deriveKey();
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(row.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(row.tag, 'hex'));
  let decrypted = decipher.update(row.encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return JSON.parse(decrypted);
}

export function deleteCredentials(portal: string): void {
  const db = ensureDb();
  db.prepare('DELETE FROM credentials WHERE portal = ?').run(portal);
  db.close();
}

export function listPortals(): string[] {
  const db = ensureDb();
  const rows = db.prepare('SELECT portal FROM credentials').all() as { portal: string }[];
  db.close();
  return rows.map(r => r.portal);
}
