import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeD1Database } from '../src/server/db/node-d1-adapter.js';
import { exportWorkspaceSnapshot } from './backup-export.js';
import { restoreWorkspaceSnapshot } from './backup-restore.js';
import { verifyWorkspaceIntegrity } from './backup-verify.js';

function keyBytes(key) {
  if (!/^[a-f0-9]{64}$/i.test(key || '')) throw new Error('Use a random 32-byte BACKUP_KEY_HEX.');
  return Buffer.from(key, 'hex');
}

export function encrypt(snapshot, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final()]);
  return Buffer.concat([Buffer.from('SLDM1'), iv, cipher.getAuthTag(), encrypted]);
}

export async function recover(bytes, key, destination) {
  if (bytes.subarray(0, 5).toString() !== 'SLDM1') throw new Error('Unknown backup format.');
  const cipher = createDecipheriv('aes-256-gcm', keyBytes(key), bytes.subarray(5, 17));
  cipher.setAuthTag(bytes.subarray(17, 33));
  const decoded = Buffer.concat([cipher.update(bytes.subarray(33)), cipher.final()]);
  const snapshot = JSON.parse(decoded.toString());
  // Never replace an existing file, even if the operator supplies the live path.
  if (destination) fs.closeSync(fs.openSync(destination, 'wx', 0o600));
  const db = new NodeD1Database(destination || ':memory:');
  try {
    restoreWorkspaceSnapshot(db, snapshot);
    const report = await verifyWorkspaceIntegrity(db, snapshot);
    if (!report.ok) throw new Error('Recovery verification failed. Do not promote this database.');
    return report.counts;
  } finally { db.close(); }
}

export async function saveBackup(db, directory, key) {
  const data = encrypt(await exportWorkspaceSnapshot(db), key);
  const name = 'kanban-' + new Date().toISOString().replaceAll(':', '-') + '-' + randomBytes(4).toString('hex');
  const file = path.join(directory, name + '.sldm');
  const partial = file + '.pending';
  fs.writeFileSync(partial, data, { flag: 'wx', mode: 0o600, flush: true });
  await recover(fs.readFileSync(partial), key);
  fs.renameSync(partial, file);
  return file;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  const { BACKUP_KEY_HEX: key, BACKUP_DIR: directory, SQLITE_DB_PATH: source } = process.env;
  const [, , action, input, output] = process.argv;
  if (action === 'save') {
    if (!source || !fs.statSync(source).isFile() || !directory || !path.isAbsolute(directory)) {
      throw new Error('Set SQLITE_DB_PATH and an absolute BACKUP_DIR on an existing protected volume.');
    }
    const db = new NodeD1Database(source);
    try { console.log('Verified backup', await saveBackup(db, directory, key)); }
    finally { db.close(); }
  } else if (action === 'recover' && input && output) {
    await recover(fs.readFileSync(input), key, output);
    console.log('Verified recovery. Keep the live database untouched until review.');
  } else throw new Error('Use save or recover <encrypted file> <new database path>.');
}
