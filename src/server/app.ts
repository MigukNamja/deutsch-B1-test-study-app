import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import assert from 'node:assert/strict';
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
  assert(db !== null && typeof db === 'object', `createApp serves a database handle, got ${String(db)}`);
  const clientDir = opts.clientDir ?? join(root, '..', '..', 'dist', 'client');
  assert(clientDir.length > 0, `createApp serves the client bundle from a non-empty directory, got ${JSON.stringify(clientDir)}`);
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