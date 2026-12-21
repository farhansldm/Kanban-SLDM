import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from '../src/server/db/sqlite.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-smoke-'));
const db = path.join(folder, 'check.db');
const env = {
  ...process.env, AUTH_MODE: 'google', SQLITE_DB_PATH: db, ENVIRONMENT: 'staging', HOST: '127.0.0.1', PORT: '0',
  APP_ORIGIN: 'https://staging.example.test', ENABLE_DEV_AUTH: 'false',
  GOOGLE_CLIENT_ID: 'local-check.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'local-check',
  GOOGLE_REDIRECT_URI: 'https://staging.example.test/auth/callback', GOOGLE_ALLOWED_HD: 'example.test',
  BOOTSTRAP_ADMIN_EMAIL: 'admin@example.test',
};

async function run() {
  const server = spawn(process.execPath, ['src/server/node-server.js', '--production'], {
    env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  });
  const closed = once(server, 'close');
  try {
    const [line] = await Promise.race([
      once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) }),
      closed.then(() => { throw new Error('Server exited during startup'); }),
    ]);
    const port = String(line).match(/localhost:(\d+)/)[1];
    const get = route => fetch('http://127.0.0.1:' + port + route, {
      redirect: 'manual', signal: AbortSignal.timeout(5000),
    });
    const health = await (await get('/api/health')).json();
    assert.equal(health.status, 'ok');
    assert.equal(health.environment, 'staging');
    const monitor = spawn(process.execPath, ['scripts/monitor.js', '--http-only'], {
      env: { ...env, APP_ORIGIN: 'http://127.0.0.1:' + port }, stdio: 'inherit', windowsHide: true,
    });
    assert.equal((await once(monitor, 'close'))[0], 0);
    assert.equal((await get('/api/tasks')).status, 401);
    assert.equal((await get('/api/unknown')).status, 404);
    const html = await (await get('/projects')).text();
    const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
    assert.match((await get(asset)).headers.get('cache-control'), /immutable/);
    const signIn = await get('/auth/google/login');
    assert.equal(signIn.status, 302);
    assert.equal(new URL(signIn.headers.get('location')).hostname, 'accounts.google.com');
    assert.match(signIn.headers.get('set-cookie'), /Secure/i);
  } finally {
    server.kill();
    await closed;
  }
}

try {
  const local = spawn(process.execPath, ['src/server/node-server.js'], {
    env: { ...env, AUTH_MODE: '', ENVIRONMENT: 'development', NODE_ENV: 'development',
      APP_ORIGIN: 'http://localhost:5173', PASSWORD_SETUP_KEY: '', SQLITE_DB_PATH: path.join(folder, 'local.db') },
    stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  });
  const stopped = once(local, 'close');
  try {
    let output = '';
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Local startup timed out')), 15000);
      timer.unref();
      local.stdout.on('data', chunk => {
        output += chunk;
        const match = output.match(/localhost:(\d+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    const config = await (await fetch('http://127.0.0.1:' + port + '/auth/config')).json();
    assert.equal(config.passwordMode, true);
    assert.equal(config.googleConfigured, false);
    assert.equal(config.firstAdmin, true);
    assert.ok(fs.existsSync(path.join(folder, 'First setup.txt')));
  } finally {
    local.kill();
    await stopped;
    for (const file of ['local.db', 'local.db-wal', 'local.db-shm', 'First setup.txt']) {
      fs.rmSync(path.join(folder, file), { force: true });
    }
  }
  const check = spawn(process.execPath, ['scripts/preflight.js'], { env, stdio: 'inherit', windowsHide: true });
  assert.equal((await once(check, 'close'))[0], 0);
  for (const expected of [1, 2]) {
    await run();
    const sql = new Database(db, { readonly: true });
    try {
      assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM oauth_states').get().n, expected);
      assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM people').get().n, 0);
      assert.equal(sql.pragma('integrity_check')[0].integrity_check, 'ok');
    } finally { sql.close(); }
  }
  console.log('Two server starts, HTTPS sign-in redirect, private API, assets and SQLite persistence passed.');
} finally {
  for (const suffix of ['', '-shm', '-wal']) fs.rmSync(db + suffix, { force: true });
  fs.rmdirSync(folder);
}
