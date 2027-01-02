import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTRPCProxyClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import { openDb } from '../src/server/db.js';
import { createApp } from '../src/server/app.js';
import { seedDeck, DAILY_NEW_LIMIT } from '../src/server/deck.js';
import { words } from '../src/seed/words.js';
import type { AppRouter } from '../src/server/router.js';

// End-to-end coverage of the HTTP surface: real Hono dispatch, real tRPC wire
// format (httpBatchLink, the same link the browser client uses), static
// bundle serving. Requests go through app.fetch in-process — createApp exists
// for exactly this (see its docstring), so no TCP listener is needed. The
// unit tests cover deck.ts directly; these cover the route wiring between
// browser and deck.

const dir = mkdtempSync(join(tmpdir(), 'de-http-test-'));
const clientDir = join(dir, 'client');
mkdirSync(clientDir);
writeFileSync(join(clientDir, 'index.html'), '<html><body>deck</body></html>');
writeFileSync(join(clientDir, 'app.js'), 'console.log(1)');

const { db, client } = openDb(join(dir, 'test.sqlite'));
const app = createApp(db, { clientDir, dbPath: join(dir, 'test.sqlite') });

// The same link the browser client mounts in src/client/main.tsx; its fetch
// is answered by the app itself instead of the network.
const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: 'http://localhost/trpc',
      fetch: async (url, init) => app.fetch(new Request(url, init)),
    }),
  ],
});

after(() => {
  try { client.close(); } catch { /* closed already */ }
  rmSync(dir, { recursive: true, force: true });
});

before(() => {
  seedDeck(db, words, new Date('2026-01-01T09:00:00Z'));
});

test('health endpoint reports ok', async () => {
  const res = await app.request('/health');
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
  // tRPC serialises outputs as JSON, so Date fields arrive as ISO strings.
  assert(typeof result.due === 'string', `due over the wire is an ISO string, got ${typeof result.due}`);
  assert(!Number.isNaN(Date.parse(result.due)), `due "${result.due}" is not a parseable date`);
  const summary = await trpc.summary.query();
  assert.equal(summary.reviewsToday, 1);
});

test('grading an unknown card fails with a client error', async () => {
  await assert.rejects(
    trpc.grade.mutate({ cardId: 999_999, rating: 'Good' }),
    (err: unknown) => {
      assert(err instanceof TRPCClientError, `expected a tRPC client error, got ${String(err)}`);
      return /not found/.test(err.message);
    },
  );
});

test('invalid rating is rejected by input validation', async () => {
  await assert.rejects(
    trpc.grade.mutate({ cardId: 1, rating: 'Bogus' } as unknown as { cardId: number; rating: 'Easy' }),
    (err: unknown) => err instanceof TRPCClientError,
  );
});

test('static client bundle is served, unknown paths 404', async () => {
  const index = await app.request('/');
  assert.equal(index.status, 200);
  assert.match(await index.text(), /deck/);

  const asset = await app.request('/app.js');
  assert.equal(asset.status, 200);

  const missing = await app.request('/nope.js');
  assert.equal(missing.status, 404);
});

test('settings.get/set control the grammar mix over the wire', async () => {
  const initial = await trpc.settings.get.query();
  assert.equal(initial.grammarMix, 'weniger', 'the default mix is the 1:10 preset');

  const updated = await trpc.settings.set.mutate({ grammarMix: 'sehrWenig' });
  assert.equal(updated.grammarMix, 'sehrWenig');
  const again = await trpc.settings.get.query();
  assert.equal(again.grammarMix, 'sehrWenig', 'the choice persists');

  // The due queue respects the stored mix: at 1:20 a 15-card fresh queue
  // carries at most one grammar card.
  const due = await trpc.due.query();
  const grammarCount = due.cards.filter((c) => c.word.pos === 'grammar').length;
  assert.ok(grammarCount <= 1, `grammar cards in the queue: ${grammarCount}`);

  await assert.rejects(
    trpc.settings.set.mutate({ grammarMix: 'Bogus' } as unknown as { grammarMix: 'normal' }),
    (err: unknown) => err instanceof TRPCClientError,
  );
});