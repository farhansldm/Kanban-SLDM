/**
 * SLDM Kanban — Versioned SQL Migration Runner (Pure JavaScript)
 * Applies ordered SQL migrations from ./migrations against a Node SQLite database.
 * (For Cloudflare D1 remote databases, use `npm run db:migrate:d1:staging` / `prod`.)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeD1Database } from '../src/server/db/node-d1-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

/**
 * Applies all unapplied .sql files in ./migrations to the target NodeD1Database.
 * Exported so integration tests can spin up fresh migrated in-memory SQLite instances.
 * @param {NodeD1Database} db
 * @returns {{ applied: string[], total: number }}
 */
export function applyMigrationsToNodeDb(db) {
  db.sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const existingRows = db.sqlite.prepare('SELECT filename FROM schema_migrations').all();
  const appliedSet = new Set(existingRows.map((r) => r.filename));
  const newlyApplied = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) continue;

    const sqlPath = path.join(MIGRATIONS_DIR, filename);
    const sqlContent = fs.readFileSync(sqlPath, 'utf-8');
    const now = new Date().toISOString();

    const applyTx = db.sqlite.transaction(() => {
      db.sqlite.exec(sqlContent);
      db.sqlite
        .prepare('INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)')
        .run(filename, now);
    });

    applyTx.immediate();
    newlyApplied.push(filename);
  }

  return { applied: newlyApplied, total: files.length };
}

// Execute when invoked directly via `node scripts/migrate.js`
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  const dbPath = process.env.SQLITE_DB_PATH || './data/sldm-kanban.db';
  const db = new NodeD1Database(dbPath);
  try {
    const result = applyMigrationsToNodeDb(db);
    if (result.applied.length === 0) {
      console.log(`[db:migrate] Database at ${dbPath} is up to date (${result.total} migrations).`);
    } else {
      console.log(
        `[db:migrate] Applied ${result.applied.length} migration(s) to ${dbPath}: ${result.applied.join(', ')}`
      );
    }
  } finally {
    db.close();
  }
}
