import { eq, and, ne, lte, sql } from 'drizzle-orm';
import assert from 'node:assert/strict';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { FSRS, State, createEmptyCard } from 'ts-fsrs';
import type { CardInput, Grade } from 'ts-fsrs';
import * as schema from './schema.js';
import type { WordEntry } from '../seed/words.js';
import { assertDeckValid } from '../shared/validate.js';
import { interleave, DEFAULT_MIX, MIX_SHARE, type MixPreset } from './mix.js';

type Db = BetterSQLite3Database<typeof schema>;

// Retention target and daily new-card cap are config, not code: the
// workload simulation (scripts/simulate-load.mjs) showed 0.9 + 12-15/day
// peaks ~124 then decays to ~50; 0.95 holds 100-200/day through month six.
const RETENTION = Number(process.env.FSRS_RETENTION ?? '0.95');
export const fsrs = new FSRS({ enable_fuzz: false, request_retention: RETENTION });
export const DAILY_NEW_LIMIT = Number(process.env.DAILY_NEW_LIMIT ?? '15');

function stateName(s: State): string {
  assert(Number.isInteger(s), `stateName maps a state number, got ${String(s)}`);
  const name = State[s];
  assert(name !== undefined && name.length > 0, `state ${String(s)} names a known FSRS state`);
  return name;
}

export function toCardInput(row: schema.Card): CardInput {
  assert(row !== null && typeof row === 'object', `toCardInput needs a card row, got ${String(row)}`);
  const input: CardInput = {
    state: row.state as CardInput['state'],
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsedDays,
    scheduled_days: row.scheduledDays,
    learning_steps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    last_review: row.lastReview ? new Date(row.lastReview) : undefined,
  };
  const carriedDue = new Date(input.due).getTime();
  assert(carriedDue === row.due, `toCardInput carries the row's due instant ${row.due} into FSRS, got ${carriedDue}`);
  return input;
}

export interface DeckSummary {
  total: number;
  due: number;
  fresh: number;
  learning: number;
  review: number;
  reviewsToday: number;
}

export function summary(db: Db, now: Date): DeckSummary {
  assert(now instanceof Date && !Number.isNaN(now.getTime()), `summary counts the deck at a real moment, got ${String(now)}`);
  const nowMs = now.getTime();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const all = db.select({ state: schema.cards.state, due: schema.cards.due }).from(schema.cards).all();
  const counts = { fresh: 0, Learning: 0, Relearning: 0, Review: 0 };
  let dueRecycled = 0;
  for (const c of all) {
    if (c.state === 'New') counts.fresh++;
    else if (c.state === 'Learning') counts.Learning++;
    else if (c.state === 'Relearning') counts.Relearning++;
    else counts.Review++;
    if (c.state !== 'New' && c.due <= nowMs) dueRecycled++;
  }
  const due = dueRecycled + Math.min(counts.fresh, DAILY_NEW_LIMIT);
  const reviewsToday = db
    .select({ id: schema.reviewLog.id })
    .from(schema.reviewLog)
    .where(sql`${schema.reviewLog.reviewedAt} >= ${dayStart}`)
    .all().length;
  const result: DeckSummary = {
    total: all.length,
    due,
    fresh: counts.fresh,
    learning: counts.Learning + counts.Relearning,
    review: counts.Review,
    reviewsToday,
  };
  assert(
    result.fresh + result.learning + result.review === result.total && result.due >= 0,
    `every card is counted exactly once and nothing is due negative: ${JSON.stringify(result)}`,
  );
  return result;
}

const dueOrder = sql`case
  when ${schema.cards.state} in ('Learning', 'Relearning') then 0
  when ${schema.cards.state} = 'Review' then 1
  else 2 end`;

// The session queue is the due cards in mix order. The grammar:vocabulary
// preset throttles fresh-card intake (grammar new cards never exceed
// ceil(newLimit * share) of the daily cap, topping up only when vocabulary
// new cards run out), and the queue is then ordered by even spread with a
// hard run cap so dense cards are sprinkled, never stacked (see mix.ts).
// (This replaces the old grammar-first ordering, which opened every
// session with a block of dense grammar cards.)
export function dueCards(db: Db, now: Date, newLimit: number = DAILY_NEW_LIMIT, mix: MixPreset = DEFAULT_MIX) {
  assert(now instanceof Date && !Number.isNaN(now.getTime()), `dueCards asks at a real moment, got ${String(now)}`);
  assert(
    Number.isInteger(newLimit) && newLimit >= 0,
    `dueCards caps new cards at a non-negative integer, got ${String(newLimit)}`,
  );
  const nowMs = now.getTime();
  const share = MIX_SHARE[mix];
  assert(share !== undefined && share > 0 && share < 1, `dueCards mixes at a known preset's share, got ${String(mix)}`);
  const select = db
    .select({ card: schema.cards, word: schema.words })
    .from(schema.cards)
    .innerJoin(schema.words, eq(schema.cards.wordId, schema.words.id));
  const recycled = select
    .where(sql`(${schema.cards.state} <> 'New' AND ${schema.cards.due} <= ${nowMs})`)
    .orderBy(dueOrder, schema.cards.due)
    .all();
  const freshAll = select
    .where(sql`${schema.cards.state} = 'New'`)
    .orderBy(schema.words.id)
    .all();
  const isGrammar = (row: { word: { pos: string } }) => row.word.pos === 'grammar';
  const grammarFresh = freshAll.filter(isGrammar);
  const vocabFresh = freshAll.filter((row) => !isGrammar(row));
  const grammarQuota = Math.min(grammarFresh.length, Math.ceil(newLimit * share));
  let grammarPicked = grammarFresh.slice(0, grammarQuota);
  const vocabPicked = vocabFresh.slice(0, newLimit - grammarPicked.length);
  const topUp = newLimit - grammarPicked.length - vocabPicked.length;
  if (topUp > 0) {
    grammarPicked = [...grammarPicked, ...grammarFresh.slice(grammarQuota, grammarQuota + topUp)];
  }
  assert(
    grammarPicked.length + vocabPicked.length <= newLimit,
    `the fresh pick respects the daily new-card cap: ${grammarPicked.length + vocabPicked.length} of ${newLimit}`,
  );
  const queue = [...recycled, ...grammarPicked, ...vocabPicked];
  return interleave(
    queue.filter(isGrammar),
    queue.filter((row) => !isGrammar(row)),
  );
}

export function nextDueAt(db: Db, now: Date): number | null {
  assert(now instanceof Date && !Number.isNaN(now.getTime()), `nextDueAt looks forward from a real moment, got ${String(now)}`);
  const row = db
    .select({ due: schema.cards.due })
    .from(schema.cards)
    .where(and(ne(schema.cards.state, 'New'), sql`${schema.cards.due} > ${now.getTime()}`))
    .orderBy(schema.cards.due)
    .get();
  if (!row) return null;
  assert(row.due > now.getTime(), `the next due ${row.due} lies after now ${now.getTime()}`);
  return row.due;
}

export function gradeCard(db: Db, cardId: number, rating: Grade, now: Date) {
  assert(Number.isInteger(cardId) && cardId > 0, `gradeCard grades a stored card, got id ${String(cardId)}`);
  assert(now instanceof Date && !Number.isNaN(now.getTime()), `gradeCard grades at a real moment, got ${String(now)}`);
  const row = db
    .select({ card: schema.cards })
    .from(schema.cards)
    .where(eq(schema.cards.id, cardId))
    .get();
  if (!row) throw new Error(`card ${cardId} not found`);

  const { card: updated, log } = fsrs.next(toCardInput(row.card), now, rating);
  const stateAfter = stateName(updated.state);
  const dueMs = updated.due instanceof Date ? updated.due.getTime() : Number(updated.due);

  db.update(schema.cards)
    .set({
      state: stateAfter,
      due: dueMs,
      stability: updated.stability,
      difficulty: updated.difficulty,
      learningSteps: updated.learning_steps,
      elapsedDays: updated.elapsed_days,
      scheduledDays: updated.scheduled_days,
      reps: updated.reps,
      lapses: updated.lapses,
      lastReview: updated.last_review ? new Date(updated.last_review).getTime() : null,
    })
    .where(eq(schema.cards.id, cardId))
    .run();

  db.insert(schema.reviewLog)
    .values({
      cardId,
      rating,
      reviewedAt: now.getTime(),
      stateAfter,
      dueAfter: dueMs,
    })
    .run();

  assert(dueMs >= now.getTime(), `grading card ${cardId} moves the due ${dueMs} to the review moment ${now.getTime()} or later`);
  return { state: stateAfter, due: updated.due, log };
}

// Seeds one deck entry: reuses the stored word when it exists (re-syncing
// curated grammar content so deck improvements land in old databases) and
// inserts it otherwise. Returns the word id and whether it was new.
function upsertWord(db: Db, entry: WordEntry): { wordId: number; added: boolean } {
  assert(entry !== null && typeof entry === 'object' && !!entry.lemma, `upsertWord seeds a deck entry carrying a lemma, got ${JSON.stringify(entry)}`);
  const existing = db
    .select({ id: schema.words.id })
    .from(schema.words)
    .where(eq(schema.words.lemma, entry.lemma))
    .get();
  let wordId: number;
  let added = false;
  if (existing) {
    wordId = existing.id;
    // Grammar cards are curated seed content: re-sync translation/forms so
    // deck improvements land in existing databases (FSRS progress untouched).
    if (entry.pos === 'grammar') {
      const forms = JSON.stringify(entry.forms);
      const current = db
        .select({ translation: schema.words.translation, forms: schema.words.forms })
        .from(schema.words)
        .where(eq(schema.words.id, existing.id))
        .get();
      if (current && (current.translation !== entry.translation || current.forms !== forms)) {
        db.update(schema.words)
          .set({ translation: entry.translation, forms })
          .where(eq(schema.words.id, existing.id))
          .run();
      }
    }
  } else {
    const inserted = db
      .insert(schema.words)
      .values({
        lemma: entry.lemma,
        pos: entry.pos,
        translation: entry.translation,
        article: entry.pos === 'noun' ? entry.article : null,
        plural: entry.pos === 'noun' ? entry.plural : null,
        forms: entry.pos === 'verb' || entry.pos === 'grammar' ? JSON.stringify(entry.forms) : null,
      })
      .returning({ id: schema.words.id })
      .get();
    wordId = inserted.id;
    added = true;
  }
  assert(Number.isInteger(wordId) && wordId > 0, `upsertWord lands a stored word id for ${entry.lemma}, got ${String(wordId)}`);
  return { wordId, added };
}

// Opens a fresh card for a word when none exists yet; returns whether it added one.
function ensureCard(db: Db, wordId: number, now: Date): boolean {
  assert(Number.isInteger(wordId) && wordId > 0, `ensureCard opens a card for stored word ${String(wordId)}, got ${String(wordId)}`);
  const card = db
    .select({ id: schema.cards.id })
    .from(schema.cards)
    .where(eq(schema.cards.wordId, wordId))
    .get();
  if (card) return false;
  const empty = createEmptyCard(now);
  assert(empty.due.getTime() >= now.getTime(), `a fresh card is due at or after its seeding moment ${now.getTime()}, got ${empty.due.getTime()}`);
  db.insert(schema.cards)
    .values({
      wordId,
      state: stateName(empty.state),
      due: empty.due.getTime(),
      stability: empty.stability,
      difficulty: empty.difficulty,
      learningSteps: empty.learning_steps,
      elapsedDays: empty.elapsed_days,
      scheduledDays: empty.scheduled_days,
      reps: empty.reps,
      lapses: empty.lapses,
      lastReview: null,
    })
    .run();
  return true;
}

export function seedDeck(db: Db, entries: WordEntry[], now: Date) {
  assert(now instanceof Date && !Number.isNaN(now.getTime()), `seedDeck seeds at a real moment, got ${String(now)}`);
  assertDeckValid(entries);
  let wordsAdded = 0;
  let cardsAdded = 0;
  for (const entry of entries) {
    const { wordId, added } = upsertWord(db, entry);
    if (added) wordsAdded++;
    if (ensureCard(db, wordId, now)) cardsAdded++;
  }
  assert(
    wordsAdded <= entries.length && cardsAdded <= entries.length,
    `seeding adds at most one word and one card per entry: ${wordsAdded} words + ${cardsAdded} cards of ${entries.length} entries`,
  );
  return { wordsAdded, cardsAdded };
}