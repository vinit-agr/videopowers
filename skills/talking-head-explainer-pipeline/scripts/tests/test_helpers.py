"""Runs the helper scripts on tiny synthetic clips made with ffmpeg's lavfi sources, and checks their failure paths:
demo_ramp, demo_record (time rebase only), gap_audit, text_jitter, quiet_points, lipsync_check, env_check, edit_sheet,
edit_frames.mjs, matte_onnx (provider choice and argument checks; no model needed) and motion_density.
Clips are encoded with mpeg4 (in every ffmpeg build); the `--encoder auto` pick is checked separately.
Skipped with a reason when ffmpeg, numpy or node isn't there. Writes only to temp folders.
Run from the skill folder: python3 -m unittest discover -s scripts/tests"""
import ast, importlib.util, json, shutil, subprocess, sys, tempfile, unittest
from fractions import Fraction
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
FFMPEG, FFPROBE, NODE = shutil.which("ffmpeg"), shutil.which("ffprobe"), shutil.which("node")
try:
    import numpy  # noqa: F401  (the scripts under test import it)
    HAVE_NP = True
except ImportError:
    HAVE_NP = False
NEED_FF = unittest.skipUnless(FFMPEG and FFPROBE, "ffmpeg/ffprobe are not installed: the clip tests are skipped")
NEED_NP = unittest.skipUnless(HAVE_NP, "numpy is not installed: the scripts that need it are skipped")


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace(".py", ""), SCRIPTS / name)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run(script, *args, cwd=None, timeout=120):
    return subprocess.run([sys.executable, "-I", str(SCRIPTS / script), *map(str, args)], cwd=cwd,
                          capture_output=True, text=True, timeout=timeout)


def make(path, *lavfi, extra=()):
    """Encodes lavfi sources into a small file (mpeg4 video, aac audio when there is an audio source)."""
    cmd = [FFMPEG, "-nostdin", "-v", "error", "-y"]
    for src in lavfi:
        cmd += ["-f", "lavfi", "-i", src]
    subprocess.run(cmd + list(extra) + [str(path)], check=True, timeout=120)
    return path


def frame_count(path):
    r = subprocess.run([FFPROBE, "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries",
                        "stream=nb_read_packets", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return int(r.stdout.strip())


class Tmp(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="skill-helpers-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)


@NEED_FF
class DemoRampRunTest(Tmp):
    def setUp(self):
        super().setUp()
        self.src = make(self.tmp / "rec.mp4", "testsrc=size=160x120:rate=30:duration=4", extra=["-c:v", "mpeg4"])

    def segs(self, segs):
        p = self.tmp / "segs.json"
        p.write_text(json.dumps(segs))
        return p

    def test_output_has_the_planned_frames(self):
        out = self.tmp / "out.mp4"
        r = run("demo_ramp.py", self.src, self.segs([[0, 2, 0, 1], [2, 4, 1, 3]]), out, "--encoder", "mpeg4")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("90 frames", r.stdout)
        self.assertEqual(frame_count(out), 90)

    def test_fractional_rate(self):
        out = self.tmp / "out.mp4"
        r = run("demo_ramp.py", self.src, self.segs([[0, 4, 0, 3]]), out, "--encoder", "mpeg4", "--fps", "30000/1001")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(frame_count(out), round(3 * Fraction(30000, 1001)))

    def test_recording_time_past_the_end_fails(self):
        out = self.tmp / "out.mp4"
        r = run("demo_ramp.py", self.src, self.segs([[0, 2, 0, 1], [2, 5.5, 1, 3]]), out, "--encoder", "mpeg4")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("only 4.0", r.stderr)
        self.assertFalse(out.exists())

    def test_empty_segments(self):
        r = run("demo_ramp.py", self.src, self.segs([]), self.tmp / "out.mp4", "--encoder", "mpeg4")
        self.assertEqual(r.returncode, 1)
        self.assertIn("no segments", r.stderr)
        self.assertNotIn("Traceback", r.stderr)

    def test_auto_encoder(self):
        enc = load("env_check.py").auto_encoder()
        if not enc:
            self.skipTest("this ffmpeg has no H.264 encoder: --encoder auto stops with a message")
        out = self.tmp / "out.mp4"
        r = run("demo_ramp.py", self.src, self.segs([[0, 4, 0, 2]]), out)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(f"encoder: {enc}", r.stderr)
        self.assertEqual(frame_count(out), 60)


class DemoRecordRebaseTest(unittest.TestCase):
    def test_times_start_at_the_first_frame(self):
        # demo_record.py needs playwright at import; take only its rebase() function
        tree = ast.parse((SCRIPTS / "demo_record.py").read_text(encoding="utf-8"))
        fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "rebase")
        ns = {}
        exec(compile(ast.Module(body=[fn], type_ignores=[]), "demo_record.py", "exec"), ns)
        steps, frames = ns["rebase"]([("open", 0.5), ("type:q", 2.0)], [(0.8, "f00000.jpg"), (0.9, "f00001.jpg")])
        self.assertEqual(frames, [(0.0, "f00000.jpg"), (0.1, "f00001.jpg")])
        self.assertEqual(steps, [("open", -0.3), ("type:q", 1.2)])
        self.assertEqual(ns["rebase"]([("open", 0.5)], []), (None, None))


@NEED_FF
@NEED_NP
class GapAuditRunTest(Tmp):
    def setUp(self):
        super().setUp()
        self.words = self.tmp / "words.json"
        self.words.write_text(json.dumps([{"w": "hello", "s": 0.5, "e": 0.9}]))

    def test_missing_input_fails(self):
        clip = make(self.tmp / "a.mp4", "testsrc=size=160x90:rate=30:duration=2", extra=["-c:v", "mpeg4"])
        r = run("gap_audit.py", clip, self.tmp / "none.mp4", self.words)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("not found", r.stderr)
        self.assertNotIn("0%", r.stdout)

    def test_identical_and_mismatched_lengths(self):
        a = make(self.tmp / "a.mp4", "testsrc=size=160x90:rate=30:duration=3", extra=["-c:v", "mpeg4"])
        r = run("gap_audit.py", a, a, self.words, "--min", "1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("speaker-only total 3s of 3s (100%", r.stdout)
        self.assertNotIn("WARNING", r.stderr)
        b = make(self.tmp / "b.mp4", "testsrc=size=160x90:rate=30:duration=2", extra=["-c:v", "mpeg4"])
        r = run("gap_audit.py", a, b, self.words)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("WARNING", r.stderr)


@NEED_FF
@NEED_NP
class TextJitterRunTest(Tmp):
    def test_no_text_is_an_error(self):
        clip = make(self.tmp / "black.mp4", "color=black:size=160x120:rate=30:duration=1", extra=["-c:v", "mpeg4"])
        r = run("text_jitter.py", clip, 0, 1, 10, 10, 50, 30)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("no text found", r.stdout)
        self.assertNotIn("nan", r.stdout)

    def test_steady_box_and_bad_inputs(self):
        clip = make(self.tmp / "box.mp4", "color=black:size=160x120:rate=30:duration=1,"
                    "drawbox=x=60:y=50:w=30:h=12:color=white:t=fill", extra=["-c:v", "mpeg4", "-q:v", "2"])
        r = run("text_jitter.py", clip, 0, 1, 40, 30, 80, 50)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("steady", r.stdout)
        r = run("text_jitter.py", clip, 0, 1, 100, 100, 80, 50)  # past the 160x120 frame
        self.assertEqual(r.returncode, 2)
        self.assertIn("not inside the 160x120 frame", r.stderr)
        r = run("text_jitter.py", self.tmp / "none.mp4", 0, 1, 0, 0, 10, 10)
        self.assertEqual(r.returncode, 2)
        self.assertNotIn("Traceback", r.stderr)


@NEED_FF
@NEED_NP
class QuietPointsRunTest(Tmp):
    def test_no_quiet_exits_1_and_quiet_exits_0(self):
        loud = make(self.tmp / "loud.wav", "sine=frequency=440:sample_rate=16000:duration=3")
        r = run("quiet_points.py", loud, 1.5)
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertIn("NO QUIET", r.stdout)
        quiet = make(self.tmp / "quiet.wav", "anullsrc=r=16000:cl=mono", extra=["-t", "3"])
        r = run("quiet_points.py", quiet, 1.5)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertRegex(r.stdout, r"1.5: quiet 0.9\d-2.\d\d mid 1.(49|50|51) ")

    def test_last_full_window_is_measured(self):
        wav = make(self.tmp / "s.wav", "sine=frequency=440:sample_rate=16000:duration=1")
        self.assertEqual(len(load("quiet_points.py").levels(str(wav), 0, 0.02)), 1)  # 320 samples = one window


@NEED_NP
class LipsyncArgsTest(Tmp):
    def test_to_must_follow_from(self):
        for args in (["--to", "0"], ["--from", "5", "--to", "5"], ["--from", "5", "--to", "2"]):
            r = run("lipsync_check.py", self.tmp / "none.mp4", "--mouth", "0.4,0.5,0.2,0.1", *args)
            self.assertEqual(r.returncode, 2, args)
            self.assertIn("must be after --from", r.stderr)

    def test_mouth_box_is_clamped_to_the_frame(self):
        crop = load("lipsync_check.py").mouth_crop
        for box in [(0.9, 0.95, 0.2, 0.1), (-0.1, -0.1, 0.2, 0.1), (0.0, 0.0, 1.5, 1.5), (0.4, 0.5, 0.2, 0.1)]:
            cw, ch, cx, cy = crop(*box, 1280, 720)
            self.assertTrue(cx >= 0 and cy >= 0 and cx + cw <= 1280 and cy + ch <= 720, (box, cw, ch, cx, cy))
            self.assertTrue(cw % 2 == ch % 2 == cx % 2 == cy % 2 == 0)
        self.assertEqual(crop(0.4, 0.5, 0.2, 0.1, 1280, 720), (256, 72, 512, 360))

    @NEED_FF
    def test_runs_with_a_box_at_the_edge_and_to(self):
        clip = make(self.tmp / "talk.mp4", "testsrc=size=320x180:rate=25:duration=13",
                    "sine=frequency=300:sample_rate=48000:duration=13", extra=["-c:v", "mpeg4", "-c:a", "aac", "-shortest"])
        out = self.tmp / "report.json"
        r = run("lipsync_check.py", clip, "--mouth", "0.9,0.9,0.3,0.3", "--to", "11", "--out", out, timeout=240)
        self.assertEqual(r.returncode, 0, r.stderr)
        rows = json.loads(out.read_text())["stretches"]
        self.assertLessEqual(max(x["to"] for x in rows), 11.01)


class EnvCheckTest(Tmp):
    def test_json_into_a_missing_folder(self):
        out = self.tmp / "a" / "b" / "env.json"
        r = run("env_check.py", "--json", out, cwd=self.tmp)
        self.assertEqual(r.returncode, 0, r.stderr)
        rep = json.loads(out.read_text())
        self.assertIn("alpha_decode", rep["recommend"])
        self.assertEqual(rep["recommend"]["whisper"], json.loads(r.stdout)["recommend"]["whisper"])

    def test_json_without_a_path_is_a_usage_error(self):
        r = run("env_check.py", "--json", cwd=self.tmp)
        self.assertEqual(r.returncode, 2)
        self.assertIn("expected one argument", r.stderr)
        self.assertNotIn("IndexError", r.stderr)

    def test_recommendations(self):
        ec = load("env_check.py")
        caps = {"encoders": ["h264_videotoolbox", "libopenh264", "libvpx-vp9"], "decoders": ["vp9"],
                "hwaccels": ["videotoolbox"]}
        for kind in ("apple", "mac"):
            rec = ec.recommend({"kind": kind}, caps, 32)
            self.assertEqual(rec["h264_encoder"], "h264_videotoolbox")
            self.assertEqual(rec["hw_decoder"], "videotoolbox")
            self.assertEqual(rec["onnx_provider"], "CoreMLExecutionProvider")
            self.assertTrue(rec["alpha_decode"].startswith("MISSING"))
        self.assertEqual(ec.recommend({"kind": "none"}, caps, 8)["h264_encoder"], "libopenh264")
        self.assertIn("large-v3", ec.whisper_setting("nvidia"))
        self.assertIn("medium.en", ec.whisper_setting("apple"))
        self.assertIn("small.en", ec.whisper_setting("mac"))
        self.assertIn("small.en", ec.whisper_setting("none"))


class EditSheetTest(Tmp):
    def test_comp_is_required(self):
        r = run("edit_sheet.py", "s", "0", "10", "--beats", "b.json", "--motion", ".", cwd=self.tmp)
        self.assertEqual(r.returncode, 2)
        self.assertIn("--comp", r.stderr)

    def test_nothing_to_show_keeps_the_old_sheets(self):
        out = self.tmp / "sb"
        out.mkdir()
        (out / "s-1.jpg").write_bytes(b"old")
        beats = self.tmp / "beats.json"
        beats.write_text(json.dumps([{"id": "c1", "s": 1, "e": 3, "kind": "card"}, {"id": "b1", "s": 20, "e": 22}]))
        for rng in (("0", "10"), ("30", "40")):  # only a card / nothing at all
            r = run("edit_sheet.py", "s", *rng, "--beats", beats, "--motion", self.tmp, "--comp", "X-v1-Preview",
                    "--out", out, cwd=self.tmp)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("no beats to show", r.stderr)
            self.assertEqual((out / "s-1.jpg").read_bytes(), b"old")

    def test_frames_fall_inside_short_beats(self):
        es = load("edit_sheet.py")
        fps = Fraction(30000, 1001)
        for beat in ({"s": 13.0, "e": 13.05}, {"s": 5.0, "e": 5.1}, {"s": 2.0, "e": 9.0}, {"s": 4, "e": 4.2, "kind": "clip"}):
            for t, _ in es.shot_times(beat):
                self.assertTrue(beat["s"] <= t < beat["e"], (beat, t))
        self.assertEqual(es.frame_of(600.0, fps), 17982)  # 600 s at 29.97 (30 fps would say 18000)
        self.assertEqual(es.rate("30000/1001"), fps)


@unittest.skipUnless(NODE, "node is not installed: the edit_frames.mjs checks are skipped")
class EditFramesArgsTest(Tmp):
    def node(self, *args):
        return subprocess.run([NODE, str(SCRIPTS / "edit_frames.mjs"), *args], cwd=self.tmp, capture_output=True,
                              text=True, timeout=60)

    def test_usage_errors_before_remotion_loads(self):
        (self.tmp / "list.json").write_text("[0, 10]")
        for args, msg in [((), "usage: node edit_frames.mjs"), (("out", "list.json", "--scale"), "--scale needs a value"),
                          (("out", "list.json", "--tabs"), "--tabs needs a value"),
                          (("out", "list.json", "--tabs", "x"), "--tabs must be"),
                          (("out", "list.json", "--bogus", "1"), "unknown option"),
                          (("out", "missing.json"), "cannot read missing.json")]:
            r = self.node(*args)
            self.assertEqual(r.returncode, 2, (args, r.stderr))
            self.assertIn(msg, r.stderr)
            self.assertNotIn("not installed", r.stderr)


class MatteOnnxArgsTest(Tmp):
    def test_auto_provider(self):
        pick = load("matte_onnx.py").pick_providers
        cpu = "CPUExecutionProvider"
        self.assertEqual(pick("auto", ["CoreMLExecutionProvider", cpu], "darwin")[0], ["CoreMLExecutionProvider", cpu])
        self.assertEqual(pick("auto", ["CUDAExecutionProvider", cpu], "linux")[0], ["CUDAExecutionProvider", cpu])
        self.assertEqual(pick("auto", ["CoreMLExecutionProvider", cpu], "linux")[0], [cpu])
        self.assertEqual(pick("auto", [cpu], "darwin")[0], [cpu])
        prov, warn = pick("CUDAExecutionProvider", [cpu], "linux")
        self.assertEqual(prov, [cpu])
        self.assertIn("not available", warn)

    def test_missing_model_is_named(self):
        src = self.tmp / "in.mp4"
        src.write_bytes(b"")
        r = run("matte_onnx.py", src, self.tmp / "none.onnx", self.tmp / "out.webm")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("none.onnx not found", r.stderr)


@NEED_FF
@NEED_NP
class MotionDensityRunTest(Tmp):
    def test_unreadable_file_exits_non_zero(self):
        clip = make(self.tmp / "a.mp4", "testsrc=size=96x54:rate=10:duration=2", extra=["-c:v", "mpeg4"])
        r = run("motion_density.py", clip, self.tmp / "none.mp4")
        self.assertEqual(r.returncode, 1)
        self.assertIn("a.mp4:", r.stdout)
        self.assertIn("could not read", r.stderr)


if __name__ == "__main__":
    unittest.main()
