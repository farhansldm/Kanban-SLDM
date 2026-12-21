/**
 * SLDM Kanban — Node.js Server Entrypoint (Existing SLDM Hosting & Local Dev)
 *
 * - Automatically loads `.env` if present (zero dotenv dependency needed)
 * - Runs SQL migrations automatically on startup so the database is always ready
 * - Serves `/auth/*` and `/api/*` via Hono + `NodeD1Database` (`node:sqlite`)
 * - In production (`npm start`), serves compiled `./dist/client` static assets + SPA fallback
 *   on the exact same origin!
 */

import { registerPasswords, newCode } from './auth/passwords.js';
import { serve } from '@hono/node-server';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrationsToNodeDb } from '../../scripts/migrate.js';
import { createKanbanApp } from './app.js';
import { getNodeDatabase } from './db/node-d1-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DIST_CLIENT_DIR = fs.existsSync(path.join(PROJECT_ROOT, 'client/index.html'))
  ? path.join(PROJECT_ROOT, 'client') : path.join(PROJECT_ROOT, 'dist/client');

/**
 * Minimal `.env` loader so Node deployments don't need an extra package.
 */
function loadDotEnvIfPresent() {
  const envPath = path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

loadDotEnvIfPresent();
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

process.env.AUTH_MODE ||= 'password';
const localDevelopment = isDirectRun && process.env.AUTH_MODE === 'password' &&
  process.env.NODE_ENV !== 'production' && (!process.env.ENVIRONMENT || process.env.ENVIRONMENT === 'development');
if (localDevelopment) {
  process.env.ENVIRONMENT = 'development';
  process.env.APP_ORIGIN ||= 'http://localhost:5173';
  process.env.SQLITE_DB_PATH ||= './data/local-password/kanban-password.db';
}
const nodeDb = getNodeDatabase();
applyMigrationsToNodeDb(nodeDb);

const passwordMode = process.env.AUTH_MODE === 'password';
if (passwordMode && (!process.env.APP_ORIGIN || !URL.canParse(process.env.APP_ORIGIN) ||
    new URL(process.env.APP_ORIGIN).origin !== process.env.APP_ORIGIN ||
    !(process.env.APP_ORIGIN.startsWith('https://') ||
      (['localhost', '127.0.0.1'].includes(new URL(process.env.APP_ORIGIN).hostname) &&
       ['localhost','127.0.0.1'].includes(process.env.HOST || '127.0.0.1'))))) {
  throw new Error('Password login needs an exact HTTPS origin or a loopback-only local server.');
}
if (passwordMode && process.env.ENABLE_DEV_AUTH === 'true') throw new Error('Disable development login in password mode.');
if (!passwordMode && nodeDb.sqlite.prepare('SELECT 1 FROM password_credentials LIMIT 1').get()) {
  throw new Error('This database requires AUTH_MODE=password.');
}
if (passwordMode && nodeDb.sqlite.prepare("SELECT 1 FROM people WHERE provider_issuer IS NOT 'local-password' AND status='active' LIMIT 1").get()) {
  throw new Error('Use a separate password database. Existing identities require an explicit migration.');
}
if (localDevelopment && !process.env.PASSWORD_SETUP_KEY &&
    ['localhost', '127.0.0.1'].includes(process.env.HOST || '127.0.0.1') &&
    ['localhost', '127.0.0.1'].includes(new URL(process.env.APP_ORIGIN).hostname)) {
  const { localSetup } = await import('./auth/local-setup.js');
  localSetup(nodeDb, path.dirname(path.resolve(process.env.SQLITE_DB_PATH)), process.env.APP_ORIGIN);
}
const app = createKanbanApp({
  registerPasswords: passwordMode ? registerPasswords : null,
  newCode: passwordMode ? newCode : null,
  compressResponses: true,
  peer: c => c.env?.incoming?.socket?.remoteAddress,
  resolveDb: () => nodeDb,
  resolveRawEnv: () => process.env,
});

// Load the finite build output once. No request path reaches the filesystem.
const assets = new Map();
if (fs.existsSync(DIST_CLIENT_DIR)) {
  for (const file of fs.readdirSync(DIST_CLIENT_DIR, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const fullPath = path.join(file.parentPath, file.name);
    const url = '/' + path.relative(DIST_CLIENT_DIR, fullPath).split(path.sep).join('/');
    const contentType = MIME_TYPES[path.extname(file.name).toLowerCase()];
    if (contentType) assets.set(url, { body: fs.readFileSync(fullPath), contentType });
  }
}

app.get('*', (c) => {
  const requested = c.req.path;
  const asset = assets.get(requested) || (!requested.startsWith('/assets/') && assets.get('/index.html'));
  if (!asset) return c.notFound();
  return new Response(asset.body, {
    headers: {
      'Content-Type': asset.contentType,
      'Content-Length': String(asset.body.length),
      'Cache-Control': requested.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable' : 'no-cache',
    },
  });
});

const port = Number(process.env.PORT || 8787);

if (isDirectRun) {
  serve({ fetch: app.fetch, port, hostname: process.env.HOST || '127.0.0.1' }, (info) => {
    console.log(
      `[SLDM Kanban] Server listening on http://localhost:${info.port} (env=${process.env.ENVIRONMENT || 'development'})`
    );
  });
}

export { app };
