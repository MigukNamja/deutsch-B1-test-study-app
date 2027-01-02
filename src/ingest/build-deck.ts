// Join the CEFR-ordered headword list with the Wiktionary dump into a
// deck the QA gate accepts, in A2 -> B1 order.
import assert from 'node:assert/strict';
import type { Readable } from 'node:stream';
import { loadIngestList } from './cefr.js';
import { scanDump, type DumpEntry } from './wiktextract.js';
import type { WordEntry } from '../seed/words.js';

type F6 = [string, string, string, string, string, string];

export interface IngestStats {
  headwords: number;
  byKind: { noun: number; verb: number; plain: number };
  skipped: string[];
}

export function toWordEntry(d: DumpEntry): WordEntry {
  assert(d !== null && typeof d === 'object', `toWordEntry converts a dump entry, got ${String(d)}`);
  const base = { lemma: d.word, translation: d.translation };
  const entry: WordEntry =
    d.kind === 'noun'
      ? { ...base, pos: 'noun', article: d.article, plural: d.plural }
      : d.kind === 'verb'
        ? {
            ...base,
            pos: 'verb',
            forms: {
              present: d.present as F6,
              praeteritum: d.praeteritum as F6,
              participle: d.participle,
              auxiliary: d.auxiliary,
            },
          }
        : { ...base, pos: 'plain' };
  assert(
    entry.lemma === d.word && entry.translation === d.translation,
    `toWordEntry keeps the headword and gloss of ${JSON.stringify(d.word)}`,
  );
  return entry;
}

// Takes the gzipped dump as a stream and the wordlist as contents, so no
// caller-supplied path can reach a file read here; the CLI opens the files.
export async function buildDeck(
  dump: Readable,
  listContents: string,
  levels: string[] = ['A2', 'B1'],
): Promise<{ entries: WordEntry[]; stats: IngestStats }> {
  assert(typeof listContents === 'string' && listContents.length > 0, `buildDeck reads the wordlist contents, got ${typeof listContents}`);
  const list = loadIngestList(listContents, levels);
  const wanted = new Set(list.map((e) => e.word));
  const found = await scanDump(dump, wanted);
  const entries: WordEntry[] = [];
  const skipped: string[] = [];
  const stats: IngestStats = {
    headwords: list.length,
    byKind: { noun: 0, verb: 0, plain: 0 },
    skipped,
  };
  for (const { word } of list) {
    const d = found.get(word);
    if (!d) {
      skipped.push(word);
      continue;
    }
    entries.push(toWordEntry(d));
    stats.byKind[d.kind]++;
  }
  assert(
    entries.length + skipped.length === list.length,
    `every headword lands in the deck or the skipped list: ${entries.length} + ${skipped.length} of ${list.length}`,
  );
  return { entries, stats };
}