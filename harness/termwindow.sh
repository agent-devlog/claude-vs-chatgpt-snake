#!/bin/bash
# termwindow.sh open [agent] [label] [start-epoch] | close: the race terminal as a web terminal (ttyd attached to the zellij session) in a
# Chrome for Testing window that keeps drawing while hidden (throttling off), so OpenScreen records it in the background.
# OpenScreen records it by its window title, RACE TERMINAL (rec.sh).
set -u
STATE="$HOME/Movies/yt/ai-plays-snake/state/termwindow"
APP="$HOME/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
YT="$HOME/Desktop/web/youtube/video-editing/bin/yt"
VIDEO="$(cd "$(dirname "$0")/.." && pwd)"
SESSION=race-rec
mkdir -p "$STATE"
if [ "${1:-open}" = close ]; then for f in ttyd browser; do [ -f "$STATE/$f.pid" ] && kill "$(cat "$STATE/$f.pid")" 2>/dev/null; done; exit 0; fi
# launch.sh runs inside the zellij session: drop its env, or zellij refuses the nested attach (R1 lost its terminal to this)
nohup env -u ZELLIJ -u ZELLIJ_SESSION_NAME -u ZELLIJ_PANE_ID ttyd -i 127.0.0.1 -p 7681 -W -t titleFixed="RACE TERMINAL" -t disableLeaveAlert=true \
  -t fontFamily='"FiraCode Nerd Font Mono", Menlo, monospace' -t fontSize=20 -t lineHeight=1.2 -t letterSpacing=0 \
  -t cursorStyle=bar -t cursorBlink=false -t fontWeightBold=600 \
  -t 'theme={"background":"#1e1e2e","foreground":"#cdd6f4","cursor":"#f5e0dc","cursorAccent":"#1e1e2e","selectionBackground":"#585b70","black":"#45475a","red":"#f38ba8","green":"#a6e3a1","yellow":"#f9e2af","blue":"#89b4fa","magenta":"#f5c2e7","cyan":"#94e2d5","white":"#bac2de","brightBlack":"#585b70","brightRed":"#f38ba8","brightGreen":"#a6e3a1","brightYellow":"#f9e2af","brightBlue":"#89b4fa","brightMagenta":"#f5c2e7","brightCyan":"#94e2d5","brightWhite":"#a6adc8"}' \
  zellij attach "$SESSION" >"$STATE/ttyd.log" 2>&1 &
echo $! > "$STATE/ttyd.pid"; sleep 1
URL="file://$(cd "$(dirname "$0")" && pwd)/term.html?agent=${2:-}&start=${4:-0}&label=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "${3:-}")"
nohup "$APP" --user-data-dir="$STATE/browser" --no-first-run --no-default-browser-check --disable-infobars \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling \
  --window-size=1180,1080 --window-position=0,40 --app="$URL" >"$STATE/browser.log" 2>&1 &
echo $! > "$STATE/browser.pid"; sleep 4
W=$(aerospace list-windows --all --format "%{window-id}|%{app-pid}" | awk -F"|" -v p="$(cat "$STATE/browser.pid")" '$2==p{print $1}' | head -1); [ -n "$W" ] && aerospace move-node-to-workspace --window-id "$W" 9
# the view must really show the session: zellij must list a second client (ttyd), not a panic
n=0; for i in $(seq 1 20); do n=$(env -u ZELLIJ -u ZELLIJ_SESSION_NAME -u ZELLIJ_PANE_ID zellij -s "$SESSION" action list-clients 2>/dev/null | tail -n +2 | wc -l | tr -d " "); [ "$n" -ge 2 ] && break; sleep 0.5; done
[ "$n" -ge 2 ] || { echo "terminal window shows no session (zellij clients: $n)"; exit 1; }
echo "terminal window up: ttyd $(cat "$STATE/ttyd.pid"), browser $(cat "$STATE/browser.pid")"
