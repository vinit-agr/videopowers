#!/usr/bin/env python3
"""Find the content workspace, its ## Shorts keys and settings, and the inputs of one long video.

    paths.py show <video folder> [--words F] [--video F] [--footage F] [--sync F] [--script F] [--research F ...]

`show` prints what the finder would use, and changes nothing.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path, PureWindowsPath

KIT_NAME = "atomize-extract-short-video"

KEYS = {
    "style package": "style_package",
    "shorts settings": "settings",
    "shorts notes": "notes",
    "shorts ledger": "ledger",
    "libraries": "libraries",
    "profile": "profile",
}
DEFAULT_FILES = {"settings": "shorts-settings.json", "notes": "shorts-notes.md", "ledger": "shorts-ledger.csv"}

DEFAULT_SETTINGS = {
    "clips": {"min": 8, "max": 10, "backups": 3},
    "length_s": {"min": 30, "max": 90, "aim": 45},
    "finder": {"auto_approve": False},
    "maker": {"stills_stop": True},
    "captions": {"max_words": 4},
    "hook": {"max_chars": 40, "audience_words": []},
    "platforms": ["youtube-shorts", "instagram-reels", "tiktok", "linkedin"],
}
HARD_MAX_CLIPS = 12
MAX_PIECES = 5


# ---------------------------------------------------------------- workspace

def find_workspace(start: Path) -> Path | None:
    """Walk up from start to the folder that holds videopowers.md; None when there is none."""
    p = Path(start).resolve()
    if p.is_file():
        p = p.parent
    for d in [p, *p.parents]:
        if (d / "videopowers.md").is_file():
            return d
    return None


def _children_with_workspace(folder: Path) -> list[Path]:
    try:
        return sorted(d for d in folder.iterdir() if d.is_dir() and (d / "videopowers.md").is_file())
    except OSError:
        return []


def locate_workspace(start: Path) -> tuple[Path | None, str]:
    """The workspace for a video folder, and a note on how it was found. Walks up first; then looks in the
    folders beside the video folder, then beside its parent, for exactly one that holds videopowers.md.
    With none, or more than one beside it, returns None and a warning that asks for --workspace."""
    p = Path(start).resolve()
    if p.is_file():
        p = p.parent
    up = find_workspace(p)
    if up:
        return up, ""
    for near in (p.parent, p.parent.parent):
        hits = [d for d in _children_with_workspace(near) if d != p]
        if len(hits) == 1:
            return hits[0], (f"workspace found beside the video folder, not above it: {hits[0]} "
                             "(pass --workspace to use another)")
        if len(hits) > 1:
            return None, ("WARNING: several workspaces beside the video folder ("
                          + ", ".join(str(h) for h in hits) + "): none used; pass --workspace <dir>")
    return None, ("WARNING: no workspace found above or beside the video folder: no notes, settings or used-clips "
                  "list. Pass --workspace <dir> (the folder holding videopowers.md) if there is one")


def workspace_keys(root: Path | None) -> dict:
    """The '- name: path' lines under the '## Shorts' heading of videopowers.md that this skill reads, as absolute
    paths (the maker reads the same section). A file with no '## Shorts' heading has its key lines read wherever they
    are. Files with a default name fall back to that name at the top of the workspace."""
    out: dict = {"root": posix(root)}
    if root is None:
        return out
    lines = (Path(root) / "videopowers.md").read_text().splitlines()
    if any(re.match(r"^##\s+shorts\b", l.strip(), re.I) for l in lines):
        section, inside = [], False
        for l in lines:
            if re.match(r"^##\s", l.strip()):
                inside = bool(re.match(r"^##\s+shorts\b", l.strip(), re.I))
            elif inside:
                section.append(l)
        lines = section
    for line in lines:
        m = re.match(r"^- ([a-z -]+):\s*(\S+)", line.strip())
        if m and m.group(1) in KEYS:
            out[KEYS[m.group(1)]] = posix((Path(root) / m.group(2)).resolve())
    for key, name in DEFAULT_FILES.items():
        out.setdefault(key, posix(Path(root) / name))
    return out


def merge(base: dict, over: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if k.startswith("_"):
            continue
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = merge(out[k], v)
        else:
            out[k] = v
    return out


def load_settings(keys: dict) -> dict:
    """The defaults, overridden by the workspace settings file when there is one. Clip count is capped at 12."""
    data: dict = {}
    f = keys.get("settings")
    if f and Path(f).is_file():
        data = json.loads(Path(f).read_text())
    s = merge(DEFAULT_SETTINGS, data)
    c = s["clips"]
    c["max"] = max(1, min(int(c.get("max", 10)), HARD_MAX_CLIPS))
    c["min"] = max(1, min(int(c.get("min", 8)), c["max"]))
    c["backups"] = max(0, min(int(c.get("backups", 3)), 3))
    return s


# ---------------------------------------------------------------- inputs

def _newest(folder: Path, pattern: str) -> Path | None:
    hits = sorted((p for p in folder.glob(pattern) if p.is_file()), key=lambda p: p.stat().st_mtime)
    return hits[-1] if hits else None


def detect_layout(vd: Path) -> tuple[str, dict]:
    """The two known layouts. Returns (name, {words, video, footage, sync, script, research}) with what exists."""
    vd = Path(vd)
    found: dict = {}
    if (vd / "transcript" / "words.json").is_file():
        found["words"] = vd / "transcript" / "words.json"
        clean = vd / "source" / "final-cut.mp4"
        proxy = vd / "motion" / "public" / "footage" / "proxy.mp4"
        render = None
        if (vd / "renders").is_dir():
            masters = [p for pat in ("*master*.mp4", "**/final/*.mp4") for p in (vd / "renders").glob(pat)
                       if p.is_file()]
            render = (max(masters, key=lambda p: p.stat().st_mtime) if masters else None) \
                or _newest(vd / "renders", "*.mp4")
        if clean.is_file():
            found["footage"] = proxy if proxy.is_file() else clean
        found["video"] = render or (clean if clean.is_file() else None)
        if (vd / "analysis" / "lipsync.json").is_file():
            found["sync"] = vd / "analysis" / "lipsync.json"
        if (vd / "source" / "script.md").is_file():
            found["script"] = vd / "source" / "script.md"
        return "talking-head-explainer-pipeline", {k: v for k, v in found.items() if v}
    rem = vd / "remotion"
    if (rem / "src" / "data" / "words.json").is_file():
        found["words"] = rem / "src" / "data" / "words.json"
        if (rem / "public" / "footage.mp4").is_file():
            found["video"] = rem / "public" / "footage.mp4"
            found["footage"] = rem / "public" / "footage.mp4"
        if (vd / "script.md").is_file():
            found["script"] = vd / "script.md"
        return "mg-setup", found
    return "none", {}


def resolve_inputs(vd: Path, flags: dict) -> dict:
    """Explicit flags win over the detected layout. Relative flag paths are read from the video folder.
    Returns {"layout", "words", "video", "footage", "sync", "script", "research": [...]} as strings or None."""
    vd = Path(vd).resolve()
    layout, found = detect_layout(vd)

    def path(v):
        if not v:
            return None
        p = Path(v)
        return (p if p.is_absolute() else vd / p).resolve()
    out: dict = {"layout": layout if found else "none"}
    for k in ("words", "video", "footage", "sync", "script"):
        p = path(flags.get(k)) or found.get(k)
        out[k] = posix(p)
    if flags.get("words") or flags.get("video"):
        out["layout"] = "paths" if not found else out["layout"] + " + paths"
    research = [path(r) for r in flags.get("research") or []]
    if not research:
        for name in ("research.md", "research"):
            if (vd / name).exists():
                research.append(vd / name)
    out["research"] = [posix(r) for r in research if r]
    if not out["video"] and out["footage"]:
        out["video"] = out["footage"]
    return out


def missing_inputs(inp: dict) -> list[str]:
    bad = []
    for k in ("words", "video"):
        if not inp.get(k):
            bad.append(f"{k}: not found (pass --{k})")
        elif not Path(inp[k]).exists():
            bad.append(f"{k}: {inp[k]} does not exist")
    for k in ("footage", "sync", "script"):
        if inp.get(k) and not Path(inp[k]).exists():
            bad.append(f"{k}: {inp[k]} does not exist")
    for r in inp.get("research") or []:
        if not Path(r).exists():
            bad.append(f"research: {r} does not exist")
    return bad


# ---------------------------------------------------------------- lip sync

def parse_sync(data, fps: float, duration: float | None = None) -> list[dict]:
    """Lip-sync shifts as [{"from", "to", "shift_s", "shift_frames", "fps"}]: at timeline time t (from <= t < to)
    show footage time t + shift_s. shift_s is the authoritative value; shift_frames is the same shift counted at
    "fps", the footage's own frame rate (not the short's). Accepts a list or {"shifts": [...]} / {"stretches": [...]},
    items with shift_frames | frames (at the footage's fps) | shift_s | shift (seconds), and an optional "to"
    (default: the next item's from, or the end). Items that only hold a measurement (offset_frames) are not fixes
    and are skipped."""
    fps = float(fps)
    items = data
    if isinstance(data, dict):
        items = data.get("shifts") or data.get("stretches") or data.get("sync") or []
    rows = []
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict) or "from" not in it:
            continue
        if it.get("shift_s") is not None:
            sec = float(it["shift_s"])
        elif it.get("shift") is not None:
            sec = float(it["shift"])
        elif it.get("shift_frames") is not None:
            sec = float(it["shift_frames"]) / fps
        elif it.get("frames") is not None:
            sec = float(it["frames"]) / fps
        else:
            continue
        rows.append({"from": float(it["from"]), "to": it.get("to"), "shift_s": sec})
    rows.sort(key=lambda r: r["from"])
    end = float(duration) if duration else 1e9
    out = []
    for i, r in enumerate(rows):
        to = r["to"]
        if to is None:
            to = rows[i + 1]["from"] if i + 1 < len(rows) else end
        out.append({"from": round(r["from"], 3), "to": round(float(to), 3), "shift_s": round(r["shift_s"], 4),
                    "shift_frames": round(r["shift_s"] * fps, 3), "fps": round(fps, 3)})
    return out


def sync_spans(start: float, end: float, sync: list[dict]) -> list[tuple[float, float, float]]:
    """Split start..end by the sync stretches: [(a, b, shift_s)], shift 0 where no stretch applies."""
    cuts = {start, end}
    for r in sync:
        for t in (r["from"], r["to"]):
            if start < t < end:
                cuts.add(t)
    pts = sorted(cuts)
    out = []
    for a, b in zip(pts[:-1], pts[1:]):
        mid = (a + b) / 2
        sh = next((r["shift_s"] for r in sync if r["from"] <= mid < r["to"]), 0.0)
        out.append((round(a, 3), round(b, 3), sh))
    return out


def shorts_dir(vd: Path, into: str | None) -> Path:
    """VD/<into> (default shorts). Raises ValueError unless into names a folder inside the video folder: no
    absolute path, no drive, no '..' that leaves it, not the video folder itself."""
    vd = Path(vd).resolve()
    name = into or "shorts"
    rel = Path(name)
    if rel.is_absolute() or rel.drive or rel.root or PureWindowsPath(name).drive or name.startswith(("/", "\\")):
        raise ValueError(f"--into must be a folder name inside the video folder, not a path: {name}")
    sh = (vd / rel).resolve()
    if sh == vd or vd not in sh.parents:
        raise ValueError(f"--into must be a folder inside the video folder: {name} leaves {vd}")
    return sh


def posix(p) -> str | None:
    """A path as a string with forward slashes on every system (what the kit stores and prints)."""
    return Path(p).as_posix() if p else None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="paths.py", description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sh = sub.add_parser("show", help="print the workspace keys, settings and inputs the finder would use")
    sh.add_argument("folder", help="the long video's folder")
    for k in ("words", "video", "footage", "sync", "script"):
        sh.add_argument(f"--{k}", dest=f"f_{k}")
    sh.add_argument("--research", nargs="*", default=[])
    a = ap.parse_args(argv)
    vd = Path(a.folder)
    if not vd.is_dir():
        print(f"error: no folder {vd}")
        return 1
    ws, note = locate_workspace(vd)
    keys = workspace_keys(ws)
    if note:
        print(note)
    flags = {k: getattr(a, f"f_{k}") for k in ("words", "video", "footage", "sync", "script")}
    flags["research"] = a.research
    inp = resolve_inputs(vd, flags)
    print(json.dumps({"workspace": keys, "settings": load_settings(keys), "inputs": inp}, indent=2))
    bad = missing_inputs(inp)
    for b in bad:
        print(f"missing: {b}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
