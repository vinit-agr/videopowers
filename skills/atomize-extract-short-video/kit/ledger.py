#!/usr/bin/env python3
"""The used-clips list: one CSV row per short clip handed over, in the workspace (key `shorts ledger`).
Written only by the kits. SH = a video's shorts folder.

    ledger.py add SH [--test]                   record this run's picks and backups (rows are updated in place)
    ledger.py recent SH [--n 60] [--include-video]   used clips from other videos, newest first
    ledger.py set-status SH --ids C01,C04 --status made|posted [--url U] [--test]
    ledger.py purge SH --status test            remove this video's test rows

Statuses: picked, approved, backup, dropped, made, posted, test. A test run writes only test rows and never
overwrites a real row; `add` refuses a test run in a folder named `shorts`. Rows in made or posted keep their
status when the finder runs again.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import sys
import tempfile
from pathlib import Path

KIT = Path(__file__).resolve().parent
sys.path.insert(0, str(KIT))
import paths  # noqa: E402

COLUMNS = ["row_id", "video", "run", "clip_id", "status", "topic", "hook_title", "payoff", "duration_s", "start",
           "end", "text", "date", "url"]
STATUSES = ["picked", "approved", "backup", "dropped", "made", "posted", "test"]
KEEP = ("made", "posted")
NOT_USED = ("test", "dropped", "backup")


def read_rows(path: Path) -> list[dict]:
    p = Path(path)
    if not p.is_file():
        return []
    with p.open(newline="") as f:
        return [{c: (r.get(c) or "") for c in COLUMNS} for r in csv.DictReader(f)]


def write_rows(rows: list[dict], path: Path) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=p.parent, suffix=".csv")
    with os.fdopen(fd, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        for r in rows:
            w.writerow({c: r.get(c, "") for c in COLUMNS})
    os.replace(tmp, p)


def upsert(path: Path, new: list[dict]) -> int:
    """Add or update rows by row_id. A test row never replaces a real one; a made or posted row keeps its
    status. Returns the number of rows written."""
    table = read_rows(path)
    index = {r["row_id"]: r for r in table}
    n = 0
    for r in new:
        if r.get("status") not in STATUSES:
            raise ValueError(f"unknown status {r.get('status')!r}; use one of {', '.join(STATUSES)}")
        old = index.get(r["row_id"])
        if old is None:
            row = {c: str(r.get(c, "")) for c in COLUMNS}
            table.append(row)
            index[row["row_id"]] = row
            n += 1
            continue
        if r["status"] == "test" and old["status"] != "test":
            continue
        status = old["status"] if old["status"] in KEEP else r["status"]
        for c in COLUMNS:
            if c in r and str(r[c]) != "":
                old[c] = str(r[c])
        old["status"] = status
        n += 1
    write_rows(table, path)
    return n


def recent(path: Path, video: str | None, n: int = 60) -> list[dict]:
    """Used clips (not test, dropped or backup), newest first, leaving out `video`."""
    rows = [r for r in read_rows(path) if r["status"] not in NOT_USED and (video is None or r["video"] != video)]
    rows.sort(key=lambda r: r["date"], reverse=True)
    return rows[:n]


def _ctx(sh: Path) -> tuple[dict, Path | None]:
    f = Path(sh) / "inputs.json"
    if not f.is_file():
        raise FileNotFoundError(f"{f} not found: run finder.py prepare first")
    inp = json.loads(f.read_text())
    led = (inp.get("workspace") or {}).get("ledger")
    return inp, (Path(led) if led else None)


def rows_for_run(sh: Path, inp: dict, test: bool) -> list[dict]:
    """One row per clip folder of this run (picks, backups, dropped)."""
    out = []
    today = dt.date.today().isoformat()
    folders = [d for d in Path(sh).iterdir() if d.is_dir() and (d / "clip.json").is_file()]
    if (Path(sh) / "dropped").is_dir():
        folders += [d for d in (Path(sh) / "dropped").iterdir() if (d / "clip.json").is_file()]
    for d in sorted(folders):
        c = json.loads((d / "clip.json").read_text())
        if d.parent.name == "dropped":
            status = "dropped"
        elif c.get("role") == "backup":
            status = "backup"
        else:
            status = "approved" if c.get("status") == "approved" else "picked"
        if test:
            status = "test"
        pieces = c.get("pieces") or [{}]
        out.append({"row_id": f"{inp['video']}/{c['id']}", "video": inp["video"], "run": Path(sh).name,
                    "clip_id": c["id"], "status": status, "topic": c.get("topic", ""),
                    "hook_title": c.get("hook_title", ""), "payoff": c.get("payoff", ""),
                    "duration_s": c.get("duration_s", ""), "start": pieces[0].get("start", ""),
                    "end": pieces[-1].get("end", ""), "text": c.get("text", ""), "date": today})
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="ledger.py", description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a1 = sub.add_parser("add", help="record this run's clips")
    a1.add_argument("sh")
    a1.add_argument("--test", action="store_true")
    a2 = sub.add_parser("recent", help="used clips from other videos")
    a2.add_argument("sh")
    a2.add_argument("--n", type=int, default=60)
    a2.add_argument("--include-video", action="store_true", help="also list this video's rows")
    a3 = sub.add_parser("set-status", help="set made or posted on rows of this video")
    a3.add_argument("sh")
    a3.add_argument("--ids", required=True)
    a3.add_argument("--status", required=True, choices=STATUSES)
    a3.add_argument("--url", default="")
    a3.add_argument("--test", action="store_true")
    a4 = sub.add_parser("purge", help="remove this video's rows of one status (test only)")
    a4.add_argument("sh")
    a4.add_argument("--status", required=True, choices=["test"])
    a = ap.parse_args(argv)
    try:
        inp, led = _ctx(Path(a.sh))
    except FileNotFoundError as e:
        print(f"error: {e}")
        return 1
    if led is None:
        print("no workspace: there is no used-clips list, so nothing is recorded or compared; this step can be skipped")
        return 0
    sh = Path(a.sh).resolve()
    if a.cmd == "add":
        test = a.test or bool(inp.get("test"))
        if test and sh.name == "shorts":
            print("error: a test run never writes into a folder named shorts; use into shorts-test")
            return 1
        n = upsert(led, rows_for_run(sh, inp, test))
        print(f"{n} rows written to {led}")
    elif a.cmd == "recent":
        rows = recent(led, None if a.include_video else inp["video"], a.n)
        if not rows:
            print("no used clips from other videos yet")
        for r in rows:
            print(f"{r['row_id']}  [{r['status']}] {r['date']}  topic: {r['topic']}  hook: {r['hook_title']}  "
                  f"payoff: {r['payoff']}")
    elif a.cmd == "set-status":
        ids = {f"{inp['video']}/{i.strip()}" for i in a.ids.split(",") if i.strip()}
        rows = read_rows(led)
        n = 0
        for r in rows:
            if r["row_id"] in ids and (r["status"] == "test") == a.test:
                if not a.test:
                    r["status"] = a.status
                if a.url:
                    r["url"] = a.url
                n += 1
        write_rows(rows, led)
        print(f"{n} rows changed")
    elif a.cmd == "purge":
        rows = read_rows(led)
        keep = [r for r in rows if not (r["video"] == inp["video"] and r["status"] == a.status)]
        write_rows(keep, led)
        print(f"{len(rows) - len(keep)} rows removed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
