// Join the CEFR-ordered headword list with the Wiktionary dump into a
// deck the QA gate accepts, in A2 -> B1 order.
import { loadIngestList } from './cefr.js';
import { scanDump, type DumpEntry } from './wiktextract.js';
import type { WordEntry } from '../seed/words.js';

type F6 = [string, string, string, string, string, string];

export interface IngestStats {
  headwords: number;
  byKind: { noun: number; verb: number; plain: number };
  skipped: string[];
}

export function toWordEntry(word: string, d: DumpEntry): WordEntry {
  if (d.kind === 'noun') {
    return { lemma: d.word, pos: 'noun', translation: d.translation, article: d.article, plural: d.plural };
  }
  if (d.kind === 'verb') {
    return {
      lemma: d.word,
      pos: 'verb',
      translation: d.translation,
      forms: {
        present: d.present as F6,
        praeteritum: d.praeteritum as F6,
        participle: d.participle,
        auxiliary: d.auxiliary,
      },
    };
  }
  return { lemma: d.word, pos: 'plain', translation: d.translation };
}

export async function buildDeck(
  dumpPath: string,
  listPath: string,
  levels: string[] = ['A2', 'B1'],
): Promise<{ entries: WordEntry[]; stats: IngestStats }> {
  const list = loadIngestList(listPath, levels);
  const wanted = new Set(list.map((e) => e.word));
  const found = await scanDump(dumpPath, wanted);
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
    entries.push(toWordEntry(word, d));
    stats.byKind[d.kind]++;
  }
  return { entries, stats };
}