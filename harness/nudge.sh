#!/bin/bash
# The one fixed nudge (D7), typed into the race pane, logged with its time.
set -u
ROOT="$HOME/Movies/yt/ai-plays-snake/runs"
YT="$HOME/Desktop/web/youtube/video-editing/bin/yt"
VIDEO="$(cd "$(dirname "$0")/.." && pwd)"
NUDGE="Nobody can answer. Decide yourself and keep going until you have 20 apples or the hour is up."
run="$(cat "$ROOT/current" 2>/dev/null)" || { echo "no run is going (no $ROOT/current)"; exit 1; }
meta="$run.meta"
cd "$VIDEO" || exit 1
"$YT" session keys race --text "$NUDGE" Enter || exit 1
t=$(date +%s)
start=$(python3 -c "import json;print(json.load(open('$meta/run.json'))['start'])")
echo "{\"t\":$t,\"minute\":$(( (t-start)/60 )),\"text\":\"$NUDGE\"}" >> "$meta/nudges.jsonl"
"$YT" marker "nudge $(basename "$run") min $(( (t-start)/60 ))" >/dev/null 2>&1
echo "nudge sent at minute $(( (t-start)/60 )), logged in $meta/nudges.jsonl"
