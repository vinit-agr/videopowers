# Clip output

What the finder leaves in `SH` and what the maker (`atomize-create-short-video`) reads. The kit writes all of it; never edit `clip.json` by hand, change the candidate and re-run.

## Folder

```
SH/
  inputs.json        the inputs, settings and workspace keys found by prepare
  words.json         the words, normalised: [{"w", "s", "e"}]
  sentences.md       numbered sentences (also sentences.json)
  content-map.md     your map of the ideas
  candidates.json    every candidate (yours)
  candidates.md      every candidate with its result and reason (the kit's)
  check.json         the kit's last check
  fixes.json         word fixes made with finder.py fix (applied again by a new prepare)
  fresh-viewer/      the fresh viewer's input; fresh-viewer.json holds its verdicts
  picks.json         picks, backups, dropped, approval
  C04-<slug>/        one folder per pick: clip.json, card.md
  B1-<slug>/         one folder per backup
  dropped/           folders of dropped clips, with the reason
  previews/          C04.mp4, B1.mp4: rough 480x854 drafts
  review/            index.html and files.json
  index.md           the summary, ending with the lines the maker checks
  work/              the 480p working copy
  face.json, sync.json
```

`sync.json` holds every lip-sync stretch of the video in the same shape as `sync` in `clip.json` (below); `[]` when there is none.

## clip.json

Merged on every write: the kit updates its own keys and keeps every other key (for example one the maker adds).

| Key | Holds |
|---|---|
| `id`, `role`, `candidate` | `C04` or `B1`; `pick` or `backup`; the candidate it came from |
| `status`, `approved` | `picked`, `backup`, `approved` or `dropped`; `{"by": "user" or "auto", "date"}` once approved |
| `topic`, `hook_title`, `payoff`, `why_alone` | from the candidate |
| `duration_s`, `fps` | seconds of speech; the frame rate of the picture |
| `sources` | `words`, `video`, `footage`, `picture` (`footage` or `video`), `script`, `research` |
| `pieces` | `[{n, start, end, cut_in, cut_out, start_frame, end_frame, text}]`: `start` and `end` are word edges in seconds on the long video's timeline; `cut_in` and `cut_out` move into the silence around them (at most 0.15 s); frames are of the cut points |
| `joins` | `[{after_piece, cut_from, cut_to, skipped_s, skipped_words, before, after, why}]` |
| `sync` | the lip-sync stretches that touch the clip: `[{from, to, shift_s, shift_frames, fps}]`; at timeline time t show footage time t + shift_s. `shift_s` is the authoritative value: compute frames from it at the frame rate you cut at. `shift_frames` is the same shift counted at `fps`, the footage's own frame rate, not the short's |
| `words` | `[{w, s, e, clip_s, clip_e}]`: each word with its source time and its time in the clip (pieces back to back from 0, without the padding) |
| `text`, `hash` | the clip's words; their hash |
| `scores` | `hook`, `retain`, `reward`, `total`, `why` |
| `gates` | `stands_alone`, `faithful` (your judgment), `kit` (`pass`, `fails`, `warnings`) |
| `fresh_viewer` | `verdict`, `learned`, `payoff_landed`, `reward`, `why`, `hash`, `concerns` (problems it named on a pass) |
| `caveats` | lines to check before the clip is made: each word fix inside the clip not checked by ear (its time in the clip and in the long video, the words as heard and as written), then the candidate's own `caveats`; `[]` when none |
| `repeat_of` | the used clip it repeats, or `""` |
| `brief` | `about`, `key_words`, `payoff_words`, `graphic_moments` (`[{words, idea}]`), `rule` |
| `face` | `{x, y, method}`: the face centre as fractions of the frame, for this clip |
| `preview` | `previews/<id>.mp4`, relative to SH |

## card.md

The same clip for people: hook title, scores, why it stands alone, the payoff, the pieces and joins, what to check before making (the caveats), the brief and the words with `[cut]` at every join. Rewritten with `clip.json`.

## index.md

A table of the picks and backups, the inputs, the drops with reasons, and any shortfall with its reason. It ends with exactly these lines:

```
picks: C04, C07, B1
backups: B2, B3
approved: user 2026-11-29
```

`picks:` and `backups:` list ids comma separated. `approved:` is `user` or `auto` and the date; it is absent until the picks are approved, and removed again by a drop or a swap. The maker refuses to start without it.
