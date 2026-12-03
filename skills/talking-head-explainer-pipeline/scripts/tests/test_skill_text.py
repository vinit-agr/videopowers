"""Checks on the skill text and scripts: no private paths or emoji; every file SKILL.md names exists; every script
compiles. Standard library only. Reads the skill files; writes nothing inside the skill.
Run from the skill folder: python3 -m unittest discover -s scripts/tests"""
import json, os, re, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
SCRIPTS = SKILL / "scripts"

# Words that would tie this public skill to one company, team or niche are not kept in the repo. Set
# SKILL_PRIVATE_WORDS to a file with one word or regular expression per line (matched as a whole word, any case;
# blank lines and lines starting with # are skipped) to check for them; with none, that check is skipped.
def private_words():
    f = os.environ.get("SKILL_PRIVATE_WORDS")
    if not f or not Path(f).is_file():
        return []
    lines = Path(f).read_text(encoding="utf-8").splitlines()
    return [l.strip() for l in lines if l.strip() and not l.strip().startswith("#")]


PRIVATE = private_words()
SKIP_REASON = "SKILL_PRIVATE_WORDS is not set or names no file: the private-words check is skipped"

# Generic checks only: absolute home paths (macOS, Linux, Windows) and installed-skill paths.
PATTERNS = [("absolute home path", re.compile(r"(?<![\w.])/(?:Users|home)/[^\s/<>]", re.I)),
            ("absolute home path", re.compile(r"\b[A-Z]:[\\/]+Users[\\/]", re.I)),
            ("installed-skill path", re.compile(re.escape(".claude/" + "skills/")))]
EMOJI = re.compile("[" + chr(0x1F000) + "-" + chr(0x1FAFF) + chr(0xFE0F) + "]")
TEXT_SUFFIXES = {".md", ".py", ".sh", ".json", ".txt", ".html", ".css", ".ts", ".tsx", ".js", ".mjs", ""}


def skill_files():
    for f in sorted(SKILL.rglob("*")):
        if f.is_file() and "__pycache__" not in f.parts and f.name != ".DS_Store" and f.suffix in TEXT_SUFFIXES:
            yield f


def hits(text):
    found = sorted({name for name, rx in PATTERNS if rx.search(text)})
    if EMOJI.search(text):
        found.append("emoji")
    return found


def private_hits(text, words):
    """The words (or patterns) of the private list found in text as whole words, any case."""
    return [w for w in words if re.search(rf"(?<![A-Za-z0-9_])(?:{w})(?![A-Za-z_])", text, re.I)]


def named_in(text, folder):
    """Paths like references/x.md or templates/x.md, not preceded by another path part (../other-skill/...)."""
    return sorted(set(re.findall(rf"(?<![\w./-]){folder}/[\w.-]+\.\w+", text)))


class HelperTest(unittest.TestCase):
    def test_hits(self):
        self.assertEqual(hits("starts the render; /usr/local/bin; src/home/x.ts; plain text, #ffffff"), [])
        self.assertEqual(hits("see " + "/" + "Users/someone/x"), ["absolute home path"])
        self.assertEqual(hits("see " + "/" + "home/someone"), ["absolute home path"])
        self.assertEqual(hits("C:" + "\\" + "Users" + "\\" + "someone"), ["absolute home path"])
        self.assertEqual(hits("~/" + ".claude/" + "skills/x"), ["installed-skill path"])

    def test_private_hits(self):
        words = ["acme", r"ZX-\d", "#12ab34"]
        self.assertEqual(private_hits("acmes and zx-a, an acmeish idea, #12ab34ff", words), [])
        self.assertEqual(private_hits("video zx-13 by Acme, colour #12AB34.", words), ["acme", r"ZX-\d", "#12ab34"])

    def test_named_in(self):
        self.assertEqual(named_in("`references/a.md` and `../other/references/b.md`", "references"), ["references/a.md"])


class SkillTextTest(unittest.TestCase):
    def test_no_private_paths_or_emoji(self):
        bad = {}
        for f in skill_files():
            h = hits(f.read_text(encoding="utf-8"))
            if h:
                bad[str(f.relative_to(SKILL))] = h
        self.assertEqual(bad, {})

    @unittest.skipUnless(PRIVATE, SKIP_REASON)
    def test_no_private_words(self):
        bad = {}
        for f in skill_files():
            h = private_hits(f.read_text(encoding="utf-8"), PRIVATE)
            if h:
                bad[str(f.relative_to(SKILL))] = h
        self.assertEqual(bad, {})

    def test_frontmatter(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        self.assertRegex(text, r"\A---\nname: talking-head-explainer-pipeline\ndescription: .+\n---\n")

    def test_description_length(self):
        """Skill descriptions are capped at 1,024 characters; keep this one under it."""
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        front = text.split("\n---\n", 1)[0]
        descs = re.findall(r"^description: (.+)$", front, re.M)
        self.assertEqual(len(descs), 1)
        self.assertLessEqual(len(descs[0]), 1024, len(descs[0]))
        self.assertNotIn(": ", descs[0], "a colon and space in a plain YAML scalar breaks the frontmatter")

    def test_shared_decisions_in_docs(self):
        """Cutouts per window with an index, two public folders, the cut's own frame rate, the beats file, the
        render command's raw-then-final master names."""
        def read(f):
            return (SKILL / f).read_text(encoding="utf-8")
        p1, p5, p7 = read("references/phase-01-ingest-and-analyze.md"), read("references/phase-05-build.md"), \
            read("references/phase-07-final-render.md")
        for t in [p1, p7]:
            for s in ["analysis/cutouts.json", "public-master"]:
                self.assertIn(s, t)
        self.assertIn("cutout_<startframe>.webm", p1)
        self.assertNotIn("Remotion at 30 fps", p5)
        self.assertIn("--comp <Video>-vN-Preview", p5)
        self.assertIn("plan/beats.json", read("references/phase-03-decisions-and-plan.md"))
        self.assertIn("_master_4k_raw.mp4", p7)
        self.assertIn("--public-dir public-master", p7)
        self.assertNotIn("render one 40", read("references/phase-03-decisions-and-plan.md"))

    def test_named_files_exist(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        refs = named_in(text, "references") + named_in(text, "templates")
        self.assertIn("references/workspace.md", refs)
        self.assertIn("templates/editing-section.md", refs)
        missing = [r for r in refs if not (SKILL / r).is_file()]
        self.assertEqual(missing, [])

    def test_references_link_only_to_real_files(self):
        missing = []
        for f in sorted((SKILL / "references").glob("*.md")) + [SKILL / "SKILL.md"]:
            text = f.read_text(encoding="utf-8")
            for r in named_in(text, "references") + named_in(text, "templates") + named_in(text, "scripts"):
                if not (SKILL / r).is_file():
                    missing.append(f"{f.name}: {r}")
        self.assertEqual(missing, [])

    def test_every_reference_and_template_is_named(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        files = sorted((SKILL / "references").glob("*.md")) + sorted((SKILL / "templates").glob("*"))
        unnamed = [str(f.relative_to(SKILL)) for f in files if f"`{f.relative_to(SKILL).as_posix()}`" not in text]
        self.assertEqual(unnamed, [])

    def test_docs_agree(self):
        """One footage switch (a React context), one final-cutout name, one entry file, teach after the package."""
        docs = "\n".join(f.read_text(encoding="utf-8") for f in [SKILL / "SKILL.md", *(SKILL / "references").glob("*.md"),
                                                                 *(SKILL / "templates").glob("*.md")])
        for old in ["FOOTAGE=", "cutout-4k.webm", "src/index.tsx", "a missing phrase must warn"]:
            self.assertNotIn(old, docs, old)
        self.assertIn("MasterCtx", (SKILL / "templates/motion/ctx.ts").read_text(encoding="utf-8"))
        p7 = (SKILL / "references/phase-07-final-render.md").read_text(encoding="utf-8")
        self.assertIn("cut_<frame>.webm", p7)
        self.assertLess(p7.index("phase 8"), p7.index("phase 9"))
        self.assertIn('entry = opt("entry", "src/index.ts")', (SCRIPTS / "edit_frames.mjs").read_text(encoding="utf-8"))
        for f in ["references/render-delivery.md", "references/platforms.md", "scripts/render_4k_chunks.sh"]:
            text = (SKILL / f).read_text(encoding="utf-8")
            self.assertIn("swangle", text, f)
            self.assertIn("angle-egl", text, f)

    def test_unattended_resume_and_long_jobs(self):
        """A resume records an answer given in the request; long jobs never run as one long foreground command."""
        q = (SKILL / "references/questions.md").read_text(encoding="utf-8")
        self.assertIn("`from request`", q)
        self.assertIn("Only the user's own words approve", q)
        docs = "\n".join((SKILL / f).read_text(encoding="utf-8") for f in ["SKILL.md", "references/questions.md",
                                                                            "references/render-delivery.md"])
        for old in ["run in the foreground", "run it in the foreground", "they run in the foreground"]:
            self.assertNotIn(old, docs, old)
        self.assertIn("10 minutes in Claude Code", docs)


class ScriptsTest(unittest.TestCase):
    def listed(self, suffix):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        names = set(re.findall(rf"`([\w-]+{re.escape(suffix)})`", text))
        names |= {Path(p).name for p in named_in(text, "scripts") if p.endswith(suffix)}
        return sorted(names)

    def test_python_scripts_exist_and_compile(self):
        names = self.listed(".py")
        for n in ["env_check.py", "matte_onnx.py", "gap_audit.py", "quiet_points.py", "lipsync_check.py"]:
            self.assertIn(n, names)
        with tempfile.TemporaryDirectory() as tmp:
            for n in names:
                f = SCRIPTS / n if (SCRIPTS / n).is_file() else SCRIPTS / "tests" / n
                self.assertTrue(f.is_file(), f"missing {n}")
                r = subprocess.run([sys.executable, "-I", "-X", f"pycache_prefix={tmp}", "-m", "py_compile", str(f)],
                                   capture_output=True, text=True)
                self.assertEqual(r.returncode, 0, f"{n}: {r.stderr}")

    def test_shell_script_parses(self):
        self.assertIn("render_4k_chunks.sh", self.listed(".sh"))
        f = SCRIPTS / "render_4k_chunks.sh"
        self.assertTrue(f.is_file())
        sh = shutil.which("sh") or shutil.which("bash")
        if not sh:
            self.skipTest("no POSIX shell")
        r = subprocess.run([sh, "-n", str(f)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_env_check_skips_renderer_by_default(self):
        env = {k: v for k, v in os.environ.items() if k != "CLOUD_RENDERER_CLI"}
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run([sys.executable, "-I", str(SCRIPTS / "env_check.py")], cwd=tmp, env=env,
                               capture_output=True, text=True, timeout=180)
        self.assertEqual(r.returncode, 0, r.stderr)
        report = json.loads(r.stdout)
        self.assertFalse(report["cloud_renderer"]["checked"])
        for key in ["os", "gpu", "ffmpeg", "tools", "recommend", "warnings"]:
            self.assertIn(key, report)


if __name__ == "__main__":
    unittest.main()
