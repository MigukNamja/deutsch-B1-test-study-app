import type { WordEntry, NounEntry, VerbEntry, GrammarEntry } from '../seed/words.js';
import assert from 'node:assert/strict';

const ARTICLES = new Set(['der', 'die', 'das']);
const AUXILIARIES = new Set(['haben', 'sein']);
const PARADIGM_PERSONS = 6;
const MIN_FORMULA_EXAMPLES = 2;

export interface GateFinding {
  lemma: string;
  problem: string;
}

// Each part of speech gets its own validator, so the gate's decisions live in
// small functions instead of one branch chain, and every validator states the
// shape of what it returns.

function nounProblems(w: NounEntry, plural: string): string[] {
  assert(w !== null && typeof w === 'object', `nounProblems expects a noun entry, got ${String(w)}`);
  const problems: string[] = [];
  const article = w.article;
  if (!ARTICLES.has(article)) {
    problems.push(`noun missing valid article (got ${JSON.stringify(article)})`);
  }
  if (!plural) {
    problems.push('noun missing plural');
  } else if (!plural.startsWith('die ')) {
    problems.push(`plural "${w.plural}" lacks the nominative plural article "die"`);
  }
  assert(problems.every((problem) => problem.length > 0), `every noun problem is stated in words, got ${JSON.stringify(problems)}`);
  return problems;
}

function verbProblems(w: VerbEntry): string[] {
  assert(w !== null && typeof w === 'object', `verbProblems expects a verb entry, got ${String(w)}`);
  const problems: string[] = [];
  const forms = w.forms;
  if (forms) {
    const present = forms.present;
    const praeteritum = forms.praeteritum;
    const presentOk = Array.isArray(present) && present.length === PARADIGM_PERSONS && present.every((x) => !!x && !!x.trim());
    const praeteritumOk = Array.isArray(praeteritum) && praeteritum.length === PARADIGM_PERSONS && praeteritum.every((x) => !!x && !!x.trim());
    if (!presentOk) problems.push(`verb missing complete present paradigm (need ${PARADIGM_PERSONS} persons)`);
    if (!praeteritumOk) problems.push(`verb missing complete praeteritum paradigm (need ${PARADIGM_PERSONS} persons)`);
    const participle = forms.participle;
    if (!participle || !participle.trim()) problems.push('verb missing participle');
    const auxiliary = forms.auxiliary;
    if (!AUXILIARIES.has(auxiliary)) problems.push(`verb has invalid auxiliary (got ${JSON.stringify(auxiliary)})`);
  } else {
    problems.push('verb missing forms entirely');
  }
  assert(problems.every((problem) => problem.length > 0), `every verb problem is stated in words, got ${JSON.stringify(problems)}`);
  return problems;
}

function grammarProblems(w: GrammarEntry): string[] {
  assert(w !== null && typeof w === 'object', `grammarProblems expects a grammar entry, got ${String(w)}`);
  const problems: string[] = [];
  const forms = w.forms;
  if (!forms) {
    problems.push('grammar card missing forms');
  } else if (forms.kind === 'formula') {
    const rule = forms.rule;
    const example = forms.example;
    const explanation = forms.explanation;
    const examples = forms.examples;
    if (!rule?.trim() || !example?.trim()) problems.push('formula grammar card missing rule or example');
    if (!explanation?.trim()) problems.push('formula grammar card missing explanation');
    const examplesOk = Array.isArray(examples) && examples.length >= MIN_FORMULA_EXAMPLES && examples.every((x) => !!x && !!x.trim());
    if (!examplesOk) problems.push(`formula grammar card needs at least ${MIN_FORMULA_EXAMPLES} non-empty examples`);
  } else {
    const answer = forms.answer;
    const sentence = forms.sentence;
    if (!answer?.trim()) problems.push('grammar card missing answer');
    if (!sentence?.trim()) problems.push('grammar card missing sentence');
  }
  assert(problems.every((problem) => problem.length > 0), `every grammar problem is stated in words, got ${JSON.stringify(problems)}`);
  return problems;
}

// Routes one entry to the validator for its part of speech; unknown shapes
// are reported rather than skipped, so the gate never passes a card it
// cannot judge.
function posProblems(w: WordEntry): string[] {
  assert(w !== null && typeof w === 'object', `posProblems expects a deck entry, got ${String(w)}`);
  let problems: string[];
  if (w.pos === 'noun') {
    const plural = w.plural;
    const pluralText = typeof plural === 'string' ? plural.trim() : '';
    problems = nounProblems(w, pluralText);
  } else if (w.pos === 'verb') {
    problems = verbProblems(w);
  } else if (w.pos === 'grammar') {
    problems = grammarProblems(w);
  } else if (w.pos === 'plain') {
    // translation already required by the caller; morphology not applicable
    problems = [];
  } else {
    const unknown = w as { lemma?: string; pos?: string };
    problems = [`unknown part of speech ${JSON.stringify(unknown.pos)}`];
  }
  assert(problems instanceof Array, `the part-of-speech check returns a list of problems, got ${String(problems)}`);
  return problems;
}

export function validateWords(entries: WordEntry[]): GateFinding[] {
  assert(Array.isArray(entries), `validateWords expects a list of deck entries, got ${String(entries)}`);
  const findings: GateFinding[] = [];
  const seen = new Set<string>();

  for (const w of entries) {
    // Bind what the checks read once per entry, so each pass works on values
    // of its own instead of chaining into the entry.
    const lemma = w.lemma;
    const translation = w.translation;
    const lemmaText = typeof lemma === 'string' ? lemma.trim() : '';
    const translationText = typeof translation === 'string' ? translation.trim() : '';

    if (!lemmaText) {
      findings.push({ lemma: '(empty)', problem: 'lemma is empty' });
      continue;
    }
    if (seen.has(lemma)) {
      findings.push({ lemma, problem: 'duplicate lemma' });
    }
    seen.add(lemma);

    if (!translationText) {
      findings.push({ lemma, problem: 'missing translation' });
    }

    for (const problem of posProblems(w)) {
      findings.push({ lemma, problem });
    }
  }

  assert(
    findings.every((f) => f.lemma.length > 0 && f.problem.length > 0),
    `every finding names its lemma and problem, got ${JSON.stringify(findings)}`,
  );
  return findings;
}

export function assertDeckValid(entries: WordEntry[]): void {
  assert(Array.isArray(entries) && entries.length > 0, `assertDeckValid validates a non-empty deck, got ${String(entries)}`);
  const findings = validateWords(entries);
  assert(findings instanceof Array, `the gate returns findings as a list, got ${String(findings)}`);
  if (findings.length > 0) {
    const lines = findings.map((f) => `  - ${f.lemma}: ${f.problem}`);
    throw new Error(`Seed QA gate rejected the deck:\n${lines.join('\n')}`);
  }
  if (entries.length < 30 || entries.length > 5000) {
    throw new Error(`Seed QA gate: deck size ${entries.length} outside agreed 30-5000 range`);
  }
}