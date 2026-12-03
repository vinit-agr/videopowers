# Motion: dense, word-timed and smooth (binding for every builder)

A talking-head explainer feels premium when **something meaningful changes on every key word** and **nothing ever
sits frozen or jumps**. A first full version built as one settled still per beat, each with the same generic fade in
and out, was judged far below the reviewer's reference videos: 34 frozen holds over 3 s, about 40 % of the sentences
with no graphic, and every graphic appearing complete on its first frame. The rules below closed that gap. They
extend `taste.md` (section 8); where they are more specific, they win.

## 1. Study the reference videos first (before the plan, again before the build)
When the reviewer points at earlier videos as the bar, study them on frames, not from memory:
1. **Contact sheets** of each reference at 1 frame per second (2 minutes per sheet) and of the current version, side by side.
2. **Motion strips** of 6-10 key scenes at 6-10 fps: a board entering and leaving, a side card arriving, a list building,
   a data scene, a chapter card. Write down what moves, in what order, over how many frames.
3. **Measure density** on the whole video with `scripts/motion_density.py` (share of frames in motion, frozen runs
   over 3 s, events per minute) for the references and for each version. A good target: no frozen run over ~2-3 s outside
   chapter cards and deliberate holds, frames in motion at least as high as the best reference.
4. Write the findings as a short playbook in `plan/reference-playbook.md` ("what they do", "what changes here") and
   brief every builder with it.

## 2. Cover every sentence (plan against the transcript)
- Go through `transcript/sentences.json` line by line. **Every sentence gets a graphic that acts out its words**, except
  deliberate breaths: the name intro, an honest aside, a question to the viewer, a punch line on the face. Mark those
  as breaths in the plan, never by omission.
- No bare face longer than about 4 s unless it is a planned breath; face time stays inside the target in
  `plan/decisions.md` (about 55-62 % worked well).
- A full-screen run longer than about 8 s hides the speaker: split it into shorter boards with side beats between.
- Invent the graphic from the words: an object that does what the sentence says (an hourglass for "who has the
  patience", an envelope flying off for "no idea when you'll hear back", signposts for "only two choices", a spotlight on
  the one reply for "that's all you get"). Generic tiles and text cards are the fallback, not the default.
- **Phones only where the phone is the point** (someone's own phone at night, a real product chat on a phone, "open it
  on your phone"). Everywhere else a purpose-built object reads better; a video full of phone screens looks repetitive.
- Group a run of related sentences into **one living scene** that keeps changing (a checklist that builds row by row, a
  ranking that fills, a demo that answers question after question) instead of many separate beats that each open and
  close.

## 3. Every element lands on its word
- Cue every element of a graphic to the word that names it, from the word-level transcript, never to typed seconds and
  never "all at once at the beat start". A cue is a phrase found by one rule, shared by the kit and `scripts/word_times.py`:
  exact match of normalised words (lowercase, apostrophes dropped, punctuation stripped, digits and words as written), searched at or after the given time with a fixed 0.3 s look-back; no fuzzy match. An unmatched phrase throws `CUE MISSING` (naming the phrase, the beat and the nearest candidate), a
  punctuation-only phrase throws `CUE EMPTY`, and a word index `k` outside the phrase throws `CUE WORD` (a negative `k`
  counts from the end). The render fails until the phrase is fixed: copy the words as transcribed, never guess.
- **Kinetic side text** appears word by word as the speaker says it (each word rises a little with a soft blur that
  clears). An earlier line shrinks up into a small kicker when the next line arrives.
- **Numbers count up** on the spoken number (with a tick sound); years and IDs count without thousands separators.
- **Bubbles type** as the speaker says the line; typed sample text is one short line a real person would write.
- Strikes draw across on the word ("not", "no"), stamps slam in on the verdict, ticks pop on "yes".
- `templates/motion/cue.tsx` is a working kit: `Cue` (an element that lands on a phrase), `Say` (kinetic text),
  `Count`, `useTyped`, `Pulse`, `findPhrase(phrase, from, beat)`, plus the beat context it reads (`templates/motion/ctx.ts`).
  `templates/motion/anim.ts` gives `fades(b, fps)` and the `useFades()` hook; a zero-length entrance, exit or count is
  instant, never an error.

## 4. Smooth, never frozen, never shaking
- **The first element of a board lands within ~0.4 s of the board opening.** A board that shows only its blurred
  background for a second reads as a mistake.
- **Groups cascade:** tiles, people, pins, list rows, buttons and logos enter one after another (about 0.1 s apart), not
  together.
- **One state change at a time:** after a group lands, one thing changes while the rest hold (three sites tick and the
  rest dim; one person turns the loss colour and steps out; one rank lands). A single soft light sweep across the key
  reveal works better than a glow.
- **Idle life without shimmer:**
  - the camera pushes in slowly on face shots (about 3 % over 7 s, eased) and creeps on side shots (about 1 % over 8 s);
    it resets only on the editor's cuts or under a move
  - clocks tick, typing dots bounce, cursors blink, the active item breathes (a 2-3 % scale pulse on one small item)
  - objects may bob a few pixels (at most ~4 px at a 1440p composition) with a GPU transform (`translate3d`), never text
    blocks on their own
  - **never scale a whole graphic slowly over its beat** ("drift"): at preview size text steps by a pixel every few
    frames and reads as a glitch. Measure settled text with `scripts/text_jitter.py`; it should move less than about
    half a pixel frame to frame.
- **Carry the room:** two beats in a row with the same layout (side to the same side, board to board) keep their
  backdrop and swap only the content (old content lifts out, new content rises in). Closing and reopening the same
  layout reads as a stutter.
- **Short gaps are blinks:** a gap under ~0.6 s between two graphics flashes the bare shot; extend the first graphic to
  the next one instead.
- **Exits:** quick (0.2-0.4 s) and content first; one creative exit at the end of a big scene (a grid or ranking flies
  apart) is enough.

## 5. Full-screen boards: blur the live footage itself
- A board's backdrop is the **live footage of the speaker, blurred and darkened**, drawn from the same footage under the
  same camera transform, not a still frame of the speaker. A still frame crossfading with the live picture causes a
  one- or two-frame dark dip at every exit.
- Under a board the camera returns to the full frame, so the blur shows a soft speaker, not a zoomed wall.
- **Entrance:** blur and darkening ramp up as the room arrives; the first content lands within ~0.4 s.
- **Exit:** content leaves first; then the blur and darkening clear over about 12 frames (an eased ramp) into the sharp
  picture. A 6-frame exit cleared the blur in one frame and read as a jump.

## 6. Surfaces: one consistent, modern look
- Every card, window, tile, node, cell and meter shares **one surface style**: a soft gradient in the brand's light
  accent family, opaque enough to read over the room, a thin light rim (about 2.5 px at a 1440p composition), a frosted
  blur of whatever is behind it, and a gentle outer glow in the same family. Maps, tree diagrams, week grids and meters
  use it too; mixing flat dark boxes with translucent ones looks unfinished.
- **No coloured glows behind objects** (a "good"-colour halo behind a laptop or a button looks cheap); use a neutral
  soft shadow.
- **No tinted highlight fills** on an active row; mark it with an outline in the highlight colour, a brighter label or a
  larger icon.
- Test a new surface style on one side still and one board still before restyling the whole video: translucent panels
  must keep their contents at 3:1 against the brightest part of the room behind them.

## 7. Less text, more picture
- One word or one short line per graphic. Sub-labels, chip clusters and captions under captions are the first thing to
  cut. A checklist reads best as short labels with **one big animated hero visual for the active item** beside it (a clock
  racing for "any hour", a shield ticking for "secure", a padlock clicking shut for "private").
- On-screen lines spoken in the first person stay in the first person ("follow me", not the speaker's name).

## 8. Data scenes (the strongest moments)
Big number top-left in the meaning colour, a short caption, an object row that illustrates it (people, sites, calendar
days, hour cells), the row cascading in, then one state change (the share turns colour, the rest dim), one light sweep
on the result. Few elements, left aligned, generous space. A grid can fly apart as its exit.

## 9. Chapter cards move too
A held card reads as a still. On every card: the journey's tiles cascade in; the previous chapter's tile hands over
(shrinks back to "done"); a dot travels along the path from the previous point to the new one while the line draws
behind it; the new tile pops on as the dot arrives; the title words rise in one after another with a soft blur; the
backdrop pushes in slowly and a soft ring pulses around the current step while the card holds. The first card has no
previous step: its tiles only cascade in.

## 10. Behind-head words
Only the speaker's **exact words**, landing on the frame they are said (letters drop in one by one), about one per
chapter. A word the speaker never says ("11 PM" for "11 at night") reads as wrong. Hold until the sentence ends; if the
next sentence starts immediately, shorten the hold rather than run into it. The cutout layer follows the camera
transform so the head stays in front of the letters during camera moves.

## 11. B-roll timing
A clip starts on the first word of the sentence it illustrates and lasts about the sentence. Two clips in a row join
without the speaker flashing between them. Check every clip over its whole length for faces (generated and library clips
alike) and crop or trim to hide one; note the usable range.

## 12. How motion is reviewed
Still sheets of settled frames can't show builds. Review sheets take **three exact frames per beat from the real edit**
(landing, mid-build, settled) with the words spoken under each (`scripts/edit_frames.mjs` and
`scripts/edit_sheet.py`). Short motion questions (a card transition, a board exit, a demo) are answered with a local
render of a few seconds around the moment (phase 6).
