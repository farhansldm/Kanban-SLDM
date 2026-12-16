import { expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTestWorkspace } from '../helpers/test-harness.js';
import { recover, saveBackup } from '../../scripts/safe-backup.js';

it('rehearses recovery and rejects tampering, wrong keys and existing destinations', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-recovery-'));
  const ws = await createTestWorkspace();
  const key = randomBytes(32).toString('hex');
  try {
    const file = await saveBackup(ws.db, dir, key);
    const bytes = fs.readFileSync(file);
    expect(bytes.includes('alex@example.test')).toBe(false);
    const target = path.join(dir, 'restored.db');
    await recover(bytes, key, target);
    await expect(recover(bytes, key, target)).rejects.toMatchObject({ code: 'EEXIST' });
    await expect(recover(bytes, '0'.repeat(64))).rejects.toThrow();
    bytes[bytes.length - 1] ^= 1;
    await expect(recover(bytes, key)).rejects.toThrow();
  } finally {
    ws.close();
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  }
});
