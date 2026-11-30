"""A tiny invented long video for the tests: a cooking-equipment explainer.
make_words() gives timed words; make_video_folder() writes the talking-head-explainer-pipeline layout, with a
synthetic video (ffmpeg testsrc and a sine tone) when `video` is true."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import media  # noqa: E402

SCRIPT = [
    "Most people ruin a cast iron pan in the first week.",
    "Here is the one habit that keeps it non stick for 20 years.",
    "After cooking, wipe the pan while it is still warm.",
    "Then rub in a few drops of oil, about half a teaspoon.",
    "Heat it for 2 minutes until it stops smoking.",
    "That thin layer bakes on and becomes the coating.",
    "Soap is not the problem, people think it is.",
    "Soaking is the problem, because water left overnight starts rust.",
    "So never leave the pan in the sink.",
    "Now, the second thing is the knife.",
    "A dull knife is more dangerous than a sharp one.",
    "It slips off the skin of a tomato and finds your finger.",
    "Sharpen it every 3 months and hone it every week.",
    "Honing takes 10 seconds and keeps the edge straight.",
    "You will feel the difference on the very next onion.",
    "As I said earlier, the pan matters most.",
    "Store knives on a magnetic strip, not loose in a drawer.",
    "A drawer chips the edge against other tools.",
    "A strip costs about 15 dollars and saves every blade you own.",
    "Those are the two habits that save the most money in a kitchen.",
    "One for the pan and one for the knife.",
    "Start with the pan tonight and see the change in a week.",
]


def make_words(script: list[str] = SCRIPT, word_s: float = 0.32, gap: float = 0.08, sentence_gap: float = 0.7,
               shape: str = "w") -> list[dict]:
    out, t = [], 0.5
    for sent in script:
        for tok in sent.split():
            out.append({"w": tok, "s": round(t, 3), "e": round(t + word_s, 3)})
            t += word_s + gap
        t += sentence_gap
    if shape == "word":
        return [{"word": w["w"], "start": w["s"], "end": w["e"]} for w in out]
    return out


def make_video(path: Path, duration: float, size: str = "640x360") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=size={size}:rate=30:duration={duration}",
                    "-f", "lavfi", "-i", f"sine=frequency=220:sample_rate=48000:duration={duration}",
                    *media.h264("work"), "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
                    str(path)], check=True)
    return path


def make_video_folder(root: Path, video: bool = True, workspace: bool = True) -> Path:
    """root/videos/03-kitchen-habits in the pipeline layout; root holds videopowers.md when workspace is true."""
    vd = Path(root) / "videos" / "03-kitchen-habits"
    (vd / "transcript").mkdir(parents=True, exist_ok=True)
    (vd / "source").mkdir(parents=True, exist_ok=True)
    words = make_words()
    (vd / "transcript" / "words.json").write_text(json.dumps(words))
    (vd / "source" / "script.md").write_text("\n\n".join(SCRIPT) + "\n")
    dur = words[-1]["e"] + 1.0
    if video:
        make_video(vd / "source" / "final-cut.mp4", dur)
    if workspace:
        (Path(root) / "videopowers.md").write_text("# videopowers workspace\n\n## Shorts\n"
                                                   "- shorts settings: shorts-settings.json\n"
                                                   "- shorts ledger: shorts-ledger.csv\n")
        (Path(root) / "shorts-settings.json").write_text(json.dumps(
            {"clips": {"min": 2, "max": 3, "backups": 1}, "length_s": {"min": 10, "max": 90, "aim": 20}}))
    return vd


def candidates() -> dict:
    """Candidates over the sentences of SCRIPT (S001 = the first sentence)."""
    def c(cid, topic, hook, pieces, payoff, scores=(4, 4, 4), brief_about="", **kw):
        d = {"id": cid, "topic": topic, "hook_title": hook, "pieces": pieces, "payoff": payoff,
             "why_alone": "names the pan and the habit in the first line",
             "scores": {"hook": scores[0], "retain": scores[1], "reward": scores[2],
                        "why": {"hook": "a loss in the first week", "retain": "steps", "reward": "a habit for tonight"}},
             "gates": {"stands_alone": {"pass": True, "why": "names everything"},
                       "faithful": {"pass": True, "why": "the speaker's order, nothing dropped"}},
             "brief": {"about": brief_about or topic, "key_words": ["warm"], "payoff_words": ["coating"],
                       "graphic_moments": [{"words": "rub in a few drops of oil", "idea": "a drop falling on a pan"}]}}
        d.update(kw)
        return d
    return {"candidates": [
        c("C01", "pan care", "Most people ruin a cast iron pan",
          ["S001-S006"], "That thin layer bakes on and becomes the coating."),
        c("C02", "knives", "A dull knife is more dangerous",
          ["S011-S014", {"sentences": "S017-S018", "why": "the same argument: how to keep the edge"}],
          "Honing takes 10 seconds and keeps the edge straight."),
        c("C03", "pan care", "Soaking is the problem",
          ["S007-S009"], "never leave the pan in the sink.", scores=(3, 3, 3)),
        c("C04", "storage", "As I said", ["S016-S019"], "saves every blade you own"),
        c("C05", "knives", "Sharpen it every 4 months", ["S013-S015"], "keeps the edge straight"),
    ]}
