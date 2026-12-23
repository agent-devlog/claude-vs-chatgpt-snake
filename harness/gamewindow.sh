#!/bin/bash
# gamewindow.sh <meta-dir> open|close: the owned game window. One Chrome for Testing window (it floats under the
# AeroSpace app-name rule), 860x1080 points on the right half, empty profile in <meta>/browser, on the Snake page,
# driven by the agent over CDP on localhost:9222. OpenScreen records it by window title from before the agent starts,
# so every frame of every game is recorded, whatever the agent does with tabs.
set -u
meta="${1:?usage: gamewindow.sh <meta-dir> open|go|close}"; what="${2:-open}"
APP="$HOME/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
YT="$HOME/Desktop/web/youtube/video-editing/bin/yt"
VIDEO="$(cd "$(dirname "$0")/.." && pwd)"
URL="https://www.google.com/fbx?fbx=snake_arcade&hl=en"
# it opens on a blank page titled GAME WINDOW (a unique title for rec.sh, which finds windows by title);
# `go` then loads the game page in that same tab, untouched, after the recorder has the window
BLANK="data:text/html,<title>GAME WINDOW</title><body style=background:%23111>"
if [ "$what" = go ]; then
  ws=$(curl -s localhost:9222/json | python3 -c 'import json,sys;print([t for t in json.load(sys.stdin) if t["type"]=="page"][0]["webSocketDebuggerUrl"])')
  node -e 'const w=new WebSocket(process.argv[1]);w.onopen=()=>w.send(JSON.stringify({id:1,method:"Page.navigate",params:{url:process.argv[2]}}));w.onmessage=m=>{const d=JSON.parse(m.data);if(d.id===1){if(d.result&&!d.result.errorText){process.exit(0)}console.error(m.data);process.exit(1)}};setTimeout(()=>process.exit(1),10000)' "$ws" "$URL" || { echo "could not load the game page"; exit 1; }
  for i in $(seq 1 30); do curl -s localhost:9222/json | grep -q '"title": "Snake"' && { echo "game page loaded"; exit 0; }; sleep 0.5; done
  echo "game page did not load"; exit 1
fi
if [ "$what" = close ]; then [ -f "$meta/browser.pid" ] && kill "$(cat "$meta/browser.pid")" 2>/dev/null; exit 0; fi
if lsof -nP -iTCP:9222 -sTCP:LISTEN >/dev/null 2>&1; then echo "refused: something already listens on 9222"; exit 1; fi
mkdir -p "$meta/browser"
nohup "$APP" --user-data-dir="$meta/browser" --remote-debugging-port=9222 --no-first-run --no-default-browser-check \
  --disable-notifications --autoplay-policy=no-user-gesture-required --disable-infobars --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --window-size=860,1080 --window-position=1190,40 "$BLANK" >"$meta/browser.log" 2>&1 &
echo $! > "$meta/browser.pid"
for i in $(seq 1 30); do curl -s localhost:9222/json/version >/dev/null && break; sleep 0.5; done
curl -s localhost:9222/json/version >/dev/null || { echo "browser did not start, see $meta/browser.log"; exit 1; }
sleep 2
# off the owner's screen: AeroSpace workspace 9 (it keeps drawing there, throttling is off)
W=$(aerospace list-windows --all --format "%{window-id}|%{app-pid}" 2>/dev/null | awk -F"|" -v p="$(cat "$meta/browser.pid")" '$2==p{print $1}' | head -1)
[ -n "$W" ] && aerospace move-node-to-workspace --window-id "$W" 9
echo "game window up: pid $(cat "$meta/browser.pid"), CDP localhost:9222"
