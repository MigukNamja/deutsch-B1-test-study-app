import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appRouter } from './router.js';
import type { Db } from './router.js';

const root = dirname(fileURLToPath(import.meta.url));

export interface AppOptions {
  /** where the built client bundle lives; defaults to the repo's dist/client */
  clientDir?: string;
  /** reported by GET /health */
  dbPath?: string;
}

/**
 * The Hono app: tRPC at /trpc/*, health check, static client bundle.
 * Split out of index.ts so tests can boot the real HTTP surface
 * (routes, tRPC wire format, static serving) without listening on a port.
 */
export function createApp(db: Db, opts: AppOptions = {}) {
  const clientDir = opts.clientDir ?? join(root, '..', '..', 'dist', 'client');
  const app = new Hono();

  app.all('/trpc/*', (c) =>
    fetchRequestHandler({
      endpoint: '/trpc',
      req: c.req.raw,
      router: appRouter,
      createContext: () => ({ db }),
    }),
  );

  app.get('/health', (c) => c.json({ ok: true, db: opts.dbPath }));

  app.use('/*', serveStatic({ root: clientDir }));
  app.notFound((c) => c.text('client not built — run: npm run build', 404));

  return app;
}