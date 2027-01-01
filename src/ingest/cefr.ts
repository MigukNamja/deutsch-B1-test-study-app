// CEFR-ordered headword list for the ingest pipeline.
// Source: ph98/german-cefr-wordlist (MIT), data/german_cefr_wordlist.json —
// one object per headword: { word, rate, level, rank }.
import { readFileSync } from 'node:fs';

export interface CefrEntry {
  word: string;
  level: string;
  rate: number;
  rank: number;
}

interface RawEntry {
  word?: unknown;
  rate?: unknown;
  level?: unknown;
  rank?: unknown;
}

export function parseWordlist(json: string): CefrEntry[] {
  const raw = JSON.parse(json) as RawEntry[];
  const out: CefrEntry[] = [];
  for (const e of raw) {
    if (typeof e.word !== 'string' || typeof e.level !== 'string') continue;
    out.push({
      word: e.word,
      level: e.level,
      rate: typeof e.rate === 'number' ? e.rate : 0,
      rank: typeof e.rank === 'number' ? e.rank : Number.MAX_SAFE_INTEGER,
    });
  }
  return out;
}

// Deck order: requested levels first (A2 then B1), frequency rank inside each.
export function selectIngestList(entries: CefrEntry[], levels: string[] = ['A2', 'B1']): CefrEntry[] {
  const order = new Map(levels.map((l, i) => [l, i]));
  return entries
    .filter((e) => order.has(e.level))
    .sort((a, b) => (order.get(a.level)! - order.get(b.level)!) || a.rank - b.rank);
}

export function loadIngestList(path: string, levels?: string[]): CefrEntry[] {
  return selectIngestList(parseWordlist(readFileSync(path, 'utf8')), levels);
}