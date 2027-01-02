import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/server/db.js';
import { seedDeck, dueCards, DAILY_NEW_LIMIT } from '../src/server/deck.js';
import { interleave, getMix, setMix, MIX_KEY, DEFAULT_MIX, MAX_GRAMMAR_RUN, MIX_SHARE } from '../src/server/mix.js';
import * as schema from '../src/server/schema.js';
import { words } from '../src/seed/words.js';
import { grammar } from '../src/seed/grammar.js';

// The session-queue mix: grammar:vocabulary presets, the hard run cap and
// the fresh-card intake quota. Unit coverage of interleave() plus
// integration through dueCards() on the real seed deck.

const dir = mkdtempSync(join(tmpdir(), 'de-mix-test-'));
const { db, client } = openDb(join(dir, 'test.sqlite'));

after(() => {
  try { client.close(); } catch { /* already closed */ }
  rmSync(dir, { recursive: true, force: true });
});

const T0 = new Date('2026-01-01T09:00:00Z');
// The production deck: 70 grammar (69 curated + 1 in words.ts) + 49 vocabulary.
seedDeck(db, [...words, ...grammar], T0);

const isGrammar = (row: { word: { pos: string } }) => row.word.pos === 'grammar';

function longestGrammarRun(queue: { word: { pos: string } }[]): number {
  let run = 0;
  let best = 0;
  for (const row of queue) {
    run = isGrammar(row) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

// --- interleave() unit tests ---------------------------------------------

interface MixItem { kind: 'g' | 'v'; id: number }
const gram = (n: number): MixItem[] => Array.from({ length: n }, (_, i) => ({ kind: 'g', id: i }));
const voc = (n: number): MixItem[] => Array.from({ length: n }, (_, i) => ({ kind: 'v', id: i }));

test('interleave never lets grammar run longer than the cap while vocabulary remains', () => {
  const out = interleave(gram(30), voc(70), 2);
  let run = 0;
  for (const item of out) {
    run = item.kind === 'g' ? run + 1 : 0;
    assert.ok(run <= 2, `grammar run of ${run} exceeds the cap while vocabulary remains`);
  }
});

test('interleave spreads grammar evenly instead of flooding the tail', () => {
  const out = interleave(gram(30), voc(70), 2);
  assert.equal(out.filter((x) => x.kind === 'g').length, 30, 'every card is placed');
  // Even spread: grammar every ~100/30 slots, never clustered.
  const grammarPositions = out.flatMap((x, i) => (x.kind === 'g' ? [i] : []));
  let prev = -1;
  for (const pos of grammarPositions) {
    assert.ok(pos - prev <= Math.ceil(100 / 30) + 1, `grammar gap of ${pos - prev} is not evenly spread`);
    prev = pos;
  }
  const tailGrammar = out.slice(-10).filter((x) => x.kind === 'g').length;
  assert.ok(tailGrammar <= 4, `tail flooded with ${tailGrammar} grammar cards`);
});

test('interleave drops nothing and yields the cap when one category runs out', () => {
  const out = interleave(gram(5), voc(1), 2);
  assert.equal(out.length, 6, 'no card is dropped');
  // Vocabulary is exhausted after one card, so grammar fills the rest, past the cap.
  assert.equal(out.filter((x) => x.kind === 'g').length, 5);
});

test('interleave handles empty and one-sided inputs', () => {
  assert.deepEqual(interleave([], [], 2), []);
  assert.equal(interleave(gram(3), [], 2).length, 3);
  assert.equal(interleave([], voc(3), 2).length, 3);
});

test('interleave is deterministic', () => {
  assert.deepEqual(interleave(gram(7), voc(13), 2), interleave(gram(7), voc(13), 2));
});

// --- dueCards() integration on the real seed ------------------------------

test('the default mix (1:10) throttles grammar new cards and caps runs', () => {
  const queue = dueCards(db, T0); // whole deck fresh, daily cap applies
  assert.ok(queue.length > 0 && queue.length <= DAILY_NEW_LIMIT);
  const grammarCount = queue.filter(isGrammar).length;
  assert.ok(
    grammarCount <= Math.ceil(DAILY_NEW_LIMIT * MIX_SHARE.weniger),
    `grammar new cards exceed the 1:10 quota: ${grammarCount}`,
  );
  assert.ok(longestGrammarRun(queue) <= MAX_GRAMMAR_RUN, `grammar run longer than ${MAX_GRAMMAR_RUN}`);
});

test('each preset changes the grammar intake', () => {
  const normal = dueCards(db, T0, DAILY_NEW_LIMIT, 'normal');
  const sehrWenig = dueCards(db, T0, DAILY_NEW_LIMIT, 'sehrWenig');
  assert.ok(
    normal.filter(isGrammar).length <= Math.ceil(DAILY_NEW_LIMIT * MIX_SHARE.normal),
    'normal caps grammar intake at ceil(15/6)=3',
  );
  assert.ok(
    sehrWenig.filter(isGrammar).length <= Math.ceil(DAILY_NEW_LIMIT * MIX_SHARE.sehrWenig),
    'sehrWenig caps grammar intake at ceil(15/21)=1',
  );
});

test('fresh intake tops up grammar when vocabulary new cards run out', () => {
  const dir2 = mkdtempSync(join(tmpdir(), 'de-mix-test-2-'));
  const { db: db2, client: client2 } = openDb(join(dir2, 'test.sqlite'));
  try {
    // 5 vocabulary + 30 grammar fresh; the 1:10 quota (2) yields so the
    // session still fills the 15-card daily cap.
    seedDeck(db2, [...words.slice(0, 5), ...grammar.slice(0, 30)], T0);
    const queue = dueCards(db2, T0, DAILY_NEW_LIMIT, 'weniger');
    assert.equal(queue.length, DAILY_NEW_LIMIT, 'the session is not shorter than the cap allows');
    assert.equal(queue.filter(isGrammar).length, 10, 'grammar tops up after vocabulary runs out');
  } finally {
    try { client2.close(); } catch { /* already closed */ }
    rmSync(dir2, { recursive: true, force: true });
  }
});

test('the mix preference persists and falls back to the default', () => {
  assert.equal(getMix(db), DEFAULT_MIX, 'unset preference falls back to the default');
  setMix(db, 'sehrWenig');
  assert.equal(getMix(db), 'sehrWenig');
  setMix(db, 'normal');
  assert.equal(getMix(db), 'normal', 'setting overwrites');
  db.update(schema.settings).set({ value: 'bogus' }).where(eq(schema.settings.key, MIX_KEY)).run();
  assert.equal(getMix(db), DEFAULT_MIX, 'a corrupt stored value falls back to the default');
});