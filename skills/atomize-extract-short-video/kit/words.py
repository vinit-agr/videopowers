"""Words with timings: read the common JSON shapes, split into numbered sentences, snap times to word edges.

Every word becomes {"w": text, "s": start seconds, "e": end seconds}, in time order.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

TEXT_KEYS = ("punctuated_word", "w", "word", "text", "token")
START_KEYS = ("s", "start", "start_time", "startTime", "from")
END_KEYS = ("e", "end", "end_time", "endTime", "to")
SKIP_TYPES = {"spacing", "audio_event", "punctuation", "silence", "pause"}
SENTENCE_END = re.compile(r"[.?!]['\")\]]*$")
GAP_SPLIT = 1.5      # a pause this long ends a sentence even without punctuation
GAP_FLAG = 1.0       # a pause this long before a sentence is shown as GAP
LONG_SENTENCE = 30.0  # an unpunctuated stretch longer than this is cut at its longest pause
FRAG_S = 0.15        # a "sentence" shorter than this is a sliver of a word left at an edit's cut point

OPENERS = {"so", "and", "but", "or", "because", "also", "plus", "then", "anyway", "which", "now", "okay", "ok"}
DANGLING = {"he", "she", "they", "it", "this", "that", "these", "those", "them", "his", "her", "their", "its",
            "there"}
NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
    "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
SCALES = {"hundred": 100, "thousand": 1000, "million": 1_000_000, "billion": 1_000_000_000}


def _first(d: dict, keys: tuple[str, ...]):
    for k in keys:
        if k in d and d[k] is not None:
            return d[k]
    return None


def _raw_list(data) -> list:
    """Find the list of word objects inside the common shapes."""
    if isinstance(data, list):
        if data and isinstance(data[0], dict) and "words" in data[0] and not _first(data[0], TEXT_KEYS):
            return [w for seg in data for w in seg.get("words") or []]  # a list of segments
        return data
    if not isinstance(data, dict):
        raise ValueError("words file: expected a list or an object")
    if isinstance(data.get("words"), list):
        return data["words"]
    if isinstance(data.get("segments"), list):  # whisper-style
        return [w for seg in data["segments"] for w in seg.get("words") or []]
    try:  # deepgram-style
        return data["results"]["channels"][0]["alternatives"][0]["words"]
    except (KeyError, IndexError, TypeError):
        pass
    for v in data.values():  # one level down, for a wrapper such as {"transcript": {"words": [...]}}
        if isinstance(v, dict) and isinstance(v.get("words"), list):
            return v["words"]
    raise ValueError("words file: no list of words found (expected a list, or an object with 'words' or 'segments')")


def parse_words(data) -> list[dict]:
    """Normalise any supported shape to [{"w","s","e"}], sorted by start, seconds."""
    raw = _raw_list(data)
    ms = False
    if raw and isinstance(raw[0], dict) and ("start_ms" in raw[0] or "end_ms" in raw[0]):
        ms = True
    out = []
    for r in raw:
        if not isinstance(r, dict):
            continue
        if str(r.get("type", "word")).lower() in SKIP_TYPES:
            continue
        text = _first(r, TEXT_KEYS)
        s = r.get("start_ms") if ms else _first(r, START_KEYS)
        e = r.get("end_ms") if ms else _first(r, END_KEYS)
        if text is None or s is None or e is None:
            continue
        text = str(text).strip()
        if not text:
            continue
        s, e = float(s), float(e)
        if ms:
            s, e = s / 1000.0, e / 1000.0
        out.append({"w": text, "s": round(s, 3), "e": round(max(e, s), 3)})
    out.sort(key=lambda x: (x["s"], x["e"]))
    if not out:
        raise ValueError("words file: no timed words found")
    return out


def load_words(path: Path) -> list[dict]:
    return parse_words(json.loads(Path(path).read_text()))


def norm(token: str) -> str:
    """Lower case, letters, digits and inner apostrophes only."""
    t = token.lower().replace("’", "'")
    t = re.sub(r"[^\w'%$.]", "", t)
    return t.strip("'.").replace("_", "")


def plain(text: str) -> list[str]:
    return [n for n in (norm(t) for t in text.split()) if n]


def display_text(tokens: list[str]) -> str:
    """Tokens joined for people to read: a token the transcriber split off with a leading hyphen ("front",
    "-end") is joined to the word before ("front-end"). The kit's own text and hashes keep the raw tokens."""
    out: list[str] = []
    for t in tokens:
        if out and len(t) > 1 and t[0] == "-" and t[1].isalnum():
            out[-1] += t
        else:
            out.append(t)
    return " ".join(out)


def sentences(words: list[dict]) -> list[dict]:
    """Split words into sentences: [{"n", "id", "start", "end", "i0", "i1", "text", "gap", "flags"}].
    i0..i1 are word indexes, inclusive."""
    groups: list[list[int]] = []
    cur: list[int] = []
    for i, w in enumerate(words):
        if cur and w["s"] - words[cur[-1]]["e"] >= GAP_SPLIT:
            groups.append(cur)
            cur = []
        cur.append(i)
        if SENTENCE_END.search(w["w"]):
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    split: list[list[int]] = []
    for g in groups:
        split += _split_long(g, words)
    out = []
    for n, g in enumerate(split, 1):
        i0, i1 = g[0], g[-1]
        gap = words[i0]["s"] - words[i0 - 1]["e"] if i0 > 0 else 0.0
        text = " ".join(words[i]["w"] for i in g)
        flags = sentence_flags(text, gap)
        if words[i1]["e"] - words[i0]["s"] < FRAG_S:
            flags.insert(0, "FRAG")
        out.append({"n": n, "id": sid(n), "start": words[i0]["s"], "end": words[i1]["e"], "i0": i0, "i1": i1,
                    "text": text, "gap": round(gap, 2), "flags": flags})
    return out


def fragment_words(sents: list[dict]) -> set[int]:
    """Word indexes inside FRAG sentences: slivers of a word left at the long video's cut points."""
    return {i for s in sents if "FRAG" in (s.get("flags") or []) for i in range(s["i0"], s["i1"] + 1)}


def _split_long(g: list[int], words: list[dict]) -> list[list[int]]:
    if len(g) < 4 or words[g[-1]]["e"] - words[g[0]]["s"] <= LONG_SENTENCE:
        return [g]
    best, at = -1.0, 0
    for k in range(1, len(g)):
        gap = words[g[k]]["s"] - words[g[k - 1]]["e"]
        if gap > best:
            best, at = gap, k
    return _split_long(g[:at], words) + _split_long(g[at:], words)


def sid(n: int) -> str:
    return f"S{n:03d}"


def sentence_flags(text: str, gap: float) -> list[str]:
    """Few flags, each one worth a look: GAP (a long pause before), OPENER (starts with a joining word),
    REF (starts with a word that points back), NUM (says a number), Q (a question)."""
    toks = plain(text)
    flags = []
    if gap >= GAP_FLAG:
        flags.append("GAP")
    if toks and toks[0] in OPENERS:
        flags.append("OPENER")
    if toks and toks[0] in DANGLING:
        flags.append("REF")
    if numbers_in(text, lone_one=False):
        flags.append("NUM")
    if text.rstrip().rstrip("'\")]").endswith("?"):
        flags.append("Q")
    return flags


def sentences_md(sents: list[dict]) -> str:
    lines = ["# Sentences", "",
             "Every sentence of the long video, numbered. Times are seconds on the words timeline. Flags: GAP = a long",
             "pause before it, OPENER = starts with a joining word, REF = starts with a word that points back,",
             "NUM = says a number, Q = a question, FRAG = a sliver of a word (under 0.15 s) left at a cut of the",
             "long video, not a sentence: never start or end a clip on it; a piece that crosses it skips it.", ""]
    for s in sents:
        fl = f"  [{' '.join(s['flags'])}]" if s["flags"] else ""
        lines.append(f"{s['id']} {fmt_t(s['start'])}-{fmt_t(s['end'])}{fl}  {s['text']}")
    return "\n".join(lines) + "\n"


def fmt_t(t: float) -> str:
    m, s = divmod(t, 60)
    return f"{int(m)}:{s:05.2f}"


# ---------------------------------------------------------------- snapping

def snap_start(words: list[dict], t: float) -> int:
    """Index of the word a piece starting at t begins with: the word under t, else the next word."""
    for i, w in enumerate(words):
        if w["e"] > t:
            return i
    return len(words) - 1


def snap_end(words: list[dict], t: float) -> int:
    """Index of the word a piece ending at t ends with: the word under t, else the word before."""
    for i in range(len(words) - 1, -1, -1):
        if words[i]["s"] < t:
            return i
    return 0


def cut_points(words: list[dict], i0: int, i1: int, pad: float = 0.15) -> tuple[float, float]:
    """Cut-in and cut-out times for words i0..i1: the word edges moved into the silence around them,
    at most `pad` seconds and at most half the gap to the neighbouring word."""
    s, e = words[i0]["s"], words[i1]["e"]
    before = s - words[i0 - 1]["e"] if i0 > 0 else pad * 2
    after = words[i1 + 1]["s"] - e if i1 + 1 < len(words) else pad * 2
    return round(max(0.0, s - min(pad, max(0.0, before) / 2)), 3), round(e + min(pad, max(0.0, after) / 2), 3)


# ---------------------------------------------------------------- numbers

def numbers_in(text: str, lone_one: bool = True, number_words: bool = True) -> set[float]:
    """Every number said in text, as values: digits (12, 1,200, 3.5, 40%, $20, 10k) and number words
    (forty five, two hundred, three thousand). With lone_one false, a bare "one" ("the one habit", "a sharp
    one") does not count. With number_words false only digits count (for descriptive prose, where "two ways"
    or "a few hundred" is not a claim)."""
    vals: set[float] = set()
    toks = [t.lower().strip(".,;:!?\"'()[]") for t in text.replace("-", " ").split()]
    run: list[str] = []

    def flush():
        if run == ["one"] and not lone_one:
            run.clear()
        if run:
            v = _words_value(run)
            if v is not None:
                vals.add(v)
            run.clear()
    for t in toks:
        m = re.fullmatch(r"[$€£]?(\d[\d,]*(?:\.\d+)?)(%|k|m|x|s)?", t)
        if m:
            flush()
            v = float(m.group(1).replace(",", ""))
            vals.add(v)
            if m.group(2) == "k":
                vals.add(v * 1000)
            if m.group(2) == "m":
                vals.add(v * 1_000_000)
            continue
        if number_words and (t in NUMBER_WORDS or t in SCALES or (t == "and" and run)):
            run.append(t)
            continue
        flush()
    flush()
    return vals


def _words_value(run: list[str]) -> float | None:
    while run and run[-1] == "and":
        run = run[:-1]
    if not run:
        return None
    total, cur = 0, 0
    for t in run:
        if t == "and":
            continue
        if t in NUMBER_WORDS:
            cur += NUMBER_WORDS[t]
        elif t == "hundred":
            cur = (cur or 1) * 100
        else:
            total += (cur or 1) * SCALES[t]
            cur = 0
    return float(total + cur)


# ---------------------------------------------------------------- word fixes

def find_phrase(words: list[dict], old: str, lo: int = 0, hi: int | None = None) -> list[tuple[int, int]]:
    """Every run of tokens words[i..j] (i in lo..hi) whose plain words are exactly the plain words of old.
    A token may hold several words ("2 in 100"), so runs are compared word by word."""
    want = plain(old)
    if not want:
        return []
    hi = len(words) - 1 if hi is None else min(hi, len(words) - 1)
    hits = []
    for i in range(max(0, lo), hi + 1):
        got: list[str] = []
        j = i
        while j < len(words) and len(got) < len(want):
            got += plain(words[j]["w"])
            if got != want[:len(got)]:
                break
            j += 1
        if got == want:
            hits.append((i, j - 1))
    return hits


def apply_fix(words: list[dict], i: int, j: int, new: str) -> list[dict]:
    """Replace tokens i..j with the words of new, keeping one token per timed word. With more new words than
    tokens, the last token holds the rest ("2 in 100" in one token is fine). With fewer, each removed token's
    time is merged into the token before it. Trailing punctuation of the old run is kept when new has none."""
    nw = new.split()
    if not nw:
        raise ValueError("a fix needs the new words (to delete a word, replace it together with its neighbour)")
    old = words[i:j + 1]
    tail = re.search(r"[.?!,;:]+['\")\]]*$", old[-1]["w"])
    if tail and not re.search(r"[.?!,;:]['\")\]]*$", nw[-1]):
        nw[-1] += tail.group(0)
    k = len(old)
    if len(nw) >= k:
        texts = nw[:k - 1] + [" ".join(nw[k - 1:])]
        fixed = [dict(w, w=t) for w, t in zip(old, texts)]
    else:
        fixed = [dict(w, w=t) for w, t in zip(old, nw)]
        fixed[-1]["e"] = old[-1]["e"]
    return words[:i] + fixed + words[j + 1:]


def fix_location(words: list[dict], fix: dict, slack: float = 2.0) -> tuple[int, int] | None:
    """Where a recorded fix applies in a fresh copy of the words: the old words starting nearest fix["at"]."""
    hits = [(abs(words[a]["s"] - float(fix["at"])), a, b) for a, b in find_phrase(words, fix["old"])]
    hits = [h for h in hits if h[0] <= slack]
    return (min(hits)[1], min(hits)[2]) if hits else None
