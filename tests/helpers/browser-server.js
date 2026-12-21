import { serve } from '@hono/node-server';
import { seedPilotWorkspace } from './fixtures.js';

process.env.SQLITE_DB_PATH = ':memory:';
process.env.ENVIRONMENT = 'test';
process.env.NODE_ENV = 'test';
process.env.AUTH_MODE = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:18787';
process.env.ENABLE_DEV_AUTH = 'true';
const { app } = await import('../../src/server/node-server.js');
const { getNodeDatabase } = await import('../../src/server/db/node-d1-adapter.js');
await seedPilotWorkspace(getNodeDatabase());
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 18787 });
