import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words } from '../src/seed/words.js';
import { validateWords, assertDeckValid } from '../src/shared/validate.js';

test('shipped deck passes the QA gate', () => {
  const findings = validateWords(words);
  assert.deepEqual(findings, []);
  assertDeckValid(words);
});

test('deck size is within the agreed 30-50 range', () => {
  assert.ok(words.length >= 30 && words.length <= 50, `got ${words.length}`);
});

test('100% of nouns carry article and plural', () => {
  const nouns = words.filter((w) => w.pos === 'noun');
  assert.ok(nouns.length > 0);
  for (const n of nouns) {
    assert.ok(['der', 'die', 'das'].includes(n.article), `${n.lemma} article`);
    assert.ok(n.plural && n.plural.trim().length > 0, `${n.lemma} plural`);
    assert.ok(n.plural.startsWith('die '), `${n.lemma} plural carries nominative article`);
  }
});

test('100% of verbs carry present, praeteritum, participle, auxiliary', () => {
  const verbs = words.filter((w) => w.pos === 'verb');
  assert.ok(verbs.length > 0);
  for (const v of verbs) {
    assert.equal(v.forms.present.length, 6, `${v.lemma} present`);
    assert.equal(v.forms.praeteritum.length, 6, `${v.lemma} praeteritum`);
    assert.ok(v.forms.participle, `${v.lemma} participle`);
    assert.ok(['haben', 'sein'].includes(v.forms.auxiliary), `${v.lemma} auxiliary`);
  }
});

test('gate rejects a noun without an article', () => {
  const broken = [{ ...words[0], article: undefined as never }];
  const findings = validateWords(broken);
  assert.ok(findings.some((f) => f.problem.includes('article')));
  assert.throws(() => assertDeckValid(broken), /article/);
});

test('gate rejects a verb without forms', () => {
  const verb = words.find((w) => w.pos === 'verb')!;
  const broken = [{ ...verb, forms: undefined as never }];
  const findings = validateWords(broken);
  assert.ok(findings.some((f) => f.problem.includes('forms')));
});

test('gate rejects duplicate lemmas', () => {
  const broken = [words[0], { ...words[0], translation: 'other' }];
  const findings = validateWords(broken);
  assert.ok(findings.some((f) => f.problem.includes('duplicate')));
});

test('gate rejects a deck outside 30-50 words', () => {
  assert.throws(() => assertDeckValid(words.slice(0, 10)), /30-50/);
});