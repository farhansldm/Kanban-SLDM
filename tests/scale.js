import assert from 'node:assert/strict';
import { createTestWorkspace } from './helpers/test-harness.js';

for (const [staff, projects, tasks] of [[10, 20, 500], [30, 100, 5000], [100, 500, 25000]]) {
  const ws = await createTestWorkspace({ seedPilot: false });
  try {
    const admin = ws.createSessionAgent();
    assert.equal((await admin.loginAs('alex@example.test')).status, 200);
    const sql = ws.db.sqlite;
    const owner = sql.prepare('SELECT id FROM people').pluck().get();
    const now = new Date().toISOString();
    const person = sql.prepare(`INSERT INTO people(id,email,display_name,role,status,created_at,updated_at)
      VALUES (?,?,?,'member','active',?,?)`);
    const project = sql.prepare(`INSERT INTO projects(id,title,area,created_by,created_at,updated_at)
      VALUES (?,?,'Websites',?,?,?)`);
    const task = sql.prepare(`INSERT INTO tasks(id,project_id,title,assignee_id,status,created_by,
      created_at,updated_at,last_stage_change_at,completed_at,create_fingerprint)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    sql.transaction(() => {
      for (let i = 1; i < staff; i++) person.run('person_' + i, i + '@example.test', 'Person ' + i, now, now);
      for (let i = 0; i < projects; i++) project.run('project_' + i, 'Project ' + i, owner, now, now);
      for (let i = 0; i < tasks; i++) {
        const stage = ['pending', 'in_progress', 'done'][i % 3];
        task.run('scale_task_' + i, 'project_' + (i % projects), 'Deliverable ' + i,
          i % staff ? 'person_' + (i % staff) : owner, stage, owner, now, now, now,
          stage === 'done' ? now : null, 'test-fingerprint-' + i);
      }
    })();
    const metrics = {};
    for (const [key, route] of Object.entries({ board: '/api/tasks', search: '/api/tasks?q=Deliverable%209',
      projects: '/api/projects', people: '/api/people' })) {
      const samples = [];
      for (let i = 0; i <= 20; i++) {
        const start = performance.now();
        const response = await admin.get(route);
        if (i) samples.push(performance.now() - start);
        assert.equal(response.status, 200);
        if (key === 'board') assert.equal(response.body.totalMatchingCards, tasks);
        if (key === 'projects') assert.equal(response.body.projects.length, projects);
        if (key === 'people') assert.equal(response.body.people.length, staff);
        if (key === 'search') assert.ok(response.body.totalMatchingCards > 0 && response.body.totalMatchingCards < tasks);
      }
      samples.sort((a, b) => a - b);
      metrics[key] = { medianMs: +samples[9].toFixed(1), p95Ms: +samples[18].toFixed(1) };
    }
    const writes = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      admin.patch('/api/tasks/scale_task_0', { version: 1, title: 'Edit ' + i })));
    assert.equal(writes.filter(r => r.status === 200).length, 1);
    assert.equal(writes.filter(r => r.status === 409).length, 7);
    console.log(JSON.stringify({ staff, projects, tasks, metrics, processMiB: Math.round(process.memoryUsage().rss / 1048576) }));
  } finally { ws.close(); }
}
