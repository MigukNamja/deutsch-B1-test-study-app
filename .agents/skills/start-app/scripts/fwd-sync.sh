#!/usr/bin/env bash
# fwd-sync.sh — RUN ON THE MAC (driven by launchd, com.delearn.fwd-sync).
# Keeps Mac localhost:3000 wired to the study app inside the *currently
# running* vito-cezar sandbox, with no manual steps.
#
# Why a socat sidecar: each sandbox launch creates a fresh docker network
# (vito-net-<runid>), so any forwarder built for an older run goes stale.
# This script re-pins the `delearn-fwd` container to whatever sandbox is
# live right now. The sandbox itself cannot do this — it has no docker socket.
#
# Idempotent: exits immediately when the forwarder already matches the live
# sandbox (same network + same target IP). No-ops when no sandbox is running.
set -u
PATH=/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin
export PATH

FWD_NAME=delearn-fwd
IMAGE=alpine/socat
APP_PORT=3000
LOG=/tmp/delearn-fwd-sync.log

log() { echo "$(date -u +%FT%TZ) $*" >>"$LOG"; }

# --- find the live sandbox (exclude the -pub twin) -------------------------
sandbox=$(docker ps --filter "name=vito-cezar-" --format '{{.Names}}' \
  | grep -v -- '-pub-' | head -1)
if [ -z "$sandbox" ]; then
  exit 0  # no sandbox running; leave any existing forwarder alone
fi

read -r net ip <<EOF2
$(docker inspect "$sandbox" \
  --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{$v.IPAddress}}{{end}}' \
  | head -1)
EOF2
if [ -z "${net:-}" ] || [ -z "${ip:-}" ]; then
  log "sandbox $sandbox has no network/IP yet; retrying next tick"
  exit 0
fi

# --- is the forwarder already correct? -------------------------------------
if docker ps --filter "name=^${FWD_NAME}$" --format '{{.Names}}' | grep -q .; then
  cur_net=$(docker inspect "$FWD_NAME" \
    --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null)
  cur_cmd=$(docker inspect "$FWD_NAME" --format '{{json .Config.Cmd}}' 2>/dev/null)
  if [ "$cur_net" = "$net" ] && printf '%s' "$cur_cmd" | grep -q "TCP:$ip:$APP_PORT"; then
    exit 0  # already wired to this sandbox
  fi
  log "forwarder stale (net=$cur_net cmd=$cur_cmd) vs sandbox ($net $ip); recreating"
else
  log "no forwarder; creating for sandbox $sandbox ($net $ip)"
fi

# --- (re)create -------------------------------------------------------------
docker rm -f "$FWD_NAME" >>"$LOG" 2>&1
if ! docker run -d --name "$FWD_NAME" --network "$net" \
    -p "$APP_PORT:$APP_PORT" "$IMAGE" \
    TCP-LISTEN:$APP_PORT,fork,reuseaddr "TCP:$ip:$APP_PORT" >>"$LOG" 2>&1; then
  log "docker run failed (is Mac :$APP_PORT already taken?)"
  exit 1
fi

# --- self-verify -------------------------------------------------------------
for _ in 1 2 3 4 5; do
  sleep 1
  if curl -sf -m 2 "http://localhost:$APP_PORT/health" >/dev/null 2>&1; then
    log "OK: Mac localhost:$APP_PORT -> $sandbox ($ip) via $FWD_NAME"
    exit 0
  fi
done
log "WARN: forwarder recreated but /health not reachable yet (app not started?)"
exit 0