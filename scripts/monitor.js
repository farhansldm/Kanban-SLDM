import fs from 'node:fs';
import path from 'node:path';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const { APP_ORIGIN: origin, BACKUP_DIR: directory, SQLITE_DB_PATH: source } = process.env;
if (!origin || !URL.canParse(origin) || new URL(origin).origin !== origin) throw new Error('Set APP_ORIGIN.');
const start = performance.now();
const response = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(5000), redirect: 'error' });
const health = await response.json();
if (!response.ok || health.status !== 'ok' || health.service !== 'sldm-kanban' ||
    health.environment !== process.env.ENVIRONMENT) throw new Error('Health or environment mismatch.');
console.log('Health OK, milliseconds', Math.round(performance.now() - start));
if (process.argv.includes('--http-only')) process.exit(0);
if (!source || !directory) throw new Error('Set SQLITE_DB_PATH and BACKUP_DIR.');
console.log('Database bytes', fs.statSync(source).size);
for (const location of [source, directory]) {
  const stats = fs.statfsSync(location);
  if (stats.bavail < stats.blocks * 0.1) throw new Error('Less than 10% free space.');
}
const fresh = fs.readdirSync(directory).some(name => {
  if (!name.startsWith('kanban-') || !name.endsWith('.sldm')) return false;
  const stat = fs.lstatSync(path.join(directory, name));
  return stat.isFile() && stat.size > 33 && Date.now() - stat.mtimeMs < 26 * 3600000;
});
if (!fresh) throw new Error('No recent verified backup within 26 hours.');
console.log('Storage and backup freshness OK.');
