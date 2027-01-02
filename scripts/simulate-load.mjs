// simulate-load.mjs — how many reviews/day a given daily new-intake rate
// produces under the app's real FSRS settings and the day-1 grade mix.
// Usage: node scripts/simulate-load.mjs
import { FSRS, State } from 'ts-fsrs';
import assert from 'node:assert/strict';

const DAY = 86_400_000;
const DECK_TARGET = 2000;
// day-1 session: 9 Again / 7 Hard / 14 Good / 24 Easy
const GRADES = [1, 2, 3, 4]; // Again / Hard / Good / Easy (ts-fsrs grade numbers)
const WEIGHTS = [9 / 54, 7 / 54, 14 / 54, 24 / 54];

function mulberry32(a) {
  assert(typeof a === 'number', `mulberry32 seeds from a number, got ${typeof a}`);
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    assert(Number.isInteger(a), `the generator state stays a 32-bit integer, got ${String(a)}`);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    assert(value >= 0 && value < 1, `the generator step yields a probability in [0, 1), got ${value}`);
    return value;
  };
  assert(typeof next === 'function', `mulberry32 hands back a generator function, got ${typeof next}`);
  return next;
}
function pickGrade(rng) {
  assert(typeof rng === 'function', `pickGrade draws from a generator function, got ${typeof rng}`);
  let r = rng(), acc = 0;
  let grade = GRADES[GRADES.length - 1];
  for (let i = 0; i < GRADES.length; i++) { acc += WEIGHTS[i]; if (r <= acc) { grade = GRADES[i]; break; } }
  assert(GRADES.includes(grade), `pickGrade returns one of the day-1 grades, got ${grade}`);
  return grade;
}

const toInput = (c) => {
  assert(c !== null && typeof c === 'object', `toInput reads a stored card, got ${String(c)}`);
  const input = {
    state: c.state, due: new Date(c.due), stability: c.stability, difficulty: c.difficulty,
    elapsed_days: c.elapsed_days, scheduled_days: c.scheduled_days, learning_steps: c.learning_steps,
    reps: c.reps, lapses: c.lapses, last_review: c.last_review ? new Date(c.last_review) : undefined,
  };
  assert(input.due instanceof Date, `toInput carries the due instant as a Date, got ${String(input.due)}`);
  return input;
};
const fromResult = (c, res) => {
  assert(c !== null && typeof c === 'object' && res !== null && typeof res === 'object', `fromResult needs a stored card and an FSRS result, got card=${String(c)} result=${String(res)}`);
  const u = res.card;
  Object.assign(c, {
    state: u.state, due: u.due.getTime(), stability: u.stability, difficulty: u.difficulty,
    elapsed_days: u.elapsed_days, scheduled_days: u.scheduled_days, learning_steps: u.learning_steps,
    reps: u.reps, lapses: u.lapses, last_review: u.last_review ? u.last_review.getTime() : null,
  });
  assert(typeof c.due === 'number', `fromResult leaves the card's due as stored milliseconds, got ${String(c.due)}`);
};

function simulate(intake, days = 180, retention = 0.9) {
  assert(Number.isInteger(intake) && intake >= 0, `simulate takes a whole non-negative daily intake, got ${String(intake)}`);
  const rng = mulberry32(42);
  const fsrs = new FSRS({ enable_fuzz: false, request_retention: retention });
  const start = Date.parse('2027-01-02T09:00:00Z');
  const cards = [];
  const sessions = [];
  for (let d = 0; d < days; d++) {
    const now = new Date(start + d * DAY);
    const due = cards.filter((c) => c.state !== State.New && c.due <= now.getTime());
    const fresh = [];
    for (let i = 0; i < intake && cards.length < DECK_TARGET; i++) {
      const c = {
        state: State.New, due: now.getTime(), stability: 0, difficulty: 0, elapsed_days: 0,
        scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, last_review: null,
      };
      cards.push(c);
      fresh.push(c);
    }
    sessions.push(due.length + fresh.length);
    for (const c of [...due, ...fresh]) fromResult(c, fsrs.next(toInput(c), now, pickGrade(rng)));
  }
  assert(sessions.length === days, `simulate records one session per simulated day: ${sessions.length} of ${days}`);
  return sessions;
}

const mean = (xs) => {
  assert(Array.isArray(xs) && xs.length > 0, `mean averages a non-empty window, got ${String(xs)}`);
  const total = xs.reduce((a, b) => a + b, 0);
  const value = total / xs.length;
  assert(Number.isFinite(value), `the window mean is a finite number, got ${value}`);
  return value.toFixed(0);
};
for (const retention of [0.9, 0.95]) {
  for (const intake of [12, 15, 20]) {
    const s = simulate(intake, 180, retention);
    const first100 = s.findIndex((v) => v >= 100);
    const windows = [0, 30, 60, 90, 120, 150].map((i) => mean(s.slice(i, i + 30)));
    console.log(
      `retention ${retention} intake ${String(intake).padStart(2)}/day | first >=100: day ${first100 < 0 ? 'never' : first100 + 1}` +
      ` | 30d-window means ${windows.join('/')}`,
    );
  }
}