#!/bin/bash
# standby.sh <fable|astra> [close]: a placeholder window titled "<NAME> standby", so the "yt Game" capture has a window
# before the agent opens its own. The agent's window is newer, so the capture moves to it on its own (pickWindow takes
# the newest match). Opens in the background (no focus), with an empty throwaway profile.
set -u
name="$(echo "${1:?usage: standby.sh <fable|astra> [close]}" | tr a-z A-Z)"
dir="$HOME/Movies/yt/ai-plays-snake/state/standby-$1"
if [ "${2:-}" = close ]; then pkill -f "user-data-dir=$dir" ; exit 0; fi
mkdir -p "$dir"
cat > "$dir/standby.html" <<HTML
<!doctype html><title>$name standby</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#111;color:#eee;font:700 64px system-ui">$name<br><span id=t style="font-size:32px"></span><script>setInterval(()=>t.textContent=new Date().toTimeString().slice(0,8),250)</script>
HTML
open -g -na "Google Chrome" --args --user-data-dir="$dir" --no-first-run --no-default-browser-check \
  --window-size=860,1080 --window-position=1190,40 --app="file://$dir/standby.html"
