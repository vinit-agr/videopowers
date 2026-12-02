# Stand-alone and faithful

The two gates every candidate passes before its scores count. Pass or fail, each with a one-line reason in `gates`. A fail on either drops the candidate, however good it is.

## Stands alone

A viewer who never saw the long video follows every line.

- **No opening joining word:** "so", "and", "but", "also", "now", "because". Trim the piece to start after it.
- **Nothing that needs the long video:** "as I said", "like I mentioned", "in this video", "the next one", "number 3" (of a list the clip doesn't show), "earlier", "coming up".
- **No part of a scheme the clip doesn't explain:** points, steps or numbers that belong to a bigger whole the clip never shows ("give yourself 2 points" of a score out of 10, "step 4" of 7, "the second surprise") need the long video. Cut them out, or fail the clip.
- **No pointer to a source the viewer never sees:** "from above", "the same study", "that report". Name the thing inside the clip or trim the words.
- **No unnamed "he", "she", "they", "this", "that" or "it"** whose meaning sits outside the clip. Start one sentence earlier, or drop the clip. "We" and "our" are fine: the viewer sees who is talking.
- **A person is introduced before any pronoun points to them.** A clip whose first lines say "she", "her" or "he" (or "it" for someone) before saying who fails, however clear the rest is. Start on the line that introduces them, or use the long video's setup line as piece 1 (`finding.md`, Re-introduce the subject). If neither works, drop the clip; a reason in `fresh_answer` never saves it.
- **No ending mid-thought.** The last line closes the idea; a clip that ends on "and the second reason is" fails.
- **No topic change.** One idea from the hook to the payoff.

## True to what was said

A clip may leave lines out. It may never say something the speaker did not mean.

- **Nothing dropped that changes the meaning:** a "not", a "sometimes", an "in our case", an "only", an "unless", a condition on a claim. If the cut sits next to one, move the cut.
- **The speaker's order,** and one argument per clip.
- **Every join listed** with why it keeps the meaning.
- **Numbers keep their context:** a number from one example never appears to describe another.

## What the kit checks

`python3 KIT/finder.py check SH` fails a candidate for:

- a piece it cannot read, pieces out of order or overlapping, more than 5 pieces after merging;
- a length outside the settings (default 30 to 90 seconds of speech);
- an opening joining word, or a phrase that needs the long video;
- a "he", "she" or their forms in the first two sentences before a person is introduced (a name, a word such as "a nurse" or "the customer", or the candidate's `person_word`), or "they" or "them" in the first words;
- a join with no `why`;
- a hook title over the limit, or with a number the clip never says;
- a payoff not found word for word, or a number in the brief the clip never says;
- a gate not judged or failed, a score out of range or under the bar;
- no fresh-viewer verdict, a stale one, or a verdict that fails;
- a fresh-viewer pass whose `concerns` name a gate problem, until the clip is fixed and re-tested or the candidate's `fresh_answer` says why the gate still holds; a concern about a person the viewer could not place, until fixed or until `fresh_answer` names who it is and where the clip introduces them (in the opening, the kit's own person check fails it whatever the answer).

It warns, for you to judge, about: a black picture inside a piece (the working copy's black stretches, `SH/black.json`; move the cut, or add a caveat so the maker holds a clear frame), an edit fragment it cut out, a fresh-viewer concern that names no gate problem, a first word that points back ("this", "it", "they"), a phrase that may point outside the clip ("from above", "the same study", "the second reason" when the clip never says the first, "step 3" or "metric number 2" when it never says the one before), a fresh-viewer reason that reads like a reservation, a word fix nobody has heard, a last word with no full stop, a qualifier said right outside a cut, two candidates sharing most of the shorter one's seconds (with the share of each, as each is the other's alternative), and a clip close to one in the used-clips list. A warning is never a fail on its own; the gates are yours.

## What only you can judge

Whether a stranger follows the clip, and whether the meaning holds across each join. A fresh-viewer pass that names a gate problem (a word that points to something unseen, a spread over several ideas, a join that jumps) sends you back to the gate: judge it again, then trim or change the clip and re-test it, or keep it with the reason in `fresh_answer`. Read the clip's words as a stranger would, start to end, before you mark either gate. When in doubt, fail it: a doubtful clip also fails the fresh viewer.
