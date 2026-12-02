# Review page

One phone-width page, `SH/review/index.html`, built by `python3 KIT/finder.py review SH` from the clip folders, `picks.json` and `check.json`. Rebuilt after every change.

## What the page shows

- At the top: the video, the counts, the status (waiting for review, approved by the user, or approved automatically), any shortfall with its reason, why there are fewer backups than asked for (with the near copies that could be swapped in), and how to approve.
- **Per pick:** the rough preview, the hook title, the scores, why it stands alone, the payoff, what the fresh viewer took away (with its reason and anything it noted), the joins with their reasons, what to check before making (word fixes nobody has heard), and any kit warning. The words fold out, with `[cut]` at every join.
- **Backups**, the same way.
- **Not picked and dropped:** every other candidate with its result and reason.

The previews are tool chrome: 480x854, plain white captions on a dark box, the hook line at the top, DRAFT in the corner. They show the cut and the words; the finished look comes from the maker.

## Approval in chat

The user answers by id. Map each answer to the commands in the skill's Review and approval:

| The user says | Run |
|---|---|
| "approve", "looks good" | `finder.py approve SH` |
| "drop C03, use B2" | `finder.py drop SH C03 --reason "..."`, `finder.py use SH B2`, then `approve` if the message also approves |
| "C05: start one sentence later" | change the candidate, re-check, re-test, `pick`, `previews --ids C05`, `review` |
| "use C14 too" | `finder.py use SH C14`, `previews --ids C14` |

Never approve on the user's behalf. With `auto` the page says "approved automatically" so the user can still look later.

## On a phone

When the session can publish a web page and the user wants the page away from the computer, publish `SH/review/index.html` with every file listed in `SH/review/files.json` (path relative to SH, then the source file), keeping the paths, so the previews play. Republish after each rebuild.
