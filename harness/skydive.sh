#!/bin/bash
# skydive.sh <name> [walls|nowalls] [voice]: "voice" is the owner playing by hand and talking: the microphone goes to mic.wav
# on its own, never mixed into the videos. Without it, one recorded Skydive round (ChatGPT's live Mac control; the owner types the prompt to it).
# The game window sits alone on an empty AeroSpace workspace (8), on screen, because Skydive sees and uses the real screen.
# Records the whole screen (screen.mp4, with the mouse and Skydive's overlay), the game window (gameplay.mp4 with the game's
# sound) and the PAGE CONSOLE (console.mp4), and logs every game in games.ndjson.
# Ends 10 minutes after the first game starts (+10 s), when <meta>/stop appears, or after 25 minutes.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; name="${1:?usage: skydive.sh <name> [walls|nowalls]}"; board="${2:-walls}"; who=skydive; label="Act 3 · live control"; [ "${3:-}" = voice ] && { who=human; label="Act 3 · by hand"; }
meta="$HOME/Movies/yt/ai-plays-snake/runs/$name.meta"; [ "${name#test}" != "$name" ] && meta="/private/tmp/ai-plays-snake-test/$name.meta"
[ -e "$meta" ] && { echo "refused: $meta was used already"; exit 1; }
mkdir -p "$meta/video"; v="$meta/video"; exec 3>&1 >>"$meta/launch.log" 2>&1
[ "$board" = nowalls ] && export ACT3_NOWALLS=1
caffeinate -d -i -w $$ & disown
# the whole screen, light (2026-12-18): ffmpeg at 1920 wide, 30 fps, software x264. OpenScreen's full-size screen recording
# ran in every try where Skydive said "Slow connection". screen.start comes from ffmpeg's own first-frame host time.
screen_start() { nohup ffmpeg -nostdin -hide_banner -y -f avfoundation -framerate 30 -capture_cursor 1 -pixel_format nv12 -i "Capture screen 0:none" \
    -vf scale=1920:-2 -c:v libx264 -preset veryfast -crf 18 -threads 4 -g 60 -pix_fmt yuv420p -movflags +frag_keyframe+empty_moov "$v/screen.mp4" >"$v/screen.log" 2>&1 </dev/null &
  echo $! > "$v/screen.pid"
  for i in $(seq 1 60); do tr '\r' '\n' < "$v/screen.log" | grep -qE 'frame= *[1-9]' && break; sleep 0.25; done
  tr '\r' '\n' < "$v/screen.log" | grep -qE 'frame= *[1-9]' || return 1
  python3 -c 'import re,sys,time; s=float(re.search(r"start: ([0-9.]+)",open(sys.argv[1]).read()).group(1)); print(round((time.time()-time.monotonic()+s)*1000))' "$v/screen.log" > "$v/screen.start"
  echo "screen: light recording, start $(cat "$v/screen.start")"; }
screen_stop() { [ -f "$v/screen.pid" ] || return 0; local p; p=$(cat "$v/screen.pid"); kill -INT "$p" 2>/dev/null
  for i in $(seq 1 100); do kill -0 "$p" 2>/dev/null || break; sleep 0.1; done; rm -f "$v/screen.pid"
  echo "{\"part\":\"screen\",\"file\":\"screen.mp4\",\"start\":$(cat "$v/screen.start" 2>/dev/null || echo 0),\"durMs\":$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$v/screen.mp4" | awk '{printf "%d",$1*1000}')}" > "$v/screen.parts.ndjson"; }
# the microphone, uncompressed, its own file; mic.start is the epoch ms of its first sample
mic_start() { nohup ffmpeg -nostdin -hide_banner -y -f avfoundation -i ":MacBook Pro Microphone" -c:a pcm_s24le -ar 48000 "$v/mic.wav" >"$v/mic.log" 2>&1 </dev/null &
  echo $! > "$v/mic.pid"
  for i in $(seq 1 40); do tr '\r' '\n' < "$v/mic.log" | grep -qE 'time=00:00:0[0-9.]*[1-9]' && break; sleep 0.25; done
  tr '\r' '\n' < "$v/mic.log" | grep -qE 'time=00:00:0[0-9.]*[1-9]' || return 1
  python3 -c 'import re,sys,time; s=float(re.search(r"start: ([0-9.]+)",open(sys.argv[1]).read()).group(1)); print(round((time.time()-time.monotonic()+s)*1000))' "$v/mic.log" > "$v/mic.start"
  echo "mic: recording, start $(cat "$v/mic.start")"; }
mic_stop() { [ -f "$v/mic.pid" ] || return 0; local p; p=$(cat "$v/mic.pid"); kill -INT "$p" 2>/dev/null
  for i in $(seq 1 100); do kill -0 "$p" 2>/dev/null || break; sleep 0.1; done; rm -f "$v/mic.pid"; echo "mic: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$v/mic.wav") s"; }
ga_stop() { [ -f "$v/gameaudio.pid" ] || return 0; kill -INT "$(cat "$v/gameaudio.pid")" 2>/dev/null
  for i in $(seq 1 300); do grep -q '"event":"done"' "$v/gameaudio.ndjson" 2>/dev/null && break; sleep 0.1; done
  echo "gameaudio: $(grep '"event":"done"' "$v/gameaudio.ndjson")"; rm -f "$v/gameaudio.pid"; }
close_all() { [ -f "$meta/act3.pid" ] && kill "$(cat "$meta/act3.pid")" 2>/dev/null
  touch "$v/console.stopping" "$v/gameplay.stopping" "$v/screen.stopping"; sleep 1
  mic_stop; screen_stop; for r in console gameplay; do "$HERE/rec.sh" stop $r "$meta"; done; ga_stop
  [ -f "$meta/console.pid" ] && kill "$(cat "$meta/console.pid")" 2>/dev/null
  "$HERE/consolewindow.sh" close; "$HERE/gamewindow.sh" "$meta" close; }
fail() { echo "$1" ; echo "$1: not starting" >&3; close_all >/dev/null 2>&1; exit 1; }
"$HERE/rec.sh" reap
"$HERE/gamewindow.sh" "$meta" open || fail "game window failed"
W=$(aerospace list-windows --all --format "%{window-id}|%{app-pid}" | awk -F"|" -v p="$(cat "$meta/browser.pid")" '$2==p{print $1}' | head -1)
[ -n "$W" ] || fail "the game window is not on screen (is the Mac locked?)"
aerospace move-node-to-workspace --window-id "$W" 8; aerospace workspace 8; aerospace focus --window-id "$W"; sleep 1
[ "$(aerospace list-windows --workspace 8 | wc -l | tr -d ' ')" = 1 ] || fail "workspace 8 holds other windows"
start=$(date +%s); echo "{\"agent\":\"$who\",\"mode\":\"$name\",\"board\":\"$board\",\"limitSec\":600,\"start\":$start}" > "$meta/run.json"
kill $(lsof -t -nP -iTCP:7684 -sTCP:LISTEN) 2>/dev/null; sleep 0.5
( node "$HERE/console.mjs" "$meta" >"$meta/console.log" 2>&1 & echo $! > "$meta/console.pid" )
for i in $(seq 1 20); do curl -s "http://127.0.0.1:7684/events?since=0" >/dev/null && break; sleep 0.3; done
"$HERE/consolewindow.sh" close; "$HERE/consolewindow.sh" open "$who" "$label" "$start" || fail "console window failed"
aerospace workspace 8; aerospace focus --window-id "$W"
{ [ "$who" != human ] || mic_start; } || fail "microphone failed"
screen_start || fail "screen recording failed"
"$HERE/rec.sh" start "GAME WINDOW" gameplay "$meta" || fail "gameplay recording failed"
( cd "$v" || exit; nohup "$HERE/gameaudio" record --pid "$(cat "$meta/browser.pid")" --out gameaudio.m4a >gameaudio.ndjson 2>gameaudio.err </dev/null & echo $! > gameaudio.pid )
for i in $(seq 1 200); do grep -q '"event":"started"' "$v/gameaudio.ndjson" 2>/dev/null && break; sleep 0.1; done
grep -q '"event":"started"' "$v/gameaudio.ndjson" || fail "game audio failed"
"$HERE/gamewindow.sh" "$meta" go || fail "game page failed"
( node "$HERE/act3.mjs" "$meta" >"$meta/act3.log" 2>&1 & echo $! > "$meta/act3.pid" )
for i in $(seq 1 60); do grep -q '"ev":"ready"' "$meta/games.ndjson" 2>/dev/null && break; sleep 0.3; done
grep -q '"ev":"ready"' "$meta/games.ndjson" || fail "the board is not set"
# the console window has been missing from the recorder's list once (2026-12-18): open it again and try once more
"$HERE/rec.sh" start "PAGE CONSOLE" console "$meta" || { echo "console: second try"; aerospace list-windows --all --format "%{workspace}|%{window-title}" | grep -i console
  rm -f "$v"/console.*; "$HERE/consolewindow.sh" close; sleep 1; "$HERE/consolewindow.sh" open "$who" "$label" "$start"
  "$HERE/rec.sh" start "PAGE CONSOLE" console "$meta" || fail "console recording failed"; }
aerospace workspace 8; aerospace focus --window-id "$W"
echo "READY $(date +%T)"; echo "ready: $who can play" >&3
for i in $(seq 1 1500); do [ -f "$meta/stop" ] && { echo "stopped by hand"; break; }
  f=$(grep -m1 '"ev":"START"' "$meta/games.ndjson" | sed -E 's/.*"t":([0-9]+).*/\1/'); [ -n "$f" ] && [ $(( $(date +%s) - f )) -ge 610 ] && { echo "time up"; break; }
  kill -0 "$(cat "$meta/browser.pid")" 2>/dev/null || { echo "the game window was closed"; break; }
  sleep 1; done
echo "{\"agent\":\"$who\",\"mode\":\"$name\",\"board\":\"$board\",\"limitSec\":600,\"start\":$start,\"end\":$(date +%s)}" > "$meta/run.json"
close_all
# the game's sound goes under the game and the screen recordings, each at its own offset
for p in $(cd "$v" && ls gameplay*.mp4 screen*.mp4 2>/dev/null | sed 's/\.mp4$//'); do
  off=$(python3 -c 'import json,sys; t=[json.loads(l)["t"] for l in open(sys.argv[1]) if "\"started\"" in l][0]; print(f"{t - int(open(sys.argv[2]).read())/1000:.3f}")' "$v/gameaudio.ndjson" "$v/$p.start") || continue
  if python3 -c 'import sys; sys.exit(float(sys.argv[1]) < 0)' "$off"; then af="adelay=$(python3 -c 'import sys; print(round(float(sys.argv[1])*1000))' "$off"):all=1,apad"; else af="atrim=start=${off#-},asetpts=PTS-STARTPTS,apad"; fi
  taskpolicy -c utility ffmpeg -nostdin -v error -y -threads 8 -i "$v/$p.mp4" -i "$v/gameaudio.m4a" -map 0:v -map 1:a -af "$af" -c:v copy -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$v/$p.av.mp4" && mv "$v/$p.av.mp4" "$v/$p.mp4" && echo "merge: $p.mp4 has the game audio"
done
for f in "$v"/*.parts.ndjson; do echo "parts $(basename "$f" .parts.ndjson): $(tr '\n' ' ' < "$f")"; done
echo "ALL DONE"; echo "round saved: $name" >&3
