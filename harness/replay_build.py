#!/usr/bin/env python3
"""replay_build.py <transcript.jsonl> <label> <out-script.json> [--from HH:MM:SS] [--to HH:MM:SS]

Turns a Claude Code transcript (JSONL) into a `yt cast demo` script that looks like a Claude Code
terminal session, clearly marked as a replay. Pauses come from the real gaps between events, compressed
(cap 1.5 s, floor 0.2 s). The real local clock time sits on each tool line, dim, at the right.

  python3 replay_build.py <agent>.jsonl "Agent 1 (page-console)" script.json
  cd <video folder> && yt cast demo script.json --video

Rerunnable: run it again when the transcript has grown (then `yt cast demo ... --force`).
Colours are Catppuccin Mocha. Times are local (the machine's timezone).
"""
import json
import os
import re
import sys
import textwrap
import unicodedata
from datetime import datetime

COLS, ROWS = 120, 36
GAP_MIN, GAP_MAX = 0.2, 1.5
LINE_PACE = 0.035

# Catppuccin Mocha
def fg(h): return "\x1b[38;2;%d;%d;%dm" % (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
TEXT, PEACH, GREEN, RED, MAUVE = fg("cdd6f4"), fg("fab387"), fg("a6e3a1"), fg("f38ba8"), fg("cba6f7")
BLUE, YELLOW, TEAL, DIM, SUB = fg("89b4fa"), fg("f9e2af"), fg("94e2d5"), fg("6c7086"), fg("a6adc8")
RST, BOLD = "\x1b[0m", "\x1b[1m"

HOME = os.path.expanduser("~")
USER = os.path.basename(HOME)


# ---------- privacy ----------
SECRET_RES = [
    re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"glpat-[A-Za-z0-9_\-]{10,}"),
    re.compile(r"\bsk-[A-Za-z0-9_\-]{16,}"),
    re.compile(r"\bxox[abprs]-[A-Za-z0-9\-]{10,}"),
    re.compile(r"\bAKIA[0-9A-Z]{12,}"),
    re.compile(r"epidemic_live_[A-Za-z0-9]+"),
    re.compile(r"eyJ[A-Za-z0-9_\-]{8,}\.eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]*"),
    re.compile(r"(?i)\b(bearer|basic|digest)\s+[A-Za-z0-9._~+/=\-]{8,}"),
    re.compile(r"(?i)\b((?:[A-Z0-9_]*)(?:token|api[_-]?key|apikey|secret|passw(?:or)?d|passwd)[A-Z0-9_]*\s*[=:]\s*[\"']?)[^\s\"',;]{6,}"),
]
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
SCRATCH_RE = re.compile(r"/private/tmp/claude-\d+/s/\d+/scratchpad|/tmp/claude-\d+/s/\d+/scratchpad")


def clean(s):
    """Home path to ~, user name out, secrets and emails masked."""
    s = s.replace(HOME, "~")
    s = SCRATCH_RE.sub("/tmp/scratch", s)
    s = re.sub(r"(?i)" + re.escape(USER), "user", s)
    for r in SECRET_RES:
        if r.groups:
            s = r.sub(lambda m: m.group(1) + "****" if m.lastindex else "****", s)
        else:
            s = r.sub("****", s)
    s = EMAIL_RE.sub("****@****", s)
    return s


# ---------- text helpers ----------
ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")
CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def strip_ansi(s): return ANSI_RE.sub("", s)


def cw(ch):
    if unicodedata.combining(ch): return 0
    return 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1


def width(s): return sum(cw(c) for c in strip_ansi(s))


def clip(s, n):
    """Cut a plain string to n columns, with an ellipsis."""
    if width(s) <= n: return s
    out, w = "", 0
    for c in s:
        if w + cw(c) > n - 1: break
        out += c; w += cw(c)
    return out + "…"


def sane(s):
    s = strip_ansi(s.replace("\t", "    ").replace("\r", ""))
    return CTRL_RE.sub("", s)


def wrap(text, n, indent=""):
    out = []
    for para in text.split("\n"):
        if not para.strip():
            out.append(""); continue
        lead = re.match(r"\s*(?:[-*]\s+|\d+[.)]\s+)?", para).group(0)
        sub = indent + " " * len(lead)
        out += textwrap.wrap(para, n, initial_indent="", subsequent_indent=sub, break_long_words=True,
                             break_on_hyphens=False, drop_whitespace=True) or [""]
    return out


# ---------- syntax colour (simple) ----------
KW = set("""const let var function return if else for while of in await async import export from new class
extends try catch finally throw switch case break continue default typeof null true false undefined def
elif None True False lambda pass with as is not and or then fi do done echo local""".split())
TOK = re.compile(r"""(?P<c>//.*|\#.*|<!--.*?-->)|(?P<t></?[A-Za-z][\w-]*)|(?P<s>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(?P<n>\b\d+(?:\.\d+)?\b)|(?P<w>[A-Za-z_$][\w$]*)""")


def colour_code(line, ext):
    if ext in ("md", "txt"):
        if line.startswith("#"): return PEACH + line + RST
        return TEXT + line + RST
    out, pos = "", 0
    for m in TOK.finditer(line):
        out += line[pos:m.start()]
        t = m.group(0)
        if m.group("c"): out += DIM + t + TEXT
        elif m.group("s"): out += GREEN + t + TEXT
        elif m.group("t"): out += BLUE + t + TEXT
        elif m.group("n"): out += PEACH + t + TEXT
        elif t in KW: out += MAUVE + t + TEXT
        else: out += t
        pos = m.end()
    return TEXT + out + line[pos:] + RST


# ---------- transcript ----------
def tz_time(ts):
    return datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone()


def parse_hms(s):
    h, m, sec = (s.split(":") + ["0", "0"])[:3]
    return int(h) * 3600 + int(m) * 60 + int(sec)


def result_text(content):
    """(text, is_image) from a tool_result content."""
    if isinstance(content, str): return content, False
    parts, img = [], False
    for b in content or []:
        if b.get("type") == "text": parts.append(b.get("text", ""))
        elif b.get("type") == "image": img = True
    return "\n".join(parts), img and not parts


def load_events(path):
    """Ordered list of dicts: {kind, t(datetime), ...}. kind: lead, text, tool, result."""
    ev, uses = [], {}
    with open(path) as f:
        for line in f:
            try: d = json.loads(line)
            except ValueError: continue
            typ, ts = d.get("type"), d.get("timestamp")
            if typ not in ("assistant", "user") or not ts: continue
            msg, t = d.get("message") or {}, tz_time(ts)
            c = msg.get("content")
            if typ == "user" and isinstance(c, str):
                m = re.match(r'\s*<teammate-message([^>]*)>(.*?)(?:</teammate-message>|$)', c, re.S)
                if m:
                    w = re.search(r'teammate_id="([^"]*)"', m.group(1))
                    who, body = (w.group(1) if w else "user"), m.group(2).strip()
                else:
                    who, body = "user", c.strip()
                ev.append(dict(kind="lead", t=t, who=who or "user", body=body))
                continue
            if not isinstance(c, list): continue
            for b in c:
                bt = b.get("type")
                if typ == "assistant" and bt == "text" and b.get("text", "").strip():
                    ev.append(dict(kind="text", t=t, text=b["text"].strip()))
                elif typ == "assistant" and bt == "tool_use":
                    e = dict(kind="tool", t=t, name=b["name"], input=b.get("input") or {}, id=b.get("id"))
                    uses[b.get("id")] = e
                    ev.append(e)
                elif typ == "user" and bt == "tool_result":
                    txt, img = result_text(b.get("content"))
                    ev.append(dict(kind="result", t=t, use=uses.get(b.get("tool_use_id")), text=txt, image=img,
                                   error=bool(b.get("is_error"))))
    return ev


# ---------- rendering ----------
class Out:
    def __init__(self):
        self.steps, self.prev, self.first = [], None, None
        self.cur = []

    def flush(self):
        if self.cur:
            self.steps.append({"print": self.cur, "pace": LINE_PACE}); self.cur = []

    def gap(self, t):
        if self.prev is not None:
            g = min(GAP_MAX, max(GAP_MIN, (t - self.prev).total_seconds()))
            self.flush(); self.steps.append({"pause": round(g, 2)})
        self.prev = t

    def line(self, s=""):
        self.cur.append(s)


def stamp(left_plain_w, left, t):
    """Left text + dim clock at the right edge (clock only when there is room)."""
    clock = t.strftime("%H:%M:%S")
    room = COLS - 1 - left_plain_w - len(clock) - 2
    if room < 1: return left
    return left + " " * room + "  " + DIM + clock + RST


def tool_title(e):
    n, i = e["name"], e["input"]
    if n == "Bash":
        d = i.get("description") or (i.get("command", "").strip().split("\n") or [""])[0]
        return n, d
    if n in ("Read", "Write", "Edit", "MultiEdit", "NotebookEdit"):
        return n, i.get("file_path", "")
    if n == "SendMessage":
        return n, "to: %s" % (i.get("to") or i.get("recipient") or "")
    if n in ("Grep", "Glob"):
        return n, i.get("pattern", "")
    return n, json.dumps(i)[:80]


def render_tool(o, e, result=None):
    name, arg = tool_title(e)
    arg = clean(sane(arg))
    title_plain = "⏺ %s(%s)" % (name, arg)
    budget = COLS - 14
    if width(title_plain) > budget:
        arg = clip(arg, budget - width("⏺ %s()" % name))
        title_plain = "⏺ %s(%s)" % (name, arg)
    left = GREEN + "⏺ " + RST + BOLD + TEXT + name + RST + SUB + "(" + RST + TEXT + arg + RST + SUB + ")" + RST
    o.line(stamp(width(title_plain), left, e["t"]))
    i = e["input"]
    if name == "Write":
        body = clean(sane(i.get("content", ""))).split("\n")
        ext = os.path.splitext(i.get("file_path", ""))[1].lstrip(".")
        n = len(body)
        o.line(DIM + "  ⎿  " + RST + SUB + "Wrote %d lines to %s" % (n, os.path.basename(clean(i.get("file_path", "")))) + RST)
        for k, ln in enumerate(body[:12]):
            o.line(DIM + "     %3d " % (k + 1) + RST + colour_code(clip(ln, COLS - 12), ext))
        if n > 12: o.line(DIM + "     … +%d lines" % (n - 12) + RST)
    elif name in ("Edit", "MultiEdit"):
        pairs = [(i.get("old_string", ""), i.get("new_string", ""))] if name == "Edit" else \
            [(x.get("old_string", ""), x.get("new_string", "")) for x in i.get("edits", [])]
        lines = []
        for old, new in pairs:
            lines += [("-", l) for l in clean(sane(old)).split("\n")] + [("+", l) for l in clean(sane(new)).split("\n")]
        o.line(DIM + "  ⎿  " + RST + SUB + "Updated %s" % os.path.basename(clean(i.get("file_path", ""))) + RST)
        for sign, l in lines[:10]:
            o.line("     " + (RED if sign == "-" else GREEN) + clip("%s %s" % (sign, l), COLS - 8) + RST)
        if len(lines) > 10: o.line(DIM + "     … +%d lines" % (len(lines) - 10) + RST)
    elif name == "SendMessage":
        m = i.get("message") if isinstance(i.get("message"), str) else i.get("content")
        m = m if isinstance(m, str) else json.dumps(m)
        show_block(o, clean(sane(m)).split("\n"), 3, wrap_text=True)
    # results
    if result is not None and name not in ("Write", "Edit", "MultiEdit", "SendMessage"):
        if result["image"]:
            pass
        elif name == "Read":
            n = len([l for l in result["text"].split("\n") if l.strip()])
            if n: o.line(DIM + "  ⎿  " + RST + SUB + "Read %d lines" % n + RST)
        else:
            txt = clean(sane(result["text"])).rstrip("\n")
            if txt.strip():
                lines = [l for l in txt.split("\n")]
                show_block(o, lines, 3, err=result["error"])
            else:
                o.line(DIM + "  ⎿  (No content)" + RST)
    o.line()


def show_block(o, lines, n, err=False, wrap_text=False):
    if wrap_text:
        lines = [w for l in lines for w in (wrap(l, COLS - 8) if l.strip() else [""])]
    shown = lines[:n]
    col = RED if err else SUB
    for k, l in enumerate(shown):
        pre = "  ⎿  " if k == 0 else "     "
        o.line(DIM + pre + RST + col + clip(l, COLS - 6) + RST)
    if len(lines) > n:
        o.line(DIM + "     … +%d lines" % (len(lines) - n) + RST)


def build(path, label, t_from=None, t_to=None):
    ev = load_events(path)
    def sec(e): return e["t"].hour * 3600 + e["t"].minute * 60 + e["t"].second
    ev = [e for e in ev if (t_from is None or sec(e) >= t_from) and (t_to is None or sec(e) <= t_to)]
    if not ev: raise SystemExit("no events in that range")
    t0, t1 = ev[0]["t"], ev[-1]["t"]
    date = t0.strftime("%Y-%m-%d")
    o = Out()
    rule = PEACH + "━" * (COLS - 2) + RST
    head = "REPLAY · rebuilt from the agent's transcript · %s · %s %s–%s" % (
        clean(label), date, t0.strftime("%H:%M"), t1.strftime("%H:%M"))
    o.line(rule)
    for l in wrap(head, COLS - 4):
        o.line(PEACH + BOLD + "  " + l + RST)
    o.line(DIM + "  Not a live recording. Timing is the real clock, long waits are cut short." + RST)
    o.line(DIM + "  Right edge: when the tool call really ran." + RST)
    o.line(rule)
    o.line()
    o.prev = None
    # pair results with their tool calls: print the call and its result together, at the result's time
    done = set()
    results = {id(e["use"]): e for e in ev if e["kind"] == "result" and e["use"]}
    for e in ev:
        k = e["kind"]
        if k == "result":
            if id(e["use"]) in done or e["use"] is None: continue
            # result whose call is outside the range
            continue
        if k == "lead":
            o.gap(e["t"])
            who = e["who"]
            body = clean(sane(e["body"])).split("\n")
            o.line(PEACH + "❯ " + RST + DIM + "message from %s" % who + RST)
            show_block(o, [l for l in body if l.strip()], 5, wrap_text=True)
            o.line()
        elif k == "text":
            o.gap(e["t"])
            txt = clean(sane(e["text"])).replace("**", "")
            txt = re.sub(r"\[([^\]]+)\]\(https?://[^)]*\)", r"\1", txt)
            lines = wrap(txt, COLS - 4)
            for j, l in enumerate(lines):
                o.line((TEXT + "⏺ " if j == 0 else "  ") + TEXT + l + RST)
            o.line()
        elif k == "tool":
            o.gap(e["t"])
            r = results.get(id(e))
            if r is not None:
                # the call shows first, the result after the real wait
                render_tool_split(o, e, r)
            else:
                render_tool(o, e, None)
            done.add(id(e))
    o.flush()
    steps = o.steps + [{"pause": 2.0}]
    return {"name": None, "cols": COLS, "rows": ROWS, "linePace": LINE_PACE, "steps": steps}, (t0, t1, len(ev))


def render_tool_split(o, e, r):
    """Call line first, then a pause for the real wait, then the result."""
    wait = (r["t"] - e["t"]).total_seconds()
    if wait > 1.0:
        # the call is on screen while it runs
        o2 = Out(); o2.prev = None
        render_tool(o2, e, None)
        # drop trailing blank line, print the call, pause, then result part
        call_lines = o2.cur[:-1] if o2.cur and o2.cur[-1] == "" else o2.cur
        for l in call_lines: o.line(l)
        o.flush()
        o.steps.append({"pause": round(min(GAP_MAX, max(GAP_MIN, wait)), 2)})
        o.prev = r["t"]
        # result lines only
        o3 = Out(); render_tool(o3, e, r)
        res_lines = o3.cur[len(call_lines):]
        for l in res_lines: o.line(l)
    else:
        render_tool(o, e, r)


def main(argv):
    args, opts, i = [], {}, 0
    while i < len(argv):
        if argv[i] in ("--from", "--to"):
            opts[argv[i]] = parse_hms(argv[i + 1]); i += 2
        else:
            args.append(argv[i]); i += 1
    if len(args) != 3:
        print(__doc__); return 2
    src, label, out = args
    script, (t0, t1, n) = build(os.path.expanduser(src), label, opts.get("--from"), opts.get("--to"))
    script["name"] = re.sub(r"[^A-Za-z0-9._-]+", "-", os.path.splitext(os.path.basename(out))[0]).strip("-")
    with open(out, "w") as f:
        json.dump(script, f, ensure_ascii=False, indent=1)
    real = (t1 - t0).total_seconds()
    est = sum(s.get("pause", 0) + len(s.get("print", [])) * LINE_PACE for s in script["steps"])
    print("replay_build: %d events, %s to %s (%.0f s real), script %s, about %.0f s of cast" % (
        n, t0.strftime("%H:%M:%S"), t1.strftime("%H:%M:%S"), real, out, est))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
