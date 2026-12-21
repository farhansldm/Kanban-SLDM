/**
 * SLDM Kanban — Post-Restore & Database Integrity Verification Script (Pure JS)
 *
 * Verifies Blueprint Section 6 & Section 7 data integrity invariants:
 * 1. SQLite `PRAGMA integrity_check` & `PRAGMA foreign_key_check`
 * 2. Presence of all 7 core tables and all 6 safety triggers
 * 3. At least 1 active Admin account exists
 * 4. Every `in_progress` task in an active project has an active assignee
 * 5. `completed_at` consistency across `done` vs `pending`/`in_progress` cards
 * 6. Optional exact row-count & SHA-256 reconciliation against a backup JSON file
 *
 * Usage:
 *   npm run db:verify
 *   node scripts/backup-verify.js --db ./data/staging.db --snapshot ./backups/latest.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeD1Database } from '../src/server/db/node-d1-adapter.js';
import { exportWorkspaceSnapshot } from './backup-export.js';

const EXPECTED_TABLES = [
  'password_credentials',
  'password_codes',
  'admin_changes',
  'oauth_states',
  'people',
  'project_labels',
  'projects',
  'sessions',
  'task_events',
  'tasks',
];

const EXPECTED_TRIGGERS = [
  'clear_password_code',
  'validate_admin_change',
  'restore_unowned_work',
  'project_unique_insert',
  'project_unique_update',
  'trg_people_open_work',
  'trg_projects_restore_owner',
  'trg_people_protect_last_admin_delete',
  'trg_people_protect_last_admin_update',
  'trg_tasks_guard_active_assignee_insert',
  'trg_tasks_guard_active_assignee_update',
  'trg_tasks_guard_archived_project_insert',
  'trg_tasks_guard_archived_project_update',
];

/**
 * Runs full structural, relational, and domain-invariant verification on `db`.
 * @param {NodeD1Database} db
 * @param {object|null} [referenceSnapshot=null]
 */
export async function verifyWorkspaceIntegrity(db, referenceSnapshot = null) {
  const issues = [];

  // 1. Low-level SQLite page & index integrity
  const integrityRows = db.sqlite.pragma('integrity_check');
  const integrityOk =
    integrityRows.length === 1 && integrityRows[0].integrity_check === 'ok';
  if (!integrityOk) {
    issues.push(`SQLite integrity_check failed: ${JSON.stringify(integrityRows)}`);
  }

  // 2. Foreign key consistency
  const fkViolations = db.sqlite.pragma('foreign_key_check');
  if (fkViolations.length > 0) {
    issues.push(`Foreign key violations detected: ${JSON.stringify(fkViolations)}`);
  }

  // 3. Required tables & triggers
  const existingTables = new Set(
    db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name)
  );
  for (const tbl of EXPECTED_TABLES) {
    if (!existingTables.has(tbl)) {
      issues.push(`Missing required table: ${tbl}`);
    }
  }

  const existingTriggers = new Set(
    db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all()
      .map((r) => r.name)
  );
  for (const trg of EXPECTED_TRIGGERS) {
    if (!existingTriggers.has(trg)) {
      issues.push(`Missing required safety trigger: ${trg}`);
    }
  }

  // 4. Domain invariants
  const activeAdminsRow = await db
    .prepare(
      "SELECT COUNT(*) AS count FROM people WHERE role = 'admin' AND status = 'active'"
    )
    .first();
  const activeAdminCount = Number((activeAdminsRow && activeAdminsRow.count) || 0);
  if (activeAdminCount < 1) {
    issues.push('Workspace has zero active Admin accounts.');
  }

  const invalidInProgressRow = await db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM tasks t
       INNER JOIN projects pr ON pr.id = t.project_id
       LEFT JOIN people pe ON pe.id = t.assignee_id
       WHERE t.status = 'in_progress'
         AND pr.archived_at IS NULL
         AND (t.assignee_id IS NULL OR pe.status != 'active')`
    )
    .first();
  if (Number((invalidInProgressRow && invalidInProgressRow.count) || 0) > 0) {
    issues.push(
      `Found ${invalidInProgressRow.count} In Progress task(s) in active projects without an active assignee.`
    );
  }

  const invalidCompletionRow = await db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM tasks
       WHERE (status = 'done' AND completed_at IS NULL)
          OR (status != 'done' AND completed_at IS NOT NULL)`
    )
    .first();
  if (Number((invalidCompletionRow && invalidCompletionRow.count) || 0) > 0) {
    issues.push(
      `Found ${invalidCompletionRow.count} task(s) violating completed_at lifecycle rules.`
    );
  }

  const liveSnapshot = await exportWorkspaceSnapshot(db);

  // 5. Optional exact reconciliation against a reference backup file
  if (referenceSnapshot) {
    for (const [tableName, expectedCount] of Object.entries(
      referenceSnapshot.counts || {}
    )) {
      const actualCount = liveSnapshot.counts[tableName];
      if (actualCount !== expectedCount) {
        issues.push(
          `Row count mismatch on ${tableName}: expected ${expectedCount}, found ${actualCount}.`
        );
      }
    }
    if (referenceSnapshot.checksumSha256 !== liveSnapshot.checksumSha256) {
      issues.push(
        `Snapshot SHA-256 mismatch after restore: expected ${referenceSnapshot.checksumSha256}, found ${liveSnapshot.checksumSha256}.`
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    activeAdminCount,
    counts: liveSnapshot.counts,
    checksumSha256: liveSnapshot.checksumSha256,
  };
}

function parseCliArgs(argv) {
  let dbPath = process.env.SQLITE_DB_PATH || './data/sldm-kanban.db';
  let snapshotPath = null;
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--db' && argv[i + 1]) {
      dbPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--snapshot' && argv[i + 1]) {
      snapshotPath = argv[i + 1];
      i += 1;
    }
  }
  return { dbPath, snapshotPath };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  const { dbPath, snapshotPath } = parseCliArgs(process.argv);
  const referenceSnapshot = snapshotPath
    ? JSON.parse(fs.readFileSync(path.resolve(snapshotPath), 'utf-8'))
    : null;

  if (!fs.existsSync(dbPath)) throw new Error('Verification database does not exist.');
  const db = new NodeD1Database(dbPath);
  try {
    const report = await verifyWorkspaceIntegrity(db, referenceSnapshot);
    if (!report.ok) {
      console.error(`[db:verify] FAILED verification on ${dbPath}:`);
      for (const issue of report.issues) {
        console.error('  -', issue);
      }
      process.exit(1);
    }
    console.log(`[db:verify] PASSED all integrity checks on ${dbPath}`);
    console.log('[db:verify] Counts:', JSON.stringify(report.counts));
    console.log(`[db:verify] Active Admins: ${report.activeAdminCount}`);
    console.log(`[db:verify] SHA-256: ${report.checksumSha256}`);
  } finally {
    db.close();
  }
}
