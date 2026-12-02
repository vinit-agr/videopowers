"""Unit tests for the finder's kit. No ffmpeg needed except in FlowTest, which is skipped without it."""
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KIT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import clips as CL  # noqa: E402
import fixture  # noqa: E402
import ledger  # noqa: E402
import media  # noqa: E402
import paths  # noqa: E402
import records as R  # noqa: E402
import review  # noqa: E402
import words as W  # noqa: E402

SETTINGS = paths.merge(paths.DEFAULT_SETTINGS, {"length_s": {"min": 10, "max": 90, "aim": 20}})


def state():
    words = fixture.make_words()
    return words, W.sentences(words)


def fresh_for(cands, words, sents, **over):
    out = {}
    for c in cands:
        try:
            p = CL.resolve_pieces(c, words, sents)
        except CL.PieceError:
            continue
        out[c["id"]] = {"hash": CL.fresh_hash(c["hook_title"], CL.clip_text(p, words)), "verdict": "pass",
                        "learned": "x", "payoff_landed": True, "reward": 4}
        out[c["id"]].update(over)
    return out


class WordsTest(unittest.TestCase):
    def test_shapes(self):
        base = [{"w": "Hello", "s": 0.1, "e": 0.4}, {"w": "there.", "s": 0.5, "e": 0.9}]
        want = [{"w": "Hello", "s": 0.1, "e": 0.4}, {"w": "there.", "s": 0.5, "e": 0.9}]
        self.assertEqual(W.parse_words(base), want)
        self.assertEqual(W.parse_words([{"word": "Hello", "start": 0.1, "end": 0.4},
                                        {"text": "there.", "start": 0.5, "end": 0.9}]), want)
        eleven = {"words": [{"text": "Hello", "start": 0.1, "end": 0.4, "type": "word"},
                            {"text": " ", "start": 0.4, "end": 0.5, "type": "spacing"},
                            {"text": "there.", "start": 0.5, "end": 0.9, "type": "word"}]}
        self.assertEqual(W.parse_words(eleven), want)
        whisper = {"segments": [{"words": [{"word": " Hello", "start": 0.1, "end": 0.4}]},
                                {"words": [{"word": " there.", "start": 0.5, "end": 0.9}]}]}
        self.assertEqual(W.parse_words(whisper), want)
        deep = {"results": {"channels": [{"alternatives": [{"words": [
            {"word": "hello", "punctuated_word": "Hello", "start": 0.1, "end": 0.4},
            {"word": "there", "punctuated_word": "there.", "start": 0.5, "end": 0.9}]}]}]}}
        self.assertEqual(W.parse_words(deep), want)
        ms = {"words": [{"text": "Hello", "start_ms": 100, "end_ms": 400}, {"text": "there.", "start_ms": 500, "end_ms": 900}]}
        self.assertEqual(W.parse_words(ms), want)
        mg = [{"text": "Hello", "start": 0.1, "end": 0.4, "type": "word"}, {"text": "there.", "start": 0.5, "end": 0.9}]
        self.assertEqual(W.parse_words(mg), want)
        with self.assertRaises(ValueError):
            W.parse_words({"nothing": 1})

    def test_sentences_and_flags(self):
        words, sents = state()
        self.assertEqual(len(sents), len(fixture.SCRIPT))
        self.assertEqual(sents[0]["id"], "S001")
        self.assertEqual(sents[0]["text"], fixture.SCRIPT[0])
        self.assertIn("OPENER", sents[8]["flags"])   # "So never leave..."
        self.assertIn("REF", sents[5]["flags"])      # "That thin layer..."
        self.assertIn("NUM", sents[1]["flags"])      # 20 years
        self.assertNotIn("NUM", sents[10]["flags"])  # "a sharp one" is not a number
        md = W.sentences_md(sents)
        self.assertIn("S022", md)

    def test_gap_splits_unpunctuated(self):
        ws = [{"w": "one", "s": 0, "e": 0.3}, {"w": "two", "s": 0.4, "e": 0.7}, {"w": "three", "s": 3.0, "e": 3.3}]
        self.assertEqual(len(W.sentences(ws)), 2)

    def test_snap(self):
        words, _ = state()
        mid = (words[3]["s"] + words[3]["e"]) / 2
        self.assertEqual(W.snap_start(words, mid), 3)
        self.assertEqual(W.snap_end(words, mid), 3)
        gap = (words[3]["e"] + words[4]["s"]) / 2
        self.assertEqual(W.snap_start(words, gap), 4)
        self.assertEqual(W.snap_end(words, gap), 3)
        a, b = W.cut_points(words, 4, 6)
        self.assertLess(a, words[4]["s"])
        self.assertGreater(a, words[3]["e"])
        self.assertGreater(b, words[6]["e"])

    def test_numbers(self):
        self.assertEqual(W.numbers_in("It costs 15 dollars, about forty five in total, 2,000 or 3.5%"),
                         {15.0, 45.0, 2000.0, 3.5})
        self.assertEqual(W.numbers_in("two hundred and fifty people"), {250.0})
        self.assertIn(10000.0, W.numbers_in("10k views"))
        self.assertEqual(W.numbers_in("the one habit", lone_one=False), set())


class PiecesTest(unittest.TestCase):
    def test_merge_and_duration(self):
        words, sents = state()
        p = CL.resolve_pieces({"pieces": ["S001-S002", "S003"]}, words, sents)
        self.assertEqual(len(p), 1)  # nothing between them: one piece
        self.assertEqual(p[0]["start"], sents[0]["start"])
        self.assertEqual(p[0]["end"], sents[2]["end"])
        self.assertAlmostEqual(CL.duration(p), sents[2]["end"] - sents[0]["start"], places=2)
        p2 = CL.resolve_pieces({"pieces": ["S001", {"sentences": "S003", "why": "x"}]}, words, sents)
        self.assertEqual(len(p2), 2)
        j = CL.joins(p2, words)
        self.assertEqual(j[0]["skipped_words"], len(fixture.SCRIPT[1].split()))
        self.assertEqual(j[0]["why"], "x")

    def test_time_pieces_snap_to_words(self):
        words, sents = state()
        p = CL.resolve_pieces({"pieces": [{"start": words[2]["s"] + 0.05, "end": words[9]["e"] - 0.05}]}, words, sents)
        self.assertEqual((p[0]["i0"], p[0]["i1"]), (2, 9))  # a time inside a word keeps that word
        self.assertEqual(p[0]["start"], words[2]["s"])
        trimmed = CL.resolve_pieces({"pieces": [{"sentences": "S009", "start": sents[8]["start"] + 0.35}]}, words, sents)
        self.assertEqual(words[trimmed[0]["i0"]]["w"], "never")

    def test_order_and_errors(self):
        words, sents = state()
        for bad in (["S005", "S002"], ["S001-S004", "S003"], ["S999"], ["X1"], []):
            with self.assertRaises(CL.PieceError):
                CL.resolve_pieces({"pieces": bad}, words, sents)

    def test_clip_words_times(self):
        words, sents = state()
        p = CL.resolve_pieces({"pieces": ["S001", "S003"]}, words, sents)
        cw = CL.clip_words(p, words)
        self.assertEqual(cw[0]["clip_s"], 0.0)
        first_of_2 = len(fixture.SCRIPT[0].split())
        self.assertAlmostEqual(cw[first_of_2]["clip_s"], p[0]["end"] - p[0]["start"], places=2)


class GateTest(unittest.TestCase):
    def setUp(self):
        self.words, self.sents = state()
        self.cands = fixture.candidates()["candidates"]
        self.fresh = fresh_for(self.cands, self.words, self.sents)

    def check(self, c, fresh=None):
        return CL.check_candidate(c, self.words, self.sents, SETTINGS, self.fresh if fresh is None else fresh)

    def test_fixture_results(self):
        r = {c["id"]: self.check(c) for c in self.cands}
        self.assertTrue(r["C01"]["pass"], r["C01"]["fails"])
        self.assertTrue(r["C02"]["pass"], r["C02"]["fails"])
        self.assertFalse(r["C03"]["pass"])
        self.assertTrue(any("bar is 10" in f for f in r["C03"]["fails"]))
        self.assertTrue(any("as i said" in f for f in r["C04"]["fails"]))
        self.assertTrue(any("number 4" in f for f in r["C05"]["fails"]))

    def test_fresh_viewer(self):
        c = self.cands[0]
        self.assertTrue(any("not run" in f for f in self.check(c, {})["fails"]))
        stale = {"C01": dict(self.fresh["C01"], hash="0000")}
        self.assertTrue(any("stale" in f for f in self.check(c, stale)["fails"]))
        changed = dict(c, hook_title="Most people ruin a pan")
        self.assertTrue(any("stale" in f for f in self.check(changed)["fails"]))
        for over in ({"verdict": "fail"}, {"payoff_landed": False}, {"reward": 2}):
            fv = {"C01": dict(self.fresh["C01"], **over)}
            self.assertFalse(self.check(c, fv)["pass"], over)

    def test_stands_alone_and_faithful(self):
        c = dict(self.cands[0], pieces=["S009-S015"])
        self.assertTrue(any("opens with 'So'" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], pieces=["S001-S002", "S004-S006"])
        self.assertTrue(any("no 'why'" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], hook_title="Ruin your skillet fast")  # a headline may use words never said
        self.assertFalse(any("hook_title" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], hook_title="Ruin a skillet in 3 days")  # but never a number the clip never says
        self.assertTrue(any("hook_title: number 3" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], hook_title="x" * 41)
        self.assertTrue(any("characters" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], payoff="a line never said")
        self.assertTrue(any("payoff" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], gates={"stands_alone": {"pass": False, "why": "it"}})
        fails = self.check(c)["fails"]
        self.assertTrue(any("stands_alone: failed" in f for f in fails))
        self.assertTrue(any("faithful: not judged" in f for f in fails))
        c = dict(self.cands[0], brief={"about": "keeps it for 30 years"})
        self.assertTrue(any("number 30" in f for f in self.check(c)["fails"]))

    def test_length_and_pieces(self):
        c = dict(self.cands[0], pieces=["S001"])
        self.assertTrue(any("length" in f for f in self.check(c)["fails"]))
        many = ["S001", *[{"sentences": f"S{n:03d}", "why": "w"} for n in (3, 5, 7, 11, 13)]]
        self.assertTrue(any("at most 5" in f for f in self.check(dict(self.cands[0], pieces=many))["fails"]))

    def test_warnings(self):
        # piece ends mid-sentence right before "not": the qualifier warning
        s7 = self.sents[6]
        idx_not = next(i for i in range(s7["i0"], s7["i1"] + 1) if self.words[i]["w"] == "not")
        c = dict(self.cands[0], pieces=["S001-S006", {"start": s7["start"], "end": self.words[idx_not - 1]["e"],
                                                       "why": "w"}])
        self.assertTrue(any("'not'" in w for w in self.check(c)["warnings"]))
        c = dict(self.cands[0], pieces=["S006-S008"])  # opens with "That"
        self.assertTrue(any("opens with 'That'" in w for w in self.check(c)["warnings"]))

    def test_scores_bar(self):
        for sc, ok in (((4, 3, 3), True), ((5, 5, 2), False), ((3, 3, 3), False)):
            c = dict(self.cands[0], scores={"hook": sc[0], "retain": sc[1], "reward": sc[2]})
            self.assertEqual(self.check(c)["pass"], ok, sc)

    def test_near_copies_and_propose(self):
        res = [self.check(c) for c in self.cands]
        nc = CL.near_copies(res)
        self.assertIn("C05", nc.get("C02", []))
        settings = paths.merge(SETTINGS, {"clips": {"min": 1, "max": 1, "backups": 1}})
        picks, backups, note = CL.propose(res, settings)
        self.assertEqual(len(picks), 1)
        self.assertEqual(len(backups), 1)
        self.assertEqual(note, "")
        settings = paths.merge(SETTINGS, {"clips": {"min": 8, "max": 10, "backups": 3}})
        picks, backups, note = CL.propose(res, settings)
        self.assertEqual(len(picks), 2)
        self.assertEqual(backups, [])
        self.assertIn("never lowered", note)

    def test_ties_go_nearer_aim(self):
        a = {"id": "C01", "pass": True, "total": 12, "duration_s": 80, "topic": "a",
             "pieces": [{"start": 0, "end": 80}]}
        b = {"id": "C02", "pass": True, "total": 12, "duration_s": 44, "topic": "b",
             "pieces": [{"start": 100, "end": 144}]}
        settings = paths.merge(paths.DEFAULT_SETTINGS, {"clips": {"min": 1, "max": 1, "backups": 1}})
        picks, backups, _ = CL.propose([a, b], settings)
        self.assertEqual(picks, ["C02"])
        self.assertEqual(backups, ["C01"])


class SyncTest(unittest.TestCase):
    def test_shapes(self):
        shifts = {"shifts": [{"from": 10.0, "shift": 0.3667, "frames": 11}, {"from": 20.0, "shift": 0.3, "frames": 9}]}
        got = paths.parse_sync(shifts, 30, 50)
        self.assertEqual(got[0], {"from": 10.0, "to": 20.0, "shift_s": 0.3667, "shift_frames": 11.001, "fps": 30.0})
        self.assertEqual(got[1]["to"], 50.0)
        lst = [{"from": 1, "to": 2, "shift_s": 0.1}]
        self.assertEqual(paths.parse_sync(lst, 30)[0]["shift_frames"], 3.0)
        measured = {"stretches": [{"from": 0, "to": 5, "offset_frames": 4}]}
        self.assertEqual(paths.parse_sync(measured, 30), [])

    def test_seconds_are_authoritative_and_fps_recorded(self):
        """shift_s is the same shift whatever the footage's frame rate; shift_frames is counted at the recorded fps."""
        at60 = paths.parse_sync([{"from": 0, "to": 5, "shift_frames": 12}], 60)[0]
        self.assertEqual((at60["shift_s"], at60["shift_frames"], at60["fps"]), (0.2, 12.0, 60.0))
        at25 = paths.parse_sync([{"from": 0, "to": 5, "shift_s": 0.2}], 25)[0]
        self.assertEqual((at25["shift_s"], at25["shift_frames"], at25["fps"]), (0.2, 5.0, 25.0))
        both = paths.parse_sync([{"from": 0, "shift_s": 0.1, "shift_frames": 99}], 30)[0]
        self.assertEqual((both["shift_s"], both["shift_frames"]), (0.1, 3.0))
        self.assertEqual(paths.sync_spans(0, 5, [at60]), [(0, 5, 0.2)])

    def test_spans(self):
        sync = [{"from": 10.0, "to": 20.0, "shift_s": 0.3, "shift_frames": 9}]
        self.assertEqual(paths.sync_spans(5, 15, sync), [(5, 10.0, 0.0), (10.0, 15, 0.3)])
        self.assertEqual(paths.sync_spans(12, 14, sync), [(12, 14, 0.3)])


class PathsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_pipeline_layout_and_workspace(self):
        vd = fixture.make_video_folder(self.tmp, video=False)
        (vd / "source" / "final-cut.mp4").write_bytes(b"x")
        (vd / "analysis").mkdir()
        (vd / "analysis" / "lipsync.json").write_text("[]")
        inp = paths.resolve_inputs(vd, {})
        self.assertEqual(inp["layout"], "talking-head-explainer-pipeline")
        self.assertTrue(inp["words"].endswith("transcript/words.json"))
        self.assertTrue(inp["footage"].endswith("final-cut.mp4"))
        self.assertTrue(inp["sync"].endswith("lipsync.json"))
        self.assertEqual(paths.missing_inputs(inp), [])
        keys = paths.workspace_keys(paths.find_workspace(vd))
        self.assertTrue(keys["ledger"].endswith("shorts-ledger.csv"))
        s = paths.load_settings(keys)
        self.assertEqual(s["clips"]["max"], 3)
        self.assertEqual(s["length_s"]["max"], 90)

    def test_paths_use_forward_slashes(self):
        vd = fixture.make_video_folder(self.tmp, video=False)
        (vd / "source" / "final-cut.mp4").write_bytes(b"x")
        inp = paths.resolve_inputs(vd, {"research": ["source/script.md"]})
        keys = paths.workspace_keys(paths.find_workspace(vd))
        stored = [v for v in [*inp.values(), *inp["research"], *keys.values()] if isinstance(v, str)]
        self.assertTrue(stored)
        self.assertFalse([v for v in stored if "\\" in v], stored)
        self.assertEqual(paths.posix(Path("a") / "b" / "c.mp4"), "a/b/c.mp4")
        self.assertIsNone(paths.posix(None))

    def test_into_stays_inside_the_video_folder(self):
        vd = self.tmp / "v"
        vd.mkdir()
        self.assertEqual(paths.shorts_dir(vd, None), (vd / "shorts").resolve())
        self.assertEqual(paths.shorts_dir(vd, "shorts-v2"), (vd / "shorts-v2").resolve())
        for bad in (str(self.tmp / "elsewhere"), "..", "../x", "shorts/../../x", ".", "shorts/..", "C:\\x", "/x"):
            with self.assertRaises(ValueError, msg=bad):
                paths.shorts_dir(vd, bad)

    def test_mg_layout_and_flags(self):
        vd = self.tmp / "v"
        (vd / "remotion" / "src" / "data").mkdir(parents=True)
        (vd / "remotion" / "public").mkdir(parents=True)
        (vd / "remotion" / "src" / "data" / "words.json").write_text("[]")
        (vd / "remotion" / "public" / "footage.mp4").write_bytes(b"x")
        inp = paths.resolve_inputs(vd, {})
        self.assertEqual(inp["layout"], "mg-setup")
        self.assertEqual(inp["video"], inp["footage"])
        (vd / "other.json").write_text("[]")
        inp = paths.resolve_inputs(vd, {"words": "other.json"})
        self.assertTrue(inp["words"].endswith("other.json"))
        empty = self.tmp / "e"
        empty.mkdir()
        inp = paths.resolve_inputs(empty, {})
        self.assertEqual(inp["layout"], "none")
        self.assertEqual(len(paths.missing_inputs(inp)), 2)

    def test_keys_only_under_shorts_with_fallback(self):
        ws = self.tmp / "ws"
        ws.mkdir()
        (ws / "videopowers.md").write_text("# w\n\n## Brand\n- shorts notes: brand-notes.md\n\n## Shorts\n"
                                           "- shorts ledger: data/ledger.csv\n\n## Other\n- shorts settings: x.json\n")
        keys = paths.workspace_keys(ws)
        self.assertTrue(keys["ledger"].endswith("data/ledger.csv"))
        self.assertTrue(keys["notes"].endswith("shorts-notes.md"))
        self.assertTrue(keys["settings"].endswith("shorts-settings.json"))
        (ws / "videopowers.md").write_text("# w\n- shorts notes: brand-notes.md\n")
        self.assertTrue(paths.workspace_keys(ws)["notes"].endswith("brand-notes.md"))

    def test_settings_cap_and_no_workspace(self):
        self.assertIsNone(paths.find_workspace(self.tmp))
        s = paths.load_settings(paths.workspace_keys(None))
        self.assertEqual((s["clips"]["min"], s["clips"]["max"]), (8, 10))
        (self.tmp / "s.json").write_text(json.dumps({"clips": {"max": 40, "min": 20}, "_note": "x"}))
        s = paths.load_settings({"settings": str(self.tmp / "s.json")})
        self.assertEqual(s["clips"]["max"], 12)
        self.assertEqual(s["clips"]["min"], 12)

    def test_settings_template_serves_both_skills(self):
        """The template holds the maker's keys too; the finder loads it and keeps its own defaults."""
        tpl = KIT.parent / "templates" / "shorts-settings.json"
        data = json.loads(tpl.read_text())
        for k in ("structure", "reward", "motion", "fix_rounds"):
            self.assertIn(k, data["maker"])
        self.assertIn("note", data["end"])
        s = paths.load_settings({"settings": str(tpl)})
        self.assertEqual((s["clips"]["min"], s["clips"]["max"], s["clips"]["backups"]), (8, 10, 3))
        self.assertEqual(s["length_s"]["aim"], 45)
        self.assertEqual(s["hook"]["max_chars"], 40)
        self.assertFalse(s["finder"]["auto_approve"])
        self.assertNotIn("_about", s)
        self.assertNotIn("_structure", s["maker"])
        doc = (KIT.parent / "references" / "workspace-settings.md").read_text()
        for k in ("maker.structure", "maker.reward", "maker.motion", "end.mode"):
            self.assertIn(k, doc)


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.f = self.tmp / "l.csv"

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def row(self, rid, status, video="v1", date="2026-01-01"):
        return {"row_id": rid, "video": video, "clip_id": rid.split("/")[-1], "status": status, "date": date,
                "hook_title": "h", "text": "t"}

    def test_add_test_rows_and_keep(self):
        ledger.upsert(self.f, [self.row("v1/C01", "picked")])
        ledger.upsert(self.f, [self.row("v1/C01", "test")])
        self.assertEqual(ledger.read_rows(self.f)[0]["status"], "picked")  # test never overwrites a real row
        ledger.upsert(self.f, [self.row("v1/C02", "test")])
        ledger.upsert(self.f, [self.row("v1/C02", "approved")])
        self.assertEqual(ledger.read_rows(self.f)[1]["status"], "approved")
        rows = ledger.read_rows(self.f)
        rows[0]["status"] = "posted"
        ledger.write_rows(rows, self.f)
        ledger.upsert(self.f, [self.row("v1/C01", "picked")])
        self.assertEqual(ledger.read_rows(self.f)[0]["status"], "posted")  # made and posted are kept
        with self.assertRaises(ValueError):
            ledger.upsert(self.f, [self.row("v1/C03", "nonsense")])

    def test_recent(self):
        ledger.upsert(self.f, [self.row("v1/C01", "approved", date="2026-01-02"),
                               self.row("v1/C02", "test"), self.row("v1/B1", "backup"),
                               self.row("v2/C01", "picked", video="v2", date="2026-02-01")])
        self.assertEqual([r["row_id"] for r in ledger.recent(self.f, None)], ["v2/C01", "v1/C01"])
        self.assertEqual([r["row_id"] for r in ledger.recent(self.f, "v2")], ["v1/C01"])


class OutputTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.sh = self.tmp / "shorts"
        self.sh.mkdir()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_index_lines(self):
        p = {"picks": ["C01", "B2"], "backups": ["B1"], "approved": None}
        self.assertEqual(R.index_lines(p), ["picks: C01, B2", "backups: B1"])
        p["approved"] = {"by": "auto", "date": "2026-11-29"}
        self.assertEqual(R.index_lines(p)[-1], "approved: auto 2026-11-29")
        md = R.index_md(self.sh, {"video": "v", "inputs": {}}, dict(p, dropped=[], note="", bmap={}))
        self.assertTrue(md.rstrip().endswith("picks: C01, B2\nbackups: B1\napproved: auto 2026-11-29"))
        got = R.parse_index(md)
        self.assertEqual(got, {"picks": ["C01", "B2"], "backups": ["B1"], "approved": ("auto", "2026-11-29")})
        p["approved"] = None
        self.assertIsNone(R.parse_index(R.index_md(self.sh, {"video": "v", "inputs": {}},
                                                   dict(p, dropped=[], note="", bmap={})))["approved"])

    def test_backup_ids_never_reused(self):
        p = R.load_picks(self.sh)
        self.assertEqual(R.backup_id_for(p, "C09"), "B1")
        self.assertEqual(R.backup_id_for(p, "C12"), "B2")
        self.assertEqual(R.backup_id_for(p, "C09"), "B1")
        self.assertEqual(R.candidate_of(p, "B2"), "C12")
        self.assertEqual(R.candidate_of(p, "C03"), "C03")

    def _record(self):
        words, sents = state()
        c = fixture.candidates()["candidates"][0]
        res = CL.check_candidate(c, words, sents, SETTINGS, fresh_for([c], words, sents))
        inp = {"fps": 30, "picture_from": "footage", "inputs": {"words": "w.json", "video": "v.mp4",
                                                                  "footage": "f.mp4", "script": None, "research": []}}
        sync = [{"from": 0, "to": 5, "shift_s": 0.1, "shift_frames": 3}, {"from": 500, "to": 600, "shift_s": 0.2,
                                                                          "shift_frames": 6}]
        return R.clip_record(res, c, words, inp, {"x": 0.4, "y": 0.3, "method": "motion", "readings": []}, sync,
                             fresh_for([c], words, sents))

    def test_clip_json_merge_keeps_other_keys(self):
        rec = self._record()
        self.assertEqual(len(rec["sync"]), 1)  # only the stretch that touches the clip
        self.assertEqual(rec["pieces"][0]["start_frame"], round(rec["pieces"][0]["cut_in"] * 30))
        self.assertIn("never reuse", rec["brief"]["rule"].lower())
        f = R.write_clip(self.sh, "C01", "pick", rec)
        data = json.loads((f / "clip.json").read_text())
        data["maker_note"] = "keep me"
        (f / "clip.json").write_text(json.dumps(data))
        rec2 = dict(rec, hook_title="A new hook")
        f2 = R.write_clip(self.sh, "C01", "pick", rec2)
        self.assertNotEqual(f, f2)
        self.assertFalse(f.exists())
        data = json.loads((f2 / "clip.json").read_text())
        self.assertEqual(data["maker_note"], "keep me")
        self.assertEqual(data["hook_title"], "A new hook")
        self.assertIn("# C01: A new hook", (f2 / "card.md").read_text())

    def test_review_page_builds(self):
        rec = self._record()
        R.write_clip(self.sh, "C01", "pick", rec)
        R.write_clip(self.sh, "B1", "backup", dict(rec, candidate="C02"))
        (self.sh / "previews").mkdir()
        (self.sh / "previews" / "C01.mp4").write_bytes(b"x")
        R.update_clip(R.find_folder(self.sh, "C01"), preview="previews/C01.mp4")
        picks = {"picks": ["C01"], "backups": ["B1"], "bmap": {"B1": "C02"}, "dropped": [],
                 "note": "Only 1 clip passed the bar.", "approved": {"by": "auto", "date": "2026-11-29"},
                 "next_backup": 2}
        R.save_picks(self.sh, picks)
        R.write_json(self.sh / "inputs.json", {"video": "kitchen", "test": True})
        R.write_json(self.sh / "check.json", {"results": [
            {"id": "C01", "pass": True, "fails": []}, {"id": "C02", "pass": True, "fails": []},
            {"id": "C04", "pass": False, "fails": ["stands alone: says 'as i said'"]}]})
        page = review.build(self.sh).read_text()
        self.assertIn("approved automatically", page.lower())
        for want in ("Most people ruin a cast iron pan", "../previews/C01.mp4",
                     "Only 1 clip passed the bar", "as i said", "How to approve", "drop C01, use B1", 'id="B1"'):
            self.assertIn(want, page)
        self.assertNotIn("{{", page)
        files = json.loads((self.sh / "review" / "files.json").read_text())
        self.assertIn("previews/C01.mp4", files)


class CaptionTest(unittest.TestCase):
    def cw(self, text):
        return [{"w": w, "clip_s": i * 0.4, "clip_e": i * 0.4 + 0.3} for i, w in enumerate(text.split())]

    def test_number_stays_with_unit(self):
        for text in ("one two three 15 dollars and more", "save about 40 percent every single month",
                     "it took 2 hours to cook", "we waited three weeks for it"):
            chunks = [c["text"] for c in media.caption_chunks(self.cw(text), 4)]
            for ch in chunks:
                last = ch.split()[-1]
                self.assertFalse(media.is_number(last) and not W.SENTENCE_END.search(last), (text, chunks))

    def test_max_words_and_sentence_break(self):
        chunks = [c["text"] for c in media.caption_chunks(self.cw("Wipe the pan while warm. Then oil it lightly now"), 4)]
        self.assertTrue(all(len(c.split()) <= 6 for c in chunks))
        self.assertTrue(any(c.endswith("warm.") for c in chunks))

    def test_wrap_keeps_units(self):
        self.assertEqual(media.wrap("short", 20), "short")
        out = media.wrap("a strip costs about 15 dollars today", 16)
        for line in out.split("\n"):
            self.assertFalse(re.search(r"\b15$", line), out)


class TestRunFixes(unittest.TestCase):
    """Fixes from the first real test: word fixes, number words in prose, pointers, fresh-viewer notes,
    backups notes, the dry run, [cut] on the page and the card."""

    def setUp(self):
        self.words, self.sents = state()
        self.cands = fixture.candidates()["candidates"]
        self.fresh = fresh_for(self.cands, self.words, self.sents)

    def check(self, c, fresh=None):
        return CL.check_candidate(c, self.words, self.sents, SETTINGS, self.fresh if fresh is None else fresh)

    def test_length_shows_two_decimals_and_side(self):
        settings = paths.merge(SETTINGS, {"length_s": {"min": 30, "max": 90, "aim": 45}})
        r = CL.check_candidate(self.cands[0], self.words, self.sents, settings, self.fresh)
        f = next(x for x in r["fails"] if x.startswith("length"))
        self.assertRegex(f, r"\d+\.\d\d s of speech, under 30 s")

    def test_number_words_in_prose_are_not_claims(self):
        c = dict(self.cands[0], brief={"about": "two ways to keep a pan, a few hundred uses",
                                       "graphic_moments": [{"words": "rub in a few drops of oil",
                                                            "idea": "three marks on a bar, two bars"}]})
        self.assertFalse(any("number" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], brief={"about": "keeps it for 30 years"})
        self.assertTrue(any("number 30" in f for f in self.check(c)["fails"]))
        c = dict(self.cands[0], brief={"about": "x", "key_words": ["seven"]})
        self.assertTrue(any("number 7" in f for f in self.check(c)["fails"]))
        self.assertEqual(W.numbers_in("two ways and 15 dollars", number_words=False), {15.0})

    def test_pointer_warnings(self):
        c = dict(self.cands[1], pieces=["S010-S014"])  # "Now, the second thing is the knife."
        r = self.check(c)
        self.assertTrue(any("second thing" in w for w in r["warnings"]), r["warnings"])
        self.assertEqual(CL._pointer_warnings("the first reason is x and the second reason is y"), [])
        for t in ("in the same study from above", "metric number 2", "number 1 and 2"):
            self.assertTrue(CL._pointer_warnings(t), t)
        self.assertEqual(CL._pointer_warnings("the number one mistake"), [])
        self.assertEqual(CL._pointer_warnings("step 1 wipe it and step 2 oil it"), [])

    def test_fresh_viewer_concerns_on_a_pass(self):
        c = self.cands[0]
        fv = {"C01": dict(self.fresh["C01"], concerns=["the opening points to a list I never saw"])}
        r = self.check(c, fv)
        self.assertTrue(any("names a problem" in f for f in r["fails"]))
        r = self.check(dict(c, fresh_answer="the list is named in the first line"), fv)
        self.assertTrue(r["pass"], r["fails"])
        self.assertTrue(any("Your answer" in w for w in r["warnings"]))
        fv = {"C01": dict(self.fresh["C01"], why="clear, but a weaker copy of another clip")}
        r = self.check(c, fv)
        self.assertTrue(r["pass"])
        self.assertTrue(any("reservation" in w for w in r["warnings"]))

    def test_word_fix_helpers(self):
        words = [{"w": "about", "s": 0.0, "e": 0.3}, {"w": "200", "s": 0.4, "e": 0.8},
                 {"w": "sauce", "s": 1.0, "e": 1.2}, {"w": "Pan.", "s": 1.2, "e": 1.5}]
        hits = W.find_phrase(words, "sauce Pan")
        self.assertEqual(hits, [(2, 3)])
        fixed = W.apply_fix(words, 2, 3, "saucepan")
        self.assertEqual([w["w"] for w in fixed], ["about", "200", "saucepan."])
        self.assertEqual((fixed[2]["s"], fixed[2]["e"]), (1.0, 1.5))
        fixed = W.apply_fix(fixed, 1, 1, "2 in 100")
        self.assertEqual(fixed[1]["w"], "2 in 100")
        self.assertEqual(len(fixed), 3)
        self.assertEqual(W.find_phrase(fixed, "2 in 100"), [(1, 1)])
        self.assertEqual(W.fix_location(fixed, {"at": 1.0, "old": "saucepan"}), (2, 2))
        self.assertIsNone(W.fix_location(fixed, {"at": 9.0, "old": "saucepan"}))

    def test_fix_caveats(self):
        p = CL.resolve_pieces(self.cands[0], self.words, self.sents)
        at = self.words[p[0]["i0"] + 3]["s"]
        fixes = [{"at": at, "old": "a", "new": "b", "heard": False}, {"at": at, "old": "c", "new": "d", "heard": True},
                 {"at": 9999, "old": "e", "new": "f"}]
        cav = CL.caveats_for(p, dict(self.cands[0], caveats=["the speaker coughs at the end"]), fixes)
        self.assertEqual(len(cav), 2)
        self.assertIn("check it by ear", cav[0])
        self.assertIn('"a"', cav[0])
        self.assertEqual(cav[1], "the speaker coughs at the end")

    def test_display_text_joins_hyphen_tokens(self):
        self.assertEqual(W.display_text(["the", "rear", "-wheel", "brake", "-", "ok"]), "the rear-wheel brake - ok")
        cw = [{"w": w, "clip_s": i * 0.4, "clip_e": i * 0.4 + 0.3} for i, w in enumerate("the self -seeded ones".split())]
        texts = [c["text"] for c in media.caption_chunks(cw, 2)]
        self.assertTrue(any("self-seeded" in t for t in texts), texts)

    def test_backup_note_names_near_copies(self):
        alt = dict(self.cands[1], id="C06", pieces=["S011-S014"], payoff="keeps the edge straight")
        cands = self.cands + [alt]
        fresh = fresh_for(cands, self.words, self.sents)
        res = [self.check(c, fresh) for c in cands]
        settings = paths.merge(SETTINGS, {"clips": {"min": 2, "max": 2, "backups": 2}})
        chosen, aside = CL.distinct(res, settings)
        self.assertEqual(aside, {"C02": "C06"})  # C06 is nearer the aim length, so C02 is the copy set aside
        self.assertEqual(sorted(r["id"] for r in chosen), ["C01", "C06"])
        picks, backups, note = CL.propose(res, settings)
        self.assertEqual(sorted(picks), ["C01", "C06"])
        self.assertEqual(backups, [])
        self.assertIn("0 backups instead of 2", note)
        self.assertIn("C02 (near copy of C06)", note)
        note = CL.backup_note(0, 2, 2, 2, {"C08": "C07"})
        self.assertIn("every distinct passing clip is a pick", note)
        self.assertIn("C08 (near copy of C07)", note)
        self.assertIn("drop C07, use C08", note)

    def test_words_with_cuts_on_card_and_page(self):
        c = {"id": "C01", "pieces": [{"n": 1, "start": 0, "end": 1, "text": "the rear -wheel brake."},
                                     {"n": 2, "start": 5, "end": 6, "text": "It works."}],
             "caveats": ["word fix at 0:01.00 in the clip: check it by ear"], "text": "x"}
        self.assertEqual(R.words_with_cuts(c), "the rear-wheel brake. [cut] It works.")
        card = R.card_md(c)
        self.assertIn("[cut] It works.", card)
        self.assertIn("check it by ear", card)
        html = review._clip_html(Path("."), c, {})
        self.assertIn("[cut] It works.", html)
        self.assertIn("Check before making", html)


class SecondTestFixes(unittest.TestCase):
    """Fixes from the second real test: a workspace beside the video folder, the pipeline's master under
    renders/<version>/final, edit fragments, an unnamed person in the opening, fresh-viewer notes that are not gate
    problems, standalone titles, near copies both ways, black picture at a cut."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_workspace_beside_the_video_folder(self):
        vd = self.tmp / "prod" / "video-1"
        vd.mkdir(parents=True)
        ws, note = paths.locate_workspace(vd)
        self.assertIsNone(ws)
        self.assertIn("WARNING", note)
        self.assertIn("--workspace", note)
        (self.tmp / "prod" / "content").mkdir()
        (self.tmp / "prod" / "content" / "videopowers.md").write_text("# w\n")
        ws, note = paths.locate_workspace(vd)
        self.assertEqual(ws, (self.tmp / "prod" / "content").resolve())
        self.assertIn("beside", note)
        (self.tmp / "prod" / "other").mkdir()
        (self.tmp / "prod" / "other" / "videopowers.md").write_text("# w\n")
        ws, note = paths.locate_workspace(vd)
        self.assertIsNone(ws)
        self.assertIn("several", note)
        (self.tmp / "prod" / "videopowers.md").write_text("# w\n")  # above wins, with no note
        self.assertEqual(paths.locate_workspace(vd), ((self.tmp / "prod").resolve(), ""))

    def test_master_under_renders_final(self):
        vd = fixture.make_video_folder(self.tmp, video=False)
        (vd / "source" / "final-cut.mp4").write_bytes(b"x")
        (vd / "renders" / "v2" / "final").mkdir(parents=True)
        (vd / "renders" / "v2" / "final" / "edit_4k.mp4").write_bytes(b"x")
        self.assertTrue(paths.resolve_inputs(vd, {})["video"].endswith("renders/v2/final/edit_4k.mp4"))

    def frag_state(self):
        words = fixture.make_words(["We gave a seed packet to every neighbour who asked.", "Nobody ever planted them."])
        cut = next(i for i, w in enumerate(words) if w["w"] == "asked.")
        frag = {"w": "packet.", "s": words[cut]["e"] + 0.05, "e": words[cut]["e"] + 0.13}
        words = words[:cut + 1] + [frag] + words[cut + 1:]
        return words, W.sentences(words)

    def test_fragments_flagged_and_skipped(self):
        words, sents = self.frag_state()
        self.assertEqual([s["flags"][:1] for s in sents], [[], ["FRAG"], []])
        self.assertIn("FRAG = a sliver", W.sentences_md(sents))
        p = CL.resolve_pieces({"pieces": ["S001-S003"]}, words, sents)
        self.assertEqual(len(p), 2)
        self.assertNotIn("packet.", CL.clip_text(p, words))
        self.assertIn("'packet.'", p[1]["why"])
        self.assertTrue(p[1]["frag_split"])
        with self.assertRaises(CL.PieceError):
            CL.resolve_pieces({"pieces": ["S002"]}, words, sents)
        c = {"id": "C01", "topic": "t", "hook_title": "Nobody planted them", "payoff": "Nobody ever planted them.",
             "why_alone": "x", "brief": {"about": "x"}, "pieces": ["S001-S003"]}
        r = CL.check_candidate(c, words, sents, paths.merge(SETTINGS, {"length_s": {"min": 1}}), {})
        self.assertTrue(any("edit fragment" in w for w in r["warnings"]), r["warnings"])
        self.assertFalse(any("join after" in f for f in r["fails"]))

    def person_check(self, script, **kw):
        words = fixture.make_words(script)
        sents = W.sentences(words)
        c = dict(fixture.candidates()["candidates"][0], pieces=[f"S001-S{len(script):03d}"],
                 hook_title="Seven things", payoff=script[-1], **kw)
        return CL.check_candidate(c, words, sents, paths.merge(SETTINGS, {"length_s": {"min": 1}}), {})

    def test_unnamed_person_in_the_opening_fails(self):
        rest = ["Number one, she can ask about the price.", "That is the first thing to get right."]
        r = self.person_check(["Here are the seven things every kitchen should give her."] + rest)
        self.assertTrue(any("'her' in the opening" in f for f in r["fails"]), r["fails"])
        r = self.person_check(["A cook is in the kitchen late at night.", "Here are seven things to give her."] + rest)
        self.assertFalse(any("in the opening" in f for f in r["fails"]), r["fails"])
        r = self.person_check(["They never come back after the first ride.", "Here are seven fixes."] + rest)
        self.assertTrue(any("'They' in the opening" in f for f in r["fails"]), r["fails"])
        r = self.person_check(["When Maria opens the shed at night, she sees a mess.", "Here are seven fixes."] + rest)
        self.assertFalse(any("in the opening" in f for f in r["fails"]), r["fails"])
        r = self.person_check(["The plumber shows up and he quotes twice.", "Here are seven fixes."] + rest)
        self.assertTrue(any("in the opening" in f for f in r["fails"]))
        r = self.person_check(["The plumber shows up and he quotes twice.", "Here are seven fixes."] + rest,
                              person_word="plumber")
        self.assertFalse(any("in the opening" in f for f in r["fails"]), r["fails"])
        # past the opening sentences a pronoun is the gate's judgment, not the kit's
        r = self.person_check(["Hills slow riders at night.", "Wind slows them too.", "Then she stops."])
        self.assertFalse(any("in the opening" in f for f in r["fails"]), r["fails"])

    def test_fresh_viewer_concern_kinds(self):
        words, sents = state()
        c = fixture.candidates()["candidates"][0]
        fresh = fresh_for([c], words, sents)

        def run(concern, **kw):
            fv = {"C01": dict(fresh["C01"], concerns=[concern])}
            return CL.check_candidate(dict(c, **kw), words, sents, SETTINGS, fv)
        # past the opening, a person the viewer could not place needs an answer naming who it is
        r = run("who she is is unclear")
        self.assertTrue(any("could not place" in f for f in r["fails"]), r["fails"])
        r = run("'her' is never introduced", fresh_answer="her is the parent the clip names in its second sentence")
        self.assertTrue(r["pass"], r["fails"])
        self.assertTrue(any("asked who a person is" in w for w in r["warnings"]))
        r = run("the on-screen line is vague; the jargon may lose people")
        self.assertTrue(r["pass"], r["fails"])
        self.assertTrue(any("not a gate problem" in w for w in r["warnings"]))
        r = run("the study is never named")
        self.assertTrue(any("names a problem" in f for f in r["fails"]))

    def test_audience_titles(self):
        res = [{"pass": True, "hook_title": t} for t in ("Why cyclists lose speed", "Hills at night", "A cyclist's hill")]
        self.assertEqual(CL.audience_titles(res, ["cyclist"]), (2, 3))
        self.assertEqual(CL.audience_titles(res, []), (0, 3))
        self.assertEqual(paths.load_settings({})["hook"]["audience_words"], [])
        tpl = json.loads((KIT.parent / "templates" / "shorts-settings.json").read_text())
        self.assertEqual(tpl["hook"]["audience_words"], [])

    def test_overlap_note_both_ways(self):
        a = {"id": "C01", "pieces": [{"start": 0, "end": 40}]}
        b = {"id": "C24", "pieces": [{"start": 0, "end": 30}, {"start": 60, "end": 100}]}
        self.assertEqual(CL.overlap_note(a, b), "75 % of C01, 43 % of C24")

    def test_black_at_a_cut(self):
        log = "[blackdetect @ 0x1] black_start:176.2 black_end:176.73 black_duration:0.53\n"
        black = media.parse_blackdetect(log)
        self.assertEqual(black, [{"start": 176.2, "end": 176.73}])
        pieces = [{"start": 100, "end": 120, "cut_in": 99.9, "cut_out": 120.1},
                  {"start": 176.25, "end": 190, "cut_in": 176.2, "cut_out": 190.1}]
        got = CL.black_in_pieces(pieces, black)
        self.assertEqual(len(got), 1)
        self.assertIn("at its start of piece 2", got[0])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_black_stretches_from_video(self):
        out = self.tmp / "b.mp4"
        media.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=160x90:rate=30:duration=1",
                   "-f", "lavfi", "-i", "color=c=black:size=160x90:rate=30:duration=0.5", "-f", "lavfi", "-i",
                   "testsrc2=size=160x90:rate=30:duration=1", "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1",
                   *media.h264("work"), "-pix_fmt", "yuv420p", str(out)])
        got = media.black_stretches(out)
        self.assertEqual(len(got), 1)
        self.assertAlmostEqual(got[0]["start"], 1.0, delta=0.1)
        self.assertAlmostEqual(got[0]["end"], 1.5, delta=0.1)


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
class FlowTest(unittest.TestCase):
    """The kit end to end on a synthetic video: prepare, sentences, check, fresh, pick, previews, review, approve."""

    def test_flow(self):
        import contextlib
        import io
        with contextlib.redirect_stdout(io.StringIO()):
            self._flow()

    def _flow(self):
        import contextlib
        import io
        import finder
        tmp = Path(tempfile.mkdtemp())
        try:
            vd = fixture.make_video_folder(tmp)
            self.assertEqual(finder.main(["prepare", str(vd), "--test", "--face", "motion"]), 0)
            sh = vd / "shorts-test"
            self.assertEqual(R.read_json(sh / "black.json")["stretches"], [])
            self.assertEqual(finder.main(["prepare", str(vd), "--into", "shorts", "--test"]), 1)
            self.assertEqual(finder.main(["prepare", str(vd), "--into", "./shorts", "--test"]), 1)
            # --into must name a folder inside the video folder, even an empty one that already exists
            outside = Path(tmp) / "outside"
            outside.mkdir()
            for bad in (str(outside), "../outside", "shorts-x/../../outside"):
                self.assertEqual(finder.main(["prepare", str(vd), "--into", bad]), 1, bad)
            self.assertEqual(list(outside.iterdir()), [])
            foreign = vd / "notes"
            foreign.mkdir()
            (foreign / "mine.txt").write_text("x")
            self.assertEqual(finder.main(["prepare", str(vd), "--into", "notes"]), 1)  # not made by this kit
            self.assertEqual(finder.main(["sentences", str(sh)]), 0)
            # words: word@time lines; fix: one word heard as two, recorded and carried as a caveat
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(finder.main(["words", str(sh), "S002"]), 0)
            self.assertRegex(out.getvalue(), r"S002: Here@\d+\.\d\d is@")
            self.assertEqual(finder.main(["fix", str(sh), "the", "THE"]), 1)  # said many times: needs --at
            self.assertEqual(finder.main(["fix", str(sh), "non stick", "nonstick", "--at", "S002",
                                          "--note", "the script says nonstick"]), 0)
            fixed = R.read_json(sh / "words.json")
            self.assertIn("nonstick", [w["w"] for w in fixed])
            self.assertEqual(len(R.read_json(sh / "fixes.json")), 1)
            # a new prepare starts from the original words and applies the recorded fix again
            self.assertEqual(finder.main(["prepare", str(vd), "--test", "--face", "motion"]), 0)
            self.assertEqual(R.read_json(sh / "words.json"), fixed)
            (sh / "candidates.json").write_text(json.dumps(fixture.candidates()))
            self.assertEqual(finder.main(["check", str(sh)]), 0)
            self.assertEqual(finder.main(["fresh", str(sh)]), 0)
            text = (sh / "fresh-viewer" / "clips.md").read_text()
            hashes = dict(re.findall(r"## (C\d+) \(hash (\w+)\)", text))
            self.assertEqual(sorted(hashes), ["C01", "C02"])
            self.assertNotIn("payoff", text.lower().split("# clips")[1].split("##")[0])
            R.write_json(sh / "fresh-viewer.json", {k: {"hash": h, "verdict": "pass", "learned": "x",
                                                        "payoff_landed": True, "reward": 4} for k, h in hashes.items()})
            self.assertEqual(finder.main(["fresh", str(sh), "--ids", "C02"]), 0)
            retest = (sh / "fresh-viewer" / "clips.md").read_text()
            self.assertIn("only the clips to test again", retest)
            self.assertNotIn("## C01", retest)
            self.assertEqual(finder.main(["fresh", str(sh), "--ids", "C99"]), 1)
            # without --ids: an unchanged clip keeps its verdict and is not sent again (no re-test used)
            self.assertEqual(finder.main(["fresh", str(sh)]), 0)
            self.assertNotIn("## C0", (sh / "fresh-viewer" / "clips.md").read_text())
            self.assertEqual(R.read_json(sh / "fresh-viewer" / "retests.json"), {"C02": 1})
            # a changed clip is sent again and counts as a re-test, so the cap holds either way
            judged = R.read_json(sh / "fresh-viewer.json")
            for k in judged:
                judged[k]["hash"] = "an-earlier-version"
            R.write_json(sh / "fresh-viewer.json", judged)
            self.assertEqual(finder.main(["fresh", str(sh)]), 0)
            self.assertIn("## C01", (sh / "fresh-viewer" / "clips.md").read_text())
            self.assertEqual(R.read_json(sh / "fresh-viewer" / "retests.json"), {"C01": 1, "C02": 2})
            self.assertEqual(finder.main(["fresh", str(sh)]), 1)  # C02 would be its third
            R.write_json(sh / "fresh-viewer.json", {k: {**v, "hash": hashes[k]} for k, v in judged.items()})
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(finder.main(["pick", str(sh), "--dry-run"]), 0)
            self.assertIn("nothing written", out.getvalue())
            self.assertFalse((sh / "picks.json").exists())
            self.assertEqual(finder.main(["pick", str(sh)]), 0)
            card = next(sh.glob("C01-*")).joinpath("card.md").read_text()
            self.assertIn("check it by ear", card)  # C01 holds the unheard fix in S002
            self.assertIn("check it by ear", json.dumps(R.read_json(next(sh.glob("C01-*")) / "clip.json")["caveats"]))
            idx = (sh / "index.md").read_text()
            self.assertIn("picks: C02, C01", idx)
            self.assertNotIn("approved:", idx)
            self.assertEqual(finder.main(["approve", str(sh)]), 1)  # no previews yet
            self.assertEqual(finder.main(["previews", str(sh)]), 0)
            info = media.probe(sh / "previews" / "C01.mp4")
            self.assertEqual((info["width"], info["height"]), (480, 854))
            self.assertTrue(info["audio"])
            self.assertEqual(finder.main(["review", str(sh)]), 0)
            self.assertTrue((sh / "review" / "index.html").is_file())
            self.assertEqual(finder.main(["approve", str(sh), "--auto"]), 0)
            self.assertEqual(R.parse_index((sh / "index.md").read_text())["approved"][0], "auto")
            self.assertIn("approved automatically", (sh / "review" / "index.html").read_text().lower())
            self.assertEqual(ledger.main(["add", str(sh)]), 0)
            rows = ledger.read_rows(tmp / "shorts-ledger.csv")
            self.assertEqual({r["status"] for r in rows}, {"test"})
            # drop clears the approval; the dropped clip moves to dropped/
            self.assertEqual(finder.main(["drop", str(sh), "C01", "--reason", "too close to C02"]), 0)
            self.assertIsNone(R.parse_index((sh / "index.md").read_text())["approved"])
            self.assertTrue(any((sh / "dropped").glob("C01-*")))
            # check again never wipes other keys in clip.json
            f = R.find_folder(sh, "C02")
            R.update_clip(f, maker_note="kept")
            self.assertEqual(finder.main(["check", str(sh)]), 0)
            self.assertEqual(json.loads((R.find_folder(sh, "C02") / "clip.json").read_text())["maker_note"], "kept")
        finally:
            shutil.rmtree(tmp)


if __name__ == "__main__":
    unittest.main()


class RetestLimitTest(unittest.TestCase):
    """The fresh viewer re-tests a clip at most twice; a clip's first test is free."""

    def setUp(self):
        self.sh = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.sh, True)
        (self.sh / "fresh-viewer.json").write_text(json.dumps({"C01": {"verdict": "fail"}}))
        import finder
        self.finder = finder

    def test_counts_and_refuses_a_third(self):
        count = self.finder.count_retests
        self.assertEqual(count(self.sh, {"C02"}), {})  # never judged: a first test
        self.assertEqual(count(self.sh, {"C01", "C02"}), {"C01": 1})
        self.assertEqual(count(self.sh, {"C01"}), {"C01": 2})
        with self.assertRaises(self.finder.Stop) as e:
            count(self.sh, {"C01"})
        self.assertIn("already re-tested 2 times", str(e.exception))
        saved = json.loads((self.sh / "fresh-viewer" / "retests.json").read_text())
        self.assertEqual(saved, {"C01": 2})
