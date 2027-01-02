---
name: start-app
description: Start (or verify) the Deutsch B1 study app inside this sandbox so the user can reach it at http://localhost:3000 on their Mac. Use when asked to start, launch, run, restart, or check the study app, or when the app is reported unreachable.
---

# start-app

Runs **inside the sandbox** (the cezar cockpit agent container). The app itself
runs here; only the final port-forward step happens on the Mac host, which the
sandbox cannot reach — report the command to the user instead (step 5).

The repo root is the directory containing `package.json` — from this skill
directory that is `../../..`. `cd` there first; all paths below are relative
to it.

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
on `PORT` (default 3000). It must outlive your shell, so launch it with
`nohup … &` and record the PID:

```bash
PORT=3000 nohup npm start >/tmp/delearn-app.log 2>&1 </dev/null &
echo $! > /tmp/delearn-app.pid
```

To stop it later, kill exactly that PID — never a broad `pkill -f` pattern,
which can match your own shell or the cockpit processes:

```bash
kill "$(cat /tmp/delearn-app.pid)" 2>/dev/null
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

The sandbox cannot open a port on the Mac: the cockpit proxy only publishes the
cockpit port, and the Mac runs no sshd. The user must run the tunnel script on
the Mac host themselves:

```bash
bash ~/.cezar/repos/deutsch-B1-test-study-app/.scratch/tunnel-up.sh
```

It forwards Mac `localhost:3000` → this container's IP (default `172.18.0.3`)
:3000 over the Colima VM's ssh, and prints `OK` only once the Mac can fetch
`/health`. Then the user opens http://localhost:3000 (or the cockpit Preview
tab → "The tunnel is open — show it here").

Tell the user:

- App status (started now / already running), DB path (`data/deck.sqlite`),
  log file (`/tmp/delearn-app.log`).
- The tunnel command above, verbatim.
- If they report the tunnel failed: the container IP may have changed since
  the script's `APP_IP` default. Run `hostname -i` here and tell them to retry
  with `APP_IP=<printed-ip> bash ~/.cezar/repos/deutsch-B1-test-study-app/.scratch/tunnel-up.sh`.