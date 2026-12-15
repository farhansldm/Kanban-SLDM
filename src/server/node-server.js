/**
 * SLDM Kanban — Node.js Server Entrypoint (Existing SLDM Hosting & Local Dev)
 *
 * - Automatically loads `.env` if present (zero dotenv dependency needed)
 * - Runs SQL migrations automatically on startup so the database is always ready
 * - Serves `/auth/*` and `/api/*` via Hono + `NodeD1Database` (`better-sqlite3`)
 * - In production (`npm start`), serves compiled `./dist/client` static assets + SPA fallback
 *   on the exact same origin!
 */

import { serve } from '@hono/node-server';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrationsToNodeDb } from '../../scripts/migrate.js';
import { createKanbanApp } from './app.js';
import { getNodeDatabase } from './db/node-d1-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DIST_CLIENT_DIR = path.join(PROJECT_ROOT, 'dist/client');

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

const nodeDb = getNodeDatabase();
applyMigrationsToNodeDb(nodeDb);

const app = createKanbanApp({
  resolveDb: () => nodeDb,
  resolveRawEnv: () => process.env,
});

// Static React.js SPA Asset Server & Same-Origin Fallback (used when dist/client is built)
app.get('*', async (c) => {
  if (!fs.existsSync(DIST_CLIENT_DIR)) {
    return c.text(
      'SLDM Kanban API is running. Start the Vite React dev server (`npm run dev`) or run `npm run build` first.',
      200
    );
  }

  let reqPath;
  try {
    reqPath = decodeURIComponent(new URL(c.req.url).pathname);
  } catch {
    return c.text('Invalid path', 400);
  }
  if (reqPath.includes('\\') || reqPath.includes('\0') || reqPath.split('/').includes('..')) {
    return c.notFound();
  }
  const candidate = path.resolve(DIST_CLIENT_DIR, `.${reqPath}`);

  // Prevent directory traversal outside DIST_CLIENT_DIR
  if (
    candidate.startsWith(DIST_CLIENT_DIR + path.sep) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isFile()
  ) {
    const ext = path.extname(candidate).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const body = fs.readFileSync(candidate);
    const cacheHeader = reqPath.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': cacheHeader,
      },
    });
  }

  // SPA fallback to index.html for client-side routes (/projects, /people, /login, etc.)
  const indexHtmlPath = path.join(DIST_CLIENT_DIR, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath);
    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    });
  }

  return c.notFound();
});

const port = Number(process.env.PORT || 8787);

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  serve({ fetch: app.fetch, port, hostname: process.env.HOST || '127.0.0.1' }, (info) => {
    console.log(
      `[SLDM Kanban] Server listening on http://localhost:${info.port} (env=${process.env.ENVIRONMENT || 'development'})`
    );
  });
}

export { app };
