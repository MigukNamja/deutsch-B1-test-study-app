import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseWordlist, selectIngestList, loadIngestList } from '../src/ingest/cefr.js';

// The fetched wordlist lives outside version control; a fresh clone has no
// data yet, so the real-data test below skips until scripts/fetch-data.sh
// has run. The read happens once, at module scope, as fixture setup.
const REAL_WORDLIST = 'tmp/data-src/german_cefr_wordlist.json';
const realWordlist = existsSync(REAL_WORDLIST) ? readFileSync(REAL_WORDLIST, 'utf8') : null;

const FIXTURE = JSON.stringify([
  { word: 'haus', rate: 10, level: 'B1', rank: 5 },
  { word: 'ich', rate: 99, level: 'A1', rank: 1 },
  { word: 'wohl', rate: 50, level: 'A2', rank: 9 },
  { word: 'arbeiten', rate: 20, level: 'A2', rank: 3 },
  { word: 'kaputt', rate: 5, level: 'B1', rank: 2 },
  { bad: true },
]);

test('parse drops malformed entries and keeps shape', () => {
  const parsed = parseWordlist(FIXTURE);
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed[0], { word: 'haus', level: 'B1', rate: 10, rank: 5 });
});

test('select orders A2 before B1, rank inside each level', () => {
  const sel = selectIngestList(parseWordlist(FIXTURE));
  assert.deepEqual(sel.map((e) => e.word), ['arbeiten', 'wohl', 'kaputt', 'haus']);
});

test('select honours custom level order', () => {
  const sel = selectIngestList(parseWordlist(FIXTURE), ['B1', 'A2']);
  assert.deepEqual(sel.map((e) => e.word), ['kaputt', 'haus', 'arbeiten', 'wohl']);
});

test('real wordlist loads and orders', (t) => {
  if (realWordlist === null) {
    t.skip('data not fetched yet');
    return;
  }
  const sel = loadIngestList(realWordlist);
  assert.ok(sel.length > 3000, `expected A2+B1 headwords, got ${sel.length}`);
  assert.equal(sel[0].level, 'A2');
  const firstB1 = sel.findIndex((e) => e.level === 'B1');
  assert.ok(firstB1 > 0 && sel[firstB1 - 1].level === 'A2');
  for (let i = 1; i < sel.length; i++) {
    const a = sel[i - 1];
    const b = sel[i];
    const ok = a.level !== b.level ? a.rank <= Number.MAX_SAFE_INTEGER : a.rank <= b.rank;
    assert.ok(ok, `order broke at ${b.word}`);
  }
});