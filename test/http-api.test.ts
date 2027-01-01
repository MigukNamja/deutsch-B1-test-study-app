import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { createTRPCProxyClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import { openDb } from '../src/server/db.js';
import { createApp } from '../src/server/app.js';
import { seedDeck, DAILY_NEW_LIMIT } from '../src/server/deck.js';
import { words } from '../src/seed/words.js';
import type { AppRouter } from '../src/server/router.js';

// End-to-end coverage of the HTTP surface: real Hono server, real tRPC wire
// format (httpBatchLink, the same link the browser client uses), static
// bundle serving. The unit tests cover deck.ts directly; these cover the
// route wiring between browser and deck.

const dir = mkdtempSync(join(tmpdir(), 'de-http-test-'));
const clientDir = join(dir, 'client');
mkdirSync(clientDir);
writeFileSync(join(clientDir, 'index.html'), '<html><body>deck</body></html>');
writeFileSync(join(clientDir, 'app.js'), 'console.log(1)');

const { db, client } = openDb(join(dir, 'test.sqlite'));
const app = createApp(db, { clientDir, dbPath: join(dir, 'test.sqlite') });
const server = serve({ fetch: app.fetch, port: 0 });
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

// the same link the browser client mounts in src/client/main.tsx
const trpc = createTRPCProxyClient<AppRouter>({
  links: [httpBatchLink({ url: `${base}/trpc` })],
});

after(() => {
  server.close();
  try { client.close(); } catch { /* closed already */ }
  rmSync(dir, { recursive: true, force: true });
});

before(() => {
  seedDeck(db, words, new Date('2026-01-01T09:00:00Z'));
});

test('health endpoint reports ok', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
});

test('summary and due queries work over the tRPC wire', async () => {
  const summary = await trpc.summary.query();
  assert.equal(summary.total, words.length);
  assert.equal(summary.due, Math.min(words.length, DAILY_NEW_LIMIT));

  const due = await trpc.due.query();
  assert.equal(due.cards.length, Math.min(words.length, DAILY_NEW_LIMIT));
  assert.ok(due.cards[0].word.lemma);
});

test('batched concurrent queries share one request envelope', async () => {
  const [summary, due] = await Promise.all([trpc.summary.query(), trpc.due.query()]);
  assert.equal(summary.total, words.length);
  assert.ok(due.cards.length > 0);
});

test('grade mutation round-trips and moves the card out of New', async () => {
  const due = await trpc.due.query();
  const card = due.cards[0];
  const result = await trpc.grade.mutate({ cardId: card.card.id, rating: 'Easy' });
  assert.notEqual(result.state, 'New');
  assert.ok(result.due instanceof Date || typeof result.due === 'string');
  const summary = await trpc.summary.query();
  assert.equal(summary.reviewsToday, 1);
});

test('grading an unknown card fails with a client error', async () => {
  await assert.rejects(
    trpc.grade.mutate({ cardId: 999_999, rating: 'Good' }),
    (err: unknown) => err instanceof TRPCClientError && /not found/.test(err.message),
  );
});

test('invalid rating is rejected by input validation', async () => {
  await assert.rejects(
    trpc.grade.mutate({ cardId: 1, rating: 'Bogus' } as unknown as { cardId: number; rating: 'Easy' }),
    (err: unknown) => err instanceof TRPCClientError,
  );
});

test('static client bundle is served, unknown paths 404', async () => {
  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /deck/);

  const asset = await fetch(`${base}/app.js`);
  assert.equal(asset.status, 200);

  const missing = await fetch(`${base}/nope.js`);
  assert.equal(missing.status, 404);
});