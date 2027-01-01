import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, DEFAULT_DB_PATH } from './db.js';
import { appRouter } from './router.js';

const root = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH ?? DEFAULT_DB_PATH;
const { db } = openDb(dbPath);

const app = new Hono();

app.all('/trpc/*', (c) =>
  fetchRequestHandler({
    endpoint: '/trpc',
    req: c.req.raw,
    router: appRouter,
    createContext: () => ({ db }),
  }),
);

app.get('/health', (c) => c.json({ ok: true, db: dbPath }));

const clientDir = join(root, '..', '..', 'dist', 'client');
app.use('/*', serveStatic({ root: clientDir }));
app.notFound((c) => c.text('client not built — run: npm run build', 404));

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`deutsch-B1 study app listening on http://localhost:${info.port} (db: ${dbPath})`);
});