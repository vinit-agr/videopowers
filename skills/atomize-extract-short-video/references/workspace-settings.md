# Workspace settings

What the `## Shorts` keys in `videopowers.md` point at: `- key: path` lines under the `## Shorts` heading (both skills read only that section; a `videopowers.md` with no `## Shorts` heading has its key lines read wherever they are, by the finder only). Every key is optional. A key with no line falls back to the default file name at the top of the workspace: settings and notes are read from there when the file exists (else the neutral defaults hold), and the used-clips list is created there on the first `add`.

## Keys

| Key | Default file | Holds | Read by |
|---|---|---|---|
| `style package` | none | the look (colours, fonts, logo), in the format the repo's design skills use | the maker |
| `shorts settings` | `shorts-settings.json` | clip counts, the two skips, length, caption rules, platforms | both |
| `shorts notes` | `shorts-notes.md` | who the shorts are for, what scores well, what never to show, rules learned in review | both |
| `shorts ledger` | `shorts-ledger.csv` | the used-clips list, written only by the kits | both |
| `shorts feedback log` | none | where the user's notes on stills and drafts are written (date, video, id, note) | the maker |
| `libraries` | none | b-roll, music, sound-effect and logo folders the maker may use; rows labelled `music` and `sfx` are the music library and the sound-effect set (the maker's `workspace-settings.md`, Libraries) | the maker |
| `video service` | none (a name) | the service that may generate b-roll clips, only with the user's OK on the cost for each short | the maker |
| `music service` | none (a name) | the service that may generate one music track for a short when nothing else fits, only after the user's OK on the price | the maker |

The `profile` key, when the workspace has one, adds the never-claim and compliance rules.

## Settings file

Template: `templates/shorts-settings.json`. Copy it into the workspace and list it as `shorts settings`.

| Key | Default | Means |
|---|---|---|
| `clips.min`, `clips.max` | 8, 10 | how many picks; `max` is capped at 12 |
| `clips.backups` | 3 | the most backups, at most 3; backups are the distinct passing clips left after the picks, so there can be fewer (`picking.md`) |
| `length_s.min`, `length_s.max`, `length_s.aim` | 30, 90, 45 | seconds of speech per clip; ties go to the clip nearer `aim` |
| `finder.auto_approve` | false | true skips the finder's review stop, like the word `auto` |
| `maker.stills_stop` | true | false skips the maker's stills stop, like `no stills` |
| `captions.max_words` | 4 | words per caption; a number and its unit are never split across captions or lines (always on, no key) |
| `hook.max_chars` | 40 | the hook title's limit |
| `hook.audience_words` | none | words the target viewers tap for (their niche, their role), allowed in hook titles though the speaker never says them; used on some titles, not all (`finding.md`, Hook titles) |
| `platforms` | four | where the shorts go: `youtube-shorts`, `instagram-reels`, `tiktok`, `linkedin` |

Keys starting with `_` are comments.

### The maker's keys

One file serves both skills: the template also holds the maker's keys (`atomize-create-short-video`), which the finder reads past. The maker's `references/workspace-settings.md` is the full reference; in short:

| Key | Default | Means |
|---|---|---|
| `maker.max_pause_s`, `maker.keep_pause_s` | 0.5, 0.3 | a pause longer than the first is tightened to the second |
| `maker.fix_rounds` | 2 | fix rounds after the first draft (at most 2) |
| `maker.framing_step` | 1.06 | the closer framing of a framing step |
| `maker.structure` | `stack` | what the maker proposes: `stack` (the speaker full screen for the hook, one move into the full-width bottom, graphics on the stage above) or `classic` (speaker, one split stretch, speaker; proposed by itself for a short whose face cannot be framed in the bottom window) |
| `maker.reward` | `graphics` | the stack's ending beat: on the stage (`graphics`) or back on the speaker (`speaker`) |
| `maker.motion` | `playful` | the graphics' motion: `playful` or `calm` |
| `captions.max_chars`, `captions.break_gap`, `captions.case` | 26, 0.35, `as-said` | characters per caption, the pause that starts a new caption, `sentence` to capitalise every sentence start |
| `hook.hold` | 3.2 | seconds the hook title stays; -1 until the first graphic |
| `audio.lufs`, `audio.true_peak` | -14, -1 | loudness of every render |
| `end.mode` | the shorts notes' ending, else `note` | `note` (the default; no card: a small quiet line, `end.note`, with a down arrow at the bottom right of the graphics for the last 4 s), `loop`, `thumbnail` (an end card with the long video's thumbnail, `end.thumbnail`), or `cta` (one line, `end.line` and `end.sub`, for `end.dur` s) |
| `end.tail_s`, `end.sound_fade_s`, `end.fade_s` | 1.0, 0.5, 0.35 | the maker's close: the speaker's own footage after the last word (at most 1.2 s, never into the next word: it reads this finder's words file and the sound), the sound's fade-out, and the frame's ease to the stage colour (0: none) |
| `sound.music_db`, `sound.music_lift_db`, `sound.music_fade_in_s` | -20, 4, 0.4 | the maker's music: its level under the speech while words are said (dB), its rise in pauses, its fade-in (0 for an energetic hook) |
| `sound.sfx_db`, `sound.sfx_min_gap_s`, `sound.sfx` | -28, 3, true | the maker's sound effects: their level under the speech (soft is -24 to -32, always under the music), at most about one per this many seconds, and false to propose none |
| `fixes`, `hashtags` | none | spelling fixes for captions (`{"heard": "right"}`), hashtags offered in the post texts |

## Notes file

Template: `templates/shorts-notes.md`. Plain sections the finder reads before finding and scoring: the viewer, what works, what never to show or say, and lessons from review (dated). Add a lesson only when the user agrees it is a rule for future videos.

## Used-clips list

`shorts-ledger.csv`, one row per clip handed over, written by `python3 KIT/ledger.py add SH` and read by `python3 KIT/ledger.py recent SH`. Columns: `row_id` (`<video folder>/<id>`), `video`, `run`, `clip_id`, `status`, `topic`, `hook_title`, `payoff`, `duration_s`, `start`, `end`, `text`, `date`, `url`. Statuses: `picked`, `approved`, `backup`, `dropped`, `made`, `posted`, `test`. `recent` skips test, dropped and backup rows and this video's own rows. The maker sets `made` and `posted` with `python3 KIT/ledger.py set-status SH --ids C04 --status posted`; the finder never moves a row back from those.

## With no workspace

The defaults above hold, nothing is compared or recorded, and judgment uses only the video. Skip the `ledger.py` steps (if run, they only say there is no list). Tell the fresh viewer there are no notes: its viewer is the long video's own audience. Offer to set the workspace up when the user plans to make shorts regularly.
