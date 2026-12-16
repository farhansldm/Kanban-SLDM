/**
 * SLDM Kanban — Projects & Platform/Channel Labels Routes (`/api/projects`)
 *
 * - GET   /api/projects      -> List projects, normalized labels, and per-stage counts
 * - GET   /api/projects/:id  -> Single project metadata & read-only archive status
 * - POST  /api/projects      -> (Admin) Create project with work area & labels
 * - PATCH /api/projects/:id  -> (Admin) Edit project, archive, or restore
 */

import { Hono } from 'hono';
import { Errors } from '../../shared/errors.js';
import {
  validateId,
  validateProjectCreate,
  validateProjectUpdate,
} from '../../shared/validators.js';
import {
  createProject,
  getProjectById,
  listProjects,
  updateProject,
} from '../db/repositories/projects.repo.js';
import { requireAdmin, requireMember } from '../middleware/auth.middleware.js';

export const projectsRoutes = new Hono();

projectsRoutes.use('*', requireMember);

projectsRoutes.get('/', async (c) => {
  const db = c.get('db');
  const includeArchived = c.req.query('includeArchived') !== 'false';
  const result = await listProjects(db, { includeArchived });
  return c.json(result);
});

projectsRoutes.get('/:id', async (c) => {
  const db = c.get('db');
  const projectId = validateId(c.req.param('id'), 'id');
  const project = await getProjectById(db, projectId);
  if (!project) {
    throw Errors.notFound('Project');
  }
  return c.json({ project });
});

projectsRoutes.post('/', requireAdmin, async (c) => {
  const db = c.get('db');
  const actor = c.get('person');

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const validated = validateProjectCreate(body);
  const project = await createProject(db, validated, actor.id);

  return c.json({ project }, 201);
});

projectsRoutes.patch('/:id', requireAdmin, async (c) => {
  const db = c.get('db');
  const projectId = validateId(c.req.param('id'), 'id');

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Invalid JSON body.');
  }

  const patch = validateProjectUpdate(body);
  if (typeof body.expectedUpdatedAt === 'string') patch.expectedUpdatedAt = body.expectedUpdatedAt;
  const project = await updateProject(db, projectId, patch, c.get('person').id);

  return c.json({ project });
});
