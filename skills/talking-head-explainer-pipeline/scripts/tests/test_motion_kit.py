"""Runs the motion kit's pure logic (templates/motion/*.ts, *.tsx) in node and checks it against scripts/word_times.py.
The kit is transpiled with TypeScript (see test_scripts.typescript_dir) into a temp folder; `remotion` comes from that
node_modules folder when it has one, otherwise from a small stand-in whose interpolate() refuses a range that is not
strictly increasing, like Remotion's. Covers: exact phrase match and normalisation, the 0.3 s look-back, wrong
phrases throwing with the nearest candidate, phrases at the very end of the transcript, k past the phrase, empty
phrases, zero-length fades and counts, and the laptop camera continuing from where it is. Skipped without node or
typescript. Run from the skill folder: python3 -m unittest discover -s scripts/tests"""
import importlib.util, json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_scripts import NODE, typescript_dir  # noqa: E402

SKILL = Path(__file__).resolve().parents[2]
KIT = SKILL / "templates" / "motion"


def _load_word_times():
    spec = importlib.util.spec_from_file_location("word_times", SKILL / "scripts" / "word_times.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


WT = _load_word_times()

# (word, start); each word ends 0.2 s after it starts
WORDS = [{"w": w, "s": s, "e": round(s + 0.2, 3)} for w, s in [
    ("So,", 0.0), ("one", 0.5), ("of", 0.7), ("the", 0.8), ("best", 0.9), ("tools.", 1.2),
    ("Two", 2.0), ("of", 2.2), ("the", 2.3), ("rest", 2.4), ("won't", 3.0), ("cost", 3.3),
    ("$5", 3.6), ("a", 3.9), ("month.", 4.0)]]

# (phrase, from seconds): the same cases go through cue.tsx and word_times.py
MATCH_CASES = [
    ("one of the", 0.0), ("One, of THE", 0.0), ("two of the", 0.0), ("of the", 0.0), ("of the", 2.0),
    ("won of the", 0.0), ("won of the best", 0.0), ("one of", 0.79), ("one of", 0.81), ("wont cost", 0.0),
    ("$5 a month", 3.0), ("a month", 3.9), ("month extra", 0.0), ("a month more", 0.0), ("month.", 4.0),
    ("Tools", 1.5), ("...", 0.0), ("", 0.0),
]

STUBS = {
    "remotion/index.js": r"""
const strict = r => { for (let i = 1; i < r.length; i++) if (!(r[i] > r[i - 1])) throw new Error("inputRange must be strictly monotonically increasing but got [" + r.join(",") + "]"); };
exports.interpolate = (x, ir, or, o = {}) => {
  strict(ir);
  let t = (x - ir[0]) / (ir[1] - ir[0]);
  if (o.extrapolateLeft === "clamp") t = Math.max(0, t);
  if (o.extrapolateRight === "clamp") t = Math.min(1, t);
  if (o.easing) t = o.easing(t);
  return or[0] + (or[1] - or[0]) * t;
};
const id = t => t;
exports.Easing = { cubic: t => t * t * t, sin: t => 1 - Math.cos((t * Math.PI) / 2), linear: id,
  back: (s = 1.70158) => t => t * t * ((s + 1) * t - s), in: f => f, out: f => t => 1 - f(1 - t),
  inOut: f => t => (t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2), bezier: () => id };
exports.useVideoConfig = () => { throw new Error("hook called in a pure test"); };
exports.staticFile = s => s; exports.Img = () => null; exports.OffthreadVideo = () => null;
""",
    "react/index.js": "exports.createContext = d => ({ d }); exports.useContext = c => c.d; module.exports.default = module.exports;",
    "react/jsx-runtime.js": "exports.jsx = () => null; exports.jsxs = () => null; exports.Fragment = null;",
}

TRANSPILE_JS = r"""
const [tsPath, outDir, ...files] = process.argv.slice(1);
const ts = require(tsPath), fs = require("fs"), path = require("path");
for (const f of files) {
  const r = ts.transpileModule(fs.readFileSync(f, "utf8"), { fileName: f,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  fs.writeFileSync(path.join(outDir, path.basename(f).replace(/\.tsx?$/, ".js")), r.outputText);
}
"""

RUN_JS = r"""
const [kitDir, fixture] = process.argv.slice(1);
const { WORDS, CASES } = JSON.parse(require("fs").readFileSync(fixture, "utf8"));
const cue = require(kitDir + "/cue.js"), anim = require(kitDir + "/anim.js"), laptop = require(kitDir + "/laptop.js");
const out = {};
const run = (name, fn) => { try { out[name] = { ok: fn() }; } catch (e) { out[name] = { err: String(e && e.message || e), type: e && e.constructor && e.constructor.name }; } };
cue.setWords(WORDS);
const NW = WORDS.map(w => ({ ...w, n: cue.norm(w.w) }));
CASES.forEach(([p, from], i) => run("match" + i, () => cue.matchPhrase(NW, p, from)));
run("findPhrase_0", () => cue.findPhrase("of the", 0));
run("findPhrase_2", () => cue.findPhrase("of the", 2.0));
run("findPhrase_again_0", () => cue.findPhrase("of the", 0));
const i = cue.findPhrase("one of the", 0);
run("k0", () => cue.phraseWord(i, "one of the", 0));
run("k2", () => cue.phraseWord(i, "one of the", 2));
run("k_last", () => cue.phraseWord(i, "one of the", -1));
run("k_past", () => cue.phraseWord(i, "one of the", 3));
run("k_before", () => cue.phraseWord(i, "one of the", -4));
const fps = 30000 / 1001, beat = { id: "b1", f: 0, dur: 90, inF: 0, outF: 0, srcStart: 12 };
run("cueFrame_best", () => cue.cueFrame("best", 0, beat, fps));
run("cueFrame_seconds", () => cue.cueFrame(1.5, 0, beat, fps));
run("cueFrame_nobeat", () => cue.cueFrame("best", 0, null, fps));
run("cueFrame_last_word_at_end", () => cue.cueFrame("a month.", -1, { ...beat, srcStart: Math.round(3.8 * fps) }, fps));
run("cueFrame_missing_names_beat", () => cue.cueFrame("won of the", 0, beat, fps));
const endBeat = { ...beat, srcStart: Math.round(3.8 * fps) };
run("say_end_spoken", () => cue.sayFrames(["a", "month."], "a month", endBeat, fps));
run("say_end_spread", () => cue.sayFrames(["a", "whole", "month"], "a month", endBeat, fps));
run("say_end_overrun", () => cue.sayFrames(["month", "more"], "month more", endBeat, fps));
run("ramp_zero_before", () => cue.ramp(4, 5, 5));
run("ramp_zero_at", () => cue.ramp(5, 5, 5));
run("ramp_normal", () => cue.ramp(5, 0, 10));
run("count_dur0", () => cue.ramp(10, 10 - cue.sec(0.07, fps), 10 - cue.sec(0.07, fps) + cue.sec(0, fps)));
for (const [name, b] of Object.entries({
  hardcut_in: { f: 0, dur: 60, inF: 0, outF: 12, srcStart: 0 },
  hardcut_both: { f: 60, dur: 60, inF: 0, outF: 0, srcStart: 0 },
  carried: { f: 3, dur: 60, inF: 0, outF: 0, srcStart: 0, roomIn: false, carryF: 0 },
  normal_mid: { f: 5, dur: 60, inF: 12, outF: 12, srcStart: 0 },
})) run("fades_" + name, () => anim.fades(b, fps));
run("fades_nobeat", () => anim.fades(null, fps));
const full = { x: 0, y: 0, w: 3200 }, A = { x: 1000, y: 500, w: 1600 }, B = { x: 2000, y: 1000, w: 800 };
const keys = [{ frame: 20, rect: A }, { frame: 30, rect: B }];
run("laptop_path", () => Array.from({ length: 80 }, (_, f) => laptop.focusRect(full, keys, f, 22, 4)));
run("laptop_unsorted", () => laptop.focusRect(full, [keys[1], keys[0]], 200, 22, 4));
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(NODE, "node is not installed: the motion kit logic checks are skipped")
class MotionKitLogicTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        nm = typescript_dir()
        if not nm:
            raise unittest.SkipTest("no typescript package: set SKILL_NODE_MODULES to a node_modules folder that has it")
        cls.tmp = Path(tempfile.mkdtemp(prefix="motion-kit-"))
        kit = cls.tmp / "kit"
        kit.mkdir()
        env = None
        if (Path(nm) / "remotion" / "package.json").is_file() and (Path(nm) / "react" / "package.json").is_file():
            env = {"NODE_PATH": nm, "PATH": str(Path(NODE).parent)}
        else:
            for rel, text in STUBS.items():
                f = cls.tmp / "node_modules" / rel
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(text, encoding="utf-8")
        files = sorted(KIT.glob("*.ts")) + sorted(KIT.glob("*.tsx"))
        r = subprocess.run([NODE, "-e", TRANSPILE_JS, str(Path(nm) / "typescript"), str(kit), *map(str, files)],
                           capture_output=True, text=True, timeout=120)
        if r.returncode:
            shutil.rmtree(cls.tmp, True)
            raise AssertionError("transpile failed: " + r.stderr)
        fixture = cls.tmp / "fixture.json"
        fixture.write_text(json.dumps({"WORDS": WORDS, "CASES": MATCH_CASES}), encoding="utf-8")
        r = subprocess.run([NODE, "-e", RUN_JS, str(kit), str(fixture)], capture_output=True, text=True, timeout=120,
                           cwd=cls.tmp, env=env)
        if r.returncode:
            shutil.rmtree(cls.tmp, True)
            raise AssertionError("kit run failed: " + r.stderr + r.stdout)
        cls.out = json.loads(r.stdout.strip().splitlines()[-1])
        cls.real_remotion = env is not None

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, True)

    def ok(self, name):
        res = self.out[name]
        self.assertIn("ok", res, f"{name} threw: {res.get('err')}")
        return res["ok"]

    def err(self, name):
        res = self.out[name]
        self.assertIn("err", res, f"{name} did not throw: {res.get('ok')}")
        self.assertNotEqual(res.get("type"), "TypeError", f"{name}: {res['err']}")
        return res["err"]

    def match(self, phrase, frm):
        return f"match{MATCH_CASES.index((phrase, frm))}"

    def test_exact_match_and_normalisation(self):
        self.assertEqual(self.ok(self.match("one of the", 0.0)), 1)
        self.assertEqual(self.ok(self.match("One, of THE", 0.0)), 1)
        self.assertEqual(self.ok(self.match("two of the", 0.0)), 6)
        self.assertEqual(self.ok(self.match("wont cost", 0.0)), 10)
        self.assertEqual(self.ok(self.match("$5 a month", 3.0)), 12)
        self.assertEqual(self.ok(self.match("Tools", 1.5)), 5)  # 1.2 is inside the 0.3 s look-back

    def test_wrong_phrase_throws_with_nearest_candidate(self):
        msg = self.err(self.match("won of the", 0.0))
        self.assertIn('CUE MISSING: "won of the"', msg)
        self.assertIn('nearest: "one of the" at 0.50s', msg)
        self.assertIn("CUE MISSING", self.err(self.match("won of the best", 0.0)))

    def test_look_back_is_0_3_seconds(self):
        self.assertEqual(self.ok(self.match("one of", 0.79)), 1)
        self.assertIn('nearest: "one of" at 0.50s', self.err(self.match("one of", 0.81)))
        self.assertEqual(self.ok("findPhrase_0"), 2)
        self.assertEqual(self.ok("findPhrase_2"), 7)  # the cache is keyed on the start time too
        self.assertEqual(self.ok("findPhrase_again_0"), 2)

    def test_end_of_transcript_is_bounded(self):
        self.assertEqual(self.ok(self.match("a month", 3.9)), 13)
        self.assertEqual(self.ok(self.match("month.", 4.0)), 14)
        self.err(self.match("month extra", 0.0))
        self.err(self.match("a month more", 0.0))
        self.assertEqual(len(self.ok("say_end_spoken")), 2)
        self.assertEqual(len(self.ok("say_end_spread")), 3)
        self.assertIn("CUE MISSING", self.err("say_end_overrun"))
        self.assertIsInstance(self.ok("cueFrame_last_word_at_end"), int)

    def test_empty_phrase_throws(self):
        self.assertIn("CUE EMPTY", self.err(self.match("...", 0.0)))
        self.assertIn("CUE EMPTY", self.err(self.match("", 0.0)))

    def test_k_inside_the_phrase_only(self):
        self.assertEqual(self.ok("k0"), 1)
        self.assertEqual(self.ok("k2"), 3)
        self.assertEqual(self.ok("k_last"), 3)
        self.assertIn("CUE WORD", self.err("k_past"))
        self.assertIn("CUE WORD", self.err("k_before"))

    def test_cue_frames_use_the_given_rate(self):
        fps = 30000 / 1001
        self.assertEqual(self.ok("cueFrame_best"), round((0.9 - 12 / fps) * fps))
        self.assertEqual(self.ok("cueFrame_seconds"), round(1.5 * fps))
        self.assertIsNone(self.ok("cueFrame_nobeat"))
        self.assertIn("beat b1", self.err("cueFrame_missing_names_beat"))

    def test_zero_lengths_are_instant(self):
        self.assertEqual(self.ok("ramp_zero_before"), 0)
        self.assertEqual(self.ok("ramp_zero_at"), 1)
        self.assertAlmostEqual(self.ok("ramp_normal"), 0.5)
        self.assertEqual(self.ok("count_dur0"), 1)
        self.assertEqual(self.ok("fades_hardcut_in")["room"], 1)
        self.assertEqual(self.ok("fades_hardcut_in")["content"], 1)
        self.assertEqual(self.ok("fades_hardcut_both")["content"], 1)
        self.ok("fades_carried")
        self.assertEqual(self.ok("fades_nobeat")["content"], 1)
        mid = self.ok("fades_normal_mid")
        self.assertTrue(0 < mid["room"] < 1, mid)

    def test_laptop_glides_from_where_it_is(self):
        path = self.ok("laptop_path")
        self.assertEqual(path[0]["w"], 3200)
        self.assertEqual(path[-1], {"x": 2000, "y": 1000, "w": 800})
        steps = [abs(b["x"] - a["x"]) + abs(b["y"] - a["y"]) + abs(b["w"] - a["w"]) for a, b in zip(path, path[1:])]
        # the second glide starts at frame 26, mid-way through the first: the camera continues from where it is (a snap
        # to the first target would jump ~1800 px-units in that frame); no frame moves more than the glide's peak speed
        self.assertLess(steps[25], 2 * steps[24], steps)
        self.assertLess(max(steps), 600, steps)
        self.assertEqual(self.ok("laptop_unsorted"), {"x": 2000, "y": 1000, "w": 800})

    def test_word_times_agrees_with_the_kit(self):
        for k, (phrase, frm) in enumerate(MATCH_CASES):
            res = self.out[f"match{k}"]
            try:
                got = WT.find(WORDS, phrase, frm)
            except WT.PhraseError as e:
                self.assertIn("err", res, f"{phrase!r}@{frm}: word_times missed, kit found {res.get('ok')}")
                near = res["err"].split("; ", 1)[-1].split(". Fix")[0] if "nearest" in res["err"] else None
                if near:
                    self.assertIn(near, str(e), phrase)
                continue
            self.assertEqual(res.get("ok"), got, f"{phrase!r}@{frm}: kit {res}")


class WordTimesTest(unittest.TestCase):
    def test_cli_exits_1_and_names_the_nearest_candidate(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "words.json"
            f.write_text(json.dumps(WORDS), encoding="utf-8")
            r = subprocess.run([sys.executable, "-I", str(SKILL / "scripts" / "word_times.py"), "0", "one of the",
                                "won of the", "--words", str(f)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 1, r.stderr)
        lines = r.stdout.splitlines()
        self.assertEqual(lines[0], "0.50  one of the")
        self.assertTrue(lines[1].startswith("MISSING  won of the"), lines[1])
        self.assertIn('nearest: "one of the" at 0.50s', lines[1])

    def test_punctuation_only_phrase_is_rejected(self):
        with self.assertRaises(WT.PhraseError):
            WT.find(WORDS, "...", 0)

    def test_no_fuzzy_match(self):
        with self.assertRaises(WT.PhraseError):
            WT.find(WORDS, "won of the", 0)
        self.assertEqual(WT.find(WORDS, "two of the", 0), 6)


if __name__ == "__main__":
    unittest.main()
