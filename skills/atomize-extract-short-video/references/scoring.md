# Scoring

Every candidate that passes both gates gets three scores, each 1 to 5 with a one-line reason, judged for the viewer the shorts notes describe.

## The three scores

| Score | Asks | 5 | 3 | 1 |
|---|---|---|---|---|
| `hook` | Does the right viewer stay past the first 3 seconds? | a specific loss, number or surprise in the first line | a clear topic, no tension | a warm-up line |
| `retain` | Is there a reason to keep watching? | a list, steps or story that only resolves at the end | a single point, explained | a ramble |
| `reward` | Does the payoff keep the hook's promise? | something the viewer can do or check today | an insight with no action | the promise is not paid |

## The bar

Total = hook + retain + reward. The bar: **10 of 15, with no score under 3**. Never lower the bar to reach a count: hand over fewer clips and say why.

## What earns a high score

- A specific number or name beats a general claim, as long as the number is said in the clip.
- A gap the viewer wants closed: a question, a myth, a "most people get this wrong".
- The payoff close to the end, never given away in the first line.
- Something useful today: a habit, a check, a rule of thumb.
- Short and whole beats long and complete: under 60 seconds, every line earns its place.

A list that names what to check but not the result to look for scores at most 4 on reward. A clip that ends in a pitch after its payoff should end at the payoff.

## Repeat check

Before scoring, run `python3 KIT/ledger.py recent SH`: the clips already used from other videos. A candidate whose idea is the same as a used clip's gets the used clip's id in `repeat_of` and 1 point off its hook (a familiar idea stops fewer people). It is not a block on its own. The kit also warns when a candidate's words are close to a used clip's.

## Workspace notes

Read the file at the `shorts notes` key before scoring, on every run. It holds who the shorts are for and what review has taught. Where it disagrees with this file, the notes win, except the bar, which never changes. Never write company-specific lessons into this file; they go into the notes.
