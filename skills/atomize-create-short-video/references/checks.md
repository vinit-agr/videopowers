# Checks

`apply` runs the plan lint and the geometry checks; `stills` adds the balance and panel checks; `draft` refuses a series' first draft until the user has approved its newest stills sheet (`stills --approved --by --note`), and later warns when the newest sheet is not the approved one; `draft`, `final` and `check` run everything on the rendered file and write `<file>-checks.json`. An error stops the short; a warning is read and either fixed or accepted with a reason you can give the user.

`apply` has no `--force`. `apply --accept captions` (or `hook`) lets that one kind of error through and still runs every other check; numbers, anchors, named things and the rest can never be accepted. The caption pager is built so its own pages pass the caption rules, so `--accept captions` should never be needed: if it is, that is a kit bug to report.

## Plan lint (`apply`)

| Check | Fails when | Usual fix |
|---|---|---|
| anchors | a `from`, `to`, build, `at`, `framing_at` or highlight phrase is not said word for word | copy the phrase from `MK/<id>/words.md` |
| hook | empty, over the character limit, more than two lines, a number never said, an accent that is a cost; a warning for a name the clip never says (a capitalised word or acronym that is neither said nor in `hook.audience_words`) or an accent that lights most of the title | shorten it; name only what is said; light only the good word or two |
| moments | overlapping, a panel or b-roll showing in the first 1.4 s (the cut lands 0.4 s before the word), a full-screen graphic or b-roll over 4.5 s, the short ending on one | move or shorten the moment, or use the split layout |
| moment length (warning) | a drawn moment under about 3 s; a b-roll shot outside 2 to 4 s | end it at the sentence end |
| layout changes (warning) | more than about 2 layout changes per 30 s (at least 2 allowed) | group the graphics into one stretch: speaker for the hook, one split stretch, speaker for the payoff |
| b-roll | a b-roll moment with no footage or no credit, a generated clip with no service or no recorded OK on its cost, b-roll over about 30 % of the short | add the file and its credit, ask the user, or cut a shot |
| music | a list of tracks instead of one, a missing file, no credit, a `source` other than `long-video`, `library` or `generated`, a generated track with no `approved_by`, a `start_s` past the file's end; a warning with no music, a level outside -16 to -26 dB under the speech (`sound.music_db`, default -20), or a track that has to loop | `mk music SH --set`; add the credit; ask the user about a generated track's price |
| sound effects | a phrase not said or an event the short does not have (`on`), a missing file, no credit, one over the hook's first three words or on the payoff words, two at once (under 0.5 s apart); a warning when two are under `sound.sfx_min_gap_s` (3 s) apart, a level outside -24 to -32 dB under the speech (`sound.sfx_db`, default -28) or less than 4 dB under the music, or a close on a loop | move it to another event or phrase, or remove it; `mk sfx SH --set` proposes a set that passes |
| mostly the speaker (warning) | the speaker not full screen for more than half the short | cut or shorten a moment |
| numbers | a number in a moment's `text`, the hook or the call to action is never said | show only what is said |
| named | a real logo or screenshot the speaker never names, its file is missing, or an entry with no name or file (a warning with no source) | drop it, or find the official file; the graphic draws it with `<Logo>` |
| highlights | (graphic labels always; caption highlights only in the keywords caption mode; in karaoke mode a plan's caption highlights are a warning, as they are not drawn) a cost or loss, or a bad-news phrase ("only about 38%", "full for weeks", a miss, "not"), in the good colour; a word like "busy", "full" or "only" counts only with a count or a length of time after it, so "ask again when the team is busy" is not bad news; in the captions (`highlights`) or a graphic's labels (a moment's `tones`); a warning when only the sentence around it is bad news | `tone: "bad"` or `"plain"`, or `good_because` |
| ending | a graphic still up when the call to action or end card comes in (or ending less than 1 s before the end card), a call to action with no line, a thumbnail ending with no thumbnail image; a warning when the plan's ending differs from the settings' or the shorts notes', or a loop ends while a graphic is up; a warning when the reward (the last moment's last build or opening, or the payoff said last) lands under about 1 s before the end, with the tail the source allowed and why | end the graphic sooner; set `end.thumbnail`; land the reward on an earlier phrase, or accept it when the source had no room |
| pace (warning) | nothing changes for more than 5 s (the opening up to 6 s while the hook title is up) | a build step, a moment in that stretch, or a `framing_at` phrase in a speaker stretch |
| structure (warning) | the settings ask for the stack (`maker.structure`) and the plan is classic | say why in `notes`, or `"structure": "stack"` |
| long speaker stretch (warning) | the speaker full screen for more than about 15 s in a row; it names what is concrete there: numbers with their units or nouns (never a bare "one" or "three"), noun phrases from a spoken list ("delivery slots", "warehouse capacity"), the brief's key words, and names | a graphic moment on one of them when it is concrete, else let the framing steps carry it |
| card length (warning) | the speaker small for more than 12 s | one calm stretch is fine; a much longer one, split with the speaker full screen between |
| light default (warning) | no graphic moment, or more than three (more than about 6 in a stack) | add one where the ear needs it, or cut one |

## Geometry (every frame, from the same layout code the render uses)

- **Safe box:** captions, hook, call to action and graphic panels inside x 90 to 990, y 260 to 1660; the face inside it too.
- **Face never covered:** no caption, hook, call to action or panel overlaps the face box.
- **Captions in one place:** the caption line sits at the same y (1500) and centred, in every layout, on every frame.
- **Nothing see-through over the face:** no half-faded panel over the face, and the panel never over the speaker card. Layout changes are cuts (or a whole-frame crossfade the style asks for), so the speaker never moves.
- **Hook and ending clear of graphics:** the hook and the call to action are never up while a graphic sits in the top zone.
- **No empty moments:** the speaker or a graphic is always on screen.
- **Hook in the first second.**
- **The end note** (a `note` ending): inside the safe box, never over the face, its right edge at most x 950 and its bottom above y 1600 (clear of the platforms' buttons).

### The stack structure (`structure: "stack"`, also in `apply`)

- **Speaker full bleed:** on every frame of the move and the stack, the speaker's window spans x 0 to 1080 down to y 1920, at rest from y 1020; the footage covers its window with no gap on any frame.
- **B-roll fills the top** (only with a stack moment's `media`): on every frame it shows, the footage spans x 0 to 1080 from y 0 down to the speaker's window (y 1020 at rest; during the move only the uncovered part), never into the window, and never under the hook title. It is picture, so the safe box and the text rules do not apply to it.
- **One move each way at most:** one move into the stack from a full-screen hook, at most one back, each 0.7 s; no other layout (b-roll, full-screen graphic) in the short.
- **Captions on the speaker:** the caption band lies inside the speaker's window on every frame.
- **Face in the window:** at rest the face box's top sits at least 12 px below the window's top (`STACK.minFacePad`; the placement prefers 40 px) and its bottom 1 px above the caption band, the same rule the placement uses (half a pixel of tolerance); fails when no zoom up to 2 fits it (use the classic structure).
- The plan lint adds: a face too low in the footage for any zoom and top pad (error: use the classic structure), a stack with full-screen b-roll or a full-screen graphic (error), a stack with no moments (error), a reward on the speaker with a thumbnail end card (error: a second move), a reward on the stage with a call to action (error) or a loop (warning: not seamless), the stack opening after a third of the short (warning), less than about 1.7 s on the speaker after the move back (warning).

## Captions

- **Captions fit:** at most the word limit (a number group may run past it), one line within the width at no less than 82 % size, no page ending on a glue word, no number split from its unit, no cost in the good colour.
- **No orphan words** (warning).
- **Every word captioned.**

## The rendered file

- **Size and length:** 720x1280 for drafts, 1080x1920 for finals; the length of the cut.
- **Loudness:** -14 LUFS within 1 LU; **true peak** at most the ceiling (-1 dBTP).
- **No black frames** (0.2 s or more); the close's own ease to the stage colour at the very end is not counted (a dark stage reads as black). **No black frames (speaker)** checks the speaker's own footage in the cut too, frame by frame, since a black flash in the speaker's window passes the whole-frame check: `cut` holds the nearest clear frame over a black stretch under 1 s (and says so); any black left fails (run `cut` again, or for a longer stretch, a stage 1 change).
- **No long silences** (warning): 1 s or more of silence; the quiet tail that runs to the end is the close, checked below.
- **Ending settles:** the sound fades to near silence at the very end (its last 50 ms at most -45 dBFS, or 25 dB under the short's level; an error when the cut has no close yet: run `cut` again, then `joins`, `apply` and `draft`), and no caption page hangs into the frame's fade. A warning when the last word ends less than 0.6 s (`END.settleSec`) before the end because of the plan or the settings (no words file and no readable sound, or a small `end.tail_s`). When the source is the limit (the next sound or word in the long video, the end of the source) there is nothing to fix: it passes, and `draft`, `check` and `final` say it once per run for every short it touches.
- **Music: one track** (warning when none): the short has its music, named with its source.
- **Sound credited:** the music and every sound effect have a credit.
- **Sound effects:** the same rules as the lint, on the applied short: none over the hook's first words or on the payoff, none two at once (errors), at most about one per `sound.sfx_min_gap_s` (warning).
- **Speech on top:** the speech in the cut against the music stem (the music file through the same duck, lift, loop and fades the render plays), both weighted roughly as the ear hears them, during the words: the music should sit 16 to 28 dB under the speech (an error under 12 dB, a warning outside the range). The loudness and true-peak checks measure the rendered mix, so the final stays at -14 LUFS and -1 dBTP with the speech on top.
- **Lip sync applied:** every lip-sync stretch that touches the clip shifted the picture of every span inside it by its frames (a warning when the clip was cut from the long video, where the shifts do not apply).
- **Every number on screen is said:** the hook, every moment's `text` and the call to action. A warning lists text in `graphics.tsx` with a number that is neither said nor listed. Only text that renders is read: SVG geometry (`d=`, `viewBox=`, `points=`, `transform=` and the like), style values (filters, clip paths, masks, transforms, backgrounds), file and icon names (`src`, `name`, `icon`, `file` props and the arguments of asset and icon helpers), ids with digits ("item-3") and code between two quotes are skipped.
- **Every moment has its graphic:** a placeholder is a warning in a draft and an error in a final.
- **Graphics balanced** (also in `stills`): each drawn graphic, rendered alone just before the next moment opens (or its stretch ends): its content covers 35 to 65 % of its panel (not empty, not crowded), its centre sits within 8 % of the panel's centre across and 12 % down, and no ink touches the box's edge (text or a shape cut off: "The side dishes" losing its last letters fails here).
- **Text size** (also in `stills`): the one exemption is the `note` ending's line (`END.noteSize`, 28 px), which the runtime draws on purpose small and quiet; no font size under 36 px at 1080 wide in `graphics.tsx` (`LIMITS.minTextPx`): a literal `fontSize`, or a name bound to a literal. Expressions are not evaluated; a text scaled down by a transform must keep 36 px too (graphics.md).
- **Counts land on the word** (also in `stills`): every count-up in `graphics.tsx` uses the slot's `countUp(value, word)`, which reaches the value on the word's first frame. `countTo(`, `Math.round(<n> * ...)` and `(<n> * ...).toFixed(` fail: they count on their own timing and show a lower number while the value is said.
- **Graphics phrases are said** (warning, also in `apply` and `stills`): every phrase `graphics.tsx` times on (`at("...")`, `enter("...")`, `landOn("...")`, `countUp(n, "...")`) is a build key or is said in the clip. A phrase never said lands on the first frame, not on its word. Numbers with a comma ("41,000") are found as said.
- **Stage usage** (also in `stills`): each built graphic's clearly visible content (ink at least `LIMITS.strongInk` from the stage colour, so faint placeholders do not count) spans at least 70 % of its panel's width and 50 % of its height. An error in the stack structure, a warning in the split layout. It exists because the balance check alone passed a stage of thin rows with 20 to 26 px text: faint full-width lanes made the bounding box look balanced, and the balance check measures no text size.
- **Graphic sizes** (also in `stills`): no literal font size over 150 px in `graphics.tsx` (`LIMITS.maxTextPx`; a literal `fontSize`, or a name bound to one): hero numbers 110 to 150 px, hero words at most 96, titles like a label. An error in the stack structure, a warning in the split layout.
- **Object size** (warning, also in `stills`): on each built graphic's render, no single solid connected shape of clearly visible ink (at least half its bounding box inked) runs past about 60 % of the graphic box's width or 50 % of its height (in a stack, of the whole stage; `LIMITS.objectMaxW`, `objectMaxH`, flagged 3 % past the cap): a 260 px icon, a card or a phone blown up to fill the stage. A thin bar or track, a full-width backdrop, an outline frame and a chart (mostly empty inside its box) are exempt. A warning because shapes that touch merge into one.
- **Text padding** (warning, also in `stills`): a style in `graphics.tsx` with a font size and a fill or border (a card, a chip, a button) but no padding, or a literal padding under 16 px (`LIMITS.textPadPx`): text touching its box reads cut off.
- **Waiting shapes visible** (warning, also in `stills`): a literal opacity under 0.35 (`LIMITS.minWaitOpacity`) on a drawn shape, alone or as an expression's factor (`0.15 * p`): a waiting shape is quiet, never invisible on the stage. A fade to 0 by an expression is not flagged.
- **Named logos drawn** (warning, also in `apply`): every `named` entry of a moment is drawn by `graphics.tsx` with `<Logo name="...">` (case and punctuation ignored).
- **Panel never empty** (also in `stills`): through every graphics stretch, about 0.5 s after each moment's first frame and then every second until the next moment opens (so the gaps between moments are sampled too), the panel shows its main element: something in at least 12 % of its cells, and solid drawing (bars, cells, icons, a big number) on at least 0.3 % of its box. A title, axis labels or thin lines alone fail.
- **Clip unchanged:** the clip in the finder still has the hash the cut was made from.

## What the checks cannot see

Whether a graphic says the right thing, reads at a glance, enters on the right word, carries over smoothly from the moment before, or looks good; whether a b-roll shot shows what is said; whether a join sounds right; whether the music suits the short and a sound effect feels right; whether the short works. That is the fresh reviewer's job (`reviewer-brief.md`), the user's at the stills stop, and the user's ears on the joins files.
