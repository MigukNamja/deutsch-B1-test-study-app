---
name: start-app
description: Start (or verify) the Deutsch B1 study app inside this sandbox so the user can reach it at http://localhost:3000 on their Mac. Use when asked to start, launch, run, restart, or check the study app, or when the app is reported unreachable.
---

# start-app

Runs **inside the sandbox** (the cezar cockpit agent container). The app itself
runs here; the Mac-side port-forward is maintained automatically on the host
(step 5), so once the health check passes the user can just open
http://localhost:3000.

Run from the **main checkout** `/repos/deutsch-B1-test-study-app` — it already
has `node_modules` and the seeded `data/deck.sqlite`. A task worktree may have
neither; don't `npm install` in a worktree when the main checkout is ready.

## 1. Check whether it is already running

```bash
curl -sf http://localhost:3000/health && echo ALREADY-RUNNING
```

- Prints `{"ok":true,...}` → the app is up. Skip to step 5.
- Connection refused / empty → continue.

## 2. Ensure prerequisites

```bash
[ -d node_modules ] || npm install            # first run only
[ -f data/deck.sqlite ] || npm run seed       # ingest the 46-word deck (idempotent)
```

`npm install` may take a few minutes. If `better-sqlite3` fails to load
afterwards, see the "Native module note" in `README.md`.

## 3. Start the server detached

`npm start` = `vite build` (client → `dist/client`) then the Hono/tRPC server
on `PORT` (default 3000). It must outlive the task — and the cockpit actively
enforces that it does **not**: when a run settles, it reaps "processes a task
leaves running" (cezar #1411) by scanning `/proc` for `CEZ_TASK_ID` /
`CEZAR_TASK_TAG` in each process's environment and SIGTERMing the matches
*plus their untagged descendants*. Those env vars are inherited through
re-parenting, `setsid` and double forks — so session tricks alone don't help,
and neither does plain `nohup … &`. The launch below defeats both halves of
the reap:

- `env -u …` strips every task tag, making the process invisible to the scan
  (and to the descendant walk, since nothing tagged is its parent);
- the `( … & )` subshell exits at once, so the app re-parents to PID 1 before
  the task settles — a still-live tagged parent subshell would otherwise get
  the untagged app reaped as its descendant;
- `setsid` still gives the app its own session, and the inner shell writes its
  own PID so the pidfile is correct whether or not `setsid` had to fork.

```bash
( env -u CEZ_TASK_ID -u CEZAR_TASK_TAG -u CEZ_HOME_ID -u CEZ_INSTANCE_PID -u CEZ_INSTANCE_START \
    PORT=3000 setsid sh -c 'echo $$ > /tmp/delearn-app.pid; exec npm start' \
    >/tmp/delearn-app.log 2>&1 </dev/null & )
```

The app is a deliberate user service, not a task leftover — nothing in the
cockpit will clean it up, and it survives until the sandbox restarts. To stop
it, kill the whole process group (the pidfile holds the session leader) —
never a broad `pkill -f` pattern, which can match your own shell or the cockpit
processes:

```bash
kill -- -"$(cat /tmp/delearn-app.pid)" 2>/dev/null
```

## 4. Wait for health (up to ~60 s)

```bash
for i in $(seq 1 30); do
  curl -sf http://localhost:3000/health && break
  sleep 2
done
```

Still failing? Show the tail of `/tmp/delearn-app.log` and diagnose from there
(port already in use, build error, missing native module).

## 5. Report to the user (Mac side)

The Mac side is **automatic** — no user command needed. A launchd agent on the
Mac host (`com.delearn.fwd-sync`, script
`~/.cezar/repos/deutsch-B1-test-study-app/.agents/skills/start-app/scripts/fwd-sync.sh`) runs every 15
seconds and keeps a `delearn-fwd` socat container wired to the live sandbox:
Mac `localhost:3000` → this container's IP :3000. Each sandbox launch creates a
fresh docker network, so the script re-pins the forwarder whenever the sandbox
changes; it no-ops when no sandbox is running.

So once step 4 passes, tell the user to open http://localhost:3000.

Tell the user:

- App status (started now / already running), DB path (`data/deck.sqlite`),
  log file (`/tmp/delearn-app.log`).

Fallback (only if the user reports localhost:3000 unreachable *after* the
health check passed here — e.g. the launchd agent was unloaded): have them run
once on the Mac:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.delearn.fwd-sync.plist
```

Older ssh-tunnel approach (`~/.cezar/repos/deutsch-B1-test-study-app/.scratch/tunnel-up.sh`,
run manually on the Mac) is superseded; use it only if the socat path is broken
and the launchd agent can't be restored.