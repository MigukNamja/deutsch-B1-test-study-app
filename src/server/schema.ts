import { sqliteTable, integer, text, real, index } from 'drizzle-orm/sqlite-core';

export const words = sqliteTable('words', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  lemma: text('lemma').notNull().unique(),
  pos: text('pos').notNull(),
  translation: text('translation').notNull(),
  article: text('article'),
  plural: text('plural'),
  forms: text('forms'),
});

export const cards = sqliteTable(
  'cards',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    wordId: integer('word_id').notNull().unique().references(() => words.id),
    state: text('state').notNull(),
    due: integer('due').notNull(),
    stability: real('stability').notNull(),
    difficulty: real('difficulty').notNull(),
    learningSteps: integer('learning_steps').notNull(),
    elapsedDays: integer('elapsed_days').notNull(),
    scheduledDays: integer('scheduled_days').notNull(),
    reps: integer('reps').notNull(),
    lapses: integer('lapses').notNull(),
    lastReview: integer('last_review'),
  },
  (t) => [index('cards_due_idx').on(t.due)],
);

export const reviewLog = sqliteTable(
  'review_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    cardId: integer('card_id').notNull().references(() => cards.id),
    rating: integer('rating').notNull(),
    reviewedAt: integer('reviewed_at').notNull(),
    stateAfter: text('state_after').notNull(),
    dueAfter: integer('due_after').notNull(),
  },
  (t) => [index('review_log_card_idx').on(t.cardId)],
);

// Single-row-per-key store for user preferences (e.g. the grammar mix).
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type Word = typeof words.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type ReviewLogRow = typeof reviewLog.$inferSelect;