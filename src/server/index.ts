import { serve } from '@hono/node-server';
import { openDb, DEFAULT_DB_PATH } from './db.js';
import { createApp } from './app.js';

const dbPath = process.env.DB_PATH ?? DEFAULT_DB_PATH;
const { db } = openDb(dbPath);

const app = createApp(db, { dbPath });

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`deutsch-B1 study app listening on http://localhost:${info.port} (db: ${dbPath})`);
});