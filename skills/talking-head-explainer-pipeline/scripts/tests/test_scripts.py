"""Smoke and unit checks on the scripts and the motion kit. Reads the skill files; writes only to temp folders.
- every .mjs passes `node --check`, and edit_frames.mjs stops with a clear message outside a Remotion project
- every .ts/.tsx template parses (TypeScript's own parser, from a node_modules folder: set SKILL_NODE_MODULES to one,
  for example a Remotion project's, or run from a folder whose node_modules has typescript; with neither, npm installs
  typescript once into a temp folder, and only with no npm or no network is the check skipped)
- lipsync_check's streamed frame differences equal the old all-in-memory ones; quiet_points never invents a quiet
  point; demo_ramp's segment edges are whole frames counted from the scene start
Skipped with a reason when node, typescript or numpy isn't there.
Run from the skill folder: python3 -m unittest discover -s scripts/tests"""
import atexit, importlib.util, json, os, shutil, subprocess, sys, tempfile, unittest
from fractions import Fraction
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
SCRIPTS = SKILL / "scripts"
KIT = SKILL / "templates" / "motion"
NODE = shutil.which("node")

try:
    import numpy as np
except ImportError:
    np = None


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace(".py", ""), SCRIPTS / name)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def typescript_dir():
    """A node_modules folder that has the typescript package, or None."""
    dirs = [os.environ.get("SKILL_NODE_MODULES", ""), str(Path.cwd() / "node_modules"), str(SKILL.parents[1] / "node_modules")]
    found = next((d for d in dirs if d and (Path(d) / "typescript" / "package.json").is_file()), None)
    return found or typescript_from_npm()


_NPM_TS = []


def typescript_from_npm():
    """Install typescript into a temp folder with npm (once per test run); None with no npm or no network."""
    if _NPM_TS:
        return _NPM_TS[0]
    npm, nm = shutil.which("npm"), None
    if npm:
        tmp = Path(tempfile.mkdtemp(prefix="skill-ts-"))
        atexit.register(shutil.rmtree, tmp, True)
        try:
            r = subprocess.run([npm, "install", "--prefix", str(tmp), "--no-save", "--no-audit", "--no-fund",
                                "--silent", "typescript@5"], capture_output=True, text=True, timeout=180)
            if r.returncode == 0 and (tmp / "node_modules" / "typescript" / "package.json").is_file():
                nm = str(tmp / "node_modules")
        except (OSError, subprocess.TimeoutExpired):
            pass
    _NPM_TS.append(nm)
    return nm


PARSE_JS = r"""
const ts = require(process.argv[1]);
const fs = require("fs");
let bad = 0;
for (const f of process.argv.slice(2)) {
  const r = ts.transpileModule(fs.readFileSync(f, "utf8"), { fileName: f, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  for (const d of r.diagnostics || []) { bad++; console.log(f + ": " + ts.flattenDiagnosticMessageText(d.messageText, "\n")); }
}
process.exit(bad ? 1 : 0);
"""


@unittest.skipUnless(NODE, "node is not installed: the .mjs and .tsx checks are skipped")
class NodeSmokeTest(unittest.TestCase):
    def test_mjs_scripts_parse(self):
        files = sorted(SKILL.rglob("*.mjs"))
        self.assertTrue(files)
        for f in files:
            r = subprocess.run([NODE, "--check", str(f)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, f"{f.name}: {r.stderr}")

    def test_edit_frames_names_the_folder_without_remotion(self):
        with tempfile.TemporaryDirectory() as tmp:  # valid arguments, but no Remotion installed here
            (Path(tmp) / "frames.json").write_text("[0, 1.5]")
            (Path(tmp) / "src").mkdir()
            (Path(tmp) / "src" / "index.ts").write_text("")
            r = subprocess.run([NODE, str(SCRIPTS / "edit_frames.mjs"), "out", "frames.json", "--seconds"], cwd=tmp,
                               capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 3, r.stderr)
        self.assertIn("@remotion/bundler is not installed in", r.stderr)
        self.assertIn("Remotion project folder", r.stderr)

    def test_edit_frames_shows_usage_without_arguments(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run([NODE, str(SCRIPTS / "edit_frames.mjs")], cwd=tmp, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 2, r.stderr)
        self.assertIn("usage: node edit_frames.mjs", r.stderr)

    def test_templates_parse(self):
        files = sorted(KIT.glob("*.ts")) + sorted(KIT.glob("*.tsx"))
        self.assertTrue(files)
        nm = typescript_dir()
        if not nm:
            self.skipTest("no typescript package and npm could not install one: set SKILL_NODE_MODULES to a node_modules folder that has it")
        r = subprocess.run([NODE, "-e", PARSE_JS, str(Path(nm) / "typescript"), *map(str, files)],
                           capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class MotionKitTextTest(unittest.TestCase):
    def test_cue_throws_and_uses_the_composition_rate(self):
        cue = (KIT / "cue.tsx").read_text(encoding="utf-8")
        self.assertIn("throw new Error(`CUE MISSING", cue)
        self.assertNotIn("console.warn", cue)
        for f in ["cue.tsx", "laptop.tsx", "anim.ts"]:
            text = (KIT / f).read_text(encoding="utf-8")
            self.assertIn("useVideoConfig", text, f)
            self.assertNotIn("FPS = 30", text, f)
            self.assertNotIn("* 30)", text, f)
            self.assertNotIn("/ 30", text, f)

    def test_no_fuzzy_match_and_no_per_item_hooks(self):
        # the matching itself runs in test_motion_kit.py; these guard the two easy regressions
        cue = (KIT / "cue.tsx").read_text(encoding="utf-8")
        self.assertNotIn("0.6)", cue)
        laptop = (KIT / "laptop.tsx").read_text(encoding="utf-8")
        self.assertNotIn("rules-of-hooks", laptop)
        self.assertNotIn("startFrom=", laptop)


@unittest.skipUnless(np is not None, "numpy is not installed: the numeric checks are skipped")
class LipsyncChunksTest(unittest.TestCase):
    def test_streamed_differences_match_the_old_computation(self):
        ls = load("lipsync_check.py")
        rng = np.random.default_rng(7)
        video = rng.integers(0, 256, size=(53, 12, 20), dtype=np.uint8)
        full = video.astype(np.float32)  # the old way: every frame in memory as float32
        old_diff = np.r_[0, np.abs(np.diff(full, axis=0)).mean(axis=(1, 2))]
        old_level = full.mean(axis=(1, 2))
        for chunk in (1, 2, 7, 53, 100):
            chunks = (video[i:i + chunk] for i in range(0, len(video), chunk))
            diff, level = ls.diff_stats(chunks)
            self.assertEqual(diff.shape, old_diff.shape)
            np.testing.assert_allclose(diff, old_diff, rtol=1e-5, atol=1e-4, err_msg=f"chunk {chunk}")
            np.testing.assert_allclose(level, old_level, rtol=1e-5, atol=1e-4, err_msg=f"chunk {chunk}")

    def test_no_frames(self):
        diff, level = load("lipsync_check.py").diff_stats(iter([]))
        self.assertEqual(len(diff), 0)
        self.assertEqual(len(level), 0)

    def test_never_overwrites_the_approved_shifts(self):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp, True)
        shifts = tmp / "lipsync-shifts.json"
        shifts.write_text('{"shifts": [{"from": 12.0, "to": 40.0, "frames": 2}]}')
        r = subprocess.run([sys.executable, str(SCRIPTS / "lipsync_check.py"), str(tmp / "none.mp4"), "--mouth",
                            "0.4,0.5,0.2,0.1", "--out", str(shifts)], capture_output=True, text=True, timeout=60)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("isn't a lip sync report", r.stderr)
        self.assertIn('"shifts"', shifts.read_text())


@unittest.skipUnless(np is not None, "numpy is not installed: the numeric checks are skipped")
class QuietPointsTest(unittest.TestCase):
    def test_no_quiet_gives_no_point(self):
        qp = load("quiet_points.py")
        self.assertIsNone(qp.quiet_run(np.array([-30.0, -20.0, -40.0]), -45))
        self.assertEqual(qp.quiet_run(np.array([-30.0, -50.0, -60.0, -20.0, -50.0]), -45), (1, 3))


class DemoRampTest(unittest.TestCase):
    def test_edges_are_cumulative_whole_frames(self):
        dr = load("demo_ramp.py")
        fps = Fraction(30000, 1001)
        segs, t = [], 0.0
        for i in range(40):  # 40 segments of 0.517 s: per-segment rounding would drift by several frames
            segs.append([i * 1.0, i * 1.0 + 1.0, round(t, 6), round(t + 0.517, 6)])
            t += 0.517
        out, notes = dr.plan(segs, fps)
        self.assertEqual(notes, [])
        self.assertEqual(sum(n for *_, n in out), round((segs[-1][3] - segs[0][2]) * fps))

    def test_zero_length_segments(self):
        dr = load("demo_ramp.py")
        out, notes = dr.plan([[0, 1, 0, 1], [1, 1.5, 1, 1], [1.5, 2, 1, 2]], Fraction(30))
        self.assertEqual([n for *_, n in out], [30, 30])
        self.assertIn("skipped", notes[0])
        out, notes = dr.plan([[0, 1, 0, 1], [1, 1, 1, 2]], Fraction(30))
        self.assertIsNone(out)
        self.assertIn("no recording time", notes[0])
        out, notes = dr.plan([[0, 1, 0, 1], [2, 3, 1, 2]], Fraction(30))
        self.assertIsNone(out)
        self.assertIn("contiguous", notes[0])


if __name__ == "__main__":
    unittest.main()
