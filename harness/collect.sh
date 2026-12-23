#!/bin/bash
# After a run: collect.sh <mode-agent>. Copies the agent's full transcript, the snapshot
# history (every player version) and a timeline of tool calls into <run>.meta/collect/.
set -u
META_ROOT="$HOME/Movies/yt/ai-plays-snake/runs"
name="${1:?usage: collect.sh <run-name>, e.g. act1-r1-fable}"
run="/Users/Shared/ai-plays-snake/runs/$name"; [ -d "$run" ] || run="$META_ROOT/$name"
meta="$META_ROOT/$name.meta"; out="$meta/collect"
[ -f "$meta/run.json" ] || { echo "no $meta/run.json"; exit 1; }
mkdir -p "$out/transcript"
agent=$(python3 -c "import json;print(json.load(open('$meta/run.json'))['agent'])")
if [ "$agent" = fable ]; then
  dir="$HOME/.claude/projects/$(echo "$run" | sed 's#[/.]#-#g')"
  cp -p "$dir"/*.jsonl "$out/transcript/" 2>/dev/null || echo "warn: no Claude transcript in $dir"
else
  start=$(python3 -c "import json;print(json.load(open('$meta/run.json'))['start'])")
  find "$HOME/Movies/yt/ai-plays-snake/state/codex-home/sessions" -name '*.jsonl' -newer "$meta/prompt.md" -exec grep -l "$run" {} + 2>/dev/null \
    | while read -r f; do cp -p "$f" "$out/transcript/"; done
  ls "$out/transcript"/*.jsonl >/dev/null 2>&1 || echo "warn: no Codex session found for $run"
fi
GIT_DIR="$meta/snapshots.git" git log --reverse --format='%ad %h %s' --date=format:%H:%M:%S --stat > "$out/versions.txt" 2>/dev/null
GIT_DIR="$meta/snapshots.git" git bundle create "$out/versions.bundle" --all >/dev/null 2>&1
python3 "$(dirname "$0")/timeline.py" "$out/transcript" "$meta/run.json" > "$out/timeline.tsv" 2>"$out/timeline.err" || echo "warn: timeline failed, see $out/timeline.err"
echo "collected into $out"; ls "$out" "$out/transcript"
