// Entry point copied to the root of the deployable folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';

const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);
if (fs.existsSync('.env')) process.loadEnvFile('.env');
process.env.NODE_ENV = 'production';
process.env.ENVIRONMENT ||= 'production';
process.env.AUTH_MODE = 'password';
process.env.ENABLE_DEV_AUTH = 'false';
await import('./scripts/preflight.js');
if (process.exitCode) process.exit(process.exitCode);

const relative = path.relative(root, process.env.SQLITE_DB_PATH);
if (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
  throw new Error('Use a persistent database path outside the application directory.');
}
const { app } = await import('./src/server/node-server.js');
const { getNodeDatabase } = await import('./src/server/db/node-d1-adapter.js');
const db = getNodeDatabase();
if (!db.sqlite.prepare('SELECT 1 FROM people LIMIT 1').get() &&
    (!process.env.PASSWORD_SETUP_KEY || process.env.PASSWORD_SETUP_KEY.trim().length < 32)) {
  db.close();
  throw new Error('Set a random PASSWORD_SETUP_KEY before starting an empty workspace.');
}
const server = serve({
  fetch: app.fetch,
  hostname: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 8787),
}, info => console.log('SLDM Kanban ready on port', info.port));
function shutdown() {
  server.close(() => db.close());
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
