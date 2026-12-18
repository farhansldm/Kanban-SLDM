/**
 * SLDM Kanban — Current Session & Role Endpoint (`GET /api/me`)
 */

import { Hono } from 'hono';
import { requireMember } from '../middleware/auth.middleware.js';

export const meRoutes = new Hono();

meRoutes.get('/', requireMember, async (c) => {
  const person = c.get('person');
  const session = c.get('session');

  return c.json({
    authenticated: true,
    user: { ...person, passwordMode: Boolean(c.get('newCode')) },
    csrfToken: session.csrfToken,
    sessionExpiresAt: session.expiresAt,
  });
});
