import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sldm-package-'));
const cwd = path.join(dir, 'release');
const secret = () => randomBytes(32).toString('hex');
const credentials = { email: 'owner@example.test', password: secret() };
const origin = 'https://board.example.test';
async function check(first) {
  const code = first ? secret() : undefined;
  const env = { ...process.env, APP_ORIGIN: origin, PORT: '0', HOST: '127.0.0.1',
    SQLITE_DB_PATH: path.join(dir, 'board.db'), PASSWORD_SETUP_KEY: code || '' };
  const server = spawn(process.execPath, ['server.js'], {
    cwd, env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  });
  const closed = once(server, 'close');
  const timeout = setTimeout(() => server.kill(), 30000);
  try {
    let base;
    for await (const line of createInterface({ input: server.stdout })) {
      const match = line.match(/ready on port (\d+)/);
      if (match) { base = 'http://127.0.0.1:' + match[1]; break; }
    }
    assert.ok(base, 'Package failed to start');
    const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Requested-With': 'SLDMKanbanHttpClient' };
    const request = async (route, body) => {
      const result = await fetch(base + route, { headers, method: body ? 'POST' : 'GET',
        body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
      assert.ok(result.ok, route + ' returned ' + result.status);
      return result;
    };
    const html = await (await request('/')).text();
    const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
    assert.match((await request(asset)).headers.get('content-type'), /javascript/);
    assert.equal((await (await request('/api/health')).json()).status, 'ok');
    const config = await (await request('/auth/config')).json();
    assert.equal(config.firstAdmin, first);
    assert.equal(config.devAuthEnabled, false);
    const signed = await request('/auth/password/sign-in', { ...credentials, code });
    const cookie = signed.headers.get('set-cookie');
    assert.match(cookie, /Secure/i);
    headers.Cookie = cookie.split(';')[0];
    headers['X-CSRF-Token'] = (await (await request('/api/me')).json()).csrfToken;
    if (first) await request('/api/projects', { title: 'Persistent project', area: 'Websites', labels: ['React'] });
    assert.match(await (await request('/api/projects')).text(), /Persistent project/);
  } finally {
    clearTimeout(timeout);
    server.kill();
    await closed;
  }
}
try {
  fs.cpSync('dist', cwd, { recursive: true });
  execFileSync(process.execPath, [process.env.npm_execpath, 'ci', '--omit=dev'], {
    cwd, stdio: 'inherit', windowsHide: true,
  });
  await check(true);
  await check(false);
  console.log('Clean install, assets, login and project persistence passed.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
