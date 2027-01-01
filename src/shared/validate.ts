import type { WordEntry } from '../seed/words.js';

const ARTICLES = new Set(['der', 'die', 'das']);
const AUXILIARIES = new Set(['haben', 'sein']);

export interface GateFinding {
  lemma: string;
  problem: string;
}

export function validateWords(entries: WordEntry[]): GateFinding[] {
  const findings: GateFinding[] = [];
  const seen = new Set<string>();

  for (const w of entries) {
    if (!w.lemma || !w.lemma.trim()) {
      findings.push({ lemma: '(empty)', problem: 'lemma is empty' });
      continue;
    }
    if (seen.has(w.lemma)) {
      findings.push({ lemma: w.lemma, problem: 'duplicate lemma' });
    }
    seen.add(w.lemma);

    if (!w.translation || !w.translation.trim()) {
      findings.push({ lemma: w.lemma, problem: 'missing translation' });
    }

    if (w.pos === 'noun') {
      if (!ARTICLES.has(w.article)) {
        findings.push({ lemma: w.lemma, problem: `noun missing valid article (got ${JSON.stringify(w.article)})` });
      }
      if (!w.plural || !w.plural.trim()) {
        findings.push({ lemma: w.lemma, problem: 'noun missing plural' });
      }
      if (w.plural && !w.plural.trim().startsWith('die ')) {
        findings.push({ lemma: w.lemma, problem: `plural "${w.plural}" lacks the nominative plural article "die"` });
      }
    } else if (w.pos === 'verb') {
      const f = w.forms;
      if (!f) {
        findings.push({ lemma: w.lemma, problem: 'verb missing forms entirely' });
        continue;
      }
      for (const tense of ['present', 'praeteritum'] as const) {
        const forms = f[tense];
        if (!Array.isArray(forms) || forms.length !== 6 || forms.some((x) => !x || !x.trim())) {
          findings.push({ lemma: w.lemma, problem: `verb missing complete ${tense} paradigm (need 6 persons)` });
        }
      }
      if (!f.participle || !f.participle.trim()) {
        findings.push({ lemma: w.lemma, problem: 'verb missing participle' });
      }
      if (!AUXILIARIES.has(f.auxiliary)) {
        findings.push({ lemma: w.lemma, problem: `verb has invalid auxiliary (got ${JSON.stringify(f.auxiliary)})` });
      }
    } else if (w.pos === 'plain') {
      // translation already required above; morphology not applicable
    } else if (w.pos === 'grammar') {
      const f = w.forms;
      if (!f) {
        findings.push({ lemma: w.lemma, problem: 'grammar card missing forms' });
      } else if (f.kind === 'formula') {
        if (!f.rule?.trim() || !f.example?.trim()) {
          findings.push({ lemma: w.lemma, problem: 'formula grammar card missing rule or example' });
        }
        if (!f.explanation?.trim()) {
          findings.push({ lemma: w.lemma, problem: 'formula grammar card missing explanation' });
        }
        if (!Array.isArray(f.examples) || f.examples.length < 2 || f.examples.some((x) => !x?.trim())) {
          findings.push({ lemma: w.lemma, problem: 'formula grammar card needs at least 2 non-empty examples' });
        }
      } else {
        if (!f.answer?.trim()) {
          findings.push({ lemma: w.lemma, problem: 'grammar card missing answer' });
        }
        if (!f.sentence?.trim()) {
          findings.push({ lemma: w.lemma, problem: 'grammar card missing sentence' });
        }
      }
    } else {
      const unknown = w as { lemma?: string; pos?: string };
      findings.push({ lemma: unknown.lemma ?? '(unknown)', problem: `unknown part of speech ${JSON.stringify(unknown.pos)}` });
    }
  }

  return findings;
}

export function assertDeckValid(entries: WordEntry[]): void {
  const findings = validateWords(entries);
  if (findings.length > 0) {
    const lines = findings.map((f) => `  - ${f.lemma}: ${f.problem}`);
    throw new Error(`Seed QA gate rejected the deck:\n${lines.join('\n')}`);
  }
  if (entries.length < 30 || entries.length > 5000) {
    throw new Error(`Seed QA gate: deck size ${entries.length} outside agreed 30-5000 range`);
  }
}