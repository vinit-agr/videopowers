"""Checks on the skill text: required headings and facts, forbidden words, dead paths and dead commands.
Reads the real skill files; writes nothing."""
import os
import re
import subprocess
import sys
import unittest
from functools import lru_cache
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
X = KIT.parent
REF = X / "references"

# Words that would tie this public skill to one company, team or niche are not kept in the repo. Set
# SKILL_PRIVATE_WORDS to a file with one word or regular expression per line (matched as a whole word, any case;
# blank lines and lines starting with # are skipped) to check for them; with none, that check is skipped.
FORBIDDEN_PATHS = ["/" + "Users/", "/" + "home/", ".claude/" + "skills/"]


def private_words() -> list[str]:
    f = os.environ.get("SKILL_PRIVATE_WORDS")
    if not f or not Path(f).is_file():
        return []
    return [l.strip() for l in Path(f).read_text().splitlines() if l.strip() and not l.strip().startswith("#")]


PRIVATE = private_words()
SKIP_REASON = "SKILL_PRIVATE_WORDS is not set or names no file: the private-words check is skipped"
EM_DASH = chr(0x2014)
EMOJI = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF\U0001F600-\U0001F64F]")

HEADINGS = {
    "SKILL.md": ["Call", "Inputs", "Workspace", "How the work is split", "Steps", "Review and approval",
                 "Hard rules", "Finish"],
    "finding.md": ["The content map", "What a clip is", "Pieces", "Candidate file", "How many"],
    "stand-alone.md": ["Stands alone", "True to what was said", "What the kit checks", "What only you can judge"],
    "scoring.md": ["The three scores", "The bar", "What earns a high score", "Repeat check", "Workspace notes"],
    "fresh-viewer-brief.md": ["Read", "Do", "Return"],
    "picking.md": ["How many", "Variety", "Ties", "Backups", "Fewer than the minimum"],
    "clip-output.md": ["Folder", "clip.json", "card.md", "index.md"],
    "review-page.md": ["What the page shows", "Approval in chat", "On a phone"],
    "workspace-settings.md": ["Keys", "Settings file", "Notes file", "Used-clips list", "With no workspace"],
}
TEXT_SUFFIXES = {".md", ".py", ".json", ".html", ".css", ".js", ".txt"}


def file_for(name: str) -> Path:
    return X / name if name == "SKILL.md" else REF / name


def skill_files() -> list[Path]:
    return sorted(p for p in X.rglob("*") if p.is_file() and p.suffix in TEXT_SUFFIXES and "__pycache__" not in p.parts)


def forbidden_hits(text: str) -> list[str]:
    """The generic checks: private paths, em dashes, emoji."""
    hits = [p for p in FORBIDDEN_PATHS if p in text]
    if EM_DASH in text:
        hits.append("em dash")
    if EMOJI.search(text):
        hits.append("emoji")
    return hits


def private_hits(text: str, words: list[str]) -> list[str]:
    """The words (or patterns) of the private list found in text as whole words, any case."""
    return [w for w in words if re.search(rf"(?<![A-Za-z0-9_])(?:{w})(?![A-Za-z_])", text, re.I)]


def _tokens(text: str) -> list[str]:
    """Words inside inline code spans and fenced blocks."""
    out: list[str] = []
    for block in re.findall(r"```[^\n]*\n(.*?)```", text, re.S):
        out += block.split()
    inline = re.sub(r"```.*?```", "", text, flags=re.S)
    for span in re.findall(r"`([^`\n]+)`", inline):
        out += span.split()
    return out


def dead_paths(text: str) -> list[str]:
    """Every code token that starts with KIT/ or REF/ must exist. Tokens with a placeholder or glob are skipped."""
    aliases = {"KIT/": KIT, "REF/": REF}
    dead = []
    for tok in _tokens(text):
        tok = tok.strip("\"'(),;:.[]")
        if any(ch in tok for ch in "<>{}*"):
            continue
        pre = next((a for a in aliases if tok.startswith(a)), None)
        if pre and not (aliases[pre] / tok[len(pre):]).exists():
            dead.append(tok)
    return dead


@lru_cache(maxsize=None)
def _help(script: str) -> str:
    r = subprocess.run([sys.executable, str(KIT / script), "--help"], cwd=KIT, capture_output=True, text=True,
                       env={"PYTHONDONTWRITEBYTECODE": "1", "PATH": "/usr/bin:/bin"})
    return r.stdout + r.stderr


def dead_commands(text: str) -> list[str]:
    """Every `python3 KIT/<script>.py <word>` names a script that exists, and <word> is a command in its --help."""
    dead = []
    for m in re.finditer(r"python3 KIT/([\w-]+\.py)(?:[ \t]+(\S+))?", text):
        script, word = m.group(1), (m.group(2) or "").strip("`")
        if not (KIT / script).is_file():
            dead.append(m.group(0))
        elif word and not word.startswith(("<", "-")) and \
                not re.search(rf"(?<![\w-]){re.escape(word)}(?![\w-])", _help(script)):
            dead.append(m.group(0))
    return dead


class HelperTest(unittest.TestCase):
    def test_forbidden_hits(self):
        self.assertEqual(forbidden_hits("a cast iron pan, starts and stars"), [])
        self.assertTrue(forbidden_hits("see " + "/" + "Users/someone"))
        self.assertTrue(forbidden_hits("a " + EM_DASH + " b"))

    def test_private_hits(self):
        words = ["acme", r"ZX-\d"]
        self.assertEqual(private_hits("acmes and zx-a, an acmeish idea", words), [])
        self.assertEqual(private_hits("video zx-13 by Acme.", words), words)

    def test_dead_commands(self):
        self.assertEqual(dead_commands("`python3 KIT/finder.py check SH`"), [])
        self.assertTrue(dead_commands("`python3 KIT/finder.py frobnicate SH`"))
        self.assertTrue(dead_commands("`python3 KIT/nothing.py run`"))


class SkillTextTest(unittest.TestCase):
    def test_headings(self):
        for name, heads in HEADINGS.items():
            f = file_for(name)
            self.assertTrue(f.is_file(), f"missing {f}")
            text = f.read_text()
            for h in heads:
                self.assertRegex(text, rf"(?m)^## {re.escape(h)}[ \t]*$", f"{name}: no '## {h}'")

    def test_every_reference_is_listed(self):
        on_disk = {p.name for p in REF.glob("*.md")}
        self.assertEqual(on_disk, set(HEADINGS) - {"SKILL.md"})
        skill = file_for("SKILL.md").read_text()
        for name in on_disk:
            self.assertIn(f"REF/{name}", skill, f"SKILL.md never names REF/{name}")

    def test_forbidden_words_everywhere(self):
        for f in skill_files():
            self.assertEqual(forbidden_hits(f.read_text()), [], str(f.relative_to(X)))

    @unittest.skipUnless(PRIVATE, SKIP_REASON)
    def test_private_words_everywhere(self):
        for f in skill_files():
            self.assertEqual(private_hits(f.read_text(), PRIVATE), [], str(f.relative_to(X)))

    def test_no_dead_paths_or_commands(self):
        for f in [X / "SKILL.md", *REF.glob("*.md")]:
            text = f.read_text()
            self.assertEqual(dead_paths(text), [], f"{f.name}: dead paths")
            self.assertEqual(dead_commands(text), [], f"{f.name}: dead commands")

    def test_skill_facts(self):
        text = file_for("SKILL.md").read_text()
        self.assertRegex(text, r"(?m)^name: atomize-extract-short-video$")
        for fact in ["<video> auto", "into <folder>", "test run", "--test", "fresh-viewer-brief.md", "auto_approve",
                     "approve SH --auto", "drop SH C03", "use SH B2", "atomize-create-short-video", "20 to 30",
                     "transcript/words.json", "remotion/public/footage.mp4", "--sync", "shift"]:
            self.assertIn(fact, text, fact)

    def test_reference_facts(self):
        self.assertIn("10 of 15, with no score under 3", file_for("scoring.md").read_text())
        out = file_for("clip-output.md").read_text()
        for line in ("picks: C04, C07, B1", "backups: B2, B3", "approved: user 2026-11-29"):
            self.assertIn(line, out)
        brief = file_for("fresh-viewer-brief.md").read_text()
        self.assertIn("hash", brief)
        self.assertIn("payoffs.md", brief)
        self.assertIn("1 to 5", file_for("finding.md").read_text())
        self.assertIn("45", file_for("picking.md").read_text())

    def test_first_test_fixes_are_written_down(self):
        skill = file_for("SKILL.md").read_text()
        for fact in ("pick SH --dry-run", "finder.py fix SH", "finder.py words SH", "fresh_answer", "concerns",
                     "Never judge the clips yourself", "stays in the file as a record", "skip it",
                     "<this skill's folder>/../content-ideation/references/workspace.md", "long video's own audience"):
            self.assertIn(fact, skill, fact)
        brief = file_for("fresh-viewer-brief.md").read_text()
        for fact in ("only the clips to re-test", "concerns", "long video's own audience"):
            self.assertIn(fact, brief, fact)
        picking = file_for("picking.md").read_text()
        self.assertIn("near copy of a pick is never a backup", picking)
        self.assertIn("before `pick`, not after it", picking)
        finding = file_for("finding.md").read_text()
        self.assertRegex(finding, r'"sentences": "S\d+-S\d+", "start"')
        self.assertIn("caveats", finding)
        self.assertIn("count toward the 20 to 30", finding)
        self.assertIn("scheme", file_for("stand-alone.md").read_text())
        out = file_for("clip-output.md").read_text()
        self.assertIn("`caveats`", out)
        self.assertIn("{{caveats}}", (X / "templates" / "card.md").read_text())

    def test_templates(self):
        import json
        s = json.loads((X / "templates" / "shorts-settings.json").read_text())
        self.assertEqual(s["clips"], {"min": 8, "max": 10, "backups": 3})
        self.assertFalse(s["finder"]["auto_approve"])
        self.assertTrue((X / "templates" / "shorts-notes.md").is_file())
        card = (X / "templates" / "card.md").read_text()
        for k in ("{{id}}", "{{hook_title}}", "{{joins}}", "{{brief}}"):
            self.assertIn(k, card)


if __name__ == "__main__":
    unittest.main()
