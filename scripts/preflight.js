import fs from 'node:fs';
import path from 'node:path';
import { resolveServerEnv } from '../src/server/env.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const raw = process.env;
raw.AUTH_MODE ||= 'password';
const env = resolveServerEnv(raw);
const errors = [];
if (!['production', 'staging'].includes(raw.ENVIRONMENT)) errors.push('Set ENVIRONMENT to staging or production.');
if (env.passwordMode) {
  if (!raw.APP_ORIGIN || !URL.canParse(raw.APP_ORIGIN) || !raw.APP_ORIGIN.startsWith('https://') ||
      new URL(raw.APP_ORIGIN).origin !== raw.APP_ORIGIN) errors.push('Set the exact HTTPS APP_ORIGIN.');
  if ((!raw.SQLITE_DB_PATH || !fs.existsSync(raw.SQLITE_DB_PATH)) &&
      (!raw.PASSWORD_SETUP_KEY || raw.PASSWORD_SETUP_KEY.length < 32)) {
    console.warn('First login on an empty database needs a random PASSWORD_SETUP_KEY of at least 32 characters.');
  }
} else if (!env.googleConfigured || !raw.APP_ORIGIN || !raw.GOOGLE_REDIRECT_URI ||
    !URL.canParse(env.appOrigin) || new URL(env.appOrigin).origin !== env.appOrigin ||
    !env.googleClientId.endsWith('.apps.googleusercontent.com')) {
  errors.push('Check Google credentials, HTTPS origin and exact /auth/callback URL.');
}
if (!env.passwordMode && (!env.bootstrapAdminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.bootstrapAdminEmail))) {
  errors.push('Set a valid first administrator email.');
}
if (raw.ENABLE_DEV_AUTH !== 'false') errors.push('Set ENABLE_DEV_AUTH=false.');
if (!raw.SQLITE_DB_PATH || !path.isAbsolute(raw.SQLITE_DB_PATH)) {
  errors.push('Provide an absolute SQLite path on persistent storage.');
} else {
  try {
    fs.accessSync(path.dirname(raw.SQLITE_DB_PATH), fs.constants.W_OK);
    if (fs.existsSync(raw.SQLITE_DB_PATH)) {
      if (!fs.statSync(raw.SQLITE_DB_PATH).isFile()) throw new Error();
      fs.accessSync(raw.SQLITE_DB_PATH, fs.constants.R_OK | fs.constants.W_OK);
    }
  } catch { errors.push('Check database file and parent folder permissions.'); }
}
if (!fs.existsSync('dist/client/index.html') && !fs.existsSync('client/index.html')) errors.push('Run npm run build first.');
if (!env.passwordMode && !env.googleAllowedHd) console.warn('No Workspace domain restriction. Only invited accounts can join.');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else console.log('Configuration checks passed. Test real login and volume persistence separately.');
