#!/bin/bash
# rec.sh start <window-title> <name> <meta-dir> [audio] | stop <name> <meta-dir> | alive <window-title> | reap
# One OpenScreen window recording. start waits for "Recording started" (30 s max) and leaves a watchdog on it;
# stop sends SIGINT, waits for its "done" line and moves the file to <meta>/video/<name>.mp4.
# alive grabs two stills of the window 2 s apart and fails when they are the same (a frozen view).
# reap kills OpenScreen recorders and ScreenCaptureKit helpers left over from an earlier run (launch.sh, before a run).
#
# Watchdog: ScreenCaptureKit can end a capture on its own (SCK -3805 / -3815: display sleep, two captures started
# together, or for no reason we found), and its helper can hang after it. When the part being recorded ends before
# stop asked for it, the watchdog kills what is left of it and records on at once into <name>-part2.mp4 (part3 ...),
# each part with its own .start epoch, and logs the gap. Parts and gaps: <name>.parts.ndjson (launch.sh folds them
# into video/parts.json). Captures never start within 3 s of each other, across every rec.sh (a shared lock).
set -u
O=/Applications/Openscreen.app/Contents/MacOS/Openscreen   # full path: the brew link breaks Electron
RECDIR="$HOME/Library/Application Support/openscreen/recordings"
LOCK=/private/tmp/ai-plays-snake-rec.lock LAST=/private/tmp/ai-plays-snake-rec.last
GAP_MS=3000
now_ms() { perl -MTime::HiRes=time -e 'printf "%d\n", time*1000'; }
say() { echo "$(date +%H:%M:%S) rec: $*"; }

# one capture start at a time, and 3 s after the last one (any run, any recording)
lock() { local i
  for i in $(seq 1 600); do mkdir "$LOCK" 2>/dev/null && return 0
    # a lock older than 45 s belongs to a rec.sh that died holding it
    [ $(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) )) -gt 45 ] && rmdir "$LOCK" 2>/dev/null
    sleep 0.1; done; return 1; }
unlock() { now_ms > "$LAST"; rmdir "$LOCK" 2>/dev/null; }
spacing() { local last w; last=$(cat "$LAST" 2>/dev/null || echo 0); w=$(( last + GAP_MS - $(now_ms) ))
  [ "$w" -gt 0 ] && sleep "$(perl -e "print $w/1000")"; return 0; }

# launch_part <title> <part> <videodir> [audio]: one OpenScreen process; <part>.start is the epoch ms of its
# "Recording started" line (polled every 0.1 s), the zero point launch.sh lines the game audio up against
launch_part() { local title="$1" part="$2" v="$3" log aud=() i ok=1
  [ "${4:-}" = audio ] && aud=(--system-audio)   # ALL system sound into the file (not per app), so launch.sh leaves it off
  log="$v/$part.ndjson"
  lock || { echo "rec $part: capture lock stuck ($LOCK)"; return 1; }
  spacing
  # the title DISPLAY records the whole screen, with the mouse in the picture (skydive.sh)
  local src=(--window "$title" --cursor editable-overlay); [ "$title" = DISPLAY ] && src=(--display 0 --cursor system)
  nohup "$O" record "${src[@]}" ${aud[@]+"${aud[@]}"} --json >"$log" 2>"$v/$part.err" </dev/null &
  echo $! > "$v/$part.pid"
  for i in $(seq 1 300); do
    grep -q '"Recording started"' "$log" 2>/dev/null && { now_ms > "$v/$part.start"; ok=0; break; }
    grep -q '"success":false' "$log" 2>/dev/null && break
    kill -0 "$(cat "$v/$part.pid")" 2>/dev/null || break
    sleep 0.1
  done
  unlock
  [ $ok = 0 ] && { grep -o '"Recording source: [^"]*"' "$log"; return 0; }
  echo "rec $part did not start:"; cat "$log"; tail -3 "$v/$part.err"; kill "$(cat "$v/$part.pid")" 2>/dev/null; rm -f "$v/$part.pid"; return 1; }

# finish_part <part> <videodir> <wait s>: waits for the "done" line, moves the file to <part>.mp4 and notes the
# part in <base>.parts.ndjson. Without a done line (a killed recorder) it takes the recordings-folder file named
# after the part's start (recording-<epoch ms>.mp4), if OpenScreen left one.
finish_part() { local part="$1" v="$2" w="$3" log f i st dur base
  log="$v/$part.ndjson"; base="${part%-part*}"
  for i in $(seq 1 $((w * 2))); do grep -q '"event":"done"' "$log" 2>/dev/null && break; sleep 0.5; done
  f=$(python3 -c 'import json,sys
for l in open(sys.argv[1]):
  try: d=json.loads(l)
  except: continue
  if d.get("event")=="done" and d.get("screenVideoPath"): print(d["screenVideoPath"])' "$log" 2>/dev/null)
  st=$(cat "$v/$part.start" 2>/dev/null || echo 0)
  if [ -z "$f" ] && [ "$st" != 0 ]; then
    f=$(python3 -c 'import glob,os,sys
st=int(sys.argv[2]); best=None
for p in glob.glob(os.path.join(sys.argv[1],"recording-*.mp4")):
  try: e=int(os.path.basename(p)[10:-4])
  except: continue
  if abs(e-st)<3000 and (best is None or abs(e-st)<best[0]): best=(abs(e-st),p)
print(best[1] if best else "")' "$RECDIR" "$st")
  fi
  rm -f "$v/$part.pid"
  if [ -z "$f" ] || [ ! -f "$f" ]; then
    echo "{\"part\":\"$part\",\"file\":null,\"start\":$st}" >> "$v/$base.parts.ndjson"; echo "rec $part: no file, see $log"; return 1; fi
  # OpenScreen names the file recording-<epoch ms>.mp4: kept as a cross-check of <part>.start
  local b; b=$(basename "$f" .mp4); [ "${b#recording-}" != "$b" ] && echo "${b#recording-}" > "$v/$part.fileepoch"
  mv "$f" "$v/$part.mp4"; [ -f "$f.cursor.json" ] && mv "$f.cursor.json" "$v/$part.cursor.json"
  rm -f "${f%.mp4}.session.json"
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$v/$part.mp4" 2>/dev/null | awk '{printf "%d", $1*1000}')
  echo "{\"part\":\"$part\",\"file\":\"$part.mp4\",\"start\":$st,\"durMs\":${dur:-null}}" >> "$v/$base.parts.ndjson"
  echo "$v/$part.mp4"; }

# Windows are picked by title (OpenScreen: the first window, in its list order, whose title contains the text, any
# case). The game window is titled GAME WINDOW only until the game page loads (then "Snake", which also matches the
# race pane's "ai-plays-snake-rec"), so a restart finds the window by the id it had at start (<name>.winid).
# win_id <title>: the id OpenScreen would pick for <title> now. win_title <title> <id>: a title that picks window <id>
# first now (<title> itself, else the window's current title), or nothing, with the reason on stderr.
sources() { "$O" sources --json 2>/dev/null | grep '"event":"done"'; }
win_id() { sources | python3 -c 'import json,sys
w=json.loads(sys.stdin.read())["sources"]["windows"]; t=sys.argv[1].lower()
print(next((x["id"] for x in w if t in x["name"].lower()), ""))' "$1" 2>/dev/null; }
win_title() { sources | python3 -c 'import json,sys
w=json.loads(sys.stdin.read())["sources"]["windows"]; t, wid = sys.argv[1], sys.argv[2]
first = lambda s: next((x for x in w if s.lower() in x["name"].lower()), None)
me = next((x for x in w if x["id"] == wid), None)
if not me: sys.exit("window %s is not listed (closed, minimized or on another Space)" % wid)
for c in (t, me["name"]):
    f = first(c)
    if c and f and f["id"] == wid: print(c); sys.exit(0)
sys.exit("its title %r picks %r first" % (me["name"], (first(me["name"]) or {}).get("name")))' "$1" "$2"; }

# helpers whose OpenScreen recorder is gone (a hung helper blocks the next capture of that window)
reap_helpers() { local h pp
  for h in $(pgrep -f '^/Applications/Openscreen.app/.*/openscreen-screencapturekit-helper'); do
    pp=$(ps -o ppid= -p "$h" 2>/dev/null | tr -d ' ')
    ps -o command= -p "${pp:-1}" 2>/dev/null | grep -q 'Openscreen record' && continue
    say "killed orphan capture helper $h (its recorder $pp is gone)"; kill -9 "$h" 2>/dev/null; done; }
# kill_part <pid>: a recorder that ended early but did not exit, and its capture helper
kill_part() { local p="$1" h
  for h in $(pgrep -P "$p" -f '^/Applications/Openscreen.app/.*/openscreen-screencapturekit-helper'); do kill -9 "$h" 2>/dev/null; done
  kill -INT "$p" 2>/dev/null; for h in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$p" 2>/dev/null || return 0; sleep 0.2; done
  kill -9 "$p" 2>/dev/null; }

what="${1:?usage}"
case "$what" in
start)
  title="$2"; name="$3"; meta="$4"; v="$meta/video"; mkdir -p "$v"
  rm -f "$v/$name.stopping" "$v/$name.parts.ndjson"
  : > "$v/$name.winid"; [ "$title" = DISPLAY ] || win_id "$title" > "$v/$name.winid"
  launch_part "$title" "$name" "$v" "${5:-}" || exit 1
  echo "$name" > "$v/$name.cur"
  # the watchdog: run from video/ with relative paths only (launch.sh's pkill -f "$run" matches the meta path in
  # test mode), stdout to launch.log
  v="$(cd "$v" && pwd)"; wl="$(dirname "$v")/launch.log"; [ -f "$wl" ] || wl="$v/$name.watch.log"
  ( cd "$v" && nohup "$0" watch "$title" "$name" "${5:-}" </dev/null >>"$wl" 2>&1 & echo $! > "$v/$name.watch.pid" )
  exit 0;;
watch)
  title="$2"; name="$3"; aud="${4:-}"; v="$PWD"; part=$(cat "$name.cur"); k=1; fails=0; wid=$(cat "$name.winid" 2>/dev/null)
  while :; do
    [ -f "$name.stopping" ] && exit 0
    pid=$(cat "$part.pid" 2>/dev/null || echo)
    why=""
    if grep -q '"event":"done"' "$part.ndjson" 2>/dev/null; then why="done line"
    elif grep -q 'Recording ended early' "$part.ndjson" 2>/dev/null; then why="ended early"
    elif [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then why="recorder exited"; fi
    if [ -n "$why" ]; then
      sleep 0.3; [ -f "$name.stopping" ] && exit 0      # stop asked for it after all
      t=$(now_ms)
      say "$part ended before stop ($why): $(grep -o '"message":"[^"]*"' "$part.ndjson" | grep -v 'Recording source\|Recording started' | tail -2 | tr '\n' ' ' | cut -c1-300)"
      # let it write its done line; a recorder that does not exit in 3 s is killed, helper first
      for i in $(seq 1 30); do grep -q '"event":"done"' "$part.ndjson" 2>/dev/null && break; sleep 0.1; done
      grep -q '"event":"done"' "$part.ndjson" 2>/dev/null || { say "$part: no done line in 3 s, killing recorder $pid"; [ -n "$pid" ] && kill_part "$pid"; }
      reap_helpers
      finish_part "$part" "$v" 5 >/dev/null || say "$part: no file recovered"
      k=$((k + 1)); new="$name-part$k"
      # the window by its id: its title now (checked again on the started part's "Recording source" line)
      try_part() { local tt src; rm -f "$new.ndjson"
        if [ -n "$wid" ]; then tt=$(win_title "$title" "$wid" 2>"$new.why") || return 1; else tt="$title"; fi
        launch_part "$tt" "$new" "$v" "$aud" >/dev/null || return 1
        src=$(grep -o '"Recording source: [^"]*"' "$new.ndjson" | head -1 | sed 's/^"Recording source: //; s/"$//')
        [ -z "$wid" ] || [ "$(win_id "$src")" = "$wid" ] && return 0
        echo "recorded the wrong window ($src), stopped" > "$new.why"; kill_part "$(cat "$new.pid")"; finish_part "$new" "$v" 5 >/dev/null
        rm -f "$new.mp4"; sed -i '' "/\"part\":\"$new\"/d" "$name.parts.ndjson"; return 1; }
      until try_part; do
        fails=$((fails + 1)); say "$new did not start (try $fails): $( [ -s "$new.why" ] && cat "$new.why" || tail -c 300 "$new.ndjson" 2>/dev/null | tr '\n' ' ')"
        [ -f "$name.stopping" ] && exit 0; [ $fails -ge 10 ] && { say "$name: giving up after 10 tries"; exit 1; }
        sleep 3; done
      echo "$new" > "$name.cur"
      # the gap runs from the old part's last frame (its .start + its length) to the new part's start
      old_end=$(python3 -c 'import json,sys
d=[json.loads(l) for l in open(sys.argv[2])]; d=[x for x in d if x.get("part")==sys.argv[3] and x.get("durMs")]
print(int(open(sys.argv[1]).read()) + d[-1]["durMs"] if d else sys.argv[4])' "$part.start" "$name.parts.ndjson" "$part" "$t" 2>/dev/null || echo "$t")
      gap=$(( $(cat "$new.start") - old_end ))
      echo "{\"gap\":{\"after\":\"$part\",\"before\":\"$new\",\"fromMs\":$old_end,\"toMs\":$(cat "$new.start"),\"ms\":$gap,\"why\":\"$why\"}}" >> "$name.parts.ndjson"
      say "$name recording on in $new.mp4, gap $(perl -e "printf '%.1f', $gap/1000") s"
      part="$new"
    fi
    sleep 0.5
  done;;
stop)
  name="$2"; meta="$3"; v="$meta/video"
  [ -f "$v/$name.ndjson" ] || { echo "rec $name: never started"; exit 1; }
  touch "$v/$name.stopping"
  # the watchdog sees the flag within 0.5 s, or after a restart it is in the middle of (30 s at most)
  wp=$(cat "$v/$name.watch.pid" 2>/dev/null)
  if [ -n "$wp" ]; then for i in $(seq 1 80); do kill -0 "$wp" 2>/dev/null || break; sleep 0.5; done; kill "$wp" 2>/dev/null; fi
  rm -f "$v/$name.watch.pid"
  part=$(cat "$v/$name.cur" 2>/dev/null || echo "$name")
  # the watchdog finished this part already and no new one started: nothing is recording
  if grep -q "\"part\":\"$part\",\"file\":\"" "$v/$name.parts.ndjson" 2>/dev/null; then
    say "$name: not recording at stop (the restart after $part never started)"
    python3 -c 'import json,sys
v, name, part, now = sys.argv[1:5]; f = "%s/%s.parts.ndjson" % (v, name)
d = [json.loads(l) for l in open(f) if l.strip()]; p = [x for x in d if x.get("part") == part and x.get("durMs")]
end = p[-1]["start"] + p[-1]["durMs"] if p else int(now)
open(f, "a").write(json.dumps({"gap": {"after": part, "before": None, "fromMs": end, "toMs": int(now), "ms": int(now) - end, "why": "no restart before stop"}}) + "\n")' "$v" "$name" "$part" "$(now_ms)"
  else
    pid="$(cat "$v/$part.pid" 2>/dev/null)"
    [ -n "$pid" ] && kill -INT "$pid" 2>/dev/null
    finish_part "$part" "$v" 60 >/dev/null || { rm -f "$v/$name.cur" "$v/$name.stopping"; echo "rec $part: no file, see $v/$part.ndjson"; exit 1; }
  fi
  rm -f "$v/$name.cur" "$v/$name.stopping"
  n=$(grep -c '"part"' "$v/$name.parts.ndjson" 2>/dev/null); [ "${n:-1}" -gt 1 ] && say "$name: $n parts, see video/parts.json"
  echo "$v/$name.mp4";;
alive)
  title="$2"; t=$(mktemp -d); mkdir -p "$t/video"
  launch_part "$title" a "$t/video" >/dev/null || { rm -rf "$t"; exit 1; }
  sleep 3; kill -INT "$(cat "$t/video/a.pid")" 2>/dev/null; finish_part a "$t/video" 60 >/dev/null || { rm -rf "$t"; exit 1; }
  ffmpeg -v error -ss 0.3 -i "$t/video/a.mp4" -frames:v 1 -f rawvideo -pix_fmt gray - | shasum > "$t/1"
  ffmpeg -v error -sseof -0.3 -i "$t/video/a.mp4" -frames:v 1 -f rawvideo -pix_fmt gray - | shasum > "$t/2"
  if cmp -s "$t/1" "$t/2"; then echo "FROZEN: $title shows the same picture 2 s apart"; rm -rf "$t"; exit 1; fi
  echo "alive: $title"; rm -rf "$t";;
reap)
  # recorders: a live one has its .pid file next to the ndjson on its stdout and no done line there; any other
  # (stopped but not exited, or forgotten) is left over. One whose stdout is not a file is not ours: left alone.
  for p in $(pgrep -f '^/Applications/Openscreen.app/Contents/MacOS/Openscreen record'); do
    out=$(lsof -a -p "$p" -d 1 -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)
    case "$out" in *.ndjson) ;; *) say "recorder $p writes to '${out:-?}': not ours, left alone"; continue;; esac
    if [ -f "${out%.ndjson}.pid" ] && [ "$(cat "${out%.ndjson}.pid")" = "$p" ] && ! grep -q '"event":"done"' "$out"; then
      say "recorder $p is live ($out), left alone"; continue; fi
    say "killed leftover recorder $p ($out)"; kill_part "$p"; done
  reap_helpers
  [ -d "$LOCK" ] && [ $(( $(date +%s) - $(stat -f %m "$LOCK") )) -gt 45 ] && { rmdir "$LOCK"; say "removed a stale capture lock"; }
  exit 0;;
*) echo "usage: rec.sh start|stop|alive|reap"; exit 2;;
esac
