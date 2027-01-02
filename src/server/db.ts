import Database from 'better-sqlite3';
import assert from 'node:assert/strict';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';

const root = dirname(fileURLToPath(import.meta.url));

export function openDb(path: string) {
  assert(typeof path === 'string' && path.length > 0, `openDb needs a database file path, got ${String(path)}`);
  mkdirSync(dirname(path), { recursive: true });
  const client = new Database(path);
  client.pragma('journal_mode = WAL');
  client.pragma('foreign_keys = ON');
  const db = drizzle(client, { schema });
  migrate(db, { migrationsFolder: join(root, '..', '..', 'drizzle') });
  assert(client.open, `openDb leaves the database ${path} open and migrated`);
  return { db, client };
}

export const DEFAULT_DB_PATH = join(root, '..', '..', 'data', 'deck.sqlite');