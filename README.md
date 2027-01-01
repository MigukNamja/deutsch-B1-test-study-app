# Deutsch B1 — Test Study App

A single-user flashcard app for Goethe B1 German vocabulary, built as a
**tracer-bullet prototype**: the thinnest end-to-end slice that exercises every
layer (ingest → scheduler → persistence → UI) so real-world unknowns surface
during a 5–7 day dogfood before production design begins.

## Stack

- **Client**: Vite + React (German UI, English help tooltips)
- **Server**: Hono + tRPC (end-to-end types), served from this container
- **Scheduler**: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (FSRS), 4-grade review (Nochmal / Schwer / Gut / Leicht), flip-then-self-grade
- **Storage**: SQLite via better-sqlite3 + Drizzle ORM (`data/deck.sqlite`, WAL mode)
- **Content**: 46 hand-picked high-frequency B1 core words. 100% of nouns carry
  article + plural; 100% of verbs carry present + Präteritum + Partizip II +
  auxiliary. A QA gate (`src/shared/validate.ts`) rejects any deck violating this —
  enforced by `npm test` and by the seed script itself.

## Review model

One card per word, random DE⇄EN direction per presentation. Guess first, then
flip (Space/Enter or click), then self-grade (keys 1–4). New cards per day are
unlimited by design (dogfood measures real session length). Card state and
every grade are persisted, so data survives server restarts.

## Run it

Prerequisites: Node ≥ 22, npm. The repo runs inside the development container;
the Mac reaches it at `http://localhost:3000` (Lima auto-forwards guest ports).

```bash
npm install          # first time only
npm run seed         # ingest the 46-word deck through the QA gate (idempotent)
npm run build        # build the client into dist/client
npm start            # serve API + client on http://localhost:3000
```

Development (hot reload): `npm run dev` runs the API on :3000 and Vite on
:5173 (proxies `/trpc`).

Tests: `npm test` — QA-gate suite + review-flow suite (scheduler transitions,
persistence, restart survival).

### Native module note (this container)

`better-sqlite3`'s install script is blocked by npm policy and its prebuild
download cannot reach GitHub from here. It was built from source once with the
container's Node headers:

```bash
cd node_modules/better-sqlite3 && npx node-gyp rebuild --release --nodedir=/usr/local
```

The compiled `build/Release/better_sqlite3.node` lives in `node_modules`
(gitignored); a fresh `npm install` elsewhere should fetch a prebuild normally.

## Operations

### Reaching the app from the Mac browser

The app listens inside the agent's container. On a hosted Cezar cockpit the
Preview tab refuses `localhost` addresses until the port is forwarded to your
machine. On the Mac, run the self-verifying script:

```bash
bash ~/.cezar/repos/deutsch-B1-test-study-app/.scratch/tunnel-up.sh
```

It opens a fresh ssh session to the VM using Colima's own ssh config
(`~/.colima/_lima/colima/ssh.config`, the same endpoint the cockpit's
4321 forward uses) with `ControlPath=none` and a `-L 3000:<container-ip>:3000`
forward, printing `OK` only once the Mac can fetch `/health`. Note the app
server must be running in the container (`npm start` in the repo, or the
agent's `PORT=3000 nohup npx tsx src/server/index.ts &`) — a stopped server
makes the tunnel fail with "connect failed: Connection refused".
Then in the Preview tab click **"The tunnel is open — show it here"**.
The tunnel process persists until the Mac sleeps or you `pkill` the line
the script prints.

- Database: `data/deck.sqlite` (gitignored). Back it up by copying the file
  (WAL: copy `.sqlite`, `.sqlite-wal`, `.sqlite-shm` together, or checkpoint first).
- Restart survival is covered by the test suite.
- Reset the deck: `rm data/deck.sqlite* && npm run seed`.
- Env: `PORT` (default 3000), `DB_PATH` (default `data/deck.sqlite`).

## Status

Tracer bullet — dogfooding phase. The unknowns inventory (port/cert path,
ts-fsrs tuning, backup rhythm, content-pipeline scaling, review-UX gaps) is
written after the dogfood week and feeds the production design session.
See `docs/ATTRIBUTIONS.md` for content licensing.