import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words } from '../src/seed/words.js';
import { grammar } from '../src/seed/grammar.js';
import { validateWords, assertDeckValid } from '../src/shared/validate.js';

test('shipped deck passes the QA gate', () => {
  const findings = validateWords(words);
  assert.deepEqual(findings, []);
  assertDeckValid(words);
});

test('deck size is within the agreed 30-5000 range', () => {
  const all = [...words, ...grammar];
  assert.ok(all.length >= 30 && all.length <= 5000, `got ${all.length}`);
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

test('gate rejects a deck outside 30-5000 words', () => {
  assert.throws(() => assertDeckValid(words.slice(0, 10)), /30-5000/);
});

test('grammar cards carry kind-specific content', () => {
  assert.ok(grammar.length > 0);
  for (const g of grammar) {
    if (g.forms.kind === 'formula') {
      assert.ok(g.forms.rule.trim() && g.forms.example.trim(), `${g.lemma} rule+example`);
      assert.ok(g.forms.explanation.trim().length > 40, `${g.lemma} explanation`);
      assert.ok(g.forms.examples.length >= 2, `${g.lemma} examples`);
      for (const ex of g.forms.examples) assert.ok(ex.trim().includes('('), `${g.lemma} example translation`);
    } else {
      assert.ok(g.forms.answer.trim(), `${g.lemma} answer`);
      assert.ok(g.forms.sentence.trim(), `${g.lemma} sentence`);
    }
  }
});

test('gate rejects a practice grammar card without an answer', () => {
  const cloze = grammar.find((g) => g.forms.kind !== 'formula')!;
  const broken = [{ ...cloze, forms: { ...cloze.forms, answer: '' } }];
  assert.ok(validateWords(broken).some((f) => f.problem.includes('answer')));
});