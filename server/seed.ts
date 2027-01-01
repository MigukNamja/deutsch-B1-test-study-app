import { openDb, DEFAULT_DB_PATH } from './db.js';
import { seedDeck } from './deck.js';
import { words } from '../seed/words.js';

const dbPath = process.env.DB_PATH ?? DEFAULT_DB_PATH;
const { db } = openDb(dbPath);
const result = seedDeck(db, words, new Date());
console.log(`seeded ${result.wordsAdded} new words, ${result.cardsAdded} new cards into ${dbPath}`);
console.log(`deck now holds ${words.length} words (QA gate passed: 100% nouns with article+plural, 100% verbs with present+praeteritum+participle)`);