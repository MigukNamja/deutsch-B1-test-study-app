import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import { Rating } from 'ts-fsrs';
import type { Grade } from 'ts-fsrs';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';
import { summary, dueCards, nextDueAt, gradeCard, DAILY_NEW_LIMIT } from './deck.js';
import { getMix, setMix, MIX_PRESETS } from './mix.js';

export type Db = BetterSQLite3Database<typeof schema>;

const t = initTRPC.context<{ db: Db }>().create();

export const appRouter = t.router({
  summary: t.procedure.query(({ ctx }) => summary(ctx.db, new Date())),

  due: t.procedure.query(({ ctx }) => {
    const now = new Date();
    return {
      cards: dueCards(ctx.db, now, DAILY_NEW_LIMIT, getMix(ctx.db)),
      nextDueAt: nextDueAt(ctx.db, now),
    };
  }),

  settings: t.router({
    get: t.procedure.query(({ ctx }) => ({ grammarMix: getMix(ctx.db) })),
    set: t.procedure
      .input(z.object({ grammarMix: z.enum(MIX_PRESETS) }))
      .mutation(({ ctx, input }) => {
        setMix(ctx.db, input.grammarMix);
        return { grammarMix: input.grammarMix };
      }),
  }),

  grade: t.procedure
    .input(z.object({ cardId: z.number(), rating: z.enum(['Again', 'Hard', 'Good', 'Easy']) }))
    .mutation(({ ctx, input }) => {
      const rating = Rating[input.rating] as Grade;
      const now = new Date();
      const result = gradeCard(ctx.db, input.cardId, rating, now);
      return { ...result, summary: summary(ctx.db, now), nextDueAt: nextDueAt(ctx.db, now) };
    }),
});

export type AppRouter = typeof appRouter;