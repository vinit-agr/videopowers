"""Smoke and unit checks on the scripts and the motion kit. Reads the skill files; writes only to temp folders.
- every .mjs passes `node --check`, and edit_frames.mjs stops with a clear message outside a Remotion project
- every .ts/.tsx template parses (TypeScript's own parser, from a node_modules folder: set SKILL_NODE_MODULES to one,
  for example a Remotion project's, or run from a folder whose node_modules has typescript; with neither, npm installs
  typescript once into a temp folder, and only with no npm or no network is the check skipped)
- lipsync_check's streamed frame differences equal the old all-in-memory ones; quiet_points never invents a quiet
  point; demo_ramp's segment edges are whole frames counted from the scene start
- render_4k_chunks.sh (with a stand-in for the Remotion CLI) reuses chunks only for the same inputs: a revised cut
  of the same length renders again, a crash redoes only the missing chunk, and only this run's chunks are joined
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
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run([NODE, str(SCRIPTS / "edit_frames.mjs"), "out", "frames.json"], cwd=tmp,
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
        for f in ["cue.tsx", "laptop.tsx"]:
            text = (KIT / f).read_text(encoding="utf-8")
            self.assertIn("useVideoConfig", text, f)
            self.assertNotIn("FPS = 30", text, f)
            self.assertNotIn("* 30)", text, f)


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


FFMPEG, FFPROBE, SH = shutil.which("ffmpeg"), shutil.which("ffprobe"), shutil.which("sh")

# Stands in for the Remotion CLI: renders the requested frame range as one flat colour, read from the bundle, and
# logs each call. Called as: render BUNDLE COMP OUT --frames=A-B ...
FAKE_REMOTION = """#!/bin/sh
shift; B=$1; OUT=$3; shift 3
SOUND=0
for x in "$@"; do case "$x" in --frames=*) R=${x#--frames=};; --codec=h264-mkv) SOUND=1;; esac; done
A=${R%-*}; Z=${R#*-}; N=$((Z - A + 1))
echo "$R" >> "$B/../calls.txt"
# a shell time limit cutting the run off in this chunk
[ "$R" = "$KILL_AT" ] && kill -9 $PPID && exit 9
if [ "$SOUND" = 1 ]; then
  ffmpeg -v error -y -f lavfi -i "color=c=$(cat "$B/color.txt"):s=32x18:r=30" -f lavfi -i "sine=f=440:r=48000" \
    -frames:v "$N" -t "$(awk "BEGIN{print $N/30}")" -c:v mpeg4 -q:v 2 -c:a pcm_s16le "$OUT"
else
  ffmpeg -v error -y -f lavfi -i "color=c=$(cat "$B/color.txt"):s=32x18:r=30" -frames:v "$N" -c:v mpeg4 -q:v 2 "$OUT"
fi
"""


@unittest.skipUnless(FFMPEG and FFPROBE and SH, "ffmpeg, ffprobe or sh is missing: the chunk render test is skipped")
class ChunkRenderTest(unittest.TestCase):
    """render_4k_chunks.sh reuses finished chunks only for the same inputs, and joins only this run's chunks."""
    TOTAL, STEP = 40, 15  # three chunks: 0-14, 15-29, 30-39

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.bundle = self.tmp / "build"
        self.bundle.mkdir()
        fake = self.tmp / "fake-remotion.sh"
        fake.write_text(FAKE_REMOTION)
        self.remotion = f"sh {fake}"
        self.preview = self.tmp / "preview.mp4"
        subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=32x18:r=30", "-f", "lavfi",
                        "-i", "sine=f=440:r=48000", "-frames:v", str(self.TOTAL), "-t", str(self.TOTAL / 30),
                        "-c:v", "mpeg4", "-c:a", "aac", str(self.preview)], check=True)
        self.out = self.tmp / "renders" / "master-4k.mp4"
        self.out.parent.mkdir()

    def render(self, colour, code=0, preview=None, **env):
        (self.bundle / "color.txt").write_text(colour)
        calls = self.tmp / "calls.txt"
        calls.write_text("")
        r = subprocess.run([SH, str(SCRIPTS / "render_4k_chunks.sh"), str(self.bundle), "Edit", str(self.TOTAL),
                            str(preview or self.preview), str(self.out), str(self.STEP)], capture_output=True,
                           text=True, timeout=120, cwd=self.tmp,
                           env={**os.environ, "REMOTION": self.remotion, "GL": "swangle", **env})
        self.assertEqual(r.returncode, code, r.stdout + r.stderr)
        if code == 0:
            self.assertIn("DONE", r.stdout)
        return calls.read_text().split(), r.stdout

    def seconds(self, stream):
        return float(subprocess.run([FFPROBE, "-v", "error", "-select_streams", stream, "-show_entries",
                                     "stream=duration", "-of", "csv=p=0", str(self.out)],
                                    capture_output=True, text=True, check=True).stdout.split()[0])

    def colour_at(self, frame):
        px = subprocess.run([FFMPEG, "-v", "error", "-i", str(self.out), "-vf", f"select=eq(n\\,{frame}),scale=1:1",
                             "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
        r, g, b = px[:3]
        return "red" if r > 150 and b < 100 else "blue" if b > 150 and r < 100 else f"rgb({r},{g},{b})"

    def test_a_revised_cut_of_the_same_length_is_rendered_again(self):
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertEqual([self.colour_at(f) for f in (0, 20, 39)], ["red"] * 3)
        # same inputs: every chunk is reused
        calls, _ = self.render("red")
        self.assertEqual(calls, [])
        # a revised cut, same frame count: nothing old is reused, and the export shows the new picture
        calls, out = self.render("blue")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertIn("inputs changed", out)
        self.assertEqual([self.colour_at(f) for f in (0, 20, 39)], ["blue"] * 3)

    def test_resume_redoes_only_the_missing_chunk_and_fresh_starts_clean(self):
        self.render("red")
        chunks = self.out.parent / "chunks-4k-master-4k"
        (chunks / "chunk-15-29.mp4").unlink()
        (chunks / "chunk-15-29.mp4.done").unlink()
        calls, _ = self.render("red")
        self.assertEqual(calls, ["15-29"])
        calls, _ = self.render("red", FRESH="1")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])

    def test_large_media_is_compared_by_content_not_date(self):
        big = self.bundle / "public" / "footage.mp4"
        big.parent.mkdir()
        with open(big, "wb") as f:  # 60 MB, sparse
            f.truncate(60 * 1024 * 1024)
        self.render("red")
        # a re-bundle copies the media again: new date, same content, so every chunk is reused
        copy = self.bundle / "public" / "copy.tmp"
        shutil.copyfile(big, copy)
        copy.replace(big)
        calls, _ = self.render("red")
        self.assertEqual(calls, [])
        # different footage of the same size: rendered again
        with open(big, "r+b") as f:
            f.seek(-10, os.SEEK_END)
            f.write(b"new ending")
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])

    def test_a_different_step_keeps_finished_chunks(self):
        self.render("red", code=3, MAX_CHUNKS="1")
        self.STEP = 10
        calls, _ = self.render("red")
        self.assertEqual(calls, ["15-24", "25-34", "35-39"])
        listed = (self.out.parent / "chunks-4k-master-4k" / "list.txt").read_text().split("\n")
        self.assertEqual([l for l in listed if l], ["file 'chunk-0-14.mp4'", "file 'chunk-15-24.mp4'",
                                                     "file 'chunk-25-34.mp4'", "file 'chunk-35-39.mp4'"])
        self.assertEqual([self.colour_at(f) for f in (0, 20, 39)], ["red"] * 3)
        # a full render with another STEP reuses everything
        self.STEP = 20
        calls, _ = self.render("red")
        self.assertEqual(calls, [])

    def test_the_soundtrack_must_be_a_render_of_the_same_composition(self):
        short = self.tmp / "short.mp4"
        subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=32x18:r=30", "-f", "lavfi",
                        "-i", "sine=f=440:r=48000", "-frames:v", "39", "-t", "1.3", "-c:v", "mpeg4", "-c:a", "aac",
                        str(short)], check=True)
        calls, out = self.render("red", code=2, preview=short)
        self.assertIn("39 frames, not 40", out)
        self.assertEqual(calls, [])
        silent = self.tmp / "silent.mp4"
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(self.preview), "-an", "-c", "copy", str(silent)], check=True)
        _, out = self.render("red", code=2, preview=silent)
        self.assertIn("no sound", out)
        self.render("red")
        self.assertAlmostEqual(self.seconds("a:0"), self.seconds("v:0"), delta=0.1)

    def test_without_a_preview_each_chunk_renders_its_own_sound(self):
        calls, _ = self.render("red", preview="-")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertTrue((self.out.parent / "chunks-4k-master-4k" / "chunk-30-39.mkv").exists())
        self.assertAlmostEqual(self.seconds("a:0"), self.TOTAL / 30, delta=0.05)
        self.assertAlmostEqual(self.seconds("v:0"), self.TOTAL / 30, delta=0.05)
        # muted chunks with a soundtrack are a different input: rendered again
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])

    def test_max_chunks_renders_in_short_steps(self):
        calls, out = self.render("red", code=3, MAX_CHUNKS="1")
        self.assertEqual(calls, ["0-14"])
        self.assertIn("MORE", out)
        calls, _ = self.render("red", code=3, MAX_CHUNKS="1")
        self.assertEqual(calls, ["15-29"])
        calls, _ = self.render("red", MAX_CHUNKS="1")
        self.assertEqual(calls, ["30-39"])
        self.assertEqual([self.colour_at(f) for f in (0, 20, 39)], ["red"] * 3)

    def test_a_chunk_cut_off_twice_stops_instead_of_looping(self):
        for _ in range(2):  # the shell is killed in chunk1 each time, as a time limit would
            calls, _ = self.render("red", code=-9, KILL_AT="15-29")
            self.assertEqual(calls[-1], "15-29")
        calls, out = self.render("red", code=5, KILL_AT="15-29")
        self.assertEqual(calls, [])
        self.assertIn("smaller STEP", out)
        # a smaller STEP keeps the finished first chunk and splits the rest
        self.STEP = 10
        calls, _ = self.render("red")
        self.assertEqual(calls, ["15-24", "25-34", "35-39"])

    def test_symlinked_media_config_and_any_part_of_big_files_count(self):
        outside = self.tmp / "footage.mp4"
        with open(outside, "wb") as f:
            f.truncate(60 * 1024 * 1024)
        (self.bundle / "public").mkdir()
        (self.bundle / "public" / "footage.mp4").symlink_to(outside)
        self.render("red")
        with open(outside, "r+b") as f:  # same size, changed in the middle, behind a symlink
            f.seek(30 * 1024 * 1024)
            f.write(b"a revised middle")
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        (self.tmp / "remotion.config.ts").write_text("Config.setCrf(16);\n")
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        calls, _ = self.render("red")
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
