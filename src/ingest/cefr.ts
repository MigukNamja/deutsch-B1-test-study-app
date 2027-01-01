// CEFR-ordered headword list for the ingest pipeline.
// Source: ph98/german-cefr-wordlist (MIT), data/german_cefr_wordlist.json —
// one object per headword: { word, rate, level, rank }.
import assert from 'node:assert/strict';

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
  assert(typeof json === 'string' && json.length > 0, `parseWordlist reads the wordlist JSON text, got ${typeof json}`);
  const raw = JSON.parse(json) as RawEntry[];
  assert(Array.isArray(raw), `the wordlist JSON is an array of headwords, got ${JSON.stringify(raw).slice(0, 40)}`);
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
  assert(out.length <= raw.length, `parseWordlist keeps at most one entry per raw headword: ${out.length} of ${raw.length}`);
  return out;
}

// Deck order: requested levels first (A2 then B1), frequency rank inside each.
export function selectIngestList(entries: CefrEntry[], levels: string[] = ['A2', 'B1']): CefrEntry[] {
  assert(Array.isArray(entries), `selectIngestList orders parsed headwords, got ${String(entries)}`);
  assert(levels.length > 0, `selectIngestList keeps at least one level, got ${JSON.stringify(levels)}`);
  const order = new Map(levels.map((l, i) => [l, i]));
  const selected = entries
    .filter((e) => order.has(e.level))
    .sort((a, b) => (order.get(a.level)! - order.get(b.level)!) || a.rank - b.rank);
  assert(
    selected.every((e) => levels.includes(e.level)),
    `every selected headword is in a requested level: ${JSON.stringify(selected.map((e) => e.level))}`,
  );
  return selected;
}

// Takes the wordlist contents, not a path: callers decide where the bytes
// come from, so no untrusted path can reach a file read here.
export function loadIngestList(contents: string, levels?: string[]): CefrEntry[] {
  assert(typeof contents === 'string' && contents.length > 0, `loadIngestList reads wordlist contents, got ${typeof contents}`);
  const parsed = parseWordlist(contents);
  const selected = selectIngestList(parsed, levels);
  assert(selected.length <= parsed.length, `loadIngestList selects a subset of the parsed headwords: ${selected.length} of ${parsed.length}`);
  return selected;
}