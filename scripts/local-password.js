// Local-only starter. Keep the startup secret, the SQLite file and logs outside the web root.
import { serve } from '@hono/node-server';
import { localSetup } from '../src/server/auth/local-setup.js';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';

const dir = path.resolve(process.argv[2] || 'data/local-password');
const stop = path.join(dir, 'stop.flag');
const port = Number(process.argv[3] || 18878);
const origin = 'http://127.0.0.1:' + port;
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!fs.existsSync('dist/client/index.html')) throw new Error('Run npm run build first.');
Object.assign(process.env, {
  AUTH_MODE: 'password', NODE_ENV: 'development', ENVIRONMENT: 'development',
  HOST: '127.0.0.1', PORT: String(port), APP_ORIGIN: origin,
  SQLITE_DB_PATH: path.join(dir, 'kanban-password.db'), ENABLE_DEV_AUTH: 'false',
  PASSWORD_SETUP_KEY: '',
  GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_ALLOWED_HD: '',
});
const { app } = await import('../src/server/node-server.js');
const { getNodeDatabase } = await import('../src/server/db/node-d1-adapter.js');
const db = getNodeDatabase();
const server = serve({ hostname: '127.0.0.1', port, fetch: app.fetch });
await once(server, 'listening');
fs.rmSync(stop, { force: true });
const stopSetup = localSetup(db, dir, origin);
console.log('Open', origin, 'on this PC. Press Ctrl+C to stop.');
function shutdown() {
  clearInterval(timer);
  stopSetup();
  server.close(() => db.close());
  server.closeAllConnections();
}
const timer = setInterval(() => {
  if (fs.existsSync(stop)) shutdown();
}, 500);
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
