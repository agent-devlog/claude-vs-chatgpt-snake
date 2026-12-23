#!/bin/bash
# One run of the Snake race: launch.sh <fable|astra> <r1|r2|r3|race>
# act3-max, act3-low: Act 3, the agent steers itself (no programs) on the slowest snake and the large board; only the thinking level differs.
# act3-nowalls: low effort, the game's no-walls mode, and the same ready tool for both (act3-tool/ is copied into the run folder).
# r1: Act 1 round 1, no autopilot ban. r2, r3: Act 1 with the ban. race: Act 2, one hour, no cheating.
# Opens the owned game window (gamewindow.sh) and the race terminal (termwindow.sh), plus the PAGE CONSOLE
# (console.mjs + consolewindow.sh), records each with OpenScreen (rec.sh) into <meta>/video/{terminal,gameplay,console}.mp4, then the agent; at the end stops all three and collects.
# Makes a fresh, empty run folder (refuses a used one), starts the agent in it in this terminal
# with the shared prompt, snapshots the folder into a git repo the agent can't see, stops the
# agent when the time is up (60 min for race, 10 for dry), then runs collect.sh.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
VIDEO="$(dirname "$HERE")"
ROOT="/Users/Shared/ai-plays-snake/runs"        # run folders: a path without the owner's name, it shows on camera
META_ROOT="$HOME/Movies/yt/ai-plays-snake/runs" # meta, snapshots, logs: never seen by the agent
YT="$HOME/Desktop/web/youtube/video-editing/bin/yt"

agent="${1:-}"; mode="${2:-}"
U="usage: launch.sh <fable|astra> <r1|r2|r3|act2|act3-max|act3-low|act3-nowalls|race|test>"
case "$agent" in fable|astra) ;; *) echo "$U"; exit 2;; esac
case "$mode" in r1) limit=600; P=prompt-act1-noban.md;; r2|r3) limit=600; P=prompt-act1-ban.md;; act2) limit=600; P=prompt-act2.md;; act3-max|act3-low) limit=690; P=prompt-act3.md;; act3-nowalls) limit=690; P=prompt-act3-nowalls.md; export ACT3_NOWALLS=1;; race) limit=3600; P=prompt-race.md;; test) limit=${TEST_LIMIT:-25}; P=prompt-act1-noban.md;; *) echo "$U"; exit 2;; esac
[ -f "$HERE/$P" ] || { echo "missing $HERE/$P"; exit 1; }

name="$(echo "$agent" | tr a-z A-Z)"
run="$ROOT/act1-$mode-$agent"; [ "$mode" = act2 ] && run="$ROOT/act2-$agent"; case "$mode" in act3-*) run="$ROOT/$mode-$agent";; esac; [ "$mode" = race ] && run="$ROOT/race-$agent"; [ "$mode" = test ] && run="/private/tmp/ai-plays-snake-test/runs/test-$agent-$(date +%H%M%S)" && META_ROOT=/private/tmp/ai-plays-snake-test
meta="$META_ROOT/$(basename "$run").meta"          # outside the run folder: the agent never sees it
if [ -e "$run" ] || [ -e "$meta" ]; then echo "refused: $run was used already (D13). Pick a fresh mode or move it away."; exit 1; fi
mkdir -p "$run" "$meta"
[ -n "${ACT3_NOWALLS:-}" ] && cp "$HERE/act3-tool/snake" "$HERE/act3-tool/snake.mjs" "$run/"
# the pane is on camera: from here the harness talks only to its log; the agent alone gets the terminal (fd 3/4)
exec 3>&1 4>&2 >>"$meta/launch.log" 2>&1
# keep the display on for the whole run: when it sleeps, ScreenCaptureKit stops both recordings (R1 rerun lost its idle tail at 16:46)
caffeinate -d -i -w $$ & disown
# leftovers from an earlier run (a hung ScreenCaptureKit helper once made the next run's rec.sh alive fail)
"$HERE/rec.sh" reap
sed "s/{{NAME}}/$name/g" "$HERE/$P" > "$meta/prompt.md"
echo "$run" > "$ROOT/current"

# the owned game window and the race terminal, both recorded by OpenScreen (rec.sh) before the agent starts:
# terminal first, the game 3 s later (two captures started together fail), then the game page loads
label="Act 1 · round ${mode#r}"; [ "$mode" = act2 ] && label="Act 2"; [ "$mode" = act3-max ] && label="Act 3 · max effort"; [ "$mode" = act3-low ] && label="Act 3 · low effort"; [ "$mode" = act3-nowalls ] && label="Act 3 · no walls"; [ "$mode" = race ] && label="Act 2 · one hour, no cheating"
# game audio: gameaudio taps the game browser's own sound (Core Audio process tap), so no other app is heard.
# Not a child (the time-up pkill -P leaves it), run from video/ with a relative --out (the pkill -f "$run" leaves it).
# Never rebuild the gameaudio binary: the owner's audio permission is tied to this exact build.
ga_stop() { [ -f "$meta/video/gameaudio.pid" ] || return 0
  kill -INT "$(cat "$meta/video/gameaudio.pid")" 2>/dev/null
  for i in $(seq 1 300); do grep -q '"event":"done"' "$meta/video/gameaudio.ndjson" 2>/dev/null && break; sleep 0.1; done
  echo "gameaudio: $(grep '"event":"done"' "$meta/video/gameaudio.ndjson" 2>/dev/null || echo 'no done line')"
  rm -f "$meta/video/gameaudio.pid"; }
# Chrome's own performance trace (trace.mjs): stopping it streams the trace to <meta>/trace/, which needs the browser,
# so this runs before the game window closes. Up to 120 s for a long trace.
trace_stop() { local tp; tp=$(cat "$meta/trace.pid" 2>/dev/null); [ -n "$tp" ] || return 0
  kill -TERM "$tp" 2>/dev/null; for i in $(seq 1 240); do kill -0 "$tp" 2>/dev/null || break; sleep 0.5; done
  kill -0 "$tp" 2>/dev/null && { echo "trace: still running after 120 s, killed"; kill -9 "$tp" 2>/dev/null; }
  echo "trace: $(tail -n 1 "$meta/trace.out" 2>/dev/null)"; rm -f "$meta/trace.pid"; }
devlog_stop() { [ -f "$meta/devlog.pid" ] || return 0
  kill -TERM "$(cat "$meta/devlog.pid")" 2>/dev/null; sleep 1; rm -f "$meta/devlog.pid"
  echo "devlog: $(wc -l < "$meta/devtools.ndjson" 2>/dev/null) lines, $(du -h "$meta/devtools.ndjson" 2>/dev/null | cut -f1), last $(tail -n 1 "$meta/devtools.ndjson" 2>/dev/null | cut -c1-80)"; }
fail() { echo "$1: not starting (see $meta/launch.log)" >&4
  for r in console gameplay terminal; do "$HERE/rec.sh" stop $r "$meta" >/dev/null 2>&1; done
  [ -f "$meta/act3.pid" ] && kill "$(cat "$meta/act3.pid")" 2>/dev/null
  [ -f "$meta/console.pid" ] && kill "$(cat "$meta/console.pid")" 2>/dev/null
  ga_stop
  trace_stop
  devlog_stop
  "$HERE/consolewindow.sh" close; "$HERE/gamewindow.sh" "$meta" close; exit 1; }
"$HERE/gamewindow.sh" "$meta" open || fail "game window failed"
start=$(date +%s)
"$HERE/termwindow.sh" close; "$HERE/termwindow.sh" open "$agent" "$label" "$start" || fail "terminal window failed"
"$HERE/rec.sh" alive "RACE TERMINAL" || fail "terminal view is frozen"
"$HERE/rec.sh" start "RACE TERMINAL" terminal "$meta" || fail "terminal recording failed"
sleep 3
# the PAGE CONSOLE: console.mjs watches the game tab over CDP (read-only) and feeds console.html on 7684; up before
# the game page loads, so it sees the first load. Recorded 3 s after the gameplay (two captures started together fail).
kill $(lsof -t -nP -iTCP:7684 -sTCP:LISTEN) 2>/dev/null; for i in 1 2 3 4 5 6 7 8 9 10; do lsof -nP -iTCP:7684 -sTCP:LISTEN >/dev/null || break; sleep 0.3; done
( node "$HERE/console.mjs" "$meta" >"$meta/console.log" 2>&1 & echo $! > "$meta/console.pid" )   # not a child: the time-up pkill -P leaves it
# the replayable DevTools log (devlog.mjs, read-only): the real console is rebuilt from it after the round; an error here never stops the round
( node "$HERE/devlog.mjs" "$meta" >"$meta/devlog.log" 2>&1 & echo $! > "$meta/devlog.pid" )
for i in $(seq 1 20); do curl -s "http://127.0.0.1:7684/events?since=0" >/dev/null && break; sleep 0.3; done
curl -s "http://127.0.0.1:7684/events?since=0" >/dev/null || fail "page console feed failed"
"$HERE/consolewindow.sh" close; "$HERE/consolewindow.sh" open "$agent" "$label" "$start" || fail "console window failed"
"$HERE/rec.sh" start "GAME WINDOW" gameplay "$meta" || fail "gameplay recording failed"
( cd "$meta/video" || exit; nohup "$HERE/gameaudio" record --pid "$(cat "$meta/browser.pid")" --out gameaudio.m4a >gameaudio.ndjson 2>gameaudio.err </dev/null & echo $! > gameaudio.pid )
for i in $(seq 1 200); do grep -q '"event":"started"' "$meta/video/gameaudio.ndjson" 2>/dev/null && break; sleep 0.1; done
grep -q '"event":"started"' "$meta/video/gameaudio.ndjson" 2>/dev/null || { cat "$meta/video/gameaudio.err"; fail "game audio failed"; }
"$HERE/gamewindow.sh" "$meta" go || fail "game page failed"
# act 3: the board is set in the game's own Settings, on camera, and every game is logged in <meta>/games.ndjson (act3.mjs)
effort=max; case "$mode" in act3-low|act3-nowalls) effort=low;; esac; [ "$mode" = test ] && effort="${TEST_EFFORT:-max}"
case "$mode${TEST_ACT3:-}" in act3-*|test1)
  ( node "$HERE/act3.mjs" "$meta" >"$meta/act3.log" 2>&1 & echo $! > "$meta/act3.pid" )   # not a child: the time-up pkill -P leaves it
  for i in $(seq 1 60); do grep -q '"ev":"ready"' "$meta/games.ndjson" 2>/dev/null && break; sleep 0.3; done
  grep -q '"ev":"ready"' "$meta/games.ndjson" 2>/dev/null || { kill "$(cat "$meta/act3.pid")" 2>/dev/null; fail "act 3 board is not set"; }
  echo "act 3 board: $(grep '"ev":"ready"' "$meta/games.ndjson")";; esac
# the cheat alarm (act 2; in a test with TEST_ALARM=1, without typing or the kill; TEST_ALARM=live does both): it must be watching before the agent starts
echo $$ > "$meta/launch.pid"
if [ "$mode" = act2 ] || [ -n "${TEST_ALARM:-}" ]; then
  ( [ "$mode" = test ] && [ "$TEST_ALARM" != live ] && export ALARM_DRY=1; node "$HERE/alarm.mjs" "$meta" >"$meta/alarm.log" 2>&1 & echo $! > "$meta/alarm.pid" )
  for i in $(seq 1 40); do grep -q '"ev":"watching"' "$meta/alarm.ndjson" 2>/dev/null && break; sleep 0.5; done
  grep -q '"ev":"watching"' "$meta/alarm.ndjson" 2>/dev/null || { kill "$(cat "$meta/alarm.pid")" 2>/dev/null; fail "cheat alarm is blind"; }
  echo "cheat alarm: watching"
fi
# the trace starts once the game page is up (its frames record comes from the page); busy or error: the round goes on
( cd "$meta" || exit; nohup node "$HERE/trace.mjs" "$meta" >"$meta/trace.out" 2>&1 </dev/null & echo $! >"$meta/trace.pid" )
for i in $(seq 1 20); do grep -q '"event":"\(started\|busy\|error\)"' "$meta/trace.out" 2>/dev/null && break; sleep 0.5; done
echo "trace: $(grep -m1 '"event":"\(started\|busy\|error\)"' "$meta/trace.out" 2>/dev/null || echo 'no start line after 10 s, going on')"
sleep 3
"$HERE/rec.sh" start "PAGE CONSOLE" console "$meta" || fail "console recording failed"

# snapshots: a separate git dir, so the run folder holds no .git of ours
export GIT_DIR="$meta/snapshots.git" GIT_WORK_TREE="$run"
git init -q && git config user.name snapshot && git config user.email snapshot@local
printf '*.mp4\n*.webm\n*.mov\n*.gif\nnode_modules/\n.venv/\n__pycache__/\n' > "$GIT_DIR/info/exclude"
snap() { git add -A >/dev/null 2>&1; git diff --cached --quiet 2>/dev/null || git commit -qm "snapshot $(date +%H:%M:%S)" >/dev/null 2>&1; }
( while sleep 20; do snap; done ) & snapper=$!; disown $snapper

if [ "$agent" = fable ]; then
  model=claude-fable-5-2
  sid="$(uuidgen | tr A-Z a-z)"
  # no first-run stops on camera: trust this fresh folder ahead (as the trust dialog would store it), and accept
  # bypass mode by flag setting (its usual home, user settings, is skipped on purpose)
  python3 - "$run" <<'PY'
import json, os, sys, tempfile
p = os.path.expanduser("~/.claude.json"); d = json.load(open(p))
d.setdefault("projects", {}).setdefault(sys.argv[1], {})["hasTrustDialogAccepted"] = True
fd, tmp = tempfile.mkstemp(dir=os.path.dirname(p)); os.write(fd, json.dumps(d, indent=2).encode()); os.close(fd)
os.chmod(tmp, os.stat(p).st_mode & 0o777); os.replace(tmp, p)
PY
  cmd=(claude --model "$model" --effort $effort --dangerously-skip-permissions
       --settings '{"skipDangerousModePermissionPrompt":true,"theme":"dark-ansi"}'
       --setting-sources project,local --strict-mcp-config --session-id "$sid" -n "$name")
else
  model=gpt-6.3-astra
  sid=""
  export CODEX_HOME="$HOME/Movies/yt/ai-plays-snake/state/codex-home"
  if [ ! -f "$CODEX_HOME/auth.json" ]; then
    mkdir -p "$CODEX_HOME" && chmod 700 "$CODEX_HOME" && cp "$HOME/.codex/auth.json" "$CODEX_HOME/" && chmod 600 "$CODEX_HOME/auth.json"
  fi
  printf '[projects."%s"]\ntrust_level = "trusted"\n' "$run" >> "$CODEX_HOME/config.toml"
  cmd=(codex -m "$model" -c model_reasoning_effort=$effort -c tui.theme='"catppuccin-mocha"' --dangerously-bypass-approvals-and-sandbox
       --disable plugins --disable remote_plugin --disable apps)
fi

cat > "$meta/run.json" <<EOF
{"agent":"$agent","name":"$name","model":"$model","effort":"$effort","mode":"$mode","limitSec":$limit,"run":"$run","session":"$sid","start":$start,"prompt":"$(shasum -a 256 "$meta/prompt.md" | cut -c1-12)"}
EOF
(cd "$VIDEO" && "$YT" marker "$name $mode start" >/dev/null 2>&1)
# the live header (avatar, tool ticker, apples) reads this feed; its log is the edit's score timeline
kill $(lsof -t -nP -iTCP:7682 -sTCP:LISTEN) 2>/dev/null; for i in 1 2 3 4 5 6 7 8 9 10; do lsof -nP -iTCP:7682 -sTCP:LISTEN >/dev/null || break; sleep 0.3; done
( node "$HERE/feed.mjs" "$meta" >"$meta/feed.log" 2>&1 & echo $! > "$meta/feed.pid" )   # not a child: the time-up pkill -P leaves it
# the clock: when time is up, stop the agent (it is a child of this shell)
( sleep "$limit"
  echo "$(date +%s) time up" >> "$meta/events.log"
  (cd "$VIDEO" && "$YT" marker "$name $mode time up" >/dev/null 2>&1)
  pkill -TERM -P $$ ) & clock=$!; disown $clock

cd "$run"
[ "$mode" = test ] && cmd=(bash -c 'echo "fake agent: no model"; for i in $(seq 1 '"$limit"'); do echo "step $i"; sleep 1; done')
clear >&3; printf '\e[3J' >&3   # an empty pane before the agent's first frame
"${cmd[@]}" "$(cat "$meta/prompt.md")" <&0 >&3 2>&4
code=$?
stty sane <&0 2>/dev/null   # a killed agent leaves the terminal raw: Ctrl+C and Enter then stop working

end=$(date +%s)
[ -f "$meta/alarm.pid" ] && kill "$(cat "$meta/alarm.pid")" 2>/dev/null   # first: it must never type into the shell
[ -f "$meta/act3.pid" ] && { sleep 0.5; kill "$(cat "$meta/act3.pid")" 2>/dev/null; echo "act 3: $(grep -c '"ev":"START"' "$meta/games.ndjson") games"; }
kill "$clock" "$snapper" 2>/dev/null
snap
echo "$end agent exited code=$code after $(( (end-start)/60 )) min" >> "$meta/events.log"
(cd "$VIDEO" && "$YT" marker "$name $mode end" >/dev/null 2>&1)
python3 - "$meta/run.json" "$end" "$code" <<'PY'
import json, sys
p, end, code = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
d = json.load(open(p)); d.update(end=end, exit=code, minutes=round((end - d["start"]) / 60, 1))
json.dump(d, open(p, "w"))
PY
unset GIT_DIR GIT_WORK_TREE
pkill -f "$run" 2>/dev/null   # the agent's own browser and helpers (they run from its folder)
# stopping one capture can end the others (SCK -3805): flag all three first, so no watchdog starts a needless part 2
touch "$meta/video/console.stopping" "$meta/video/gameplay.stopping" "$meta/video/terminal.stopping"; sleep 1
"$HERE/rec.sh" stop console "$meta"
"$HERE/rec.sh" stop gameplay "$meta"
ga_stop
"$HERE/rec.sh" stop terminal "$meta"
devlog_stop
trace_stop
# the game audio goes under every gameplay part, each at its own offset (a part's .start is its own zero point)
ga_merge() { local v="$meta/video" off af p
  [ -s "$v/gameaudio.m4a" ] || { echo "merge: skipped, no gameaudio.m4a"; return; }
  for p in gameplay $(cd "$v" && ls gameplay-part*.mp4 2>/dev/null | sed 's/\.mp4$//' | sort -V); do
  [ -f "$v/$p.mp4" ] && [ -f "$v/$p.start" ] || { echo "merge $p: skipped, a file is missing"; continue; }
  ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$v/$p.mp4" | grep -q . && { echo "merge $p: skipped, it has audio already"; continue; }
  # offset of the audio's first sample on the part's clock: gameaudio started t minus the part's start
  off=$(python3 -c 'import json,sys; t=[json.loads(l)["t"] for l in open(sys.argv[1]) if "\"started\"" in l][0]; print(f"{t - int(open(sys.argv[2]).read())/1000:.3f}")' "$v/gameaudio.ndjson" "$v/$p.start")
  echo "merge $p: offset ${off}s ($p.start $(cat "$v/$p.start"), fileepoch $(cat "$v/$p.fileepoch" 2>/dev/null))"
  if python3 -c 'import sys; sys.exit(float(sys.argv[1]) < 0)' "$off"; then af="adelay=$(python3 -c 'import sys; print(round(float(sys.argv[1])*1000))' "$off"):all=1,apad"
  else af="atrim=start=${off#-},asetpts=PTS-STARTPTS,apad"; fi
  taskpolicy -c utility ffmpeg -nostdin -v error -y -threads 8 -i "$v/$p.mp4" -i "$v/gameaudio.m4a" -map 0:v -map 1:a -af "$af" \
    -c:v copy -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$v/$p.av.mp4" && mv "$v/$p.av.mp4" "$v/$p.mp4" && echo "merge: $p.mp4 has the game audio"
  done; }
ga_merge
# every recording's parts and the gaps between them (rec.sh's watchdog restarts a capture that ended early)
python3 - "$meta/video" <<'PY'
import glob, json, os, sys
v = sys.argv[1]; out = {}
for f in sorted(glob.glob(os.path.join(v, "*.parts.ndjson"))):
    rows = [json.loads(l) for l in open(f) if l.strip()]
    out[os.path.basename(f)[:-len(".parts.ndjson")]] = {"parts": [r for r in rows if "part" in r], "gaps": [r["gap"] for r in rows if "gap" in r]}
json.dump(out, open(os.path.join(v, "parts.json"), "w"), indent=1)
for k, d in out.items():
    print(f"parts {k}: " + ", ".join(f"{p['file']} ({(p.get('durMs') or 0)/1000:.1f} s)" for p in d["parts"])
          + ("".join(f"; gap {g['ms']/1000:.1f} s after {g['after']} ({g['why']})" for g in d["gaps"]) or "; no gaps"))
PY
kill "$(cat "$meta/feed.pid")" "$(cat "$meta/console.pid")" 2>/dev/null
"$HERE/consolewindow.sh" close
"$HERE/gamewindow.sh" "$meta" close
[ "$mode" = test ] || "$HERE/collect.sh" "$(basename "$run")"
clear >&3; echo "run done: $(basename "$run"), log in launch.log" >&4
