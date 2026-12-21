/**
 * SLDM Kanban — Atomic Workspace Snapshot Restore Utility (Pure JavaScript)
 *
 * Restores a backup JSON snapshot produced by `scripts/backup-export.js` into a
 * staging or recovery SQLite database while keeping ALL migrations, foreign keys,
 * and triggers intact.
 *
 * Safety guardrails:
 * 1. Verifies snapshot format & SHA-256 checksum before touching the database.
 * 2. Verifies at least one active Admin exists in the snapshot.
 * 3. Refuses to overwrite a database when ENVIRONMENT=production unless
 *    `--confirm-production-restore` is explicitly passed.
 * 4. Runs inside a single atomic IMMEDIATE transaction; if any constraint or
 *    foreign-key check fails, the entire restore rolls back cleanly.
 *
 * Usage:
 *   node scripts/backup-restore.js --in ./backups/latest.json --db ./data/staging.db
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeD1Database } from '../src/server/db/node-d1-adapter.js';
import { computeSnapshotChecksum } from './backup-export.js';
import { applyMigrationsToNodeDb } from './migrate.js';

const SENTINEL_ADMIN_ID = '__per_restore_sentinel_admin__';

/**
 * Validates and atomically restores a snapshot object into a migrated NodeD1Database.
 * @param {NodeD1Database} db
 * @param {object} snapshot
 */
export function restoreWorkspaceSnapshot(db, snapshot) {
  if (!snapshot || snapshot.format !== 'sldm-kanban-backup-v1' || !snapshot.tables) {
    throw new Error('Invalid backup format: expected format "sldm-kanban-backup-v1".');
  }

  const expectedHash = computeSnapshotChecksum(snapshot.tables);
  if (snapshot.checksumSha256 !== expectedHash) {
    throw new Error(
      `Backup SHA-256 checksum mismatch (expected ${snapshot.checksumSha256}, computed ${expectedHash}). Aborting restore.`
    );
  }

  const {
    people = [],
    projects = [],
    project_labels: projectLabels = [],
    tasks = [],
    task_events: taskEvents = [],
  } = snapshot.tables;

  const activeAdmins = people.filter(
    (p) => p.role === 'admin' && p.status === 'active'
  );
  if (activeAdmins.length === 0) {
    throw new Error(
      'Snapshot validation failed: backup must contain at least one active Admin.'
    );
  }

  applyMigrationsToNodeDb(db);

  const now = new Date().toISOString();

  const restoreTx = db.sqlite.transaction(() => {
    // 1. Insert temporary sentinel active admin so existing rows in `people` can be cleared
    //    cleanly without tripping `trg_people_protect_last_admin_delete`.
    db.sqlite
      .prepare(
        `INSERT OR REPLACE INTO people (
          id, email, display_name, role, status,
          provider_issuer, provider_subject, invited_by,
          activated_at, deactivated_at, created_at, updated_at
        ) VALUES (?, '__restore_sentinel__@sldm.internal', 'Restore Sentinel', 'admin', 'active', NULL, NULL, NULL, ?, NULL, ?, ?)`
      )
      .run(SENTINEL_ADMIN_ID, now, now, now);

    // 2. Clear existing domain & ephemeral rows in reverse foreign-key dependency order
    db.sqlite.prepare('DELETE FROM task_events').run();
    db.sqlite.prepare('DELETE FROM tasks').run();
    db.sqlite.prepare('DELETE FROM project_labels').run();
    db.sqlite.prepare('DELETE FROM projects').run();
    db.sqlite.prepare('DELETE FROM oauth_states').run();
    db.sqlite.prepare('DELETE FROM sessions').run();
    db.sqlite.prepare('DELETE FROM people WHERE id != ?').run(SENTINEL_ADMIN_ID);

    // 3. Pass 1 on `people`: insert with `invited_by = NULL` (resolves self-FK ordering)
    //    and temporarily active status for deactivated staff so their historical Done/Pending
    //    cards pass `trg_tasks_guard_active_assignee_insert`.
    const insertPersonStmt = db.sqlite.prepare(
      `INSERT INTO people (
        id, email, display_name, role, status,
        provider_issuer, provider_subject, invited_by,
        activated_at, deactivated_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?)`
    );

    for (const p of people) {
      const tempStatus = p.status === 'inactive' ? 'active' : p.status;
      insertPersonStmt.run(
        p.id,
        p.email,
        p.display_name,
        p.role,
        tempStatus,
        p.provider_issuer ?? null,
        p.provider_subject ?? null,
        p.activated_at ?? null,
        p.created_at,
        p.updated_at
      );
    }

    // Remove temporary sentinel admin now that real active Admin(s) are present
    db.sqlite.prepare('DELETE FROM people WHERE id = ?').run(SENTINEL_ADMIN_ID);

    // Restore `invited_by` references
    const updateInvitedByStmt = db.sqlite.prepare(
      'UPDATE people SET invited_by = ? WHERE id = ?'
    );
    for (const p of people) {
      if (p.invited_by) {
        updateInvitedByStmt.run(p.invited_by, p.id);
      }
    }

    for (const row of snapshot.tables.password_credentials || []) {
      db.sqlite.prepare('INSERT INTO password_credentials VALUES (?,?)').run(row.person_id, row.verifier);
    }

    // 4. Insert `projects` temporarily unarchived (`archived_at = NULL`) so historical
    //    tasks belonging to archived projects satisfy `trg_tasks_guard_archived_project_insert`.
    const insertProjectStmt = db.sqlite.prepare(
      `INSERT INTO projects (
        id, title, area, description, created_by, created_at, updated_at, archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
    );
    for (const prj of projects) {
      insertProjectStmt.run(
        prj.id,
        prj.title,
        prj.area,
        prj.description ?? '',
        prj.created_by,
        prj.created_at,
        prj.updated_at
      );
    }

    // 5. Insert normalized `project_labels`
    const insertLabelStmt = db.sqlite.prepare(
      'INSERT INTO project_labels (project_id, label, created_at) VALUES (?, ?, ?)'
    );
    for (const lbl of projectLabels) {
      insertLabelStmt.run(lbl.project_id, lbl.label, lbl.created_at);
    }

    // 6. Insert `tasks`
    const insertTaskStmt = db.sqlite.prepare(
      `INSERT INTO tasks (
        id, project_id, title, description, assignee_id, status,
        due_date, link, is_blocked, blocked_reason, create_fingerprint,
        created_by, created_at, updated_at, last_stage_change_at, completed_at, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const t of tasks) {
      insertTaskStmt.run(
        t.id,
        t.project_id,
        t.title,
        t.description ?? '',
        t.assignee_id ?? null,
        t.status,
        t.due_date ?? null,
        t.link ?? null,
        t.is_blocked ? 1 : 0,
        t.blocked_reason ?? null,
        t.create_fingerprint,
        t.created_by,
        t.created_at,
        t.updated_at,
        t.last_stage_change_at,
        t.completed_at ?? null,
        t.version
      );
    }

    // 7. Insert `task_events`
    const insertEventStmt = db.sqlite.prepare(
      `INSERT INTO task_events (
        id, task_id, actor_id, event_type,
        old_status, new_status, old_assignee_id, new_assignee_id,
        task_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const evt of taskEvents) {
      insertEventStmt.run(
        evt.id,
        evt.task_id,
        evt.actor_id,
        evt.event_type,
        evt.old_status ?? null,
        evt.new_status ?? null,
        evt.old_assignee_id ?? null,
        evt.new_assignee_id ?? null,
        evt.task_version,
        evt.created_at
      );
    }

    // 8. Finalize inactive staff states and archived project timestamps
    const finalizeArchivedProjectStmt = db.sqlite.prepare(
      'UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?'
    );
    for (const prj of projects) {
      if (prj.archived_at) {
        finalizeArchivedProjectStmt.run(prj.archived_at, prj.updated_at, prj.id);
      }
    }

    // 9. Verify zero foreign-key violations before committing
    const finalizeInactivePersonStmt = db.sqlite.prepare(
      `UPDATE people
       SET status = 'inactive', deactivated_at = ?, updated_at = ?
       WHERE id = ?`
    );
    for (const p of people) {
      if (p.status === 'inactive') {
        finalizeInactivePersonStmt.run(
          p.deactivated_at ?? p.updated_at,
          p.updated_at,
          p.id
        );
      }
    }

    const fkViolations = db.sqlite.pragma('foreign_key_check');
    if (fkViolations.length > 0) {
      throw new Error(
        `Foreign key check failed during restore: ${JSON.stringify(fkViolations)}`
      );
    }
  });

  restoreTx.immediate();

  return {
    restoredAt: new Date().toISOString(),
    counts: {
      people: people.length,
      projects: projects.length,
      project_labels: projectLabels.length,
      tasks: tasks.length,
      task_events: taskEvents.length,
    },
  };
}

function parseCliArgs(argv) {
  let inPath = null;
  let dbPath = './data/sldm-kanban-staging.db';
  let confirmProd = false;

  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--in' && argv[i + 1]) {
      inPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--db' && argv[i + 1]) {
      dbPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--confirm-production-restore') {
      confirmProd = true;
    }
  }
  return { inPath, dbPath, confirmProd };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
  const { inPath, dbPath, confirmProd } = parseCliArgs(process.argv);
  if (!inPath) {
    console.error(
      'Usage: node scripts/backup-restore.js --in ./backups/<file>.json [--db ./data/staging.db]'
    );
    process.exit(1);
  }

  const livePath = path.resolve(process.env.SQLITE_DB_PATH || './data/sldm-kanban.db');
  const isLive = path.resolve(dbPath) === livePath ||
    (fs.existsSync(dbPath) && fs.existsSync(livePath) &&
      fs.realpathSync(dbPath) === fs.realpathSync(livePath));
  if (isLive && !confirmProd) {
    console.error(
      '[db:restore] Refusing to restore over the configured live database without --confirm-production-restore.'
    );
    process.exit(1);
  }

  const rawJson = fs.readFileSync(path.resolve(inPath), 'utf-8');
  const snapshot = JSON.parse(rawJson);

  const db = new NodeD1Database(dbPath);
  try {
    const result = restoreWorkspaceSnapshot(db, snapshot);
    console.log(`[db:restore] Successfully restored ${inPath} -> ${dbPath}`);
    console.log('[db:restore] Restored counts:', JSON.stringify(result.counts));
  } finally {
    db.close();
  }
}
