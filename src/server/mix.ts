import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

type Db = BetterSQLite3Database<typeof schema>;

// How densely grammar cards are mixed into a session. FSRS decides WHEN a
// card is due; the mix decides the ORDER within the due queue. Presets are
// labelled grammar:vocabulary ratios because a bare percentage slider hides
// what 1:10 (~9%) or 1:20 (~5%) actually means.
export const MIX_PRESETS = ['normal', 'weniger', 'sehrWenig'] as const;
export type MixPreset = (typeof MIX_PRESETS)[number];

// The reported pain was sessions opening with a block of dense grammar
// cards, so the default is the 1:10 preset.
export const DEFAULT_MIX: MixPreset = 'weniger';

// Target grammar share of the daily new-card intake: one grammar card per
// five (normal), ten (weniger) or twenty (sehrWenig) vocabulary cards.
// Due-card supply decides the rest of the queue; the ordering in
// interleave() spreads whatever is due as evenly as possible.
export const MIX_SHARE: Record<MixPreset, number> = {
  normal: 1 / 6,
  weniger: 1 / 11,
  sehrWenig: 1 / 21,
};

// Hard cap on consecutive grammar cards. The share is a soft target —
// due-card supply can make it unreachable — while the cap is the hard
// guarantee that dense cards never run long. It yields only when
// vocabulary cards run out: a session never starves to hold the line.
export const MAX_GRAMMAR_RUN = 2;

// The single settings row holding the user's mix preference.
export const MIX_KEY = 'grammar_mix';

export function isMixPreset(value: unknown): value is MixPreset {
  return typeof value === 'string' && (MIX_PRESETS as readonly string[]).includes(value);
}

export function getMix(db: Db): MixPreset {
  assert(db !== null && typeof db === 'object', `getMix reads from a database, got ${String(db)}`);
  const row = db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, MIX_KEY))
    .get();
  // A missing or corrupt stored value falls back to the default rather
  // than breaking every session.
  return row && isMixPreset(row.value) ? row.value : DEFAULT_MIX;
}

export function setMix(db: Db, preset: MixPreset): void {
  assert(isMixPreset(preset), `setMix stores a known preset, got ${String(preset)}`);
  db.insert(schema.settings)
    .values({ key: MIX_KEY, value: preset })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: preset } })
    .run();
}

// Builds the session queue from the two category lists by even spread: a
// card is "owed" in proportion to its supply, and the category further behind
// its even share goes next. A scarce grammar supply therefore sprinkles
// naturally, and an abundant one never floods the tail of the queue (an
// earlier share-target version did exactly that: grammar at the target
// density until vocabulary ran out, then every remaining grammar card in
// a row). Never more than `maxRun` grammar cards in a row while vocabulary
// remains; the cap yields only when vocabulary runs out, so no card is
// ever dropped and a session never starves. Deterministic for a given input.
export function interleave<T>(grammar: T[], vocab: T[], maxRun: number = MAX_GRAMMAR_RUN): T[] {
  assert(
    Array.isArray(grammar) && Array.isArray(vocab),
    `interleave takes two card lists, got ${typeof grammar} and ${typeof vocab}`,
  );
  assert(
    Number.isInteger(maxRun) && maxRun >= 1,
    `interleave caps runs at a positive integer, got ${String(maxRun)}`,
  );
  const total = grammar.length + vocab.length;
  const out: T[] = [];
  let g = 0;
  let v = 0;
  let run = 0;
  while (out.length < total) {
    const placed = out.length;
    // Each category is owed cards in proportion to its supply; the one
    // further behind its even share goes next.
    const grammarLag = ((placed + 1) * grammar.length) / total - g;
    const vocabLag = ((placed + 1) * vocab.length) / total - v;
    let takeGrammar: boolean;
    if (g >= grammar.length) takeGrammar = false;
    else if (v >= vocab.length) takeGrammar = true;
    else if (grammarLag > vocabLag && run < maxRun) takeGrammar = true;
    else takeGrammar = false;
    if (takeGrammar) {
      out.push(grammar[g]);
      g++;
      run++;
    } else {
      out.push(vocab[v]);
      v++;
      run = 0;
    }
  }
  assert(out.length === total, `interleave places every card exactly once: ${out.length} of ${total}`);
  return out;
}