/**
 * SLDM Kanban — Workspace Backup Snapshot Exporter (Pure JavaScript)
 *
 * Exports deterministic, relationally ordered JSON snapshots of:
 *   people, projects, project_labels, tasks, and task_events
 * with a SHA-256 integrity checksum (`checksumSha256`) for staging restore drills
 * and pre-migration backups (Blueprint Section 6 & Section 7).
 *
 * Security note: Ephemeral `sessions` and `oauth_states` tables are intentionally
 * excluded from workspace data exports.
 *
 * Usage:
 *   npm run db:backup
 *   node scripts/backup-export.js --out ./backups/pre-migration.json
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeD1Database } from '../src/server/db/node-d1-adapter.js';

export function computeSnapshotChecksum(tablesPayload) {
  const canonicalJson = JSON.stringify(tablesPayload);
  return crypto.createHash('sha256').update(canonicalJson, 'utf-8').digest('hex');
}

/**
 * Exports all domain records from a NodeD1Database into a verified snapshot object.
 * @param {NodeD1Database} db
 */
export async function exportWorkspaceSnapshot(db) {
  const [
    { results: people },
    { results: projects },
    { results: projectLabels },
    { results: tasks },
    { results: taskEvents },
    { results: credentials },
  ] = await db.batch([
    db.prepare('SELECT * FROM people ORDER BY created_at ASC, id ASC'),
    db.prepare('SELECT * FROM projects ORDER BY created_at ASC, id ASC'),
    db
      .prepare(
        'SELECT * FROM project_labels ORDER BY project_id ASC, label COLLATE NOCASE ASC'
      ),
    db.prepare('SELECT * FROM tasks ORDER BY created_at ASC, id ASC'),
    db
      .prepare('SELECT * FROM task_events ORDER BY created_at ASC, task_version ASC, id ASC'),
    db.prepare('SELECT * FROM password_credentials ORDER BY person_id'),
  ]);

  const tables = {
    people,
    projects,
    project_labels: projectLabels,
    tasks,
    task_events: taskEvents,
    ...(credentials.length ? { password_credentials: credentials } : {}),
  };

  const checksumSha256 = computeSnapshotChecksum(tables);

  return {
    format: 'sldm-kanban-backup-v1',
    exportedAt: new Date().toISOString(),
    counts: {
      people: people.length,
      projects: projects.length,
      project_labels: projectLabels.length,
      tasks: tasks.length,
      task_events: taskEvents.length,
    },
    checksumSha256,
    tables,
  };
}

function parseCliArgs(argv) {
  let outPath = null;
  let dbPath = process.env.SQLITE_DB_PATH || './data/sldm-kanban.db';
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--out' && argv[i + 1]) {
      outPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--db' && argv[i + 1]) {
      dbPath = argv[i + 1];
      i += 1;
    }
  }
  if (!outPath) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    outPath = `./backups/sldm-kanban-backup-${stamp}.json`;
  }
  return { dbPath, outPath };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  const { dbPath, outPath } = parseCliArgs(process.argv);
  if (!fs.existsSync(dbPath)) throw new Error('Backup source database does not exist.');
  const db = new NodeD1Database(dbPath);
  try {
    const snapshot = await exportWorkspaceSnapshot(db);
    if (snapshot.tables.password_credentials) throw new Error('Use npm run ops:backup for password workspaces.');
    const resolvedOut = path.resolve(outPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    fs.writeFileSync(resolvedOut, `${JSON.stringify(snapshot, null, 2)}
`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    console.log(`[db:backup] Exported snapshot from ${dbPath} -> ${resolvedOut}`);
    console.log('[db:backup] Counts:', JSON.stringify(snapshot.counts));
    console.log(`[db:backup] SHA-256: ${snapshot.checksumSha256}`);
  } finally {
    db.close();
  }
}
