#!/bin/bash
# consolewindow.sh open [agent] [label] [start-epoch] | close: the PAGE CONSOLE panel (console.html, fed by console.mjs
# on 127.0.0.1:7684) in a Chrome for Testing window that keeps drawing while hidden (throttling off), so OpenScreen
# records it in the background. OpenScreen finds it by its window title, PAGE CONSOLE (rec.sh).
set -u
STATE="$HOME/Movies/yt/ai-plays-snake/state/consolewindow"
APP="$HOME/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
mkdir -p "$STATE"
if [ "${1:-open}" = close ]; then [ -f "$STATE/browser.pid" ] && kill "$(cat "$STATE/browser.pid")" 2>/dev/null; rm -f "$STATE/browser.pid"; exit 0; fi
q() { python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$1"; }
URL="file://$(cd "$(dirname "$0")" && pwd)/console.html?agent=$(q "${2:-}")&start=${4:-0}&label=$(q "${3:-}")"
nohup "$APP" --user-data-dir="$STATE/browser" --no-first-run --no-default-browser-check --disable-infobars \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling \
  --window-size=900,1080 --window-position=600,40 --app="$URL" >"$STATE/browser.log" 2>&1 &
echo $! > "$STATE/browser.pid"; sleep 4
kill -0 "$(cat "$STATE/browser.pid")" 2>/dev/null || { echo "console window did not start, see $STATE/browser.log"; exit 1; }
# off the owner's screen: AeroSpace workspace 9 (it keeps drawing there)
W=$(aerospace list-windows --all --format "%{window-id}|%{app-pid}" 2>/dev/null | awk -F"|" -v p="$(cat "$STATE/browser.pid")" '$2==p{print $1}' | head -1)
[ -n "$W" ] && aerospace move-node-to-workspace --window-id "$W" 9
# rec.sh records by title: it must be there, and only once
for i in $(seq 1 6); do n=$(aerospace list-windows --all --format "%{window-title}" 2>/dev/null | grep -cx "PAGE CONSOLE"); [ "$n" = 1 ] && break; sleep 0.5; done   # slow to show on a busy Mac
# with the screen locked AeroSpace sees no new window: ask the recorder's own list then
[ "$n" = 0 ] && n=$(/Applications/Openscreen.app/Contents/MacOS/Openscreen sources --json 2>/dev/null | grep '"event":"done"' | python3 -c 'import json,sys; print(sum(w["name"]=="PAGE CONSOLE" for w in json.load(sys.stdin)["sources"]["windows"]))' 2>/dev/null || echo 0)
[ "$n" = 1 ] || { echo "console window: $n windows titled PAGE CONSOLE (want 1)"; exit 1; }
echo "console window up: browser $(cat "$STATE/browser.pid")"
