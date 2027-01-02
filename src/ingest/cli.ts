// CLI: build the CEFR-ordered deck from tmp/data-src and optionally seed it.
//   node --import tsx src/ingest/cli.ts            dry run: stats + tmp/deck-cefr.json
//   node --import tsx src/ingest/cli.ts --seed     also seed into data/deck.sqlite
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { buildDeck } from './build-deck.js';
import { assertDeckValid } from '../shared/validate.js';
import { openDb, DEFAULT_DB_PATH } from '../server/db.js';
import { seedDeck } from '../server/deck.js';

const args = process.argv.slice(2);
const levels = args.includes('--levels') ? args[args.indexOf('--levels') + 1].split(',') : ['A2', 'B1'];
const dump = 'tmp/data-src/raw-wiktextract-data.jsonl.gz';
const list = 'tmp/data-src/german_cefr_wordlist.json';

const { entries, stats } = await buildDeck(createReadStream(dump), readFileSync(list, 'utf8'), levels);
assertDeckValid(entries);
writeFileSync('tmp/deck-cefr.json', JSON.stringify(entries, null, 1));
console.log(
  `deck: ${entries.length} cards from ${stats.headwords} headwords ` +
    `(noun ${stats.byKind.noun}, verb ${stats.byKind.verb}, plain ${stats.byKind.plain}; skipped ${stats.skipped.length})`,
);
if (stats.skipped.length) console.log('skipped:', stats.skipped.slice(0, 20).join(', '));

if (args.includes('--seed')) {
  const { db } = openDb(process.env.DB_PATH ?? DEFAULT_DB_PATH);
  const r = seedDeck(db, entries, new Date());
  console.log(`seeded ${r.wordsAdded} words / ${r.cardsAdded} cards`);
}