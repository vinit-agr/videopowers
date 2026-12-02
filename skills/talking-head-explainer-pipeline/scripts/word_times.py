"""Find when phrases are spoken: prints the start (seconds) of the first match of each phrase at or after AFTER, from
transcript/words.json ([{w, s, e}]). Used to place beats and check cue words while planning and building.
Usage: python3 word_times.py AFTER "phrase one" "phrase two" ... [--words transcript/words.json]"""
import argparse, json, re

ap = argparse.ArgumentParser()
ap.add_argument("after", type=float)
ap.add_argument("phrases", nargs="+")
ap.add_argument("--words", default="transcript/words.json")
a = ap.parse_args()
W = json.load(open(a.words, encoding="utf-8"))
norm = lambda s: re.sub(r"[^a-z0-9$]+", "", s.lower().replace("'", "").replace("’", ""))
nw = [norm(w["w"]) for w in W]
for p in a.phrases:
    t = [norm(x) for x in p.split() if norm(x)]
    hit = next((i for i, w in enumerate(W) if w["s"] >= a.after - 1.2
                and all(i + j < len(W) and nw[i + j] == t[j] for j in range(len(t)))), None)
    print(f"{W[hit]['s']:.2f}  {p}" if hit is not None else f"MISSING  {p}")
