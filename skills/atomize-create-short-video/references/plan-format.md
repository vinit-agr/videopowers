# The plan

`MK/<id>/plan.json`, one per short. `mk plan SH` writes a proposal from the clip's brief; you make it right, then `mk apply SH` lints it and writes the short into the studio. The kit never overwrites a plan (`plan --fresh` does, on purpose). Every phrase is spoken words, copied from `MK/<id>/words.md`: case and punctuation do not matter, the words and their order do. A classic plan with a b-roll shot (a stack plan, the default, is under A stack plan):

```json
{
  "id": "C04",
  "hash": "9f2c41aa07d3",
  "hook": { "text": "Most teams answer only 2 in 10 calls", "accent": "" },
  "end": { "mode": "loop" },
  "highlights": [],
  "moments": [
    {
      "id": "g1",
      "layout": "card",
      "from": "answer every call",
      "to": "within 5 minutes",
      "builds": ["5 minutes"],
      "text": ["5 minutes"],
      "tones": [{ "words": "5 minutes", "tone": "plain" }],
      "idea": "a call timer that stops well before 5 minutes",
      "named": [],
      "media": null
    },
    {
      "id": "b1",
      "layout": "broll",
      "from": "the phone rings",
      "to": "nobody picks up",
      "idea": "a desk phone ringing in an empty office",
      "media": { "file": "broll/phone-ringing.mp4", "start_s": 1.5, "focus": { "x": 0.4, "y": 0.55 }, "credit": "from the library's CREDITS.md" }
    }
  ],
  "music": { "file": "/path/to/the/long/video/audio/music/cue-2.m4a", "source": "long-video", "start_s": 32.8, "mood": "warm", "credit": "made for the long video; licence as in its credits" },
  "sfx": [
    { "file": "/path/to/the/long/video/audio/whoosh.wav", "on": "move", "role": "move", "credit": "the long video's sound effects (licensed set)" },
    { "file": "sfx/air.wav", "on": "b1", "role": "air", "credit": "from the library's CREDITS.md" }
  ],
  "framing": "auto",
  "framing_at": [],
  "structure": "classic",
  "motion": "calm",
  "notes": "why the moments are where they are"
}
```

## Fields

| Field | Holds |
|---|---|
| `hash` | the clip's hash when the plan was written; `apply` warns when the clip changed since |
| `hook.text` | the hook title: the short's own headline, one idea that stands on its own, at most `hook.max_chars` (40) characters on two lines (The hook title, below) |
| `hook.accent` | an optional word or two of the hook in the good colour: only the good part, never the whole title, never a cost or a negated phrase |
| `end.mode` | `loop`, `thumbnail`, `cta` or `note` (`layouts.md`). The proposal takes the workspace's: `end.mode` in the settings, else the shorts notes, else `note`; `apply` warns when a plan differs from it |
| `end.line`, `end.sub` | the end card's or call to action's line, and an optional smaller second line |
| `highlights` | `[{words, tone, good_because?}]`: caption keywords, drawn only when the style's captions are in keywords mode; with karaoke captions (the default) leave it empty (`captions.md`) |
| `moments` | one to three graphic moments, plus any b-roll shots (counted on their own, not as graphic moments), in order |
| `music` | the short's one music track (`sound.md`): `{file, source, start_s, gain_db?, fade_in_s?, mood, credit, approved_by?, service?, prompt?}`. `source` is `long-video` (made for the long video this short is cut from), `library` (the workspace's music library) or `generated` (the workspace's music service, after the user's OK on the price: `approved_by` required). `start_s`: where in the file the short's first frame plays. `gain_db`: the level under the speech while words are said (default `sound.music_db`, -20; aim for -18 to -22). `fade_in_s`: default `sound.music_fade_in_s` (0.4), 0 for an energetic hook. `mk music SH` lists the candidates in the rule order; `--set` writes the pick. Exactly one: never a list |
| `sfx` | `[{file, on or at, role, offset_s?, gain_db?, credit}]`: a few soft sound effects (`sound.md`). `on` is a structure event (`move`, a moment's id for its opening, `<id>.out` for its end, `close`), `at` a spoken phrase; `offset_s` nudges it; `role` is `move`, `land`, `count`, `air` or `close`; `gain_db` the level under the speech (default `sound.sfx_db`, -28; soft is -24 to -32, always at least 4 dB under the music). `mk plan` proposes them; `mk sfx SH --set` proposes them again for an edited plan. Never on the payoff words, never over the hook's first words, at most about one per 3 to 4 s, never two at once |
| `framing` | `auto` (framing steps for pace) or `none` |
| `framing_at` | optional: phrases where a framing step must land (a hard cut to the closer framing, then back, alternating), each in a full-screen speaker stretch; for a pace gap the automatic steps cannot fill. Works with `framing: "none"` too |
| `structure` | `stack` (what the proposal carries by default, from `maker.structure`: hook full screen, one smooth move into the full-width bottom, graphics on the stage above; `layouts.md`, The stack structure) or `classic` (speaker, one split stretch of clean cuts, speaker; also what a plan without this field gets) |
| `reward` | stack only: `graphics` (default: the takeaway lands on the stage, the speaker stays in the bottom to the end, with the note ending or the end card on the stage) or `speaker` (one move back to full screen for the payoff) |
| `motion` | `playful` (what the proposal carries by default, from `maker.motion`) or `calm` (also what a plan without this field gets). `playful`: soft springs that settle at most a few percent past their target, staggered reveals, count-ups, small idle motion on a held element (`graphics.md`, Playful motion); `calm` when the user or the shorts notes ask for stiller graphics |
| `notes` | your reasons, for the next fix round |

A moment:

| Field | Holds |
|---|---|
| `id` | any short key (`g1`, `b1`, `side-dishes`): the key of its component in `graphics.tsx`; ids need not follow time order, so adding a moment never means renaming the others |
| `layout` | `card` (the split layout: graphic on top, speaker below), `graphic` (full screen, at most 4.5 s) or `broll` (full-screen footage, 2 to 4 s). In a stack every moment is `stack` (`card` is read as `stack`) |
| `from`, `from_n` | the phrase the graphic lands on, and which time it is said (1 by default) |
| `to` | the phrase after which it leaves (it stays 0.5 s past the phrase's last word); end it at a sentence end, at least about 3 s after `from` |
| `builds` | phrases inside the moment where a step lands, in order; the component times them with `at` and `enter` |
| `text` | every word and number the graphic shows; each number must be said in the clip |
| `tones` | `[{words, tone, good_because?}]`: shown texts (from `text`) the graphic draws in a highlight colour, by the same rule as the captions: never the good colour for a cost or for bad news (a low count said as a problem). The proposal sets a label said in a bad-news sentence to `bad` when the look has a loss colour; the builder colours labels only by this list (`moment.tones`) |
| `idea` | what the graphic shows, in one sentence: the builder's brief |
| `named` | real logos or screenshots shown: `[{name, file, source}]`, only when the speaker names them (`name` as said in the clip). `apply` copies each file into the studio (`public/shorts/<id>/named/`) and the graphics draw it with `<Logo name="..." height={88} />` (Logos, below; a warning when `graphics.tsx` never draws one) |
| `media` | footage instead of a drawing: `{file, start_s, focus?, zoom?, lift?, credit, generated?}`. Required for `broll`; in a `card` moment it fills the panel; in a stack moment it fills the whole top above the speaker's window (B-roll in a stack, below). `start_s` is where the shot starts in the clip; `focus`, `zoom` and `lift` frame it (B-roll, below). `generated` records a clip made through the workspace's video service: `{service, prompt, approved_by}` |

Files (`named`, `media`, `music`, `sfx`) are found as absolute paths, relative to the workspace libraries, in the style package's `assets/`, or in `MK/assets/`.

The proposal is a start (a copy always stays in `MK/<id>/plan.proposal.json`, so a plan edited by hand can be compared with it or started over). It takes `structure`, `reward` and `motion` from the settings (`maker.structure`, `maker.reward`, `maker.motion`: the stack, `graphics` and `playful` by default); with the stack it puts every brief moment on the stage in order. For a short whose face cannot be framed in the stack's bottom window it proposes the classic structure instead and prints why. In the classic structure it puts the brief's moments into one graphics stretch (the run of up to three that fits in about 12 s, back to back; the others are named in `notes` as b-roll or framing candidates), ends each moment at the end of the sentence holding its last phrase (about 3 s at least), lists the numbers said in it as `text`, and proposes no caption highlights with karaoke captions (in keywords mode: `plain`, except a payoff said as good news). Check every one: the proposal's tones and the hook's accent are guesses from the words around each label (a "not" or "never" before a phrase flips it; "not set up to win" is never good news), so tone by what it means for the viewer; a `text` with every word shown; an `idea` the style's bans allow; and a music pick that `plan` marks as a guess (no cue sheet: every short got the same track) chosen again per short. `words.md` lists every word with its start time under its sentence, for timing builds and moment lengths.

## Writing a good plan

1. **The short must make sense on its own.** A viewer who never saw the long video meets it cold: every person is introduced before any he, she or they refers to them, and nothing leans on what came before. If the clip opens on an unnamed person or an unexplained "this", stop: that is a stage 1 change (the finder adds the setup line as a first piece), never something a title or a graphic can patch.
2. Read the clip's words aloud in your head. Mark where the ear would drop something: a number, a list, a comparison, steps. Those are the candidate moments; the brief names some.
3. **Pick the structure first** (`layouts.md`): the stack by default (A stack plan, below); the classic structure when `mk plan` fell back to it or the short needs the face more than graphics: the speaker full screen for the hook, then one stable split stretch where the graphics change while the speaker card stays put, then the speaker full screen for the payoff; or the speaker full screen throughout with a short b-roll shot or a calm full-screen graphic. In the classic structure put the graphic moments next to each other in that one stretch (anchored back to back, or less than 4 s apart, they share it). `apply` warns past about 2 layout changes per 30 s.
4. Keep one to three drawn moments: the ones where a picture makes the point land. Anchor `from` on the word that creates the question, and the reveal (a build) on the word that answers it. Each lasts at least about 3 s; the speaker stays full screen for most of the short.
5. Write the `idea` as what the viewer should see, and how it grows out of the moment before when they share a stretch ("the same grid; 5 of the 100 light up"). The builder decides the drawing within `graphics.md`.
6. List every shown text in `text`. If it holds a number the speaker did not say, change the idea. For every organisation, study or product named, add its real logo to the moment's `named` (Logos, below) and say in the `idea` where it sits.
7. Tone every label a graphic colours (`tones`) by what it means for the viewer: "only 2 in 10" is bad news, even in a chart. Captions need no highlights: they are karaoke.
8. Keep the workspace's ending. Change it only for a reason you write in `notes` (a loop where the last line leads straight back into the first, say). The close after the last word is not in the plan: the cut gives every short its tail, the sound fade and the frame's ease out (`layouts.md`, The close; settings `end.tail_s`, `end.sound_fade_s`, `end.fade_s`). When `apply` warns that the reward lands under about 1 s before the end, land it on an earlier phrase if one says it (a build on the word that sets it up), else accept the warning: the source had no more room after the last word.
9. **Sound** (`sound.md`): one music track, picked in the rule order, from the long video's own licensed music, never from reference tracks. Run `mk music SH`: take the long video's own track (the one that played under the clip, from its `start_s`); else a library track whose mood fits the short (`--mood`); only when nothing fits, ask the user to approve the price of one generated track with the workspace's music service, and never generate before the OK. Keep the proposal's sound effects unless one lands somewhere it means nothing; after moving moments, `mk sfx SH --set` proposes them again.
10. `apply`, fix every error, read every warning.

## The hook title

The hook title is the short's own headline, not a quote. Decide it after reading the whole clip's words, for the person the short is for: someone in the workspace's niche scrolling past, who should know in a second what this is about and that it is for them.

- **It stands on its own and makes sense.** A phrase lifted from the clip ("Don't do it halfway", "Rigid but reliable") means nothing out of context; name the subject and the point instead ("Why half-built chat loses leads").
- **Written for the niche.** Use the audience's own words where they help them recognise themselves: the workspace's `hook.audience_words` (their niche, role or place) are allowed although the clip never says them. Mix them in; not every title needs one.
- **Facts from the clip only.** Every number, name and claim in it is said in the clip (`apply` fails an unsaid number and warns on an unsaid name).
- **Short:** at most 40 characters (`hook.max_chars`), two lines at most at the hook's size.
- **The accent lights only the good part:** a word or two in the good colour, never the whole title, never a cost, a loss or a negated phrase.
- **Show the user the list for an OK before `apply`:** one line per short (the id, the title, and the clip's first sentence), in one message. Apply and render only after the OK; with `no stills`, go on with your best titles and list them in the Finish.

## A stack plan

`"structure": "stack"`, then one moment per idea after the hook line, back to back. "A graphic for every sentence" means every sentence gets a beat, not a moment: a moment lasts at least about 3 s and a stack holds about 6, so a moment usually spans two to four sentences and each sentence lands as a build inside it (a 42 s short: 4 moments, 11 builds). The first moment's `from` is the first sentence after the hook line: the move starts 0.4 s before it. Each moment's `idea` says how it grows out of the one before ("the same lanes become a percent chart on one scale"). Choose the reward by what the payoff is, and say why in `notes`: a number or comparison the stage already holds lands best there (`reward: "graphics"`, with the note ending or the thumbnail end card); an opinion or a personal line, back on the face (`reward: "speaker"`, with a loop or a call to action). A short example:

```json
{
  "structure": "stack", "reward": "graphics", "motion": "playful",
  "end": { "mode": "note" },
  "moments": [
    { "id": "rate", "layout": "stack", "from": "take last month's rides", "to": "by your skipped rides", "builds": ["skipped rides"], "text": ["Rides", "Skipped"], "idea": "two lanes: all rides full length, the skipped ones a sliver" },
    { "id": "avg", "layout": "stack", "from": "the average is about", "to": "about 20%", "builds": ["20%"], "text": ["Average", "20%"], "idea": "the same lanes become a percent scale; the first bar settles at 20 with a count-up" },
    { "id": "goal", "layout": "stack", "from": "aim for under", "to": "under 5%", "builds": ["5%"], "text": ["Goal", "5%"], "tones": [{ "words": "5%", "tone": "good" }], "idea": "the reward: a third bar at 5 in the good colour, on the same scale" }
  ]
}
```

## B-roll

Full-screen b-roll replaces the whole frame for 2 to 4 s while the voice goes on; the captions stay in their place.

- **Where:** on a phrase that names something concrete you can show (a ringing phone, a waiting room, an empty calendar), outside the first 1.4 s, never on the payoff and never at the end. All b-roll together stays under about 30 % of the short. A shot in the middle of the split stretch breaks it into two: put it in a speaker stretch.
- **Picking a clip:** run `mk libraries SH`. It lists every file with its credit and its tags (from `<file>.tags.txt`, the folder's `index.md`, `index.csv` or `tags.csv`, or its `index.json`, whose subject line is printed too). Choose by name and tags first; when they do not say enough, `mk libraries SH --frames` writes one frame of every clip to `MK/library-frames/`: look at the frames, and check the whole clip before you plan it. Set `start_s` to the stretch of the clip that shows the thing, and the `credit` from its credit file. A file with no credit is used only after the user says where it comes from.
- **Framing in 9:16:** a landscape clip is cropped to the middle third of its width (`mk libraries` prints the share), so a subject off centre is cut in half. For every landscape shot, read its frame from `mk libraries SH --frames` (an image file: read it, no viewer needed) (it has a grid of tenths) and set `media.focus` to the subject's centre as fractions of the frame: `x` 0 at the left edge to 1 at the right, `y` 0 at the top to 1 at the bottom (a phone held at the third grid line from the left, halfway down: `{"x": 0.3, "y": 0.5}`). The crop centres on that point as far as the footage allows. `media.zoom` (1 to 1.6) zooms in on the focus when the subject is small; keep it at 1 for footage under 1920 px tall, where a zoom turns soft. Use `start_s` to start the shot where the subject is in place. `mk libraries SH --frames` also writes a strip per clip (`<name>-strip.jpg`: a frame every second or more, from 0 s, left to right then down, each with the grid): footage moves (a push-in, a pan), so read the focus where the shot plays, pick a `start_s` where the subject sits still, and set one focus that holds from the shot's start to its end. The stills sheet shows each shot's start, middle and end in the crop. `apply` warns about a landscape shot with no focus and stops a shot that runs past the clip's end. Then look at the shot on the stills sheet: what it shows is the crop.
- **Brightness:** night footage may be dark on purpose. When a clip reads murky on the stills (`mk libraries --frames` marks clips with a very dark frame), `media.lift` 0.1 to 0.2 brightens it gently (at most 0.3); never more, or the blacks turn grey.
- **How many:** one to two shots (one more past about 55 s). They are not graphic moments and not counted in the layout-change budget.
- **Generated clips:** only when the workspace names a video service under `## Shorts` (`- video service: <name>`), and only after the user approves the cost for this short (ask with the number of clips and their length). Save the clip in `MK/assets/`, name it in `media.file`, and record `generated: {service, prompt, approved_by}`; the credit says it was generated and by which service. Never prompt for a real person's face or likeness, a real logo, or a real place the speaker names; generate only generic scenes.
- **B-roll in a stack:** a stack moment with `media` (`"layout": "stack"`) fills the whole top of the frame above the speaker's window, x 0 to 1080, y 0 to 1020, edge to edge with no rounded box, and crossfades in and out like any moment (0.3 s) while the stage keeps running under it; the captions, the speaker's window and the move stay as they are. Frame it for that 1080x1020 area: `mk libraries` prints the share of the clip's width it keeps (about 60 % for 16:9), and `media.focus`, `zoom`, `lift` and `start_s` work as for full-screen b-roll. The stills sheet shows the shot's start, middle and end. It is counted with the b-roll shots, not the drawn moments; 2 to 4 s on a concrete thing named, rarely, never the reward. The stage's beats said during the shot are hidden under it: tell the builder to move them after the shot.
- Every b-roll file and its credit lands in `MK/final/credits.md`.

## Logos

When the speaker names an organisation, a study or a product in the clip, the graphic shows its real logo, like a long-form edit would, instead of its name as text. Look for every named organisation and product in the words (`mk apply` lists capitalised names in long speaker stretches; read `words.md` for the rest) and use their logos as much as the clip allows.

- **Original colours.** A version made for a white or dark background when one exists (pick the one that reads on the style's stage); never recoloured, tinted, outlined or cut out.
- **A wordmark alone reads as text:** put a wordmark-only logo on a small light card with a short label of what it is ("a national survey", "the app"), so it reads as a logo. The own brand's wordmark only where the own brand is named.
- **Official files only:** from the workspace libraries, or the organisation's own site or press kit. Never drawn, generated or approximated; when no official file can be found, show the name as a label instead and say so in `notes`.
- **Listed with its source:** `named: [{"name": "Example Corp", "file": "logos/example-corp.svg", "source": "example.com press kit"}]` on the moment that shows it; the source goes into the credits. The lint checks the name is said in the clip and the file exists.
- **An accent, never the hero:** a logo sits at label scale, about 64 to 110 px tall, beside the idea it belongs to (the number the study found, the product's step); the graphic's hero stays the said number or idea. Say in the moment's `idea` where the logo goes ("the study's logo on a small card above the 38 % bar").
