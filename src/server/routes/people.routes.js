/**
 * SLDM Kanban — People & Access Management Routes (`/api/people`)
 *
 * - GET   /api/people                 -> Workspace people & active assignable teammates
 * - GET   /api/people/:id/open-tasks  -> (Admin) Open tasks owned by teammate before offboarding
 * - POST  /api/people                 -> (Admin) Add staff member by work email (pending invitation)
 * - PATCH /api/people/:id             -> (Admin) Update role, name, or active/inactive status
 */

import { Hono } from 'hono';
import { Errors } from '../../shared/errors.js';
import {
  validateId,
  validatePersonInvite,
  validatePersonUpdate,
} from '../../shared/validators.js';
import {
  getPersonById,
  invitePerson,
  listOpenTasksForPerson,
  listPeople,
  updatePerson,
} from '../db/repositories/people.repo.js';
import { requireAdmin, requireMember } from '../middleware/auth.middleware.js';

export const peopleRoutes = new Hono();

peopleRoutes.use('*', requireMember);

peopleRoutes.get('/', async (c) => {
  const db = c.get('db');
  const result = await listPeople(db);
  return c.json(result);
});

peopleRoutes.get('/:id/open-tasks', requireAdmin, async (c) => {
  const db = c.get('db');
  const personId = validateId(c.req.param('id'), 'id');

  const person = await getPersonById(db, personId);
  if (!person) {
    throw Errors.notFound('Team member');
  }

  const openTasks = await listOpenTasksForPerson(db, personId);
  return c.json({
    person,
    openTasks,
    counts: {
      openTotal: openTasks.length,
      inProgress: openTasks.filter((t) => t.status === 'in_progress').length,
      pending: openTasks.filter((t) => t.status === 'pending').length,
    },
  });
});

peopleRoutes.post('/', requireAdmin, async (c) => {
  const db = c.get('db');
  const env = c.get('appEnv');
  const actor = c.get('person');

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const validated = validatePersonInvite(body);
  const person = await invitePerson(db, validated, actor.id);

  return c.json(
    {
      person,
      setupCode: c.get('newCode')?.(db.sqlite, person.id),
      inviteShareUrl: `${env.appOrigin}/login`,
    },
    201
  );
});

peopleRoutes.patch('/:id', requireAdmin, async (c) => {
  const db = c.get('db');
  const actor = c.get('person');
  const personId = validateId(c.req.param('id'), 'id');

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const patch = validatePersonUpdate(body);
  if (typeof body.expectedUpdatedAt === 'string') patch.expectedUpdatedAt = body.expectedUpdatedAt;
  const updated = await updatePerson(db, personId, patch, actor.id);

  return c.json({ person: updated });
});
