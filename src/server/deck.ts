import { eq, and, ne, lte, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { FSRS, State, createEmptyCard } from 'ts-fsrs';
import type { CardInput, Grade } from 'ts-fsrs';
import * as schema from './schema.js';
import type { WordEntry } from '../seed/words.js';
import { assertDeckValid } from '../shared/validate.js';

type Db = BetterSQLite3Database<typeof schema>;

// Retention target and daily new-card cap are config, not code: the
// workload simulation (scripts/simulate-load.mjs) showed 0.9 + 12-15/day
// peaks ~124 then decays to ~50; 0.95 holds 100-200/day through month six.
const RETENTION = Number(process.env.FSRS_RETENTION ?? '0.95');
export const fsrs = new FSRS({ enable_fuzz: false, request_retention: RETENTION });
export const DAILY_NEW_LIMIT = Number(process.env.DAILY_NEW_LIMIT ?? '15');

const stateName = (s: State): string => State[s];

export function toCardInput(row: schema.Card): CardInput {
  return {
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
  return {
    total: all.length,
    due,
    fresh: counts.fresh,
    learning: counts.Learning + counts.Relearning,
    review: counts.Review,
    reviewsToday,
  };
}

const dueOrder = sql`case
  when ${schema.cards.state} in ('Learning', 'Relearning') then 0
  when ${schema.cards.state} = 'Review' then 1
  else 2 end`;

// Grammar cards get first claim on the daily new-card cap so the user's
// weakest area is drilled while the deck is still young.
const grammarFirst = sql`case when ${schema.words.pos} = 'grammar' then 0 else 1 end`;

export function dueCards(db: Db, now: Date, newLimit: number = DAILY_NEW_LIMIT) {
  const nowMs = now.getTime();
  const select = db
    .select({ card: schema.cards, word: schema.words })
    .from(schema.cards)
    .innerJoin(schema.words, eq(schema.cards.wordId, schema.words.id));
  const recycled = select
    .where(sql`(${schema.cards.state} <> 'New' AND ${schema.cards.due} <= ${nowMs})`)
    .orderBy(dueOrder, schema.cards.due)
    .all();
  const fresh = select
    .where(sql`${schema.cards.state} = 'New'`)
    .orderBy(grammarFirst, schema.words.id)
    .limit(newLimit)
    .all();
  return [...recycled, ...fresh];
}

export function nextDueAt(db: Db, now: Date): number | null {
  const row = db
    .select({ due: schema.cards.due })
    .from(schema.cards)
    .where(and(ne(schema.cards.state, 'New'), sql`${schema.cards.due} > ${now.getTime()}`))
    .orderBy(schema.cards.due)
    .get();
  return row?.due ?? null;
}

export function gradeCard(db: Db, cardId: number, rating: Grade, now: Date) {
  const row = db
    .select({ card: schema.cards })
    .from(schema.cards)
    .where(eq(schema.cards.id, cardId))
    .get();
  if (!row) throw new Error(`card ${cardId} not found`);

  const { card: updated, log } = fsrs.next(toCardInput(row.card), now, rating);

  db.update(schema.cards)
    .set({
      state: stateName(updated.state),
      due: updated.due instanceof Date ? updated.due.getTime() : Number(updated.due),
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
      stateAfter: stateName(updated.state),
      dueAfter: updated.due instanceof Date ? updated.due.getTime() : Number(updated.due),
    })
    .run();

  return { state: stateName(updated.state), due: updated.due, log };
}

export function seedDeck(db: Db, entries: WordEntry[], now: Date) {
  assertDeckValid(entries);
  let wordsAdded = 0;
  let cardsAdded = 0;
  for (const entry of entries) {
    const existing = db
      .select({ id: schema.words.id })
      .from(schema.words)
      .where(eq(schema.words.lemma, entry.lemma))
      .get();
    let wordId: number;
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
      wordsAdded++;
    }
    const card = db
      .select({ id: schema.cards.id })
      .from(schema.cards)
      .where(eq(schema.cards.wordId, wordId))
      .get();
    if (!card) {
      const empty = createEmptyCard(now);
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
      cardsAdded++;
    }
  }
  return { wordsAdded, cardsAdded };
}