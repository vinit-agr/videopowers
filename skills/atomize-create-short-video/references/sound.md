# Sound

Every short carries three layers: the speaker's speech on top, one music track under it, and a few soft sound effects. The speech is what the viewer follows; the music and the effects are felt more than heard.

## The speech

- **Cut:** the sound comes from the same file as the picture (the clean footage), at the timeline time; the lip-sync shift moves only the picture. When the picture file has no audio stream (a video-only master passed with `--footage`), the sound comes from the finder's long video on the same timeline: `start` and `cut` say which file the sound comes from. Where only the shift changes, the sound runs on without a cut.
- **Pauses:** a pause over `maker.max_pause_s` (0.5 s) is cut down to `maker.keep_pause_s` (0.3 s), half on each side. Shorter pauses stay: they are the speaker's rhythm.
- **Joins** (between pieces and at every tightened pause): a join should feel natural, never chopped. Word times from an aligner are often 0.1 to 0.15 s late or early, so `cut` measures the sound instead and moves each edge onto the quiet near the word edge: a word's ending runs on until its sound has decayed (up to about 0.27 s, never into the next word or a new sound), a word's start begins in silence (back to the quiet before its onset), and an edge never starts on the tail of a neighbouring sound. The fade fits the edge: `maker.join_fade_s` (50 ms) where it is quiet, 12 ms where a word sits right at the cut. `cut` prints the edges it moved and every edge still cut mid-sound (the source has no quiet there): listen to those in `joins.m4a`, and a bad one is a stage 1 change (another cut point).
- **The picture at a join** (`maker.join`): a short dissolve (`dissolve:4`, four frames) so the speaker does not jump: the frame before the join is held over the incoming span's first frames and fades out, so no word moves. It is a hard cut during the stack's move and where the frames at the join are black. `cut` writes the held frames; the runtime draws them in every render, the draft and the final from the source alike. `cut` also holds the nearest clear frame over a black stretch under 1 s in the speaker's footage (a gap the long edit left for a card) and says so; a longer one is a stage 1 change.
- **The close:** the last piece runs on past the last word with the speaker's own sound and footage (`end.tail_s`, 1.0 s, never into the next word or sound in the long video: `layouts.md`, The close), and the sound fades out over the last `end.sound_fade_s` (0.5 s), never over the last word. The fade is in the cut, before the loudness normalisation, which is a linear gain, so the body's level is unchanged. The music fades out with it, and sound effects fade with the frame's ease at the very end.
- **Loudness:** the cut speech is normalised to the target, and every draft and final again after the render (two-pass loudnorm, linear): -14 LUFS integrated, true peak at most -1 dBTP (the settings may set a lower ceiling, never a higher one). The music sits about 20 dB under the speech, so the final level is the speech's; the check measures the rendered file with EBU R128.

## Music: exactly one track per short

**Where it comes from, in this order:**

1. **The long video's own music**, when it has any: the tracks made or licensed for the long video this short is cut from, never anyone else's. The kit finds its music folder under the long video's folder (a folder named `music`, `score` or `cues` holding audio files) and any cue sheet there (below); folders whose name says reference, refs, inspiration or auditions hold other people's music kept for reference and are always skipped. `start --music-dir <dir>` names the folder: then it is the only one, with its own cue sheets (and `--sfx-dir` the only sound-effect folder). When a cue sheet says which track played where, the kit prefers the track that played under the clip's own time range in the long edit, and starts it at the point that played under the clip's first words (`start_s`). Without a cue sheet it lists the newest take of each track (`name-v3` over `name-v2`).
2. **The workspace's music library**, when a track there fits the short's mood: the `music` row of the libraries file (`workspace-settings.md`, Libraries), with the moods from the folder's `index.json` (`mood` or `moods`, `tags`, `duration`, `licence`). Read any mood map next to it (a cue map saying which mood suits which part of a video).
3. **Only when nothing fits:** one best-fit track generated with the workspace's music service (`- music service: <name>` under `## Shorts`, for example a music model on the user's own account). The kit never generates: quote the price (and the length asked for), wait for the user's OK, save the file in `MK/assets/`, and record `source: "generated"`, `approved_by`, `service` and `prompt` in the plan.

`mk music SH` lists every short's candidates in that order: the long video's tracks first (the one that played under the clip marked, with its `start_s`), then the library's tracks ranked by mood (`--mood <name>`; without it, the mood of the long video's track under the clip), and says when none fits and a track must be generated, naming the service. `mk plan` puts the pick into each new proposal; for an existing plan, `mk music SH --set` writes the pick (or `--set N` the N-th candidate listed) into `plan.json`, keeping its `gain_db` and `fade_in_s`.

**Cue sheet** (`music-cues.json` in the long video's folder; the pipeline that made the long video should write it when it renders): which track played where, so each short gets the track that played under its own clip.

```json
{ "cues": [ { "file": "audio/music/cue-2.m4a", "from_s": 107.2, "to_s": 203.5, "mood": "warm", "credit": "made for this video, licensed" } ] }
```

`file` relative to the sheet (or absolute), `from_s` and `to_s` in seconds on the long video's timeline (the words file's clock, the same the finder's pieces use), `mood` and `credit` optional. Entries without `from_s` and `to_s` are not cues of this edit (an analysis of reference tracks, say) and are skipped. A markdown file whose name holds `cue` with lines such as `- cue-2.m4a: 1:47-3:23 warm` works too.

**Without a cue sheet** the kit cannot tell which track played under a clip: the proposal then takes the long video's first track for every short and says so (`plan` prints which shorts got the same track). Choose one per short by its mood (`mk music SH --ids <id> --mood <mood>`, then `--set N`), or ask the user.

**The mix** (in the render, from the word times; `runtime/sound.ts`):

- It plays the whole short from `start_s`. A track shorter than the short loops back to its start with a 1 s equal-power crossfade (`apply` warns, as an earlier `start_s` avoids the loop).
- **Fade in** over `sound.music_fade_in_s` (0.4 s); `fade_in_s: 0` in the plan for an energetic hook that hits from the first frame.
- **Under the speech:** while words are said the music sits `sound.music_db` (-20 dB; aim for 18 to 22 dB) under the speech. The kit measures the track's loudness over the stretch the short uses and sets its gain from that, so a loud and a quiet file land at the same place. Words closer than 0.6 s count as one stretch, so the music never pumps between words.
- **Lift in pauses:** in a pause of 0.6 s or more (before the first word, a held pause, the end card, the tail) it rises by `sound.music_lift_db` (4 dB), with 0.3 s ramps: down before the next word starts, up after the last one ends.
- **Fade out with the close:** over the last `end.sound_fade_s` or `end.fade_s` (whichever is longer), reaching silence on the last frame, in step with the speech's fade and the picture's ease.
- B-roll stays muted. The loudness normalisation after the render is a linear gain over the whole mix, so the speech stays on top.

The plan's `music.gain_db` overrides `sound.music_db` for one short. The "speech on top" check measures the result (`checks.md`).

## Sound effects: soft, few, purposeful

The way a careful long-form edit uses them: a sound marks a change the eye already sees, never a word.

| Role | Where | Typical file |
|---|---|---|
| `move` | the stack's one move (or a classic short's first cut to the graphics): `on: "move"` | a soft whoosh |
| `land` | a hero graphic landing as its moment opens: `on: "<moment id>"` | a soft land or pop |
| `count` | a count-up: a moment that shows a number of 10 or more, as it opens (or `at` the number's phrase) | a soft tick or rise |
| `air` | a b-roll shot coming in (`on: "<id>"`), rarely going out (`on: "<id>.out"`) | a soft air |
| `close` | the end card or call to action, or just after the last word with the note ending (`on: "close"`; none on a loop) | a soft chime |

**Rules** (the lint and the checks hold them):

- Soft, and third in line: the speech first, the music second, the sound effects third. Each effect's loudest moment sits at `sound.sfx_db` (-28 dB) under the speech, -24 to -32 accepted, and at least 4 dB under the music bed (`apply` warns otherwise). The kit measures each file's loudest 400 ms and sets its gain from that, and every effect is softened before use (its top end eased and its attack rounded), so nothing clicks or hisses sharply.
- At most about one per 3 to 4 s (`sound.sfx_min_gap_s`, 3; closer is a warning), never two at once (under 0.5 s apart is an error).
- Never on the payoff words (an error), never over the hook's first three words (an error), never one per word or per list item.

**Where the files come from:** the long video's own sound effects first (a folder named `sfx`, `sounds`, `sound-effects` or `audio` under the long video's folder holding short files; `start --sfx-dir <dir>` names it), then the workspace's set (the libraries file's `sfx` row). In each, a role map wins over the file names:

```markdown
# sfx-map.md (in the folder)
- move: whoosh-soft.wav
- land: land.wav
- count: tick.wav
- air: air.wav
- close: chime.wav
```

or `sfx-map.json` (`{"move": "whoosh-soft.wav", ...}`, or a `roles` object like it), or an `index.json` whose entries carry `role`. Without a map the kit reads the names: whoosh or swoosh is `move`; land, pop, tap or drop is `land`; tick, rise or count is `count`; air or breath is `air`; chime, resolve or swell is `close`. Files named unused, old, alert or ring are skipped.

`mk plan` proposes the structure's sound effects in each new proposal: it lays out the plan, takes the events above, and thins them by the rules, by priority (the move and the close, then counts, b-roll air, then lands), to about one per 6 s on average (at least two). `mk sfx SH` shows the file per role and the proposal for each plan; `mk sfx SH --set` writes it into `plan.json` (replacing its `sfx`). Edit or remove any entry. `sound.sfx: false` in the settings proposes none.

## Listening

You cannot hear, and a join can sound wrong even when every check passes (a breath cut in half, a jump in room tone). `mk joins SH` writes `MK/<id>/joins.m4a`: about 1.2 s either side of every join, back to back, with a short beep between joins, in the order they come. Point the user to them with the stills sheets, and act on what they hear: a different cut point is a stage 1 change; a harsher fade or a longer kept pause is a setting. The same holds for the music and the effects: the stills stop names each short's music pick and its sound effects, and the user's ears on the first draft decide the level (`music.gain_db`, `sound.music_db`) and whether a sound stays.

## Credits

Every music track and every sound effect is credited: its `credit` in the plan says where it comes from and under which licence (the file's `<file>.credit.txt`, its folder's `CREDITS.md` or `index.json`, the libraries row's note, or the long video's credits file; `mk music` and `mk sfx` fill it in when they find one). A missing credit is an error. Everything lands in `MK/final/credits.md`, the music with its source (the long video's own music, the library, or generated with the service and who approved its price).
