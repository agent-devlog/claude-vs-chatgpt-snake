"""timeline.py <transcript dir> <run.json>: one TSV line per tool call (minute into the run, tool, short input).
Reads Claude Code and Codex session JSONL. Used by collect.sh; the edit lines the two runs up by minute."""
import json, sys, pathlib
from datetime import datetime

tdir, runjson = pathlib.Path(sys.argv[1]), sys.argv[2]
start = json.load(open(runjson))["start"]

def ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None

def short(x, n=160):
    s = x if isinstance(x, str) else json.dumps(x, ensure_ascii=False)
    return " ".join(s.split())[:n]

rows = []
for f in sorted(tdir.glob("*.jsonl")):
    for line in f.open():
        try:
            e = json.loads(line)
        except Exception:
            continue
        t = ts(e.get("timestamp", ""))
        if t is None:
            continue
        # Claude Code: assistant message with tool_use blocks
        msg = e.get("message") or {}
        for b in msg.get("content") or [] if isinstance(msg.get("content"), list) else []:
            if b.get("type") == "tool_use":
                rows.append((t, b.get("name"), short(b.get("input"))))
        # Codex: response items that are calls
        p = e.get("payload") or {}
        if p.get("type") in ("function_call", "custom_tool_call", "local_shell_call", "web_search_call"):
            rows.append((t, p.get("name") or p.get("type"), short(p.get("arguments") or p.get("input") or p.get("action") or "")))

print("minute\tclock\ttool\tinput")
for t, name, inp in sorted(rows):
    print(f"{(t - start) / 60:.2f}\t{datetime.fromtimestamp(t).strftime('%H:%M:%S')}\t{name}\t{inp}")
