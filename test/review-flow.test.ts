import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Rating, State } from 'ts-fsrs';
import { openDb } from '../src/server/db.js';
import { seedDeck, summary, dueCards, gradeCard, nextDueAt, DAILY_NEW_LIMIT } from '../src/server/deck.js';
import { words } from '../src/seed/words.js';

const dir = mkdtempSync(join(tmpdir(), 'de-learn-test-'));
const dbPath = join(dir, 'test.sqlite');
const { db, client } = openDb(dbPath);

after(() => {
  try { client.close(); } catch { /* already closed by the restart test */ }
  rmSync(dir, { recursive: true, force: true });
});

const T0 = new Date('2026-01-01T09:00:00Z');

test('seed creates words and fresh cards for the whole deck', () => {
  const result = seedDeck(db, words, T0);
  assert.equal(result.wordsAdded, words.length);
  assert.equal(result.cardsAdded, words.length);

  const s = summary(db, T0);
  assert.equal(s.total, words.length);
  assert.equal(s.fresh, words.length);
  const cap = Math.min(words.length, DAILY_NEW_LIMIT);
  assert.equal(s.due, cap, 'new intake is capped per day');

  const due = dueCards(db, T0);
  assert.equal(due.length, cap);
  assert.equal(dueCards(db, T0, words.length).length, words.length, 'explicit limit exposes the whole deck');
  assert.ok(due.every((d) => d.word.lemma));
});

test('seed is idempotent', () => {
  const result = seedDeck(db, words, T0);
  assert.equal(result.wordsAdded, 0);
  assert.equal(result.cardsAdded, 0);
});

test('Again puts a fresh card into learning ~1 minute out', () => {
  const card = dueCards(db, T0)[0];
  const result = gradeCard(db, card.card.id, Rating.Again, T0);
  assert.equal(result.state, State[State.Learning]);
  const dueMs = result.due.getTime();
  assert.ok(Math.abs(dueMs - (T0.getTime() + 60_000)) < 5_000, `due ${new Date(dueMs).toISOString()}`);
  assert.ok(!dueCards(db, T0).some((d) => d.card.id === card.card.id), 'not due again immediately');
});

test('grading through learning steps reaches review state', () => {
  const card = dueCards(db, T0)[0];
  let now = new Date(T0.getTime() + 90_000);
  let state = '';
  let due = now;
  let gradedAt = now;
  for (let i = 0; i < 12 && state !== State[State.Review]; i++) {
    gradedAt = now;
    const r = gradeCard(db, card.card.id, Rating.Good, now);
    state = r.state;
    due = r.due;
    now = new Date(due.getTime() + 60_000);
  }
  assert.equal(state, State[State.Review], 'card graduates to review');
  assert.ok(due.getTime() > gradedAt.getTime(), `graduated due ${due.toISOString()} must be after grade ${gradedAt.toISOString()}`);
});

test('a card in review is not due before its due date', () => {
  // Drive a card to review through gradeCard itself and keep the due date it
  // hands back — no direct storage reads.
  const card = dueCards(db, T0)[0];
  assert.ok(card, 'a fresh card is due at the start');
  let result = gradeCard(db, card.card.id, Rating.Good, T0);
  let now = new Date(T0.getTime() + 90_000);
  for (let i = 0; i < 12 && result.state !== State[State.Review]; i++) {
    result = gradeCard(db, card.card.id, Rating.Good, now);
    now = new Date(result.due.getTime() + 60_000);
  }
  assert.equal(result.state, State[State.Review], 'card graduates to review');

  const notYet = new Date(result.due.getTime() - 1000);
  assert.ok(!dueCards(db, notYet).some((d) => d.card.id === card.card.id), 'future card not due');
  const next = nextDueAt(db, T0);
  assert.ok(next !== null && next > T0.getTime());
});

test('review log records every grade', () => {
  // The log is checked through what grading hands back and through summary(),
  // the code's own read interface — not by reading the log table directly.
  const before = summary(db, T0).reviewsToday;
  const card = dueCards(db, T0)[0];
  assert.ok(card, 'a card is due to grade');
  const result = gradeCard(db, card.card.id, Rating.Good, T0);
  assert.equal(summary(db, T0).reviewsToday, before + 1, 'every grade lands one row in the review log');
  assert.ok(result.log, 'grading hands back the log entry it recorded');
  assert.ok(result.log.rating >= 1 && result.log.rating <= 4, `the logged rating is a grade, got ${result.log.rating}`);
  assert.ok(result.log.due.getTime() >= result.log.review.getTime(), 'the logged due is at or after the review');
});

test('grading an unknown card throws', () => {
  assert.throws(() => gradeCard(db, 999_999, Rating.Good, new Date()), /not found/);
});

test('data survives a server restart', () => {
  const probe = new Date('2026-06-01T00:00:00Z');
  const before = summary(db, probe);
  client.close();
  const reopened = openDb(dbPath);
  const afterRestart = summary(reopened.db, probe);
  assert.deepEqual(afterRestart, before);
  reopened.client.close();
});