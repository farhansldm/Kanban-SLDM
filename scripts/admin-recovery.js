import fs from 'node:fs';
import Database from '../src/server/db/sqlite.js';
import { newCode } from '../src/server/auth/passwords.js';
import { validateEmail } from '../src/shared/validators.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const email = validateEmail(process.argv[2]);
if (!process.env.SQLITE_DB_PATH) throw new Error('Select the password database using SQLITE_DB_PATH.');
const sql = new Database(process.env.SQLITE_DB_PATH, { fileMustExist: true });
try {
  const code = sql.transaction(() => {
    const admin = sql.prepare(`SELECT id FROM people JOIN password_credentials ON id=person_id
      WHERE email=? AND role='admin' AND status='active' AND provider_issuer='local-password'`).get(email);
    if (!admin) throw new Error('No active password administrator with this email.');
    return newCode(sql, admin.id);
  }).immediate();
  console.log('Private one-time recovery code (30 minutes)', code);
} finally { sql.close(); }
