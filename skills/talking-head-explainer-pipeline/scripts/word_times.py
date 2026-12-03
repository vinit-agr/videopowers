"""Find when phrases are spoken: prints the start (seconds) of the first match of each phrase at or after AFTER, from
transcript/words.json ([{w, s, e}]). Used to place beats and check cue words while planning and building.
Same rule as the motion kit's cue.tsx, so the plan and the render agree: exact match of normalised words (lowercase,
apostrophes dropped, other punctuation stripped, digits and words as written), starting at or after AFTER minus a
fixed 0.3 s look-back, no fuzzy fallback. A phrase with no match prints MISSING with the nearest candidate, and the
script exits with code 1; a phrase with no words left after normalising (punctuation only) is an error too.
Usage: python3 word_times.py AFTER "phrase one" "phrase two" ... [--words transcript/words.json]"""
import argparse, json, sys, unicodedata

LOOK_BACK = 0.3


def norm(s):
    """Lowercase; drop apostrophes; keep only letters, marks, digits and $ (the kit's norm())."""
    s = unicodedata.normalize("NFKC", s).lower().replace("'", "").replace("’", "")
    return "".join(c for c in s if c == "$" or unicodedata.category(c)[0] in "LMN")


def tokens(phrase):
    return [t for t in (norm(x) for x in phrase.split()) if t]


class PhraseError(ValueError):
    pass


def find(words, phrase, after):
    """Index of the first exact match of the phrase at or after `after - LOOK_BACK` seconds; PhraseError otherwise."""
    t, nw = tokens(phrase), [norm(w["w"]) for w in words]
    n = len(t)
    if not n:
        raise PhraseError(f'"{phrase}" has no words after normalising; cue a spoken word')
    for i in range(len(words) - n + 1):
        if words[i]["s"] < after - LOOK_BACK:
            continue
        if nw[i:i + n] == t:
            return i
    best, best_score, best_dist = -1, 0, float("inf")  # nearest: most words in place, ties closest to `after`
    for i in range(len(words)):
        sc = sum(1 for j in range(n) if i + j < len(words) and nw[i + j] == t[j])
        d = abs(words[i]["s"] - after)
        if sc > best_score or (sc == best_score and sc > 0 and d < best_dist):
            best, best_score, best_dist = i, sc, d
    near = "no candidate" if best < 0 else \
        f'nearest: "{" ".join(w["w"] for w in words[best:best + n])}" at {words[best]["s"]:.2f}s'
    raise PhraseError(f'"{phrase}" is not in the transcript at or after {after:.2f}s; {near}')


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("after", type=float)
    ap.add_argument("phrases", nargs="+")
    ap.add_argument("--words", default="transcript/words.json")
    a = ap.parse_args(argv)
    with open(a.words, encoding="utf-8") as fh:
        words = json.load(fh)
    missing = 0
    for p in a.phrases:
        try:
            print(f"{words[find(words, p, a.after)]['s']:.2f}  {p}")
        except PhraseError as e:
            missing += 1
            print(f"MISSING  {p}  ({e})")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
