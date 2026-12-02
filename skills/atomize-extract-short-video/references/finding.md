# Finding clips

How to map the long video, find the candidates and write `SH/candidates.json`. Judgment first: the kit checks the mechanics afterwards (`stand-alone.md` lists what it checks).

## The content map

Write `SH/content-map.md` before looking for clips. It is what lets you see every idea at once, and it is read again when a clip changes.

- **The spine:** the long video's argument in 3 to 5 lines.
- **Every idea**, in order, with its sentence range (`S014-S022`), what it promises, where it pays off, and its shape: list, steps, story, myth and fact, comparison, number, warning.
- **The one-liners:** sentences that would stop a scroll on their own.
- **Every number**, with what it counts and the sentence that says it.
- **Every named thing** (a product, a tool, a place, a study): the maker may show the real thing only where it is named.
- **Lines that point elsewhere:** "as I said", "the next one", "this video", "from above", "the same study", "the second reason", "step 3". Clips start after them or leave them out.
- **Word fixes:** every word you fixed with `finder.py fix`, with its evidence (the script, or a later line in the clip that only makes sense with the fix). Fix nothing that neither confirms.

## What a clip is

One complete idea a stranger can follow, 30 to 90 seconds of speech (the workspace settings may narrow this), aim about 45:

- **Hook (first 3 seconds):** a claim, a number, a loss, a question or a surprise that makes the right viewer stay. The first spoken words carry it; the on-screen hook title is the short's own headline (Hook titles, below).
- **Keep watching:** a list, steps, a story with a turn, or an open question that is only closed at the end.
- **Payoff:** the line that keeps the hook's promise, before the clip ends. A clip without a payoff line is not a clip.

A cooking-equipment explainer might give: "Most people ruin a cast iron pan in the first week" (hook), the four steps of the habit (keep watching), "That thin layer bakes on and becomes the coating" (payoff). A personal-finance explainer might give: "Your emergency fund is in the wrong account" (hook), the comparison of three accounts (keep watching), "Move it once and it earns while it waits" (payoff).

## Pieces

- A clip joins **1 to 5 pieces**, only from the **same argument**, always **in the order they were said**. A piece is a sentence range or a time range inside one.
- Cut out what a stranger would not miss: a detour, a repeat, a "we'll come back to that". Every join gets a `why` in one line.
- Never join two ideas into one, never move a line earlier, never take a payoff from another argument.
- Start on the hook. A sentence that opens with "So" or "And" can be trimmed by time to start after that word.
- The kit snaps every piece to word edges and merges pieces with nothing between them, so a sentence range is usually enough.
- **Trims by time** need word times: `python3 KIT/finder.py words SH S014` prints each word of S014 with its start time. A `start` or `end` trims inside the sentence range, so the range must still reach to the end you want:

| You mean | Write |
|---|---|
| from "most" in S014 to the end of S022 | `{"sentences": "S014-S022", "start": 101.92}` |
| S014 to S022, ending before the last clause of S022 | `{"sentences": "S014-S022", "end": 140.3}` |
| only part of S014 | `{"sentences": "S014", "start": 101.92, "end": 104.1}` |

`{"sentences": "S014", "start": 101.92}` alone means from that word to the end of S014 only: a clip of a few seconds, which the length check then fails.
- **Edit fragments:** a sentence flagged FRAG in `sentences.md` is a sliver of a word left at a cut of the long video. Never start or end a piece on one; a piece that crosses one is split there by the kit, with its own join, and `check` says so.
- **Re-introduce the subject.** In a video told around one person ("a nurse ... she ... her"), most later lines point to that person, and a clip that opens on them fails the stands-alone gate. Use the long video's setup line or lines (the ones that introduce the person and the scene) as piece 1, joined to the later argument, with the join's `why` saying so. The same works for a product, a place or a case the whole video keeps coming back to.
- **When fixing the opening drops the clip under the minimum length,** extend it at the end with the idea's own next lines, or start one sentence earlier on a line that stands alone. If neither works, fail the stands-alone gate and keep the candidate as a record; never keep a known gate flaw to stay over the length.

## Hook titles

The line on screen from the first frame is the short's own headline, written last, after reading the clip's whole words from start to end (`python3 KIT/finder.py words SH S014 S022`).

- **Stands alone:** it names the subject and makes sense to someone who never saw the long video. A phrase lifted from the clip ("Don't do it halfway") rarely does on its own.
- **Written for the people who should tap:** where it helps, it names who it is for or their niche, with the workspace's audience words (`hook.audience_words` in the settings) even when the speaker never says them. Vary them across the set: not every title needs one, and `check` notes it when every title uses one.
- **True to the clip:** every number and every claim in it is said in the clip; `check` fails a number the clip never says. Never promise what the clip does not pay.
- **At most 40 characters** (`hook.max_chars`): two short lines on a phone.

"Cast iron: the first-week mistake" works; "Bakes on and becomes the coating" does not stand alone.

## Candidate file

`SH/candidates.json` holds every candidate, also the ones you expect to fail. Ids are `C01`, `C02` and on, never reused.

```json
{"candidates": [
  {
    "id": "C01",
    "topic": "pan care",
    "hook_title": "Most people ruin a cast iron pan",
    "pieces": [
      {"sentences": "S001-S004"},
      {"sentences": "S006", "why": "the result of the same habit; S005 only repeats the heat step"}
    ],
    "payoff": "That thin layer bakes on and becomes the coating.",
    "why_alone": "Names the pan and the mistake in the first line; the steps and the result are all inside.",
    "scores": {"hook": 4, "retain": 4, "reward": 4,
               "why": {"hook": "a loss everyone fears", "retain": "four short steps", "reward": "a habit for tonight"}},
    "gates": {"stands_alone": {"pass": true, "why": "nothing points outside the clip"},
              "faithful": {"pass": true, "why": "one join, nothing dropped, the speaker's order"}},
    "repeat_of": "",
    "why_not": "",
    "brief": {
      "about": "A daily habit that keeps a cast iron pan non stick.",
      "key_words": ["warm", "oil", "heat"],
      "payoff_words": ["coating"],
      "graphic_moments": [{"words": "rub in a few drops of oil", "idea": "drops of oil spread over a dark pan surface"}]
    }
  }
]}
```

| Field | Holds |
|---|---|
| `topic` | a short label; picking uses it to vary the topics |
| `hook_title` | the short's own headline, at most about 40 characters (Hook titles); every number in it said in the clip |
| `pieces` | `{"sentences": "S012-S015"}` or `{"start": 101.2, "end": 130.5}` in seconds; `sentences` with `start` or `end` trims inside the range; `why` on every piece after the first |
| `payoff` | the payoff line, word for word as said |
| `why_alone` | one or two lines: why a stranger gets it; shown on the review page |
| `scores` | `hook`, `retain`, `reward` 1 to 5, with a reason each (`scoring.md`) |
| `gates` | your judgment of `stands_alone` and `faithful` (`stand-alone.md`) |
| `repeat_of` | the used clip it repeats (from `ledger.py recent`), else `""` |
| `why_not` | why a candidate was not picked or failed your judgment; on a pass it is optional |
| `brief` | for the maker: what it is about, the key and payoff words, and moments that could use a graphic, described in words. Never the long video's graphics, never a look |
| `caveats` | optional: lines someone must check before the clip is made (for example "the last word is cut close"); the kit adds unheard word fixes on its own. Shown on the card and the review page |
| `fresh_answer` | only after the fresh viewer: why the gate still holds when it passed the clip but named a problem in `concerns`; for a person the viewer could not place, who it is and where the clip introduces them (never for one in the opening) |
| `person_word` | optional: the word that introduces the person when `check` does not know it ("the plumber" gives `plumber`); it must be said before the first he or she |

**The brief's numbers.** `key_words`, `payoff_words` and a moment's `words` are the speaker's words, and `hook_title` is a headline whose numbers are claims: every number in them, as digits or words, must be said in the clip. `about` and a moment's `idea` are your description: there the kit checks only digits, so plain prose such as "two bars side by side" or "a few hundred" is fine, and any count the speaker gives is written as a digit so it is checked ("costs 15 dollars", never "costs fifteen dollars"). Never copy the script's directions for what to show (its on-screen lines) into `graphic_moments`: describe a new moment in your own words.

## How many

Aim for 20 to 30 candidates from a 10 to 15 minute video. Write them all before judging any; a weak one costs nothing and a missed one is lost. Earlier runs on a 13-minute explainer found 10 to 11 clips that passed every check: expect roughly a third to pass.

Alternates of the same idea (the same payoff with a different start line, or one with a detour cut out) are welcome and count toward the 20 to 30. The kit's near-copy warning marks them and `pick` keeps at most one of each group, so write the alternates you would want to compare and let the checks and the fresh viewer decide.
