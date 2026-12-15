/**
 * SLDM Kanban — Tasks & Workflow Routes (`/api/tasks`)
 *
 * - GET   /api/tasks      -> Filtered 3-column board with per-status cursor paging & counts
 * - POST  /api/tasks      -> Idempotent task create (client UUID + payload fingerprint)
 * - GET   /api/tasks/:id  -> Full card details + compact status/assignment audit timeline
 * - PATCH /api/tasks/:id  -> Version-checked update / move / reopen with atomic audit event
 */

import { Hono } from 'hono';
import { Errors } from '../../shared/errors.js';
import {
  validateBoardQuery,
  validateId,
  validateTaskCreate,
  validateTaskUpdate,
} from '../../shared/validators.js';
import {
  createTask,
  getTaskDetail,
  listBoardTasks,
  updateTask,
} from '../db/repositories/tasks.repo.js';
import { requireMember } from '../middleware/auth.middleware.js';

export const tasksRoutes = new Hono();

tasksRoutes.use('*', requireMember);

tasksRoutes.get('/', async (c) => {
  const db = c.get('db');
  const actor = c.get('person');
  const rawQuery = c.req.query();

  const filters = validateBoardQuery(rawQuery);
  const board = await listBoardTasks(db, filters, actor.id);

  return c.json(board);
});

tasksRoutes.post('/', async (c) => {
  const db = c.get('db');
  const actor = c.get('person');

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const validated = validateTaskCreate(body);
  const { task, created } = await createTask(db, validated, actor.id);

  return c.json({ task, created }, created ? 201 : 200);
});

tasksRoutes.get('/:id', async (c) => {
  const db = c.get('db');
  const taskId = validateId(c.req.param('id'), 'id', true);

  const task = await getTaskDetail(db, taskId);
  if (!task) {
    throw Errors.notFound('Task');
  }

  return c.json({ task });
});

tasksRoutes.patch('/:id', async (c) => {
  const db = c.get('db');
  const actor = c.get('person');
  const taskId = validateId(c.req.param('id'), 'id', true);

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const patch = validateTaskUpdate(body);
  const task = await updateTask(db, taskId, patch, actor.id);

  return c.json({ task });
});
