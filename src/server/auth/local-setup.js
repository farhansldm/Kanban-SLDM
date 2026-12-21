import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// Both local launchers can serve the same database before enrollment.
export function localSetup(db, dir, origin) {
  const setup = path.join(dir, 'First setup.txt');
  const exists = db.sqlite.prepare('SELECT 1 FROM people LIMIT 1');
  if (exists.get()) return () => {};
  const heading = 'SLDM Kanban | First administrator setup';
  const key = randomBytes(24).toString('base64url');
  try {
    fs.writeFileSync(setup, [
      heading, '', 'Open ' + origin,
      'Choose your admin email and paste this one-time setup code:', '',
      key, '', 'Choose a password of at least 15 characters.',
      'Keep this file private. It is removed after setup.',
    ].join('\r\n'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const lines = fs.readFileSync(setup, 'utf8').split(/\r?\n/);
  if (lines[0] !== heading || !/^[\w-]{32}$/.test(lines[5] || '')) {
    throw new Error('Unexpected first setup file in the database folder.');
  }
  process.env.PASSWORD_SETUP_KEY = lines[5];
  console.log('Find your first-use code in', setup);
  const timer = setInterval(() => {
    if (!exists.get()) return;
    clearInterval(timer);
    delete process.env.PASSWORD_SETUP_KEY;
    fs.rmSync(setup, { force: true });
  }, 500);
  timer.unref();
  return () => clearInterval(timer);
}
