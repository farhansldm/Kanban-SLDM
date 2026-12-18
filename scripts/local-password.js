// Local-only starter. Keep the startup secret, the SQLite file and logs outside the web root.
import { serve } from '@hono/node-server';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';

const dir = path.resolve(process.argv[2] || 'data/local-password');
const stop = path.join(dir, 'stop.flag');
const setup = path.join(dir, 'First setup.txt');
const port = Number(process.argv[3] || 18878);
const origin = 'http://127.0.0.1:' + port;
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!fs.existsSync('dist/client/index.html')) throw new Error('Run npm run build first.');
Object.assign(process.env, {
  AUTH_MODE: 'password', NODE_ENV: 'development', ENVIRONMENT: 'development',
  HOST: '127.0.0.1', PORT: String(port), APP_ORIGIN: origin,
  SQLITE_DB_PATH: path.join(dir, 'kanban-password.db'), ENABLE_DEV_AUTH: 'false',
  PASSWORD_SETUP_KEY: randomBytes(24).toString('base64url'),
  GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_ALLOWED_HD: '',
});
const { app } = await import('../src/server/node-server.js');
const { getNodeDatabase } = await import('../src/server/db/node-d1-adapter.js');
const db = getNodeDatabase();
const exists = db.sqlite.prepare('SELECT 1 FROM people LIMIT 1');
const server = serve({ hostname: '127.0.0.1', port, fetch: app.fetch });
await once(server, 'listening');
fs.rmSync(stop, { force: true });
fs.rmSync(setup, { force: true });
let pending = !exists.get();
if (pending) {
  fs.writeFileSync(setup, [
    'SLDM Kanban | First administrator setup', '', 'Open ' + origin,
    'Choose your admin email and paste this one-time setup code:', '',
    process.env.PASSWORD_SETUP_KEY, '', 'Choose a password of at least 15 characters.',
    'Keep this file private. Restarting before setup generates a different code.',
  ].join('\r\n'), { flag: 'wx', mode: 0o600 });
  console.log('Find your first-use code in', setup);
} else delete process.env.PASSWORD_SETUP_KEY;
console.log('Open', origin, 'on this PC. Press Ctrl+C to stop.');
function removeSetup() {
  if (!pending) return;
  delete process.env.PASSWORD_SETUP_KEY;
  fs.rmSync(setup, { force: true });
  pending = false;
}
function shutdown() {
  clearInterval(timer);
  removeSetup();
  server.close(() => db.close());
  server.closeAllConnections();
}
const timer = setInterval(() => {
  if (pending && exists.get()) removeSetup();
  if (fs.existsSync(stop)) shutdown();
}, 500);
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
