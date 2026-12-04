#!/usr/bin/env bash
# Start the whole demo: Django API (:8000), Django media CDN (:8001), web (:5173), Metro (:8081).
# Stories expire after 24h, so every start re-anchors their timestamps to "now" and clears seen state.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOGS="$ROOT/.logs"; mkdir -p "$LOGS"
ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"

cd "$ROOT/backend"
if [ ! -d .venv ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
.venv/bin/python manage.py migrate -v0
if [ ! -d media_store/renditions ]; then
  .venv/bin/python manage.py seed_demo            # first run: render media + seed accounts
else
  .venv/bin/python manage.py seed_demo --refresh-times
fi

pids=()
cleanup() { echo; echo "Stopping..."; kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

IG_ROLE=api .venv/bin/python manage.py runserver 0.0.0.0:8000 --noreload >"$LOGS/api.log" 2>&1 & pids+=($!)
IG_ROLE=cdn .venv/bin/python manage.py runserver 0.0.0.0:8001 --noreload >"$LOGS/cdn.log" 2>&1 & pids+=($!)

cd "$ROOT/web";    [ -d node_modules ] || npm install
npx vite --port 5173 >"$LOGS/web.log" 2>&1 & pids+=($!)
cd "$ROOT/mobile"; [ -d node_modules ] || npm install
npx react-native start --port 8081 >"$LOGS/metro.log" 2>&1 & pids+=($!)

# Android emulator: route everything over loopback. Android 17 gates the emulator's
# 10.0.2.2 host alias behind the "nearby devices" (ACCESS_LOCAL_NETWORK) permission;
# loopback + adb reverse needs no permission.
if [ -x "$ADB" ] && "$ADB" get-state >/dev/null 2>&1; then
  for p in 8000 8001 8081; do "$ADB" reverse tcp:$p tcp:$p >/dev/null; done
  printf '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map>\n    <string name="debug_http_host">localhost:8081</string>\n</map>\n' >"$LOGS/rn_prefs.xml"
  "$ADB" push "$LOGS/rn_prefs.xml" /data/local/tmp/rn_prefs.xml >/dev/null
  "$ADB" shell "run-as com.igdemo sh -c 'mkdir -p shared_prefs && cp /data/local/tmp/rn_prefs.xml shared_prefs/com.igdemo_preferences.xml'" 2>/dev/null \
    && echo "Android: adb reverse + dev host set" || echo "Android: install the app first (see README), then re-run"
fi

cat <<EOF

  API    http://localhost:8000/api/v1/feed/reels_tray/   (needs Authorization header)
  CDN    http://localhost:8001
  Web    http://localhost:5173
  Metro  http://localhost:8081
  Logs   $LOGS

Ctrl+C to stop everything.
EOF
wait
