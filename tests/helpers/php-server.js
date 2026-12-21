import { buildPreview } from '../../scripts/package-preview.js';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

export async function startPhp(key, origin) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sldm-php-'));
  const root = path.join(folder,'public');
  const env = { ...process.env, TEST_SETUP: key, TEST_ORIGIN: origin,
    TEST_DB: 'sldm_test_' + randomBytes(12).toString('hex') };
  const manage = action => execFileSync('php',['tests/helpers/mysql.php',action],{env,windowsHide:true});
  const preview = process.env.TEST_CPANEL === 'sqlite';
  if (preview) buildPreview(root,key);
  else {
    fs.cpSync('dist-cpanel',folder,{recursive:true});
    fs.copyFileSync('tests/helpers/test-config.php',path.join(folder,'sldm-private','config.php'));
    manage('create');
  }
  const server = spawn('php',['-S',new URL(origin).host,'-t',root,'cpanel/test-router.php'],{
    env, windowsHide:true, stdio:['ignore','ignore','pipe'],
  });
  let logs = '';
  server.stderr.on('data', chunk=>{ logs += chunk; });
  const closed = once(server,'close');
  async function close() {
    server.kill();
    await closed;
    if (!preview) manage('drop');
    fs.rmSync(folder,{recursive:true,force:true,maxRetries:3});
    const errors = logs.split('\n').filter(line=>/Kanban:|Fatal error|PHP Warning/.test(line));
    if (errors.length) throw new Error(errors.slice(0,6).join('\n'));
  }
  for (let i=0;i<60;i++) {
    await wait(100);
    if (server.exitCode!==null) break;
    const ready = await fetch(origin+'/api/health').catch(()=>null);
    if (ready?.ok) return close;
    if (ready) break;
  }
  await close();
  throw new Error('PHP server unavailable');
}
