/**
 * SLDM Kanban — Blueprint Section 6 & 7 Acceptance Tests: Backup Export, Restore & Verification
 */

import { describe, expect, it } from 'vitest';
import { exportWorkspaceSnapshot } from '../../scripts/backup-export.js';
import { restoreWorkspaceSnapshot } from '../../scripts/backup-restore.js';
import { verifyWorkspaceIntegrity } from '../../scripts/backup-verify.js';
import { NodeD1Database } from '../../src/server/db/node-d1-adapter.js';
import { createTestWorkspace } from '../helpers/test-harness.js';

describe('Workspace backup export, staging restore & SHA-256 verification', () => {
  it('exports a live workspace, restores into a staging database, and reconciles 100% of records', async () => {
    const prodWs = await createTestWorkspace({ seedPilot: true });
    const stagingDb = new NodeD1Database(':memory:');

    try {
      // Perform a live workflow edit before taking backup so version > 1 & task_events are tested
      const admin = prodWs.createSessionAgent();
      await admin.loginAs('alex@example.test');
      await admin.patch('/api/tasks/tsk_shopify_pdp_layout', {
        version: 1,
        status: 'done',
      });

      const snapshot = await exportWorkspaceSnapshot(prodWs.db);
      expect(snapshot.format).toBe('sldm-kanban-backup-v1');
      expect(snapshot.counts.projects).toBe(4);
      expect(snapshot.counts.tasks).toBe(8);
      expect(snapshot.checksumSha256).toHaveLength(64);

      // Tampering with the snapshot must abort restore before touching staging data
      const tampered = structuredClone(snapshot);
      tampered.tables.tasks[0].title = 'Corrupted title';
      expect(() => restoreWorkspaceSnapshot(stagingDb, tampered)).toThrow(/checksum mismatch/i);

      // Valid snapshot restores atomically into stagingDb (preserving inactive users & archived projects)
      const restoreReport = restoreWorkspaceSnapshot(stagingDb, snapshot);
      expect(restoreReport.counts).toEqual(snapshot.counts);

      // Full verification passes SQLite integrity_check, FK check, trigger check, and SHA-256 match
      const verifyReport = await verifyWorkspaceIntegrity(stagingDb, snapshot);
      expect(verifyReport.ok).toBe(true);
      expect(verifyReport.issues).toEqual([]);
      expect(verifyReport.checksumSha256).toBe(snapshot.checksumSha256);
    } finally {
      prodWs.close();
      stagingDb.close();
    }
  });
});
