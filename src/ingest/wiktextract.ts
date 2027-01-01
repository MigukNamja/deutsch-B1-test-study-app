// Extraction of deck-ready data from the kaikki.org dewiktionary dump
// (wiktextract JSONL, CC BY-SA). One pass over the dump for a wanted set.
import { createGunzip } from 'node:zlib';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

export type DumpEntry =
  | { kind: 'noun'; word: string; translation: string; article: 'der' | 'die' | 'das'; plural: string }
  | {
      kind: 'verb';
      word: string;
      translation: string;
      present: string[];
      praeteritum: string[];
      participle: string;
      auxiliary: 'haben' | 'sein';
    }
  | { kind: 'plain'; word: string; translation: string };

interface DumpForm {
  form?: string;
  tags?: string[];
  pronouns?: string[];
  article?: string;
  raw_tags?: string[];
}

interface DumpTranslation {
  lang_code?: string;
  word?: string;
}

export interface RawEntry {
  word?: string;
  lang_code?: string;
  pos?: string;
  translations?: DumpTranslation[];
  forms?: DumpForm[];
}

const PERSON_ORDER = ['ich', 'du', 'er', 'wir', 'ihr', 'sie'];

const has = (f: DumpForm, tag: string): boolean => (f.tags || []).includes(tag);

// Pronoun-keyed forms cover ich/du/er; wir/ihr/sie arrive as pronoun-less
// text forms ("wir arbeiten"), so fill gaps from those.
function fillGap(forms: DumpForm[], tag: string, filled: string[]): void {
  for (let i = 0; i < PERSON_ORDER.length; i++) {
    if (filled[i]) continue;
    const W = PERSON_ORDER[i];
    for (const f of forms) {
      if (f.pronouns || !has(f, tag)) continue;
      const form = f.form ?? '';
      let rest = '';
      if (i === 2 && form.startsWith('er/sie/es ')) rest = form.slice('er/sie/es '.length);
      else if (form.startsWith(`${W} `)) rest = form.slice(W.length + 1);
      else continue;
      const trimmed = rest.trim();
      if (trimmed) {
        filled[i] = trimmed;
        break;
      }
    }
  }
}

export function extractEntry(e: RawEntry): DumpEntry | null {
  if (e.lang_code !== 'de') return null;
  const translation = (e.translations || []).find((t) => t.lang_code === 'en')?.word?.trim();
  if (!translation) return null;
  const forms = e.forms || [];

  if (e.pos === 'noun') {
    let article: string | undefined;
    let plural: string | undefined;
    for (const f of forms) {
      if (has(f, 'nominative') && has(f, 'singular') && f.article) article = f.article;
      if (has(f, 'nominative') && has(f, 'plural') && f.form) plural = `die ${f.form}`;
    }
    if (!article || !plural || !['der', 'die', 'das'].includes(article)) return null;
    return { kind: 'noun', word: e.word ?? '', translation, article: article as 'der' | 'die' | 'das', plural };
  }

  if (e.pos === 'verb') {
    const present = Array<string>(6).fill('');
    const past = Array<string>(6).fill('');
    let participle = '';
    for (const f of forms) {
      if (has(f, 'participle-2') && !participle) participle = f.form ?? '';
      const idx = PERSON_ORDER.indexOf(f.pronouns?.[0] ?? '');
      if (idx < 0) continue;
      if (has(f, 'present') && !present[idx]) present[idx] = f.form ?? '';
      if (has(f, 'past') && !past[idx]) past[idx] = f.form ?? '';
    }
    fillGap(forms, 'present', present);
    fillGap(forms, 'past', past);
    const auxForms = forms.filter((f) => has(f, 'auxiliary'));
    const auxiliary: 'haben' | 'sein' = auxForms.some(
      (f) => (f.raw_tags || []).some((r) => r.includes('Hilfsverb sein')) || f.form === 'sein',
    )
      ? 'sein'
      : 'haben';
    if (present.some((x) => !x) || past.some((x) => !x) || !participle || !auxForms.length) return null;
    return { kind: 'verb', word: e.word ?? '', translation, present, praeteritum: past, participle, auxiliary };
  }

  return { kind: 'plain', word: e.word ?? '', translation };
}

// Single streaming pass; first usable entry per wanted word wins.
// ph98 lists lemmas lowercase; German nouns are capitalized in the dump.
// Match case-insensitively and key results by the wanted word.
export async function scanDump(path: string, wanted: Set<string>): Promise<Map<string, DumpEntry>> {
  const byLower = new Map<string, string>();
  for (const w of wanted) byLower.set(w.toLowerCase(), w);
  const out = new Map<string, DumpEntry>();
  const rl = createInterface({
    input: createReadStream(path).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    if (!line.startsWith('{"word"')) continue;
    let e: RawEntry;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!e.word || out.has(e.word.toLowerCase())) continue;
    const key = byLower.get(e.word.toLowerCase());
    if (!key) continue;
    const got = extractEntry(e);
    if (got) out.set(key, got);
  }
  return out;
}