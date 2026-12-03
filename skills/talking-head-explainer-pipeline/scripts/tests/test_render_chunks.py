"""render_4k_chunks.sh, with a stand-in for the Remotion CLI: chunks are reused only for the same inputs (a revised cut
of the same length renders again, a crash redoes only the missing chunk, only this run's chunks are joined), the
frame count must be the composition's own, bad numbers and the old argument form are refused before any folder is
made, the quality setting reaches Remotion, and a render left behind by a killed run is stopped.
Skipped with a reason when ffmpeg, ffprobe or sh isn't there.
Run from the skill folder: python3 -m unittest discover -s scripts/tests"""
import os, shutil, signal, subprocess, tempfile, time, unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
SCRIPT = SKILL / "scripts" / "render_4k_chunks.sh"
FFMPEG, FFPROBE, SH = shutil.which("ffmpeg"), shutil.which("ffprobe"), shutil.which("sh")

# Stands in for the Remotion CLI.
# - compositions BUNDLE ...: prints Remotion's table, with the Edit composition's length from BUNDLE/frames.txt
#   (default 40)
# - render BUNDLE COMP OUT --frames=A-B ...: renders the range as one flat colour (read from the bundle) with a tone
#   as sound, and logs the range to calls.txt and its arguments to args.txt
# - KILL_AT=A-B: kills the calling shell in that chunk, as a time limit would, and exits
# - ORPHAN_AT=A-B: kills the calling shell in that chunk and keeps running with a long-lived child of its own, as a
#   Remotion render and its browser would; HANG_AT=A-B: the same without killing the shell. Both log their pids to
#   orphan.pids.
FAKE_REMOTION = """#!/bin/sh
CMD=$1; shift; B=$1
if [ "$CMD" = compositions ]; then
  N=$(cat "$B/frames.txt" 2>/dev/null || echo 40)
  echo "Bundled code"; echo; echo "The following compositions are available:"; echo
  echo "Other       30      2560x1440      Still"
  echo "Edit        30      2560x1440      $N ($(awk "BEGIN{printf \\"%.2f\\", $N/30}") sec)"
  exit 0
fi
OUT=$3; shift 3
for x in "$@"; do case "$x" in --frames=*) R=${x#--frames=};; esac; done
A=${R%-*}; Z=${R#*-}; N=$((Z - A + 1))
echo "$R" >> "$B/../calls.txt"
echo "$*" >> "$B/../args.txt"
[ "$R" = "$KILL_AT" ] && kill -9 $PPID && exit 9
if [ "$R" = "$ORPHAN_AT" ] || [ "$R" = "$HANG_AT" ]; then
  exec > /dev/null 2>&1
  sleep 300 &
  echo "$$ $!" >> "$B/../orphan.pids"
  [ "$R" = "$ORPHAN_AT" ] && kill -9 $PPID
  wait; exit 9
fi
ffmpeg -v error -y -f lavfi -i "color=c=$(cat "$B/color.txt"):s=32x18:r=30" -f lavfi -i "sine=f=440:r=48000" \
  -frames:v "$N" -t "$(awk "BEGIN{print $N/30}")" -c:v mpeg4 -q:v 2 -c:a pcm_s16le "$OUT"
"""


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def gone(pids, wait=10.0):
    end = time.time() + wait
    while time.time() < end:
        if not any(alive(p) for p in pids):
            return True
        time.sleep(0.2)
    return False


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
        self.out = self.tmp / "renders" / "master_4k_raw.mp4"
        self.out.parent.mkdir()
        self.chunks = self.out.parent / "chunks-master_4k_raw"
        self.addCleanup(self.kill_orphans)

    def kill_orphans(self):
        f = self.tmp / "orphan.pids"
        for p in (f.read_text().split() if f.exists() else []):
            try:
                os.kill(int(p), signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass

    def orphans(self):
        return [int(p) for p in (self.tmp / "orphan.pids").read_text().split()]

    def command(self, total=None, step=None, out=None, extra=()):
        return [SH, str(SCRIPT), str(self.bundle), "Edit", str(total or self.TOTAL), str(out or self.out),
                str(step or self.STEP), *extra]

    def env(self, **env):
        return {**os.environ, "REMOTION": self.remotion, "GL": "swangle", **env}

    def render(self, colour, code=0, extra=(), out=None, **env):
        """code=None: any failure (a shell killed by a signal reports -9, or 2304 under Git Bash on Windows)."""
        (self.bundle / "color.txt").write_text(colour)
        for f in ("calls.txt", "args.txt"):
            (self.tmp / f).write_text("")
        r = subprocess.run(self.command(out=out, extra=extra), capture_output=True, text=True, timeout=120,
                           cwd=self.tmp, env=self.env(**env))
        if code is None:
            self.assertNotEqual(r.returncode, 0, r.stdout + r.stderr)
        else:
            self.assertEqual(r.returncode, code, r.stdout + r.stderr)
        if code == 0:
            self.assertIn("DONE", r.stdout)
        return (self.tmp / "calls.txt").read_text().split(), r.stdout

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
        (self.chunks / "chunk-15-29.mkv").unlink()
        (self.chunks / "chunk-15-29.mkv.done").unlink()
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
        listed = (self.chunks / "list.txt").read_text().split("\n")
        self.assertEqual([l for l in listed if l], ["file 'chunk-0-14.mkv'", "file 'chunk-15-24.mkv'",
                                                     "file 'chunk-25-34.mkv'", "file 'chunk-35-39.mkv'"])
        self.assertEqual([self.colour_at(f) for f in (0, 20, 39)], ["red"] * 3)
        # a full render with another STEP reuses everything
        self.STEP = 20
        calls, _ = self.render("red")
        self.assertEqual(calls, [])

    def test_each_chunk_renders_its_own_sound(self):
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertTrue((self.chunks / "chunk-30-39.mkv").exists())
        self.assertAlmostEqual(self.seconds("a:0"), self.TOTAL / 30, delta=0.05)
        self.assertAlmostEqual(self.seconds("v:0"), self.TOTAL / 30, delta=0.05)
        # an extra argument is refused
        calls, out = self.render("red", code=2, extra=["extra-arg"])
        self.assertIn("usage", out)
        self.assertEqual(calls, [])

    def test_bad_numbers_and_the_old_form_are_refused_before_any_folder_is_made(self):
        shutil.rmtree(self.out.parent)
        self.out.parent.mkdir()
        before = sorted(p.name for p in self.tmp.iterdir())
        bad = [
            # the old form with a soundtrack file: BUNDLE COMP TOTAL PREVIEW OUT
            [SH, str(SCRIPT), str(self.bundle), "Edit", "40", str(self.tmp / "renders" / "prev.mp4"), str(self.out)],
            self.command(total="0"), self.command(total="4O"), self.command(total="-40"), self.command(total="040"),
            self.command(step="1.5"), self.command(step="-15"), self.command(step="0"),
            [SH, str(SCRIPT), str(self.bundle), "Edit", "40"],
        ]
        for cmd in bad:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=60, cwd=self.tmp, env=self.env())
            self.assertEqual(r.returncode, 2, cmd[3:])
            self.assertIn("usage", r.stdout, cmd[3:])
            self.assertNotIn("arithmetic", r.stdout + r.stderr)
        self.assertEqual(sorted(p.name for p in self.tmp.iterdir()), before)
        self.assertEqual(list(self.out.parent.iterdir()), [])

    def test_the_frame_count_must_be_the_compositions_own(self):
        (self.bundle / "frames.txt").write_text("41")
        calls, out = self.render("red", code=2)
        self.assertEqual(calls, [])
        self.assertIn("41 frames", out)
        self.assertFalse(self.chunks.exists())
        (self.bundle / "frames.txt").write_text("40")
        self.render("red")
        # MATCH: an approved render's frame count must equal it too
        approved = self.tmp / "approved.mp4"
        shutil.copyfile(self.out, approved)
        calls, _ = self.render("red", MATCH=str(approved))
        self.assertEqual(calls, [])
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(self.out), "-frames:v", "30", "-c:v", "mpeg4",
                        str(approved)], check=True)
        calls, out = self.render("red", code=2, MATCH=str(approved))
        self.assertIn("30 frames", out)
        calls, out = self.render("red", code=2, MATCH=str(self.tmp / "missing.mp4"))
        self.assertIn("not found", out)

    def test_quality_reaches_remotion_and_is_part_of_the_fingerprint(self):
        self.render("red")
        args = (self.tmp / "args.txt").read_text().splitlines()
        self.assertTrue(args and all("--crf=16" in a for a in args), args)
        calls, _ = self.render("red", CRF="20")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertIn("--crf=20", (self.tmp / "args.txt").read_text())
        # a preview leaves the quality to Remotion, and its chunk folder is named after it
        preview = self.out.parent / "preview_360p.mp4"
        calls, _ = self.render("red", out=preview, SCALE="0.25")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertNotIn("--crf", (self.tmp / "args.txt").read_text())
        self.assertTrue((self.out.parent / "chunks-preview_360p").is_dir())
        self.assertFalse(any("4k" in p.name for p in self.out.parent.iterdir() if p.name.startswith("chunks-")
                             and p.name != self.chunks.name))
        self.render("red", code=2, CRF="high")

    def test_a_second_run_into_the_same_folder_stops(self):
        lock = self.chunks / "run.lock"
        lock.mkdir(parents=True)
        (lock / "pid").write_text(str(os.getpid()))  # a live process holds the folder
        calls, out = self.render("red", code=6)
        self.assertEqual(calls, [])
        self.assertIn("another run", out)
        # a run that was killed leaves its lock behind; a dead pid doesn't block
        dead = subprocess.Popen([SH, "-c", "exit 0"]); dead.wait()
        (lock / "pid").write_text(str(dead.pid))
        calls, _ = self.render("red")
        self.assertEqual(calls, ["0-14", "15-29", "30-39"])
        self.assertFalse(lock.exists())

    def test_a_render_left_behind_by_a_killed_run_is_stopped(self):
        calls, _ = self.render("red", code=None, ORPHAN_AT="15-29")
        self.assertEqual(calls, ["0-14", "15-29"])
        left = self.orphans()
        self.assertTrue(all(alive(p) for p in left), "the stand-in render should outlive the killed shell")
        calls, out = self.render("red")
        self.assertIn("left behind", out)
        self.assertEqual(calls, ["15-29", "30-39"])
        self.assertTrue(gone(left), f"processes still running: {[p for p in left if alive(p)]}")

    def test_a_stopped_run_stops_its_render(self):
        (self.bundle / "color.txt").write_text("red")
        p = subprocess.Popen(self.command(), cwd=self.tmp, env=self.env(HANG_AT="15-29"),
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pids = self.tmp / "orphan.pids"
        end = time.time() + 60
        while not pids.exists() and time.time() < end:
            time.sleep(0.2)
        self.assertTrue(pids.exists())
        p.send_signal(signal.SIGTERM)
        self.assertNotEqual(p.wait(timeout=30), 0)
        self.assertTrue(gone(self.orphans()))
        self.assertFalse((self.chunks / "run.lock").exists())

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
            calls, _ = self.render("red", code=None, KILL_AT="15-29")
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
