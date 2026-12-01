"""Candidates: resolve pieces to word-snapped times, run the kit's checks, rank and pick.

A candidate (in candidates.json) names its pieces by sentence ("S012" or "S012-S015") or by time
({"start": 101.2, "end": 130.5}); the kit snaps every piece to word edges, merges pieces with no word
between them, and refuses pieces out of order.
"""
from __future__ import annotations

import hashlib
import re

import paths
import words as W

ID_RE = re.compile(r"^C\d{2,3}$")
LONG_VIDEO_REFS = ["as i said", "like i said", "as i mentioned", "like i mentioned", "as we saw", "as you saw",
                   "in this video", "this video", "earlier in", "later in", "next chapter", "previous chapter",
                   "last chapter", "next section", "coming up", "in a minute", "we'll get to"]
# Phrases that often point outside the clip but are fine when the clip itself holds what they point to: a
# warning, never a fail. Each is (pattern on the plain words, kind); see _pointer_warnings.
ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]
COUNTED = ("surprise|point|reason|mistake|metric|step|tip|rule|thing|example|way|lesson|myth|sign|habit|question|"
           "problem|part|idea|factor|item|stage|level|finding")
NUM_WORD = "one|two|three|four|five|six|seven|eight|nine|ten"
POINTER_WARN = [
    (r"\b(?:from|mentioned|shown|listed|described) above\b", "plain"),
    (r"\bthe same (?:study|report|survey|data|chart|graph|list|example|story|research|paper|test|case|numbers?|"
     r"target|client|company|source|experiment|group)\b", "plain"),
    (rf"\b({'|'.join(ORDINALS[1:])}) (?:{COUNTED})s?\b", "ordinal"),
    (rf"\b({COUNTED}|number) (?:number )?(\d+|{NUM_WORD})\b", "numbered"),
]
QUALIFIERS = {"not", "never", "no", "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "won't", "can't",
              "cannot", "shouldn't", "sometimes", "rarely", "usually", "only", "unless", "except", "maybe",
              "might", "if"}
QUALIFIER_LOOK = 4     # words looked at on each side of a cut
QUALIFIER_GAP = 2.0    # seconds; a word further away from the cut than this is not checked
HEDGE = re.compile(r"\b(but|though|although|however|weaker|copy|unclear|confus\w*|assum\w*|points? (to|back)|"
                   r"unseen|jumps?|spreads?|drifts?|wanders?|never (said|explained|shown))\b", re.I)
OVERLAP_SAME = 0.5     # two clips sharing more than this share of the shorter one are near copies
# A person pointed to in the clip's opening before the clip says who it is. he/she and their forms always need an
# introduction; they/them only right at the start, where nothing comes before them.
PERSON_PRONOUNS = {"he", "him", "his", "himself", "she", "her", "hers", "herself"}
PLURAL_PRONOUNS = {"they", "them", "their", "theirs", "themselves"}
OPENING_SENTENCES = 2  # the stretch of the clip checked for an unnamed person
PERSON_NOUNS = set("""person people man men woman women guy lady someone somebody anyone everyone nobody mother mom mum
father dad parent child children kid son daughter baby boy girl brother sister wife husband partner friend family
grandmother grandfather grandma grandpa teen teenager adult customer client patient user visitor caller buyer seller
shopper consumer lead prospect founder owner ceo manager boss employee colleague coworker worker staff team doctor
nurse therapist teacher student coach reader viewer listener member neighbour neighbor guest host chef cook driver
author writer artist player fan subscriber follower human individual homeowner entrepreneur investor engineer
developer designer marketer salesperson receptionist assistant agent rep candidate applicant tenant landlord""".split())
NAME_SKIP = {"i", "i'm", "i've", "i'll", "i'd", "ok", "okay"}
# Fresh-viewer concerns that name a gate problem (they fail until answered); other concerns are notes.
GATE_CONCERN = re.compile(r"\b(point\w*|refer\w*|unnamed|introduc\w*|who (?:is|are|was)|unseen|(?:never|not) (?:saw|seen|"
                          r"said|shown|explained|named)|outside the clip|context|jumps?|jumped|topic|scheme|bigger|spreads?|"
                          r"several ideas|more than one idea|two ideas|mid[- ]thought|unfinished|cut off|"
                          r"the (?:one|second|third|same))\b", re.I)
# A concern about a person the clip never introduces (a person word and an introduction word): it needs a
# fresh_answer naming who it is (an unnamed person in the opening fails on its own, answered or not).
PERSON_CONCERN = re.compile(r"\b(?:she|he|her|him|his|they|them|person|who)\b", re.I)
INTRO_CONCERN = re.compile(r"unnamed|introduc|identif|\bnamed\b|\bwho (?:she|he|they|her|him|this person) (?:is|are|was)\b",
                           re.I)
STOP = {"the", "a", "an", "to", "of", "and", "or", "in", "on", "for", "is", "it", "you", "your", "we", "i", "that",
        "this", "with", "at", "be", "are", "was", "so", "but", "as", "do", "if", "they", "my", "our", "not"}


class PieceError(ValueError):
    pass


def _sentence_range(ref: str, sents: list[dict]) -> tuple[int, int]:
    m = re.fullmatch(r"\s*S(\d+)\s*(?:-\s*S?(\d+))?\s*", str(ref))
    if not m:
        raise PieceError(f"bad sentence reference {ref!r} (use S012 or S012-S015)")
    a = int(m.group(1))
    b = int(m.group(2) or a)
    if not (1 <= a <= b <= len(sents)):
        raise PieceError(f"sentence reference {ref!r} is outside S001-{W.sid(len(sents))} or reversed")
    return sents[a - 1]["i0"], sents[b - 1]["i1"]


def resolve_pieces(cand: dict, words: list[dict], sents: list[dict]) -> list[dict]:
    """[{"i0", "i1", "start", "end", "why"}] word-snapped, merged where no word lies between.
    Raises PieceError for an unreadable, empty, overlapping or out-of-order piece."""
    raw = cand.get("pieces") or []
    if not raw:
        raise PieceError("no pieces")
    got = []
    for k, p in enumerate(raw, 1):
        if isinstance(p, str):
            p = {"sentences": p}
        if not isinstance(p, dict):
            raise PieceError(f"piece {k}: expected an object or 'S012-S015'")
        if p.get("sentences"):
            i0, i1 = _sentence_range(p["sentences"], sents)
            if p.get("start") is not None:
                i0 = max(i0, W.snap_start(words, float(p["start"])))
            if p.get("end") is not None:
                i1 = min(i1, W.snap_end(words, float(p["end"])))
        elif p.get("start") is not None and p.get("end") is not None:
            i0, i1 = W.snap_start(words, float(p["start"])), W.snap_end(words, float(p["end"]))
        else:
            raise PieceError(f"piece {k}: give 'sentences' or 'start' and 'end'")
        if i1 < i0:
            raise PieceError(f"piece {k}: holds no words after snapping")
        got.append({"i0": i0, "i1": i1, "why": str(p.get("why") or "").strip()})
    for k in range(1, len(got)):
        if got[k]["i0"] <= got[k - 1]["i1"]:
            raise PieceError(f"piece {k + 1} starts before piece {k} ends: pieces play in the speaker's order")
    got = _skip_fragments(got, words, W.fragment_words(sents))
    merged = [dict(got[0])]
    for p in got[1:]:
        if p["i0"] == merged[-1]["i1"] + 1:
            merged[-1]["i1"] = p["i1"]  # no word skipped: one piece
        else:
            merged.append(dict(p))
    for p in merged:
        p["start"], p["end"] = words[p["i0"]]["s"], words[p["i1"]]["e"]
        p["cut_in"], p["cut_out"] = W.cut_points(words, p["i0"], p["i1"])
    return merged


def _skip_fragments(got: list[dict], words: list[dict], frag: set[int]) -> list[dict]:
    """Pieces with the FRAG slivers (left at the long video's cut points) taken out: a piece that crosses one is
    split there, and the new part carries "frag_split" and its own why."""
    if not frag:
        return got
    out = []
    for k, p in enumerate(got, 1):
        runs: list[list[int]] = []
        for i in range(p["i0"], p["i1"] + 1):
            if i in frag:
                runs.append([])
            elif runs and runs[-1]:
                runs[-1][1] = i
            else:
                runs.append([i, i])
        runs = [r for r in runs if r]
        if not runs:
            raise PieceError(f"piece {k}: holds only edit fragments (FRAG)")
        for n, (a, b) in enumerate(runs):
            if n == 0:
                out.append({"i0": a, "i1": b, "why": p["why"]})
            else:
                skipped = " ".join(words[i]["w"] for i in range(runs[n - 1][1] + 1, a))
                out.append({"i0": a, "i1": b, "why": f"skips the edit fragment '{skipped}' (FRAG)", "frag_split": True})
    return out


def unnamed_person(pieces: list[dict], words: list[dict], person_word: str = "") -> str | None:
    """The first he/she (or they/them right at the start) in the clip's opening sentences said before the clip
    introduces a person (a name, a word such as "a nurse" or "the customer", or the candidate's person_word)."""
    own = {W.norm(x) for x in str(person_word or "").split() if W.norm(x)}
    sent_start, n_sent, k = True, 0, 0
    introduced = False
    for p in pieces:
        for i in range(p["i0"], p["i1"] + 1):
            raw = words[i]["w"]
            for tok in raw.split():
                t = W.norm(tok)
                base = re.sub(r"'s$", "", t)
                base = base[:-1] if base.endswith("s") and base[:-1] in PERSON_NOUNS else base
                if t in PERSON_PRONOUNS and not introduced:
                    return tok.strip(".,;:!?\"'")
                if t in PLURAL_PRONOUNS and k < 3 and not introduced:
                    return tok.strip(".,;:!?\"'")
                if base in PERSON_NOUNS or t in own or base in own or (
                        tok[:1].isupper() and not sent_start and t not in NAME_SKIP and t.isalpha()):
                    introduced = True
                k += 1
                sent_start = bool(W.SENTENCE_END.search(tok))
                if sent_start:
                    n_sent += 1
                    if n_sent >= OPENING_SENTENCES:
                        return None
    return None


def _person_concern(text: str) -> bool:
    plain = re.sub(r"[\"'\u2018\u2019\u201c\u201d]", "", text)
    return bool(PERSON_CONCERN.search(plain) and INTRO_CONCERN.search(plain))


def black_in_pieces(pieces: list[dict], black: list[dict]) -> list[str]:
    """A warning for every black stretch of the picture (from the working copy) inside a piece's cut."""
    out = []
    for k, p in enumerate(pieces, 1):
        a, b = p.get("cut_in", p["start"]), p.get("cut_out", p["end"])
        for s in black or []:
            if s["start"] < b and s["end"] > a:
                where = "at its start" if s["start"] <= a + 0.3 else "at its end" if s["end"] >= b - 0.3 else "inside it"
                out.append(f"the picture is black {W.fmt_t(s['start'])} to {W.fmt_t(s['end'])} "
                           f"({s['end'] - s['start']:.2f} s), {where} of piece {k}: move the cut past it, or add a "
                           "caveat for the maker to hold a clear frame over it")
    return out


def clip_text(pieces: list[dict], words: list[dict]) -> str:
    return " ".join(words[i]["w"] for p in pieces for i in range(p["i0"], p["i1"] + 1))


def duration(pieces: list[dict]) -> float:
    return round(sum(p["end"] - p["start"] for p in pieces), 2)


def text_hash(text: str) -> str:
    """Ties a fresh-viewer verdict to the exact words it read."""
    return hashlib.sha256(" ".join(text.split()).encode()).hexdigest()[:12]


def fresh_hash(hook: str, text: str) -> str:
    """The fresh viewer reads the on-screen hook line and the words; its verdict carries this hash."""
    return text_hash(f"{hook} | {text}")


def joins(pieces: list[dict], words: list[dict]) -> list[dict]:
    out = []
    for k in range(1, len(pieces)):
        a, b = pieces[k - 1], pieces[k]
        out.append({"after_piece": k, "cut_from": a["end"], "cut_to": b["start"],
                    "skipped_s": round(b["start"] - a["end"], 2), "skipped_words": b["i0"] - a["i1"] - 1,
                    "before": " ".join(w["w"] for w in words[max(a["i0"], a["i1"] - 5):a["i1"] + 1]),
                    "after": " ".join(w["w"] for w in words[b["i0"]:min(b["i1"], b["i0"] + 5) + 1]),
                    "why": b.get("why", "")})
    return out


def clip_words(pieces: list[dict], words: list[dict]) -> list[dict]:
    """The clip's words with source times and clip times (the clip starts at 0, pieces back to back)."""
    out, off = [], 0.0
    for p in pieces:
        for i in range(p["i0"], p["i1"] + 1):
            w = words[i]
            out.append({"w": w["w"], "s": w["s"], "e": w["e"], "clip_s": round(off + w["s"] - p["start"], 3),
                        "clip_e": round(off + w["e"] - p["start"], 3)})
        off += p["end"] - p["start"]
    return out


def fix_caveats(pieces: list[dict], fixes: list[dict]) -> list[str]:
    """One line per word fix (SH/fixes.json) inside the clip that nobody has checked by ear, with its time in the
    clip and in the long video. A fix marked heard is left out."""
    out, off = [], 0.0
    for p in pieces:
        for f in fixes or []:
            if f.get("heard"):
                continue
            at = float(f.get("at", -1))
            if p["start"] - 0.01 <= at <= p["end"]:
                line = (f"word fix at {W.fmt_t(off + at - p['start'])} in the clip ({W.fmt_t(at)} in the long video): "
                        f"heard as \"{f.get('old', '')}\", written as \"{f.get('new', '')}\"; check it by ear")
                if f.get("note"):
                    line += f" ({f['note']})"
                out.append(line)
        off += p["end"] - p["start"]
    return out


def caveats_for(pieces: list[dict], cand: dict, fixes: list[dict]) -> list[str]:
    """What someone must check before the clip is made: unheard word fixes, then the candidate's own caveats."""
    own = [str(x).strip() for x in cand.get("caveats") or [] if str(x).strip()]
    return fix_caveats(pieces, fixes) + own


def _qualifier_near_cuts(pieces: list[dict], words: list[dict]) -> list[str]:
    """Qualifiers just outside a cut, in the same sentence (or the one word after a sentence end): a dropped
    "not" or "only" can flip what the speaker meant."""
    hits = []
    ends = lambda i: bool(W.SENTENCE_END.search(words[i]["w"]))  # noqa: E731
    for k, p in enumerate(pieces, 1):
        look = 1 if ends(p["i1"]) else QUALIFIER_LOOK
        for j in range(p["i1"] + 1, min(len(words), p["i1"] + 1 + look)):
            if words[j]["s"] - p["end"] > QUALIFIER_GAP:
                break
            if W.norm(words[j]["w"]) in QUALIFIERS:
                hits.append(f"'{words[j]['w']}' is said right after piece {k} ends: check the meaning holds")
                break
            if ends(j):
                break
        for j in range(p["i0"] - 1, max(-1, p["i0"] - 1 - QUALIFIER_LOOK), -1):
            if ends(j) or p["start"] - words[j]["e"] > QUALIFIER_GAP:
                break
            if W.norm(words[j]["w"]) in QUALIFIERS:
                hits.append(f"'{words[j]['w']}' is said right before piece {k} starts: check the meaning holds")
                break
    return hits


def said_numbers_ok(text: str, said: set[float], number_words: bool = True) -> list[float]:
    """Numbers in text that the clip never says. With number_words false only digits are looked at."""
    return sorted(v for v in W.numbers_in(text, number_words=number_words) if v not in said)


def _brief_texts(c: dict) -> list[tuple[str, str, bool]]:
    """(field, text, prose). Prose (brief.about, a graphic moment's idea) is your description: only its digits
    are claims. The other fields are the speaker's words: every number in them counts, number words too."""
    b = c.get("brief") or {}
    out = [("hook_title", str(c.get("hook_title") or ""), False), ("brief.about", str(b.get("about") or ""), True)]
    for k in ("key_words", "payoff_words"):
        out += [(f"brief.{k}", str(x), False) for x in b.get(k) or []]
    for m in b.get("graphic_moments") or []:
        if isinstance(m, dict):
            out.append(("brief.graphic_moments", str(m.get("words") or ""), False))
            out.append(("brief.graphic_moments", str(m.get("idea") or ""), True))
        else:
            out.append(("brief.graphic_moments", str(m), True))
    return out


def _num_value(t: str) -> int | None:
    if t.isdigit():
        return int(t)
    return NUM_WORD.split("|").index(t) + 1 if t in NUM_WORD.split("|") else None


def _pointer_warnings(joined: str) -> list[str]:
    """Phrases that may point to something the clip does not show: "from above", "the same study", "the second
    reason" (when the clip never says the first), "step 3" or "metric number 2" (when the clip never says the
    one before)."""
    out: list[str] = []
    for pat, kind in POINTER_WARN:
        for m in re.finditer(pat, joined):
            if kind == "ordinal":
                prev = ORDINALS[ORDINALS.index(m.group(1)) - 1]
                if re.search(rf"\b{prev}\b", joined[:m.start()]):
                    continue
            if kind == "numbered":
                n = _num_value(m.group(2))
                if m.group(1) == "number" and n == 1 and joined[:m.start()].endswith("the "):
                    continue  # "the number one mistake" is a ranking, not a pointer
                if n == 1 and re.search(rf"\b{m.group(1)} (?:number )?(?:2|two)\b", joined[m.end():]):
                    continue  # the clip walks through the list itself
                if n and n > 1:
                    before = {str(n - 1), NUM_WORD.split("|")[n - 2] if n - 2 < 10 else ""}
                    if any(re.search(rf"\b{m.group(1)} (?:number )?{b}\b", joined[:m.start()]) for b in before if b):
                        continue
            msg = (f"says '{m.group(0)}', which may point outside the clip (a list, a source or an earlier part "
                   "the viewer never sees): trim it, or make sure the clip itself holds what it points to")
            if msg not in out:
                out.append(msg)
    return out


def check_candidate(c: dict, words: list[dict], sents: list[dict], settings: dict, fresh: dict) -> dict:
    """Every kit check on one candidate. Returns {"id", "pass", "fails", "warnings", "pieces", "duration_s",
    "text", "hash", "total", "fresh"} (pieces etc. only when they resolve)."""
    cid = str(c.get("id") or "")
    res: dict = {"id": cid, "fails": [], "warnings": [], "topic": c.get("topic", ""),
                 "hook_title": c.get("hook_title", "")}
    F, Wn = res["fails"], res["warnings"]
    if not ID_RE.match(cid):
        F.append("id: use C01, C02, ...")
    for k in ("topic", "hook_title", "payoff", "why_alone"):
        if not str(c.get(k) or "").strip():
            F.append(f"{k}: missing")
    if not str((c.get("brief") or {}).get("about") or "").strip():
        F.append("brief.about: missing")
    try:
        pieces = resolve_pieces(c, words, sents)
    except PieceError as e:
        F.append(f"pieces: {e}")
        res["pass"] = False
        return res
    text = clip_text(pieces, words)
    dur = duration(pieces)
    res.update(pieces=pieces, duration_s=dur, text=text, hash=text_hash(text),
               fresh_hash=fresh_hash(str(c.get("hook_title") or ""), text))
    toks = W.plain(text)
    joined = " ".join(toks)

    # length and shape
    ln = settings["length_s"]
    if dur < ln["min"] or dur > ln["max"]:
        side = f"under {ln['min']} s" if dur < ln["min"] else f"over {ln['max']} s"
        F.append(f"length: {dur:.2f} s of speech, {side} (needs {ln['min']} to {ln['max']} s)")
    n_own = sum(1 for p in pieces if not p.get("frag_split"))
    if n_own > paths.MAX_PIECES:
        F.append(f"pieces: {n_own} after merging, at most {paths.MAX_PIECES}")
    frags = [p["why"] for p in pieces if p.get("frag_split")]
    if frags:
        Wn.append(f"{'; '.join(frags)}: the kit cut it out, so the clip has a join there")
    for j in joins(pieces, words):
        if not j["why"]:
            F.append(f"join after piece {j['after_piece']}: no 'why' (every join is listed with its reason)")

    # stands alone
    if toks and toks[0] in W.OPENERS:
        F.append(f"stands alone: opens with '{text.split()[0]}' (start after it)")
    for ref in LONG_VIDEO_REFS:
        if re.search(rf"(?<!\w){re.escape(ref)}(?!\w)", joined):
            F.append(f"stands alone: says '{ref}', which needs the long video")
    Wn += _pointer_warnings(joined)
    who = unnamed_person(pieces, words, str(c.get("person_word") or ""))
    if who:
        F.append(f"stands alone: '{who}' in the opening points to a person the clip has not introduced: start on "
                 "the line that introduces them (for example the long video's setup line as piece 1), or drop the clip")
    elif toks and toks[0] in W.DANGLING:
        Wn.append(f"opens with '{text.split()[0]}': make sure the clip names who or what it is")
    if not W.SENTENCE_END.search(text.rstrip()):
        Wn.append("does not end on a full stop: check it does not end mid-thought")
    Wn += _qualifier_near_cuts(pieces, words)

    # the hook title is the short's own headline: its numbers are said in the clip (checked with the brief below);
    # the payoff is the speaker's own words
    ht = str(c.get("hook_title") or "")
    if len(ht) > settings["hook"]["max_chars"]:
        F.append(f"hook_title: {len(ht)} characters, at most {settings['hook']['max_chars']}")
    pay = " ".join(W.plain(str(c.get("payoff") or "")))
    if pay and pay not in joined:
        F.append("payoff: not found word for word in the clip")
    said = W.numbers_in(text)
    for where, t, prose in _brief_texts(c):
        miss = said_numbers_ok(t, said, number_words=not prose)
        if miss:
            F.append(f"{where}: number {', '.join(_n(v) for v in miss)} is not said in the clip")

    # judgment: gates and scores
    g = c.get("gates") or {}
    for name in ("stands_alone", "faithful"):
        gv = g.get(name) or {}
        if gv.get("pass") is not True:
            F.append(f"gate {name}: {'failed' if gv.get('pass') is False else 'not judged'}"
                     + (f" ({gv.get('why')})" if gv.get("why") else ""))
    sc = c.get("scores") or {}
    vals = []
    for k in ("hook", "retain", "reward"):
        v = sc.get(k)
        if not isinstance(v, int) or not 1 <= v <= 5:
            F.append(f"scores.{k}: a whole number 1 to 5")
        else:
            vals.append(v)
    if len(vals) == 3:
        res["total"] = sum(vals)
        if sum(vals) < 10 or min(vals) < 3:
            F.append(f"scores: {'/'.join(map(str, vals))} = {sum(vals)}, the bar is 10 of 15 with none under 3")

    # fresh viewer
    fv = fresh.get(cid)
    if not fv:
        F.append("fresh viewer: not run yet")
        res["fresh"] = "pending"
    elif fv.get("hash") != res["fresh_hash"]:
        F.append("fresh viewer: verdict is stale (the hook line or the words changed since): run it again")
        res["fresh"] = "stale"
    else:
        res["fresh"] = fv.get("verdict", "")
        if fv.get("verdict") != "pass":
            F.append(f"fresh viewer: {fv.get('verdict') or 'no verdict'} ({fv.get('why') or fv.get('learned') or ''})")
        if fv.get("payoff_landed") is False:
            F.append("fresh viewer: the payoff did not come through")
        r = fv.get("reward")
        if isinstance(r, int) and r < 3:
            F.append(f"fresh viewer: reward {r}, under 3")
        concerns = [str(x).strip() for x in fv.get("concerns") or [] if str(x).strip()]
        answer = str(c.get("fresh_answer") or "").strip()
        person = [x for x in concerns if _person_concern(x)]
        gate = [x for x in concerns if x not in person and GATE_CONCERN.search(x)]
        notes = [x for x in concerns if x not in person and x not in gate]
        # an unnamed person in the opening already fails above (unnamed_person), whatever the answer; later in the
        # clip the viewer may have missed who it is: answer it by naming the person the clip introduced, or fix it
        if fv.get("verdict") == "pass" and person:
            if answer:
                Wn.append(f"fresh viewer passed it but asked who a person is: {'; '.join(person)}. Your answer: {answer}")
            else:
                F.append(f"fresh viewer: a person it could not place ({'; '.join(person)}): introduce them before the "
                         "first he, she or they and re-test, drop the clip, or write in fresh_answer who it is and "
                         "where the clip introduces them")
        if fv.get("verdict") == "pass" and gate:
            if answer:
                Wn.append(f"fresh viewer passed it but noted: {'; '.join(gate)}. Your answer: {answer}")
            else:
                F.append(f"fresh viewer: passed, but names a problem ({'; '.join(gate)}): fix the clip and "
                         "re-test it, or write in the candidate's fresh_answer why the gate still holds")
        if fv.get("verdict") == "pass" and notes:
            Wn.append(f"fresh viewer noted (not a gate problem): {'; '.join(notes)}: judge it as a warning")
        if fv.get("verdict") == "pass" and not concerns and HEDGE.search(str(fv.get("why") or "")):
            Wn.append(f"fresh viewer's reason reads like a reservation: \"{fv.get('why')}\": judge it as a warning")
    res["pass"] = not F
    return res


def _n(v: float) -> str:
    return str(int(v)) if v == int(v) else str(v)


def content_set(text: str) -> set[str]:
    return {t for t in W.plain(text) if t not in STOP and len(t) > 2}


def similarity(a: str, b: str) -> float:
    sa, sb = content_set(a), content_set(b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def overlap_share(a: list[dict], b: list[dict]) -> float:
    """Seconds two clips share, as a share of the shorter one."""
    shared = 0.0
    for p in a:
        for q in b:
            shared += max(0.0, min(p["end"], q["end"]) - max(p["start"], q["start"]))
    short = min(duration(a), duration(b)) or 1.0
    return shared / short


def overlap_note(a: dict, b: dict) -> str:
    """Both directions of an overlap between two check results: "70 % of C01, 40 % of C24"."""
    shared = sum(max(0.0, min(p["end"], q["end"]) - max(p["start"], q["start"]))
                 for p in a["pieces"] for q in b["pieces"])
    da, db = duration(a["pieces"]) or 1.0, duration(b["pieces"]) or 1.0
    return f"{round(100 * shared / da)} % of {a['id']}, {round(100 * shared / db)} % of {b['id']}"


def audience_titles(results: list[dict], audience: list[str]) -> tuple[int, int]:
    """(passing titles holding an audience word, passing titles)."""
    words = [w.lower() for w in audience or [] if str(w).strip()]
    titles = [str(r.get("hook_title") or "").lower() for r in results if r.get("pass")]
    hit = sum(1 for t in titles if any(re.search(rf"\b{re.escape(w)}", t) for w in words))
    return hit, len(titles)


def near_copies(results: list[dict]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    ok = [r for r in results if r.get("pieces")]
    for i, a in enumerate(ok):
        for b in ok[i + 1:]:
            if overlap_share(a["pieces"], b["pieces"]) > OVERLAP_SAME:
                out.setdefault(a["id"], []).append(b["id"])
                out.setdefault(b["id"], []).append(a["id"])
    return out


def rank_key(r: dict, aim: float):
    return (-(r.get("total") or 0), abs((r.get("duration_s") or 0) - aim), r["id"])


def distinct(results: list[dict], settings: dict) -> tuple[list[dict], dict[str, str]]:
    """The passing clips in pick order (best total first, ties nearer the aim length, one per topic before a
    second from any topic) with near copies set aside. Returns (distinct, {set-aside id: the clip it copies})."""
    aim = settings["length_s"]["aim"]
    passing = sorted((r for r in results if r.get("pass")), key=lambda r: rank_key(r, aim))
    chosen: list[dict] = []
    aside: dict[str, str] = {}
    seen_topics: set[str] = set()
    order = []
    for r in passing:  # one per topic first
        t = str(r.get("topic", "")).strip().lower()
        if t not in seen_topics:
            seen_topics.add(t)
            order.append(r)
    order += [r for r in passing if r not in order]
    for r in order:
        twin = next((x["id"] for x in chosen if overlap_share(r["pieces"], x["pieces"]) > OVERLAP_SAME), None)
        if twin:
            aside[r["id"]] = twin
        else:
            chosen.append(r)
    return chosen, aside


def propose(results: list[dict], settings: dict) -> tuple[list[str], list[str], str]:
    """Default picks and backups from the passing clips, by distinct(): never two near copies, and a near copy
    is never a backup. Returns (picks, backups, note); the note says why fewer than the minimum were handed
    over, and why there are fewer backups than the settings ask for."""
    c = settings["clips"]
    aim = settings["length_s"]["aim"]
    passing = [r for r in results if r.get("pass")]
    chosen, aside = distinct(results, settings)
    n = len(chosen)
    want_picks = min(c["max"], max(c["min"], n - 2))
    picks = chosen[:want_picks]
    backups = chosen[want_picks:want_picks + c["backups"]]
    picks.sort(key=lambda r: rank_key(r, aim))
    notes = []
    if len(picks) < c["min"]:
        failed = len(results) - len(passing)
        notes.append(f"Only {len(picks)} distinct clips passed the bar (minimum {c['min']}); {failed} of "
                     f"{len(results)} candidates failed a check. The bar is never lowered.")
    if len(backups) < c["backups"]:
        notes.append(backup_note(len(backups), c["backups"], n, len(picks), aside))
    return [r["id"] for r in picks], [r["id"] for r in backups], " ".join(notes)


def backup_note(have: int, want: int, n_distinct: int, n_picks: int, aside: dict[str, str]) -> str:
    """Why there are fewer backups than asked for, with the near copies a reviewer could still swap in."""
    why = (f"{have} backup{'s' if have != 1 else ''} instead of {want}: ")
    if n_distinct <= n_picks:
        why += "every distinct passing clip is a pick."
    else:
        why += f"only {n_distinct - n_picks} distinct passing clip(s) were left after the picks."
    if aside:
        pairs = ", ".join(f"{a} (near copy of {b})" for a, b in sorted(aside.items()))
        first = sorted(aside.items())[0]
        why += (f" A near copy is never a backup; these passed and are alternatives to their twin (the twin was "
                f"kept on score, not because the other is a copy of it): {pairs}, for example "
                f"\"drop {first[1]}, use {first[0]}\".")
    return why
