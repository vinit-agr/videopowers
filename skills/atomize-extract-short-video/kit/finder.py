#!/usr/bin/env python3
"""The finder's kit: everything that is not judgment. SH = the shorts folder of one long video.

    finder.py prepare <video folder> [--into NAME] [--test] [--auto] [--words F] [--video F] [--footage F]
                      [--sync F] [--script F] [--research F ...] [--face auto|motion|opencv|centre] [--workspace DIR]
    finder.py sentences SH          numbered sentences: SH/sentences.md and sentences.json
    finder.py words SH S065 [S070]  every word of those sentences with its start time, for trims by time
    finder.py fix SH "old" "new" [--at S065|501.9] [--heard] [--note TEXT]
                                    fix a misheard word in SH/words.json; recorded in SH/fixes.json
    finder.py check SH              check every candidate in SH/candidates.json: SH/check.json, candidates.md
    finder.py fresh SH [--ids ...]  the fresh viewer's input: SH/fresh-viewer/clips.md and payoffs.md
    finder.py pick SH [--ids C01,C04] [--backups C09,C12] [--redo] [--dry-run]
    finder.py previews SH [--ids ...]
    finder.py review SH             SH/review/index.html
    finder.py drop SH <id> --reason TEXT [--by user|finder]
    finder.py use SH <id>           a backup (B2) or a passing candidate (C14) becomes a pick
    finder.py approve SH [--auto]   approve every pick; writes the approved line in index.md
    finder.py index SH              rewrite index.md from picks.json

prepare finds the inputs (the talking-head-explainer-pipeline layout, the mg-setup layout, or the paths given),
makes a 480p working copy and notes where the face sits.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parent
sys.path.insert(0, str(KIT))
import clips as CL  # noqa: E402
import ledger  # noqa: E402
import media  # noqa: E402
import paths  # noqa: E402
import records as R  # noqa: E402
import review  # noqa: E402
import words as W  # noqa: E402

LEDGER_CLOSE = 0.4  # content-word overlap with a used clip that is worth a look


class Stop(Exception):
    pass


def load_ctx(sh: Path) -> dict:
    sh = Path(sh).resolve()
    inp = R.read_json(sh / "inputs.json")
    if not inp or inp.get("kit") != paths.KIT_NAME:
        raise Stop(f"{sh} is not a finder folder: run finder.py prepare first")
    return inp


# ---------------------------------------------------------------- prepare

def cmd_prepare(a) -> int:
    vd = Path(a.folder).resolve()
    if not vd.is_dir():
        raise Stop(f"no folder {vd}")
    into = a.into or ("shorts-test" if a.test else "shorts")
    try:
        sh = paths.shorts_dir(vd, into)
    except ValueError as e:
        raise Stop(str(e))
    if a.test and sh.name == "shorts":
        raise Stop("a test run never writes into a folder named shorts; use --into shorts-test")
    if sh.exists() and not sh.is_dir():
        raise Stop(f"{sh} is a file; pick another folder with --into")
    if sh.exists() and any(sh.iterdir()):
        old = R.read_json(sh / "inputs.json", {}) or {}
        if old.get("kit") != paths.KIT_NAME:
            raise Stop(f"{sh} exists and was not made by this kit; pick another folder with --into")
    if media.need_tools():
        raise Stop(f"needs {' and '.join(media.need_tools())} on PATH")
    flags = {k: getattr(a, k) for k in ("words", "video", "footage", "sync", "script")}
    flags["research"] = a.research
    inp = paths.resolve_inputs(vd, flags)
    bad = paths.missing_inputs(inp)
    if bad:
        raise Stop("missing inputs:\n  " + "\n  ".join(bad))
    ws_note = ""
    if a.workspace:
        ws = Path(a.workspace).resolve()
        if not (ws / "videopowers.md").is_file():
            raise Stop(f"no videopowers.md in {ws}")
    else:
        ws, ws_note = paths.locate_workspace(vd)
    keys = paths.workspace_keys(ws)
    settings = paths.load_settings(keys)
    sh.mkdir(parents=True, exist_ok=True)

    vinfo = media.probe(Path(inp["video"]))
    picture = Path(inp["footage"] or inp["video"])
    pinfo = media.probe(picture) if inp["footage"] else vinfo
    audio = picture if pinfo["audio"] else Path(inp["video"])
    if not (pinfo["audio"] or vinfo["audio"]):
        raise Stop("neither the footage nor the video has sound")
    words = W.load_words(Path(inp["words"]))
    notes = []
    words, lost = reapply_fixes(words, R.read_json(sh / "fixes.json", []) or [])
    R.write_json(sh / "words.json", words)
    notes += lost
    qa = vd / "transcript" / "alignment.md"
    if qa.is_file():
        differs = [ln for ln in qa.read_text(errors="replace").splitlines() if "DIFFERS" in ln.upper()]
        notes.append(f"transcript QA found: {qa} ({len(differs)} line(s) marked DIFFERS): read it before mapping"
                     if differs else f"transcript QA found: {qa}: read it before mapping")
    if abs(words[-1]["e"] - pinfo["duration"]) > 5 and words[-1]["e"] > pinfo["duration"]:
        notes.append(f"the words run to {words[-1]['e']:.1f} s but the picture is {pinfo['duration']:.1f} s long: "
                     "check they are on the same timeline")
    sync = []
    if inp["sync"]:
        sync = paths.parse_sync(json.loads(Path(inp["sync"]).read_text()), pinfo["fps"], pinfo["duration"])
        if not inp["footage"]:
            notes.append("lip-sync shifts are for the clean footage and there is none: they are recorded, not applied")
        if not sync:
            notes.append("the lip-sync file holds no shifts (only measurements?): none applied")
    R.write_json(sh / "sync.json", sync)

    work = sh / "work" / "working-480p.mp4"
    old = R.read_json(sh / "inputs.json", {}) or {}
    src_key = {"picture": paths.posix(picture), "audio": paths.posix(audio), "mtime": picture.stat().st_mtime}
    if work.is_file() and old.get("work_source") == src_key:
        print(f"working copy: kept {work}")
    else:
        print(f"working copy: making {work} from {picture.name} (a few minutes for a long 4K file)")
        media.working_copy(picture, audio, work, pinfo["fps"])
    face = make_face(work, pinfo["duration"], a.face)
    R.write_json(sh / "face.json", face)
    black = black_for(sh, work, src_key)
    if black:
        notes.append(f"the picture is black in {len(black)} stretch(es) (SH/black.json): check warns about a piece "
                     "that holds one")

    data = {"kit": paths.KIT_NAME, "video": vd.name, "video_folder": paths.posix(vd), "shorts": paths.posix(sh),
            "layout": inp["layout"], "inputs": {k: inp[k] for k in ("words", "video", "footage", "sync", "script",
                                                                       "research")},
            "picture_from": "footage" if inp["footage"] else "video", "audio_from": paths.posix(audio),
            "fps": pinfo["fps"], "duration": pinfo["duration"], "size": [pinfo["width"], pinfo["height"]],
            "workspace": keys, "settings": settings, "test": bool(a.test),
            "auto": bool(a.auto or settings["finder"].get("auto_approve")), "work": paths.posix(work), "work_source": src_key,
            "prepared": R.today(), "notes": notes}
    R.write_json(sh / "inputs.json", data)
    print(f"shorts folder: {paths.posix(sh)}")
    print(f"layout: {inp['layout']}; picture from the {data['picture_from']}; {len(words)} words; "
          f"{len(sync)} lip-sync stretches; face by {face['method']} at x {face['x']}")
    print(f"workspace: {keys['root'] or 'none (neutral defaults, no used-clips list)'}")
    if ws_note:
        print(ws_note)
    print(f"clips: {settings['clips']['min']} to {settings['clips']['max']}, {settings['clips']['backups']} backups"
          + ("; auto-approve on" if data["auto"] else ""))
    for n in notes:
        print(f"note: {n}")
    return 0


def black_for(sh: Path, work: Path, src_key: dict, fresh: bool = False) -> list[dict]:
    """The black stretches of the working copy, kept in SH/black.json for the source it was made from."""
    f = sh / "black.json"
    old = R.read_json(f, {}) or {}
    if not fresh and old.get("source") == src_key:
        return old.get("stretches") or []
    if not Path(work).is_file():
        return []
    stretches = media.black_stretches(Path(work))
    R.write_json(f, {"source": src_key, "stretches": stretches})
    return stretches


def reapply_fixes(words: list[dict], fixes: list[dict]) -> tuple[list[dict], list[str]]:
    """Apply the recorded word fixes to a fresh copy of the words (prepare rewrites words.json). Returns the
    words and a note for every fix whose old words are no longer there."""
    lost = []
    for f in fixes:
        at = W.fix_location(words, f)
        if at is None:
            if not W.find_phrase(words, f.get("new", ""), *_near(words, float(f.get("at", 0)))):
                lost.append(f"word fix \"{f.get('old')}\" -> \"{f.get('new')}\" at {W.fmt_t(float(f.get('at', 0)))} "
                            "no longer matches the words: check it, and fix again if needed")
            continue
        words = W.apply_fix(words, at[0], at[1], f["new"])
    return words, lost


def _near(words: list[dict], t: float, slack: float = 2.0) -> tuple[int, int]:
    idx = [i for i, w in enumerate(words) if abs(w["s"] - t) <= slack]
    return (idx[0], idx[-1]) if idx else (0, -1)


def make_face(work: Path, duration: float, method: str) -> dict:
    if method == "centre":
        return {"method": "centre", "x": 0.5, "y": 0.4, "readings": []}
    if method in ("auto", "opencv"):
        try:
            import cv2  # noqa: F401
            return media.face_opencv(work, duration)
        except ImportError:
            if method == "opencv":
                raise Stop('OpenCV is not installed: run with uv run --with "opencv-python-headless<5" python3 ...')
    return media.face_motion(work, duration)


# ---------------------------------------------------------------- sentences

def cmd_sentences(a) -> int:
    sh = Path(a.sh).resolve()
    load_ctx(sh)
    words = R.read_json(sh / "words.json")
    sents = W.sentences(words)
    R.write_json(sh / "sentences.json", sents)
    (sh / "sentences.md").write_text(W.sentences_md(sents))
    print(f"{len(sents)} sentences: {sh / 'sentences.md'}")
    return 0


def _sentence_span(sents: list[dict], ref: str) -> tuple[int, int]:
    try:
        return CL._sentence_range(ref, sents)
    except CL.PieceError as e:
        raise Stop(str(e))


def cmd_words(a) -> int:
    sh = Path(a.sh).resolve()
    load_ctx(sh)
    words = R.read_json(sh / "words.json")
    sents = R.read_json(sh / "sentences.json")
    if not sents:
        raise Stop("no sentences.json: run finder.py sentences SH first")
    ref = a.first if not a.last else f"{a.first}-{a.last}"
    i0, i1 = _sentence_span(sents, ref)
    for s in sents:
        if s["i1"] < i0 or s["i0"] > i1:
            continue
        print(f"{s['id']}: " + " ".join(f"{words[i]['w']}@{words[i]['s']:.2f}" for i in range(s["i0"], s["i1"] + 1)))
    print('trim with {"sentences": "S012-S015", "start": <a word\'s time>} (from that word to the end of the range)')
    return 0


def cmd_fix(a) -> int:
    sh = Path(a.sh).resolve()
    load_ctx(sh)
    words = R.read_json(sh / "words.json")
    sents = R.read_json(sh / "sentences.json") or W.sentences(words)
    lo, hi = 0, len(words) - 1
    if a.at:
        if a.at.upper().startswith("S"):
            lo, hi = _sentence_span(sents, a.at.upper())
        else:
            lo, hi = _near(words, float(a.at))
    hits = W.find_phrase(words, a.old, lo, hi)
    if not hits:
        raise Stop(f"\"{a.old}\" is not in the words" + (f" near {a.at}" if a.at else ""))
    if len(hits) > 1:
        where = ", ".join(W.fmt_t(words[i]["s"]) for i, _ in hits)
        raise Stop(f"\"{a.old}\" is said {len(hits)} times ({where}): pass --at with the sentence id or the time")
    i, j = hits[0]
    at = words[i]["s"]
    words = W.apply_fix(words, i, j, a.new)
    R.write_json(sh / "words.json", words)
    fixes = R.read_json(sh / "fixes.json", []) or []
    fixes.append({"at": at, "old": a.old, "new": a.new, "heard": bool(a.heard), "note": a.note or "",
                  "date": R.today()})
    R.write_json(sh / "fixes.json", fixes)
    new_sents = W.sentences(words)
    R.write_json(sh / "sentences.json", new_sents)
    (sh / "sentences.md").write_text(W.sentences_md(new_sents))
    print(f"fixed at {W.fmt_t(at)}: \"{a.old}\" -> \"{a.new}\"; sentences rewritten")
    if len(new_sents) != len(sents):
        print(f"note: the fix changed the sentence count ({len(sents)} -> {len(new_sents)}): sentence ids after "
              f"{W.fmt_t(at)} moved, so check every candidate that names them")
    if not a.heard:
        print("note: not checked by ear, so every clip holding it carries a caveat to check it; "
              "record the evidence in the content map")
    return 0


# ---------------------------------------------------------------- check

def _state(sh: Path):
    inp = load_ctx(sh)
    words = R.read_json(sh / "words.json")
    sents = R.read_json(sh / "sentences.json")
    if not sents:
        raise Stop("no sentences.json: run finder.py sentences SH first")
    cf = sh / "candidates.json"
    if not cf.is_file():
        raise Stop(f"no {cf}: write the candidates first (REF/finding.md)")
    data = json.loads(cf.read_text())
    cands = data.get("candidates") if isinstance(data, dict) else data
    fresh = R.read_json(sh / "fresh-viewer.json", {}) or {}
    return inp, words, sents, cands, fresh


def run_check(sh: Path) -> tuple[list[dict], dict]:
    inp, words, sents, cands, fresh = _state(sh)
    settings = inp["settings"]
    seen = set()
    results = []
    for c in cands:
        cid = str(c.get("id"))
        r = CL.check_candidate(c, words, sents, settings, fresh)
        if cid in seen:
            r["fails"].append("id: used twice")
            r["pass"] = False
        seen.add(cid)
        results.append(r)
    by = {x["id"]: x for x in results}
    for cid, others in CL.near_copies(results).items():
        r = by[cid]
        shares = "; ".join(CL.overlap_note(r, by[o]) for o in others)
        r["warnings"].append(f"overlaps {', '.join(others)} ({shares}): pick at most one; each is the other's "
                             "alternative")
    black = (R.read_json(sh / "black.json", {}) or {}).get("stretches") or []
    for r in results:
        r["warnings"] += CL.black_in_pieces(r.get("pieces") or [], black)
    fixes = R.read_json(sh / "fixes.json", []) or []
    for r in results:
        for line in CL.fix_caveats(r.get("pieces") or [], fixes):
            r["warnings"].append(f"holds a {line}: the caveat goes on its card")
    led = (inp.get("workspace") or {}).get("ledger")
    used = ledger.recent(Path(led), inp["video"], 400) if led else []
    for r in results:
        if not r.get("text"):
            continue
        for u in used:
            if CL.similarity(r["text"], u["text"]) >= LEDGER_CLOSE:
                r["warnings"].append(f"close to used clip {u['row_id']} ({u['hook_title']}): set repeat_of if it is the same idea")
    return results, {str(c.get("id")): c for c in cands}


def cmd_check(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    if not (sh / "black.json").is_file() and inp.get("work"):
        black_for(sh, Path(inp["work"]), inp.get("work_source") or {})
    results, cands = run_check(sh)
    picks = R.load_picks(sh)
    slim = [{k: v for k, v in r.items() if k != "pieces"} | {"pieces": [{x: p[x] for x in ("start", "end", "cut_in",
            "cut_out")} for p in r.get("pieces") or []]} for r in results]
    R.write_json(sh / "check.json", {"checked": R.today(), "results": slim})
    (sh / "candidates.md").write_text(R.candidates_md(results, cands, picks))
    if picks["picks"] or picks["backups"]:
        refresh(sh, results, cands, picks)
    n_pass = sum(1 for r in results if r.get("pass"))
    for r in results:
        head = f"{r['id']} {'PASS' if r.get('pass') else 'FAIL'}"
        if r.get("duration_s") is not None:
            head += f" {r['duration_s']:.2f} s"
        if r.get("total") is not None:
            head += f" {r['total']}/15"
        print(head + f"  {r.get('hook_title', '')}")
        for f in r["fails"]:
            print(f"    fail: {f}")
        for w in r["warnings"]:
            print(f"    check: {w}")
    chosen, aside = CL.distinct(results, inp["settings"])
    mn = inp["settings"]["clips"]["min"]
    hit, n_titles = CL.audience_titles(results, inp["settings"]["hook"].get("audience_words") or [])
    if n_titles >= 3 and hit == n_titles:
        print("note: every passing title uses an audience word: vary them, not every title needs one")
    line = f"{n_pass} of {len(results)} pass"
    if aside:
        line += f"; {len(chosen)} distinct after near copies are set aside ({', '.join(sorted(aside))})"
    if len(chosen) < mn:
        line += f"; under the minimum of {mn}: look for gap candidates now, before pick (REF picking.md)"
    print(f"{line}. {sh / 'candidates.md'}")
    return 0


def refresh(sh: Path, results: list[dict], cands: dict, picks: dict) -> None:
    """Update the clip.json of every current pick and backup (merged, other keys kept)."""
    inp = load_ctx(sh)
    words = R.read_json(sh / "words.json")
    face = R.read_json(sh / "face.json", {}) or {}
    sync = R.read_json(sh / "sync.json", []) or []
    fresh = R.read_json(sh / "fresh-viewer.json", {}) or {}
    fixes = R.read_json(sh / "fixes.json", []) or []
    by = {r["id"]: r for r in results}
    for role, ids in (("pick", picks["picks"]), ("backup", picks["backups"])):
        for i in ids:
            cand = R.candidate_of(picks, i)
            r = by.get(cand)
            if not r or not r.get("pieces"):
                print(f"warning: {i} ({cand}) no longer resolves; drop it or fix its candidate")
                continue
            if not r.get("pass"):
                print(f"warning: {i} ({cand}) no longer passes: {'; '.join(r['fails'])}")
            R.write_clip(sh, i, role, R.clip_record(r, cands[cand], words, inp, face, sync, fresh, fixes))


# ---------------------------------------------------------------- fresh viewer input

def cmd_fresh(a) -> int:
    sh = Path(a.sh).resolve()
    results, cands = run_check(sh)
    words = R.read_json(sh / "words.json")
    want = set(_ids(a.ids))
    judged = R.read_json(sh / "fresh-viewer.json", {}) or {}
    out = sh / "fresh-viewer"
    out.mkdir(exist_ok=True)
    clips_md = ["# Clips", "", "Each clip: the line on screen from the first frame, then the spoken words. Nothing else.", ""]
    if want or judged:
        clips_md[-1:-1] = ["", "A re-test: this file holds only the clips to test again. Update only their entries in "
                           "fresh-viewer.json and keep every other entry as it is.", ""]
    pay_md = ["# Payoffs", "", "Open this only after every clip has its `learned` line.", ""]
    n = 0
    missing = sorted(want - {r["id"] for r in results})
    if missing:
        raise Stop(f"not candidates: {', '.join(missing)}")
    # the clips this run tests: the --ids, or without them every passing clip the fresh viewer has not judged in
    # its current form (an unchanged clip keeps its verdict). A clip already judged counts as a re-test.
    tested = [r for r in results if r.get("pieces") and not [f for f in r["fails"] if not f.startswith("fresh viewer")]
              and (r["id"] in want if want else (judged.get(r["id"]) or {}).get("hash") != r["fresh_hash"])]
    retests = count_retests(sh, {r["id"] for r in tested})
    for r in tested:
        c = cands[r["id"]]
        h = r["fresh_hash"]
        clips_md += [f"## {r['id']} (hash {h})", "", f"On screen: {c.get('hook_title', '')}", "",
                     "Spoken:", ""]
        for k, p in enumerate(r["pieces"], 1):
            text = W.display_text([words[i]["w"] for i in range(p["i0"], p["i1"] + 1)])
            clips_md += [("[cut] " if k > 1 else "") + text, ""]
        pay_md += [f"## {r['id']}", "", f"The finder's intended payoff: \"{c.get('payoff', '')}\"", ""]
        n += 1
    (out / "clips.md").write_text("\n".join(clips_md))
    (out / "payoffs.md").write_text("\n".join(pay_md))
    print(f"{n} clips for the fresh viewer: {out / 'clips.md'} (then {out / 'payoffs.md'}); "
          f"it writes {sh / 'fresh-viewer.json'}" + (" (a re-test: it keeps the other entries)" if want or judged else ""))
    if retests:
        print("re-tests: " + ", ".join(f"{i} {k} of {MAX_RETESTS}" for i, k in sorted(retests.items())))
    return 0


MAX_RETESTS = 2


def count_retests(sh: Path, want: set) -> dict:
    """Count a re-test for each wanted clip the fresh viewer has already judged (a first test is free), at most
    MAX_RETESTS each, in SH/fresh-viewer/retests.json. Stops before counting when any clip is over the limit."""
    judged = R.read_json(sh / "fresh-viewer.json", {}) or {}
    f = sh / "fresh-viewer" / "retests.json"
    done = R.read_json(f, {}) or {}
    again = sorted(i for i in want if i in judged)
    over = [i for i in again if done.get(i, 0) >= MAX_RETESTS]
    if over:
        raise Stop(f"{', '.join(over)}: already re-tested {MAX_RETESTS} times. Drop the clip, or show the user the "
                   f"fresh viewer's concerns and ask; do not test it again.")
    for i in again:
        done[i] = done.get(i, 0) + 1
    if again:
        f.parent.mkdir(exist_ok=True)
        f.write_text(json.dumps(done, indent=2) + "\n")
    return {i: done[i] for i in again}


# ---------------------------------------------------------------- pick

def _ids(s) -> list[str]:
    if not s:
        return []
    if isinstance(s, list):
        s = ",".join(s)
    return [x.strip().upper() for x in s.split(",") if x.strip()]


def cmd_pick(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    results, cands = run_check(sh)
    by = {r["id"]: r for r in results}
    picks = R.load_picks(sh)
    ids, bks = _ids(a.ids), _ids(a.backups)
    if a.dry_run:
        return pick_dry_run(results, inp["settings"], ids, bks)
    if (picks["picks"] or picks["backups"]) and not (ids or bks or a.redo):
        refresh(sh, results, cands, picks)
        R.write_index(sh, inp, picks)
        (sh / "candidates.md").write_text(R.candidates_md(results, cands, picks))
        print(f"kept the existing picks ({', '.join(picks['picks'])}) and backups ({', '.join(picks['backups'])}); "
              "updated their files. Use --redo to pick again.")
        return 0
    note = ""
    if not ids:
        ids, auto_b, note = CL.propose(results, inp["settings"])
        bks = bks or auto_b
    for i in ids + bks:
        if i not in by:
            raise Stop(f"{i} is not a candidate")
        if not by[i].get("pass"):
            raise Stop(f"{i} does not pass: {'; '.join(by[i]['fails'])}")
    if len(ids) > paths.HARD_MAX_CLIPS:
        raise Stop(f"{len(ids)} picks; at most {paths.HARD_MAX_CLIPS}")
    if set(ids) & set(bks):
        raise Stop("a clip cannot be a pick and a backup")
    mx = inp["settings"]["clips"]["max"]
    if len(ids) > mx:
        print(f"note: {len(ids)} picks is above the workspace maximum of {mx}")
    if not note and len(ids) < inp["settings"]["clips"]["min"]:
        n_pass = sum(1 for r in results if r.get("pass"))
        note = (f"{len(ids)} picks, under the minimum of {inp['settings']['clips']['min']}: {n_pass} of "
                f"{len(results)} candidates passed the bar. The bar is never lowered.")
    # earlier folders of this run that are no longer picks or backups go away (dropped ones stay in dropped/)
    keep = set(ids)
    picks["picks"] = ids
    picks["backups"] = [R.backup_id_for(picks, c) for c in bks]
    keep |= set(picks["backups"])
    for d in sh.iterdir():
        if d.is_dir() and (d / "clip.json").is_file() and d.name.split("-")[0] not in keep:
            import shutil
            shutil.rmtree(d)
    picks["note"] = note
    picks["approved"] = None
    R.save_picks(sh, picks)
    refresh(sh, results, cands, picks)
    R.write_index(sh, inp, picks)
    (sh / "candidates.md").write_text(R.candidates_md(results, cands, picks))
    print(f"picks: {', '.join(ids) or 'none'}")
    print(f"backups: {', '.join(f'{b} ({R.candidate_of(picks, b)})' for b in picks['backups']) or 'none'}")
    if note:
        print(f"note: {note}")
    return 0


def pick_dry_run(results: list[dict], settings: dict, ids: list[str], bks: list[str]) -> int:
    """What pick would hand over, without writing anything."""
    chosen, aside = CL.distinct(results, settings)
    n_pass = sum(1 for r in results if r.get("pass"))
    by = {r["id"]: r for r in results}
    print(f"dry run, nothing written. {n_pass} of {len(results)} pass; {len(chosen)} distinct after near copies"
          + (" (set aside, each an alternative to its twin: "
             + ", ".join(f"{k} for {v}, {CL.overlap_note(by[k], by[v])}" for k, v in sorted(aside.items())) + ")"
             if aside else ""))
    if ids:
        by = {r["id"]: r for r in results}
        bad = [i for i in ids + bks if not (by.get(i) or {}).get("pass")]
        print(f"picks: {', '.join(ids)}\nbackups: {', '.join(bks) or 'none'}")
        if bad:
            print(f"note: {', '.join(bad)} do not pass: pick would refuse them")
        return 0
    p, b, note = CL.propose(results, settings)
    print(f"picks: {', '.join(p) or 'none'}\nbackups: {', '.join(b) or 'none'}")
    if note:
        print(f"note: {note}")
    return 0


# ---------------------------------------------------------------- previews and review

def cmd_previews(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    picks = R.load_picks(sh)
    ids = _ids(a.ids) or picks["picks"] + picks["backups"]
    sync = R.read_json(sh / "sync.json", []) or [] if inp.get("picture_from") == "footage" else []
    mw = int(inp["settings"]["captions"].get("max_words", 4))
    for i in ids:
        f = R.find_folder(sh, i)
        if not f or f.parent != sh:
            raise Stop(f"{i}: no clip folder (pick it first)")
        c = R.read_json(f / "clip.json")
        out = sh / "previews" / f"{i}.mp4"
        media.preview(Path(inp["work"]), out, c["pieces"], c["words"], c.get("hook_title", ""),
                      (c.get("face") or {}).get("x", 0.5), sync, float(inp.get("fps") or 30), mw)
        R.update_clip(f, preview=f"previews/{i}.mp4")
        print(f"{i}: {out}")
    return 0


def cmd_review(a) -> int:
    sh = Path(a.sh).resolve()
    load_ctx(sh)
    print(review.build(sh))
    return 0


def _after_change(sh: Path, inp: dict, picks: dict, cleared: bool) -> None:
    R.save_picks(sh, picks)
    R.write_index(sh, inp, picks)
    if (sh / "check.json").is_file() and (sh / "candidates.json").is_file():
        res = R.read_json(sh / "check.json")["results"]
        cands = {str(c.get("id")): c for c in (R.read_json(sh / "candidates.json") or {}).get("candidates", [])}
        (sh / "candidates.md").write_text(R.candidates_md(res, cands, picks))
    review.build(sh)
    if cleared:
        print("the earlier approval no longer holds: approve again when the set is right")


def cmd_drop(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    picks = R.load_picks(sh)
    i = a.id.upper()
    if i not in picks["picks"] + picks["backups"]:
        raise Stop(f"{i} is not a pick or a backup")
    for lst in (picks["picks"], picks["backups"]):
        if i in lst:
            lst.remove(i)
    picks["dropped"].append({"id": i, "candidate": R.candidate_of(picks, i), "reason": a.reason, "by": a.by,
                             "date": R.today()})
    f = R.find_folder(sh, i)
    if f:
        R.update_clip(f, status="dropped", drop_reason=a.reason, approved=None)
        (sh / "dropped").mkdir(exist_ok=True)
        f.rename(sh / "dropped" / f.name)
    cleared = bool(picks.get("approved"))
    picks["approved"] = None
    _after_change(sh, inp, picks, cleared)
    print(f"dropped {i}. picks: {', '.join(picks['picks'])}")
    return 0


def cmd_use(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    picks = R.load_picks(sh)
    i = a.id.upper()
    if i in picks["picks"]:
        raise Stop(f"{i} is already a pick")
    if len(picks["picks"]) >= paths.HARD_MAX_CLIPS:
        raise Stop(f"already {paths.HARD_MAX_CLIPS} picks: drop one first")
    as_backup = next((b for b in picks["backups"] if R.candidate_of(picks, b) == i), None)
    if as_backup:
        raise Stop(f"{i} is backup {as_backup}: use SH {as_backup}")
    if i in picks["backups"]:
        picks["backups"].remove(i)
        picks["picks"].append(i)
        f = R.find_folder(sh, i)
        R.update_clip(f, role="pick", status="picked")
    else:
        results, cands = run_check(sh)
        r = next((x for x in results if x["id"] == i), None)
        if not r or not r.get("pass"):
            raise Stop(f"{i} is not a passing candidate" + (f": {'; '.join(r['fails'])}" if r else ""))
        res_by = {x["id"]: x for x in results}
        twins = [p for p in picks["picks"] if (res_by.get(R.candidate_of(picks, p)) or {}).get("pieces")
                 and CL.overlap_share(r["pieces"], res_by[R.candidate_of(picks, p)]["pieces"]) > CL.OVERLAP_SAME]
        if twins:
            print(f"note: {i} shares most of its seconds with pick {', '.join(twins)}: drop that one unless the "
                  "user wants both")
        picks["picks"].append(i)
        R.save_picks(sh, picks)
        refresh(sh, results, cands, picks)
        print(f"make its preview: finder.py previews SH --ids {i}")
    cleared = bool(picks.get("approved"))
    picks["approved"] = None
    _after_change(sh, inp, picks, cleared)
    print(f"{i} is a pick. picks: {', '.join(picks['picks'])}")
    return 0


def cmd_approve(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    picks = R.load_picks(sh)
    if not picks["picks"]:
        raise Stop("no picks to approve")
    results, _ = run_check(sh)
    by = {r["id"]: r for r in results}
    problems = []
    for i in picks["picks"]:
        r = by.get(R.candidate_of(picks, i))
        f = R.find_folder(sh, i)
        if not r or not r.get("pass"):
            problems.append(f"{i} does not pass the checks now")
        elif not f or R.read_json(f / "clip.json", {}).get("hash") != r["hash"]:
            problems.append(f"{i}: clip.json is out of date (run finder.py pick SH)")
        elif not (sh / "previews" / f"{i}.mp4").is_file():
            problems.append(f"{i} has no preview")
    if problems:
        raise Stop("cannot approve:\n  " + "\n  ".join(problems))
    by_who = "auto" if a.auto else "user"
    picks["approved"] = {"by": by_who, "date": R.today()}
    for i in picks["picks"]:
        R.update_clip(R.find_folder(sh, i), status="approved", approved=picks["approved"])
    _after_change(sh, inp, picks, False)
    print(f"approved ({by_who}): {', '.join(picks['picks'])}")
    return 0


def cmd_index(a) -> int:
    sh = Path(a.sh).resolve()
    inp = load_ctx(sh)
    print(R.write_index(sh, inp, R.load_picks(sh)))
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="finder.py", description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("prepare", help="find the inputs, make the working copy, note the face")
    p.add_argument("folder", help="the long video's folder")
    p.add_argument("--into", help="the shorts folder's name inside the video folder (default shorts)")
    p.add_argument("--test", action="store_true", help="a test run (default folder shorts-test)")
    p.add_argument("--auto", action="store_true", help="approve every passing pick without the review stop")
    for k in ("words", "video", "footage", "sync", "script"):
        p.add_argument(f"--{k}")
    p.add_argument("--research", nargs="*", default=[])
    p.add_argument("--face", choices=["auto", "motion", "opencv", "centre"], default="auto")
    p.add_argument("--workspace", help="the folder holding videopowers.md, when it is not above or beside the video "
                   "folder")
    for name, h in (("sentences", "numbered sentences"), ("check", "check every candidate"),
                    ("review", "build the review page"), ("index", "rewrite index.md")):
        s = sub.add_parser(name, help=h)
        s.add_argument("sh")
    s = sub.add_parser("words", help="the words of one sentence or a range, each with its start time")
    s.add_argument("sh")
    s.add_argument("first", help="a sentence id, for example S065")
    s.add_argument("last", nargs="?", help="the last sentence of a range")
    s = sub.add_parser("fix", help="fix a misheard word or words in SH/words.json (recorded in SH/fixes.json)")
    s.add_argument("sh")
    s.add_argument("old", help="the words as transcribed")
    s.add_argument("new", help="the words as said")
    s.add_argument("--at", help="a sentence id or a time in seconds, when the old words are said more than once")
    s.add_argument("--heard", action="store_true", help="the fix was checked by ear: no caveat on the clip cards")
    s.add_argument("--note", help="the evidence for the fix (the script, the clip itself)")
    s = sub.add_parser("fresh", help="write the fresh viewer's input")
    s.add_argument("sh")
    s.add_argument("--ids", help="only these candidates, for a re-test")
    s = sub.add_parser("pick", help="choose the picks and backups (or refresh their files)")
    s.add_argument("sh")
    s.add_argument("--ids")
    s.add_argument("--backups")
    s.add_argument("--redo", action="store_true", help="pick again from scratch")
    s.add_argument("--dry-run", action="store_true", help="show what pick would hand over and write nothing")
    s = sub.add_parser("previews", help="rough 480p previews")
    s.add_argument("sh")
    s.add_argument("--ids")
    s = sub.add_parser("drop", help="drop a pick or backup")
    s.add_argument("sh")
    s.add_argument("id")
    s.add_argument("--reason", required=True)
    s.add_argument("--by", choices=["user", "finder"], default="user")
    s = sub.add_parser("use", help="make a backup or a passing candidate a pick")
    s.add_argument("sh")
    s.add_argument("id")
    s = sub.add_parser("approve", help="approve every pick")
    s.add_argument("sh")
    s.add_argument("--auto", action="store_true", help="record the approval as automatic")
    return ap


def main(argv: list[str] | None = None) -> int:
    a = build_parser().parse_args(argv)
    fn = globals()[f"cmd_{a.cmd}"]
    try:
        return fn(a)
    except (Stop, ValueError, RuntimeError, FileNotFoundError) as e:
        print(f"error: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
