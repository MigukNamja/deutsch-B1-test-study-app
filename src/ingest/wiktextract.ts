// Extraction of deck-ready data from the kaikki.org dewiktionary dump
// (wiktextract JSONL, CC BY-SA). One pass over the dump for a wanted set.
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import type { Readable } from 'node:stream';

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
// Pronoun prefixes of the pronoun-less text forms, computed once: 'er/sie/es'
// covers er, sie and es at once.
const PERSON_PREFIXES = PERSON_ORDER.map((w, i) => (i === 2 ? 'er/sie/es ' : `${w} `));

function has(f: DumpForm, tag: string): boolean {
  assert(typeof tag === 'string' && tag.length > 0, `has() looks for a non-empty tag, got ${JSON.stringify(tag)}`);
  assert(f !== null && typeof f === 'object', `has() inspects a form object, got ${String(f)}`);
  return (f.tags || []).includes(tag);
}

interface VerbParadigm {
  present: string[];
  praeteritum: string[];
  participle: string;
  auxiliary: 'haben' | 'sein';
}

// Pronoun-keyed forms cover ich/du/er; wir/ihr/sie arrive as pronoun-less
// text forms ("wir arbeiten"), so fill gaps from those.
function fillGap(forms: DumpForm[], tag: string, filled: string[]): void {
  assert(Array.isArray(forms) && Array.isArray(filled), `fillGap works on form lists, got forms=${String(forms)} filled=${String(filled)}`);
  // Read the pronoun-less text forms once, each keyed by the person it speaks
  // for, so filling never re-scans or re-slices the whole form list per person.
  const candidates = forms.flatMap((f) => {
    if (f.pronouns || !has(f, tag)) return [];
    const form = f.form ?? '';
    const person = PERSON_PREFIXES.findIndex((prefix) => form.startsWith(prefix));
    if (person < 0) return [];
    return [{ person, text: form.slice(PERSON_PREFIXES[person].length).trim() }];
  });
  for (let i = 0; i < PERSON_ORDER.length; i++) {
    if (filled[i]) continue;
    const candidate = candidates.find((c) => c.person === i && c.text.length > 0);
    if (candidate) filled[i] = candidate.text;
  }
  assert(filled.every((form) => typeof form === 'string'), `fillGap leaves every person slot a string, got ${JSON.stringify(filled)}`);
}

function extractNoun(forms: DumpForm[]): { article: 'der' | 'die' | 'das'; plural: string } | null {
  assert(Array.isArray(forms), `extractNoun reads a form list, got ${String(forms)}`);
  let article: string | undefined;
  let plural: string | undefined;
  for (const f of forms) {
    if (has(f, 'nominative') && has(f, 'singular') && f.article) article = f.article;
    if (has(f, 'nominative') && has(f, 'plural') && f.form) plural = `die ${f.form}`;
  }
  if (!article || !plural || !['der', 'die', 'das'].includes(article)) return null;
  const result = { article: article as 'der' | 'die' | 'das', plural };
  assert(result.plural.length > 'die '.length, `a noun plural carries text beyond its article, got "${result.plural}"`);
  return result;
}

// Pronoun-keyed forms cover ich/du/er/wir/ihr/sie directly; each person keeps
// the first present and past form the dump keyed to it.
function keyedParadigms(forms: DumpForm[]): { present: string[]; past: string[] } {
  assert(Array.isArray(forms), `keyedParadigms reads a form list, got ${String(forms)}`);
  const present = Array<string>(PERSON_ORDER.length).fill('');
  const past = Array<string>(PERSON_ORDER.length).fill('');
  for (const f of forms) {
    const form = f.form ?? '';
    const idx = PERSON_ORDER.indexOf(f.pronouns?.[0] ?? '');
    if (idx < 0) continue;
    if (has(f, 'present') && !present[idx]) present[idx] = form;
    if (has(f, 'past') && !past[idx]) past[idx] = form;
  }
  assert(
    present.every((form) => form.length === 0 || forms.some((f) => f.form === form)) &&
      past.every((form) => form.length === 0 || forms.some((f) => f.form === form)),
    `keyedParadigms only places forms the dump provided`,
  );
  return { present, past };
}

function extractVerb(forms: DumpForm[]): VerbParadigm | null {
  assert(Array.isArray(forms), `extractVerb reads a form list, got ${String(forms)}`);
  const { present, past } = keyedParadigms(forms);
  fillGap(forms, 'present', present);
  fillGap(forms, 'past', past);
  const participle = forms.find((f) => has(f, 'participle-2') && f.form)?.form ?? '';
  const auxForms = forms.filter((f) => has(f, 'auxiliary'));
  const auxiliary: 'haben' | 'sein' = auxForms.some(
    (f) => (f.raw_tags || []).some((r) => r.includes('Hilfsverb sein')) || f.form === 'sein',
  )
    ? 'sein'
    : 'haben';
  if (present.some((x) => !x) || past.some((x) => !x) || !participle || !auxForms.length) return null;
  // Keyed slots hold the raw form; gap-filled slots hold the pronoun-stripped
  // tail of a text form. Either way, no slot may hold text the dump lacks.
  assert(
    present.every((form) => forms.some((f) => f.form?.endsWith(form) === true)) &&
      past.every((form) => forms.some((f) => f.form?.endsWith(form) === true)),
    `extractVerb's paradigm slots only hold text the dump provided for this entry`,
  );
  return { present, praeteritum: past, participle, auxiliary };
}

export function extractEntry(e: RawEntry): DumpEntry | null {
  assert(e !== null && typeof e === 'object', `extractEntry reads a dump entry object, got ${String(e)}`);
  if (e.lang_code !== 'de') return null;
  const translation = (e.translations || []).find((t) => t.lang_code === 'en')?.word?.trim();
  if (!translation) return null;
  const forms = e.forms || [];
  const word = e.word ?? '';

  let entry: DumpEntry;
  if (e.pos === 'noun') {
    const noun = extractNoun(forms);
    if (!noun) return null;
    entry = { kind: 'noun', word, translation, article: noun.article, plural: noun.plural };
  } else if (e.pos === 'verb') {
    const verb = extractVerb(forms);
    if (!verb) return null;
    entry = {
      kind: 'verb',
      word,
      translation,
      present: verb.present,
      praeteritum: verb.praeteritum,
      participle: verb.participle,
      auxiliary: verb.auxiliary,
    };
  } else {
    entry = { kind: 'plain', word, translation };
  }
  assert(
    entry.word === word && entry.translation === translation,
    `extractEntry keeps the headword and gloss it was given: ${JSON.stringify(word)} / ${JSON.stringify(translation)}`,
  );
  return entry;
}

// Single streaming pass; first usable entry per wanted word wins.
// ph98 lists lemmas lowercase; German nouns are capitalized in the dump.
// Match case-insensitively and key results by the wanted word.
export async function scanDump(input: Readable, wanted: Set<string>): Promise<Map<string, DumpEntry>> {
  assert(wanted instanceof Set, `scanDump wants the wanted-word set, got ${String(wanted)}`);
  const byLower = new Map<string, string>();
  for (const w of wanted) byLower.set(w.toLowerCase(), w);
  const out = new Map<string, DumpEntry>();
  const rl = createInterface({
    input: input.pipe(createGunzip()),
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
  assert(out.size <= wanted.size, `scanDump returns at most one entry per wanted word: ${out.size} of ${wanted.size}`);
  return out;
}