import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractEntry } from '../src/ingest/wiktextract.js';
import { buildDeck } from '../src/ingest/build-deck.js';

const nounEntry = {
  word: 'Haus',
  lang_code: 'de',
  pos: 'noun',
  translations: [{ lang_code: 'en', word: 'house' }],
  forms: [
    { form: 'Haus', tags: ['nominative', 'singular'], article: 'das' },
    { form: 'Häuser', tags: ['nominative', 'plural'], article: 'die' },
  ],
};

interface TestForm {
  form: string;
  tags: string[];
  pronouns?: string[];
  raw_tags?: string[];
}

const verbForms = (past: string[]): TestForm[] => [
  ...['ich', 'du', 'er', 'wir', 'ihr', 'sie'].map((p, i) => ({
    form: `form-${p}`,
    tags: ['present'],
    pronouns: [p],
  })),
  ...['ich', 'du', 'er', 'wir', 'ihr', 'sie'].map((p, i) => ({
    form: past[i],
    tags: ['past'],
    pronouns: [p],
  })),
  { form: 'gearbeitet', tags: ['participle-2', 'perfect'] },
  { form: 'haben', tags: ['auxiliary', 'perfect'] },
];

const verbEntry = {
  word: 'arbeiten',
  lang_code: 'de',
  pos: 'verb',
  translations: [{ lang_code: 'en', word: 'work' }],
  forms: verbForms(['arbeitete', 'arbeitetest', 'arbeitete', 'arbeiteten', 'arbeitetet', 'arbeiteten']),
};

test('noun entry carries article and die-plural', () => {
  const d = extractEntry(nounEntry);
  assert.deepEqual(d, { kind: 'noun', word: 'Haus', translation: 'house', article: 'das', plural: 'die Häuser' });
});

test('verb entry carries six-person paradigms and auxiliary', () => {
  const d = extractEntry(verbEntry);
  assert.equal(d?.kind, 'verb');
  const v = d as Extract<typeof d, { kind: 'verb' }>;
  assert.deepEqual(v.present, ['form-ich', 'form-du', 'form-er', 'form-wir', 'form-ihr', 'form-sie']);
  assert.equal(v.word, 'arbeiten');
  assert.equal(v.participle, 'gearbeitet');
  assert.equal(v.auxiliary, 'haben');
});

test('sein-marked auxiliary wins', () => {
  const forms = verbForms(['lief', 'liefst', 'lief', 'liefen', 'lieft', 'liefen']).map((f) =>
    f.tags?.includes('auxiliary') ? { ...f, raw_tags: ['Hilfsverb sein'] } : f,
  );
  const d = extractEntry({ ...verbEntry, word: 'laufen', forms: [...forms, { form: 'sein', tags: ['auxiliary', 'perfect'] }] });
  assert.equal((d as { auxiliary: string }).auxiliary, 'sein');
});

test('gap-fill recovers wir/ihr/sie from pronoun-less text forms', () => {
  const forms = verbForms(['arbeitete', 'arbeitetest', 'arbeitete', 'x', 'y', 'z']).map((f) =>
    f.pronouns ? f : f,
  );
  // drop the pronoun-keyed wir/ihr/sie present+past, keep text forms
  const pared = forms.filter((f) => !['wir', 'ihr', 'sie'].includes(f.pronouns?.[0] ?? ''));
  const withText = [
    ...pared,
    { form: 'wir arbeiten', tags: ['present'] },
    { form: 'ihr arbeitet', tags: ['present'] },
    { form: 'sie arbeiten', tags: ['present'] },
    { form: 'wir arbeiteten', tags: ['past'] },
    { form: 'ihr arbeitetet', tags: ['past'] },
    { form: 'sie arbeiteten', tags: ['past'] },
  ];
  const d = extractEntry({ ...verbEntry, forms: withText });
  const v = d as Extract<typeof d, { kind: 'verb' }>;
  assert.equal(v.present[3], 'arbeiten');
  assert.equal(v.present[4], 'arbeitet');
  assert.equal(v.present[5], 'arbeiten');
  assert.equal(v.praeteritum[5], 'arbeiteten');
});

test('plain entry for adjectives, null without English gloss', () => {
  const adj = { word: 'schnell', lang_code: 'de', pos: 'adj', translations: [{ lang_code: 'en', word: 'fast' }] };
  assert.deepEqual(extractEntry(adj), { kind: 'plain', word: 'schnell', translation: 'fast' });
  assert.equal(extractEntry({ ...adj, translations: [] }), null);
  assert.equal(extractEntry({ ...nounEntry, lang_code: 'la' }), null);
  assert.equal(extractEntry({ ...verbEntry, forms: verbEntry.forms.slice(0, 7) }), null);
});

test('buildDeck orders A2 before B1 and skips unusable headwords', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
  const list = join(dir, 'list.json');
  const dump = join(dir, 'dump.jsonl.gz');
  writeFileSync(
    list,
    JSON.stringify([
      { word: 'haus', rate: 1, level: 'B1', rank: 9 },
      { word: 'arbeiten', rate: 2, level: 'A2', rank: 1 },
      { word: 'schnell', rate: 3, level: 'A2', rank: 2 },
      { word: 'gibtp nicht', rate: 4, level: 'A2', rank: 3 },
    ]),
  );
  const lines = [
    JSON.stringify({ ...nounEntry, word: 'Haus' }),
    JSON.stringify(verbEntry),
    JSON.stringify({ word: 'schnell', lang_code: 'de', pos: 'adj', translations: [{ lang_code: 'en', word: 'fast' }] }),
    JSON.stringify({ word: 'gibtp nicht', lang_code: 'de', pos: 'verb', translations: [] }),
  ].join('\n');
  writeFileSync(dump, gzipSync(lines + '\n'));
  const { entries, stats } = await buildDeck(dump, list);
  assert.deepEqual(entries.map((e) => e.lemma), ['arbeiten', 'schnell', 'Haus']);
  assert.deepEqual(stats.byKind, { noun: 1, verb: 1, plain: 1 });
  assert.deepEqual(stats.skipped, ['gibtp nicht']);
  rmSync(dir, { recursive: true, force: true });
});