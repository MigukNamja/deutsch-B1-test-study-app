#!/usr/bin/env bash
# tunnel-up.sh — RUN ON THE MAC.
# Forwards Mac localhost:3000 to the study app inside the Colima VM's docker
# bridge, reusing colima's own ssh config (the cockpit reaches your browser
# through the same kind of ssh forward). Self-verifying: prints OK only once
# the Mac can fetch the app's /health.
#
# Usage:  bash ~/.cezar/repos/deutsch-B1-test-study-app/.scratch/tunnel-up.sh
# Stop later with the pkill line it prints when it succeeds.
set -u
APP_IP="${APP_IP:-172.18.0.3}"

check() { curl -sf -m 3 http://localhost:3000/health >/dev/null 2>&1; }

if check; then
  echo "OK: Mac localhost:3000 already reaches the app."
  exit 0
fi

CFG="$HOME/.colima/_lima/colima/ssh.config"
ALIAS=""
if [ -f "$CFG" ]; then
  ALIAS=$(awk '/^Host[ \t]/ {for (i=2;i<=NF;i++) if ($i != "*") {print $i; exit}}' "$CFG")
fi
echo "ssh config: ${CFG:-(missing)}   alias: ${ALIAS:-(none)}"

if [ -n "$ALIAS" ]; then
  echo "starting tunnel: ssh -N -L 3000:${APP_IP}:3000 ${ALIAS} ..."
  nohup ssh -F "$CFG" -o ControlPath=none -o StrictHostKeyChecking=accept-new \
    -N -L "3000:${APP_IP}:3000" "$ALIAS" >>/tmp/delearn-tunnel.log 2>&1 &
  for _ in 1 2 3 4 5 6 7 8; do sleep 1; check && break; done
  if check; then
    echo "OK: tunnel up in the background."
    echo "Preview tab: click \"The tunnel is open - show it here\" (or use http://localhost:3000)."
    echo "Stop later with:  pkill -f 'ssh -F .* 3000:${APP_IP}:3000'"
    exit 0
  fi
fi

echo "FAILED. Last tunnel log lines:"
tail -3 /tmp/delearn-tunnel.log 2>/dev/null
echo "If this failed, paste back the output of:"
echo "  ls ~/.colima/_lima/colima/ ; cat ~/.colima/_lima/colima/ssh.config 2>/dev/null"
exit 1