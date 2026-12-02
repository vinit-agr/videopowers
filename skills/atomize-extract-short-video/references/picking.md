# Picking

How to choose the picks and the backups from the candidates that pass every check.

## How many

Default 8 to 10 picks, from the workspace settings (`clips.min`, `clips.max`), never more than 12. Backups are the distinct passing clips left after the picks, up to `clips.backups` (at most 3): the table below can give fewer than the setting, and the kit says why. Only candidates that pass every check count.

| Passing (after near copies are set aside) | Hand over |
|---|---|
| max + 2 or more | max picks + up to 3 backups |
| min + 2 to max + 1 | all but 2 as picks, 2 backups (even when `clips.backups` is 3) |
| min to min + 1 | min picks + the rest as backups |
| under min | every passing clip as a pick, no backups, and the reason |

## Variety

- Different topics first: one clip per topic before a second from any topic.
- Different shapes where the material allows: a list, a story, a myth and fact, a number.
- Never two clips that share most of the shorter one's seconds (the kit's near-copy check). It keeps the better of the two on score and names the other as its alternative, with the share of each, so a clip that a longer one borrows from is still offered ("drop C24, use C01").

`python3 KIT/finder.py pick SH --dry-run` shows what it would propose, with the near copies it sets aside and any shortfall, and writes nothing. `python3 KIT/finder.py pick SH` applies these rules on its own: best total first, one per topic first, no near copies. When your judgment of variety differs (two topics that are really one, a shape repeated too often), pass the ids: `python3 KIT/finder.py pick SH --ids C01,C04,C07 --backups C09,C12`. It refuses an id that does not pass.

## Ties

Between two candidates with the same total, take the one nearer 45 seconds (the settings' `length_s.aim`).

## Backups

Backups pass the bar too, and differ from the picks in topic where possible, so a swap adds variety. A near copy of a pick is never a backup: when the only spare passing clips are near copies, there are fewer backups (or none), and the kit says why in `index.md` and on the review page, naming each near copy and its twin so the reviewer can still swap one in ("drop C07, use C08"). They get ids `B1`, `B2` and on, keep them when they become picks, and their candidate id is recorded in `clip.json` (`candidate`).

## Fewer than the minimum

Never lower the bar and never loosen a gate to fill a slot. If fewer pass (`check` and `pick --dry-run` both say so), first look for missed ideas in the content map: one more pass over the gaps, scored the same way, before `pick`, not after it. Each new candidate goes through `check`, then the fresh viewer (`finder.py fresh SH --ids C22,C23`), then `check` again. Then pick and hand over what passed. The kit writes the reason in `index.md` and on the review page; say it to the user too, in one line, with the main reason candidates failed.

`SH/candidates.md` lists every candidate with its result and reason; add a `why_not` to a passing candidate you left out, so the page says why.
