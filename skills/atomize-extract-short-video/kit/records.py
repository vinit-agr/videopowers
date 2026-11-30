"""The files a run leaves in the shorts folder (SH): picks.json, one folder per clip (clip.json, card.md),
candidates.md and index.md. clip.json is always merged, never replaced: keys this kit does not own survive."""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import shutil
import tempfile
from pathlib import Path

import clips as CL

KIT = Path(__file__).resolve().parent
TEMPLATES = KIT.parent / "templates"


def read_json(path: Path, default=None):
    p = Path(path)
    return json.loads(p.read_text()) if p.is_file() else default


def write_json(path: Path, data) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=p.parent, suffix=".json")
    with os.fdopen(fd, "w") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp, p)


def slug(text: str, n: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s[:n].rstrip("-")) or "clip"


def today() -> str:
    return dt.date.today().isoformat()


# ---------------------------------------------------------------- picks.json

def load_picks(sh: Path) -> dict:
    """{"picks": [ids], "backups": [B ids], "bmap": {B id: candidate id}, "dropped": [{id, reason, by, date}],
    "note": str, "approved": {"by", "date"} | None, "next_backup": n}. A B id is never reused."""
    return read_json(Path(sh) / "picks.json", None) or {"picks": [], "backups": [], "bmap": {}, "dropped": [],
                                                       "note": "", "approved": None, "next_backup": 1}


def save_picks(sh: Path, p: dict) -> None:
    write_json(Path(sh) / "picks.json", p)


def candidate_of(p: dict, cid: str) -> str:
    """The candidate behind a pick or backup id (B2 -> C14)."""
    return p.get("bmap", {}).get(cid, cid)


def backup_id_for(p: dict, cand: str) -> str:
    """The B id a candidate already has, else a new one."""
    for b, c in p.setdefault("bmap", {}).items():
        if c == cand:
            return b
    bid = f"B{p.get('next_backup', 1)}"
    p["next_backup"] = p.get("next_backup", 1) + 1
    p["bmap"][bid] = cand
    return bid


# ---------------------------------------------------------------- clip folders

def find_folder(sh: Path, cid: str) -> Path | None:
    for base in (Path(sh), Path(sh) / "dropped"):
        if base.is_dir():
            hits = sorted(d for d in base.glob(f"{cid}-*") if d.is_dir() and (d / "clip.json").is_file())
            if hits:
                return hits[0]
    return None


def clip_record(res: dict, cand: dict, words: list[dict], inp: dict, face: dict, sync: list[dict],
                fresh: dict, fixes: list[dict] | None = None) -> dict:
    """The keys this kit owns in clip.json, from a check result and its candidate."""
    import media
    fps = float(inp.get("fps") or 30)
    pieces = []
    for k, p in enumerate(res["pieces"], 1):
        pieces.append({"n": k, "start": p["start"], "end": p["end"], "cut_in": p["cut_in"], "cut_out": p["cut_out"],
                       "start_frame": int(round(p["cut_in"] * fps)), "end_frame": int(round(p["cut_out"] * fps)),
                       "text": " ".join(words[i]["w"] for i in range(p["i0"], p["i1"] + 1))})
    spans = []
    for p in res["pieces"]:
        for r in sync:
            if r["from"] < p["cut_out"] and r["to"] > p["cut_in"] and r not in spans:
                spans.append(r)
    fv = fresh.get(res["id"]) or {}
    sc = dict(cand.get("scores") or {})
    sc["total"] = res.get("total")
    brief = dict(cand.get("brief") or {})
    brief.setdefault("key_words", [])
    brief.setdefault("payoff_words", [])
    brief.setdefault("graphic_moments", [])
    brief["rule"] = "Make every graphic new for portrait. Never reuse the long video's graphics."
    return {
        "candidate": res["id"], "topic": cand.get("topic", ""), "hook_title": cand.get("hook_title", ""),
        "payoff": cand.get("payoff", ""), "why_alone": cand.get("why_alone", ""),
        "duration_s": res["duration_s"], "fps": fps,
        "sources": {"words": inp["inputs"]["words"], "video": inp["inputs"]["video"],
                    "footage": inp["inputs"].get("footage"), "picture": inp.get("picture_from"),
                    "script": inp["inputs"].get("script"), "research": inp["inputs"].get("research") or []},
        "pieces": pieces, "joins": CL.joins(res["pieces"], words), "sync": spans,
        "words": CL.clip_words(res["pieces"], words), "text": res["text"], "hash": res["hash"],
        "scores": sc, "gates": {**(cand.get("gates") or {}),
                                "kit": {"pass": res["pass"], "fails": res["fails"], "warnings": res["warnings"]}},
        "fresh_viewer": {k: fv.get(k) for k in ("verdict", "learned", "payoff_landed", "reward", "why", "hash")}
        | {"concerns": list(fv.get("concerns") or [])},
        "caveats": CL.caveats_for(res["pieces"], cand, fixes or []),
        "repeat_of": cand.get("repeat_of", ""), "brief": brief, "face": media.face_for(face, res["pieces"]),
    }


def write_clip(sh: Path, cid: str, role: str, record: dict, status: str | None = None) -> Path:
    """Create or update SH/<id>-<slug>/clip.json (merged) and card.md. The folder is renamed when the hook
    title, and so the slug, changes."""
    sh = Path(sh)
    want = sh / f"{cid}-{slug(record.get('hook_title') or record.get('topic') or cid)}"
    old = find_folder(sh, cid)
    if old and old.parent == sh and old != want:
        old.rename(want)
    elif old and old.parent != sh:
        shutil.move(str(old), str(want))
    want.mkdir(parents=True, exist_ok=True)
    f = want / "clip.json"
    data = read_json(f, {}) or {}
    data.update(record)
    data["id"] = cid
    data["role"] = role
    if status:
        data["status"] = status
    data.setdefault("status", "picked" if role == "pick" else "backup")
    write_json(f, data)
    (want / "card.md").write_text(card_md(data))
    return want


def update_clip(folder: Path, **keys) -> dict:
    f = Path(folder) / "clip.json"
    data = read_json(f, {}) or {}
    for k, v in keys.items():
        if v is None:
            data.pop(k, None)
        else:
            data[k] = v
    write_json(f, data)
    (Path(folder) / "card.md").write_text(card_md(data))
    return data


def words_with_cuts(c: dict) -> str:
    """The clip's words for people: piece by piece, with [cut] at every join and split-off hyphen tokens joined."""
    import words as W
    texts = [W.display_text(str(p.get("text") or "").split()) for p in c.get("pieces") or []]
    return " [cut] ".join(t for t in texts if t) or W.display_text(str(c.get("text") or "").split())


def card_md(c: dict) -> str:
    sc = c.get("scores") or {}
    fv = c.get("fresh_viewer") or {}
    pieces = "\n".join(f"{p['n']}. {p['start']:.2f} to {p['end']:.2f} s: {p['text']}" for p in c.get("pieces") or [])
    joins = "\n".join(f"- After piece {j['after_piece']}: skips {j['skipped_s']} s ({j['skipped_words']} words). "
                      f"\"...{j['before']}\" then \"{j['after']}...\". Why: {j['why']}" for j in c.get("joins") or [])
    b = c.get("brief") or {}
    moments = "\n".join(f"  - at \"{m.get('words', '')}\": {m.get('idea', '')}" if isinstance(m, dict) else f"  - {m}"
                        for m in b.get("graphic_moments") or [])
    brief = "\n".join([f"- About: {b.get('about', '')}",
                       f"- Key words: {', '.join(b.get('key_words') or [])}",
                       f"- Payoff words: {', '.join(b.get('payoff_words') or [])}",
                       "- Moments that could use a graphic:" + ("\n" + moments if moments else " none"),
                       f"- {b.get('rule', '')}"])
    if c.get("status") == "approved" and c.get("approved"):
        status = f"approved by {c['approved'].get('by')} on {c['approved'].get('date')}"
    else:
        status = c.get("status", "")
    vals = {"id": c.get("id", ""), "hook_title": c.get("hook_title", ""), "topic": c.get("topic", ""),
            "role": c.get("role", ""),
            "candidate": f" (candidate {c['candidate']})" if c.get("candidate") and c.get("candidate") != c.get("id") else "",
            "status": status, "duration_s": c.get("duration_s", ""), "piece_count": len(c.get("pieces") or []),
            "hook": sc.get("hook", ""), "retain": sc.get("retain", ""), "reward": sc.get("reward", ""),
            "total": sc.get("total", ""),
            "fresh": f"{fv.get('verdict')}: {fv.get('learned') or ''}" if fv.get("verdict") else "not run",
            "why_alone": c.get("why_alone", ""), "payoff": c.get("payoff", ""), "pieces": pieces or "none",
            "joins": joins or "None: one piece.", "brief": brief, "text": words_with_cuts(c),
            "caveats": "\n".join(f"- {x}" for x in c.get("caveats") or []) or "None."}
    out = (TEMPLATES / "card.md").read_text()
    for k, v in vals.items():
        out = out.replace("{{" + k + "}}", str(v))
    return out


# ---------------------------------------------------------------- candidates.md and index.md

def result_of(cid: str, picks: dict) -> str:
    """What became of a candidate: pick, backup B2, pick (as B2), dropped (...), or ''."""
    ids = [cid] + [b for b, c in picks.get("bmap", {}).items() if c == cid]
    for i in ids:
        if i in picks["picks"]:
            return "pick" if i == cid else f"pick (as {i})"
        if i in picks["backups"]:
            return f"backup {i}"
    for d in picks.get("dropped", []):
        if d["id"] in ids:
            return f"dropped ({d.get('reason', '')})"
    return ""


def candidates_md(results: list[dict], cands: dict[str, dict], picks: dict) -> str:
    rows = ["# Candidates", "", "Every candidate, with the kit's result and the reason.", "",
            "| id | topic | hook title | length | hook | retain | reward | total | fresh viewer | result | reason |",
            "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in results:
        c = cands.get(r["id"], {})
        sc = c.get("scores") or {}
        res = result_of(r["id"], picks)
        if not res:
            res = "passed, not picked" if r.get("pass") else "failed"
        why = "; ".join(r["fails"]) if r["fails"] else str(c.get("why_not") or c.get("why_alone") or "")
        cells = [r["id"], c.get("topic", ""), c.get("hook_title", ""), f"{r.get('duration_s', '')}",
                 sc.get("hook", ""), sc.get("retain", ""), sc.get("reward", ""), r.get("total", ""),
                 r.get("fresh", ""), res, why]
        rows.append("| " + " | ".join(str(x).replace("|", "/").replace("\n", " ") for x in cells) + " |")
    return "\n".join(rows) + "\n"


def index_lines(picks: dict) -> list[str]:
    """The closing lines the maker checks. `approved:` is absent until the picks are approved."""
    lines = [f"picks: {', '.join(picks['picks'])}",
             f"backups: {', '.join(picks['backups'])}"]
    ap = picks.get("approved")
    if ap:
        lines.append(f"approved: {ap['by']} {ap['date']}")
    return lines


def parse_index(text: str) -> dict:
    """Read the closing lines back: {"picks": [...], "backups": [...], "approved": (by, date) | None}."""
    out: dict = {"picks": [], "backups": [], "approved": None}
    for line in text.splitlines():
        m = re.match(r"^(picks|backups|approved):\s*(.*)$", line.strip())
        if not m:
            continue
        if m.group(1) == "approved":
            mm = re.match(r"^(user|auto) (\d{4}-\d{2}-\d{2})$", m.group(2).strip())
            out["approved"] = (mm.group(1), mm.group(2)) if mm else None
        else:
            out[m.group(1)] = [x.strip() for x in m.group(2).split(",") if x.strip()]
    return out


def index_md(sh: Path, inp: dict, picks: dict) -> str:
    sh = Path(sh)
    out = [f"# Shorts: {inp.get('video', '')}", "",
           f"Run folder: `{sh.name}`{' (test run)' if inp.get('test') else ''}. Review page: `review/index.html`.", ""]
    out += ["## Inputs", ""]
    for k in ("words", "video", "footage", "sync", "script"):
        v = (inp.get("inputs") or {}).get(k)
        out.append(f"- {k}: {v or 'none'}")
    if (inp.get("inputs") or {}).get("research"):
        out.append(f"- research: {', '.join(inp['inputs']['research'])}")
    out.append(f"- picture for the shorts: {inp.get('picture_from', 'video')}")
    out.append("")

    def row(cid):
        f = find_folder(sh, cid)
        c = read_json(f / "clip.json", {}) if f else {}
        sc = c.get("scores") or {}
        return (f"| {cid} | {c.get('hook_title', '')} | {c.get('topic', '')} | {c.get('duration_s', '')} | "
                f"{sc.get('total', '')} | {f.name if f else ''} |")
    head = ["| id | hook title | topic | length (s) | total | folder |", "|---|---|---|---|---|---|"]
    out += ["## Picks", ""] + head + [row(c) for c in picks["picks"]] + [""]
    bks = picks["backups"]
    out += ["## Backups", ""] + (head + [row(b) for b in bks] if bks else ["None."]) + [""]
    if picks.get("dropped"):
        out += ["## Dropped", ""] + [f"- {d['id']}: {d.get('reason', '')} ({d.get('by', 'user')}, {d.get('date', '')})"
                                     for d in picks["dropped"]] + [""]
    if picks.get("note"):
        out += ["## Note", "", picks["note"], ""]
    ap = picks.get("approved")
    if ap and ap["by"] == "auto":
        out += ["Approved automatically: every passing pick was approved without a review stop.", ""]
    return "\n".join(out + index_lines(picks)) + "\n"


def write_index(sh: Path, inp: dict, picks: dict) -> Path:
    f = Path(sh) / "index.md"
    f.write_text(index_md(sh, inp, picks))
    return f
