# Taste and craft rules (binding for every builder)

These are the craft rules of the pipeline. Motion, density, surfaces and the review of builds have their own binding
file, `references/motion.md`; read it with this one. Apply them without asking; change one only if the user says so for the new video. The look itself (colours, fonts, icon style, illustration style, thumbnails) comes from the workspace style file, or from `plan/decisions.md` when there is none (`references/workspace.md`). Every builder also reads the workspace editing notes: the reviewer's own rules win over the defaults here.

Sizes below are proportions of the frame, so they hold at any composition size: `W` is the frame width, `H` the frame height (in brackets, the pixels at a 2560×1440 composition, 30 fps, which scales by 1.5 to 4K).

## 1. The speaker
- **Always in the real room, one continuous shot.** Cutting away from the real room, or between takes of the speaker, breaks the viewer's trust in the person. Shots:
  - `full`
  - `left` / `right`: footage pushed in ~1.5× and slid so the speaker sits to one side, the real room behind the graphics under a dark side fade
  - `nudge-left/right`
  - clip split: speaker to one side, clip fills the far ~60%
  - `broll`: clip full screen while the voice continues
- **Never**: a pop-up/card/circle of the speaker, b-roll or text over the face, a blurred or mirrored fake background, hard cuts in the speaker layer, a double speaker (layer order: side/cutaway above cutout, full-screen above all).
- **Balance:**
  - Speaker-only moments are planned breaths: the name intro, honesty lines, questions to the viewer, a punch line (the camera still pushes in). Every other sentence gets a graphic, mostly beside the speaker (`references/motion.md`, section 2).
  - Explanations get b-roll or a side panel.
  - Beats the viewer must imagine get a full-screen clip (5-9 s, at most one caption line); the speaker returns within ~9 s.
  - Too much hidden speaker loses the person; too much bare speaker loses the explanation. Both fail.
- **Full-screen graphics hide the speaker:** keep them inside the face-time share in `plan/decisions.md`. Default: only if the user asks, because the viewer came for the person; a reviewer who wants big ideas full screen sets a measured face-time target in the editing notes.
- Hold a framing at least 4 s; side shots 6-20 s; don't flip sides more often than every ~8 s. Speaker ↔ full-screen clip transitions are crossfades, not position glides: a glide makes the speaker look like they float, and can cut the audio. A side shot running into a full-screen graphic still glides in; never a one-frame speaker snap.
- **Shot edges** sit on a jump cut or in a word gap, never mid-word and never a few frames off a cut (the cut and the move then read as two jolts). Never a whole-frame dissolve across a jump cut (a double head): a small punch-in on the cut frame instead.
- Name intro: banner on the free side: name, then "<Title>, <Company>", then one line on what the company does.

## 2. Placement zones (from the head box)
Measure the head box from stills first (`analysis/head-box.json`, phase 1): the head and shoulders as fractions of `W` and `H`, across every still, plus the eyeline height and the mic. Every zone is derived from it, never typed in pixels.
- **Free areas:** from the outer safe margin to the head box, minus a gap of about 0.03-0.055 `W` (80-140 px) on each side.
- Speaker `left`: content from about 0.55 `W` to the right safe margin. Speaker `right`: content from the left safe margin to about 0.46 `W`. Check both against the slid head box on a still.
- **Z1** big kinetic words behind the head: a top band from the top safe margin to just below the top of the head (about 0.10-0.39 `H` for a typical head-and-shoulders framing), split around the head.
- **Z2** main panel: the free side, centred on the eyeline, its near edge 0.03-0.055 `W` from the head. Use the **full free width**; don't box content inside the fade.
- **Z3** stack column: at most 4 items; older ones dim to 55%.
- **Keep out:** the face box, bottom centre (mic/torso), the outer 0.05 `W` left and right, the top 0.05 `H`, and everything below **0.85 `H`** (the caption area). Subtitles are never burned in.
- For reference, a centred speaker once measured: head 0.41-0.62 `W`, free areas 0.05-0.39 `W` and 0.64-0.95 `W`. Use your own measurements.

## 3. Text
- **Less text:** only what the speaker stresses, the word, number or short phrase, not the sentence. At most ~6 words of body per beat; prefer one hero number or word plus an icon. Text the viewer must read competes with the voice they are listening to.
- No kickers, section labels, "STUDY" subheads or unnecessary headings, unless the style file allows a small kicker.
- **No stacked text blocks:** a picture and one short label, not lines of text under each other. Never one word alone on a line; headers, tags and pills on one line, inside their row, padded.
- **The speaker's final wording:** labels use the words said in the final cut, not the script's. Typed sample text (a chat message, a search) is one simple line a real viewer would write.
- No source chips or citation lines on screen: they distract; sources go in the description. Exception: a short place/type tag on study numbers if the script promises to say where each number came from.
- Big and bold, never plain paragraphs. Sizes: hero numbers 0.125-0.18 `H` (180-260 px), headlines 0.075-0.105 `H` (110-150), body 0.033-0.042 `H` (48-60), labels ≥ 0.024 `H` (34).
- Appears on its spoken word; lists reveal item by item, never early.
- Hold at least max(2.5 s, 1 s + 0.3 s × words); don't swap lines faster than 2.5 s; quotes hold ≥ 2.8 s after the last word and fade softly.
- Exits fade or shrink in place, calmly (motion, section 8), never slide behind the head.
- **Words behind the head:** text emerges from behind the speaker to both sides. Only the last few letters may tuck behind; whole words are never hidden. When a new line arrives, older lines step back, shrink and rise together.
- **Echo words:** for the one idea the speaker stresses, a huge uppercase word behind the head, letters drop in, outlined echoes fade downward. Only the speaker's **exact words**, landing on the frame they are said, about one per chapter; a word he never says reads as wrong.
- **Big dropping numerals** for "Number 1 / point 2"; step lists use numbered tiles (01, 02…) with the current one lit.
- Quotes on screen use the source wording exactly.

## 4. Type and colour
- **Fonts, weights, colours and the graphics background** come from the workspace style file, else from `plan/decisions.md`. At most 2 font weights. Never invent or substitute a brand font.
- **Colour meaning is fixed for the whole video:** one colour each for good (outcomes, "after" numbers, ticks, fixes, growth), loss, caution (time), neutral emphasis and brand (identity only). Never use a meaning colour for decoration.
- **Boxes only for things that are boxes:** a phone, a product UI, a document, a scorecard. Numbers, words and people sit open on the background; balance boxed and open elements in every frame.
- **No drop shadows by default;** separate by tone. If a surface needs an edge, one subtle bevel (a thin, fading inner rim), the same strength everywhere.
- **Highlights are solid bars** in a meaning colour with high-contrast text. No circular radial scrims. An active row or item is marked with an outline, a brighter label or a bigger icon, never a tinted transparent fill.
- **One surface style for every card, window, tile, node, cell and meter** (`references/motion.md`, section 6): a soft gradient in the light accent family, a thin light rim, a frosted blur of what is behind it and a gentle glow in the same family. No coloured halo behind an object; a neutral soft shadow instead.
- **Translucent panels** keep their contents at 3:1 against the brightest part of the room behind them. Test a new surface style on one side still and one board still before restyling the whole video.
- **Contrast:** text and accents drawn on the room keep at least 3:1 against the wall behind them (sample the wall left and right of the head); an accent that fails moves to a dark panel or the side fade, or takes a colour that passes. Text over a bright wall needs the dark side fade. Light accents never sit on white or very light fills.

## 5. Icons, illustrations, logos, mock-ups
- **Icons:** one icon set and one way of showing them for the whole video, from the style file. **Never emojis.** Hero icons / step badges ≥ 0.12 `H` (170 px).
- **No filler icons:** an icon earns its place by meaning something; drop a weak or generic one.
- **Illustrations:** one consistent style for the whole video (from the style file; prompt in `references/phase-04-assets.md`), transparent PNG. They move as whole objects (spring in, exit in place). No hand-drawn CSS/SVG blobs. One people-figure style for every person.
- **Real logos only where the organisation or product is named,** and then the real logo rather than its name as text. No invented logos. An earlier video the speaker mentions is shown with its real thumbnail and title. The speaker's own brand appears only in the name banner, real product screenshots and the palette, unless the style file's logo rules say otherwise.
- **Phones only where the phone itself is the point** (someone's own phone at a moment the speaker describes, a real product on a phone, "open it on your phone"). Everywhere else invent the object the words describe; a video full of phone screens looks repetitive.
- **A real product demo** the speaker walks through is the real product, recorded sharp and shown on a laptop with focus moves, as one continuous scene (`references/demo-capture.md`).
- **Maps** use the surface style: a translucent soft fill, thin light borders, a soft glow under the highlighted place.
- **Real UI mock-ups** for sites, forms, phones, calendars and chats: big, never squashed. Generic placeholders (skeleton lines, plain grey circles for people), never fake data; only the element the speaker talks about is real and readable. No "Example" labels. A product page is shown as its one key line, highlighted.
- **Real objects look real:** a clock is a normal 12-hour clock with 12 at the top; a phone dials like a phone; a calendar reads like a calendar.
- Named places and institutions are shown: a pin headline with the name; countries on a world map card on the speaker's far side, text on the other side.
- **Explain, don't decorate:**
  - every graphic acts out exactly what is said at that moment, paced to the words; something changes on each key word
  - items in a series share one layout, one baseline and one size system; a scale or score reads instantly (labelled ends, one direction)
  - connector lines grow with their points, one segment per point on its word, never drawn ahead
  - nothing piles on other graphics: bubbles, labels and lines never sit on or cross another element
  - the opening graphic is minimal and shows exactly what the speaker names
  - an end screen keeps the same layout across a series, so the platform's end-screen template fits; measure its slot positions once from a screenshot of a live published end screen (keep them in the workspace style file), never from an earlier project's layout file
- Patterns that work:
  - a bar that shrinks
  - people icons dropping out along a step path
  - a 10×10 people grid
  - forms stalling and turning the loss colour
  - a calendar with a circled day
  - charts growing with ticks
  - a reminder phone stamped "No difference"
  - case cards flipping from the loss colour to the good colour
  - a journey stepper with a travelling dot
  - signposts for "only two choices", an hourglass for waiting, an envelope flying off for a message into nothing, a week of days turning into question marks, a spotlight on the one message that is "all she gets"
  - a checklist with short labels and one big animated visual for the active item
  - a data scene: big number, an object row cascading in, one state change, one light sweep

## 6. Photoreal clips
- Only for human, emotional or imagined beats. No faces (from behind, hands, objects, places): generated faces look wrong and pull attention from the speaker. Nothing sensitive shown literally. Text and dates on them are code-drawn.
- Never inside small pop-up cards. Side split or full screen.
- **Edges blend into the room**: a wide feather along a Bézier curve, not a hard border, not straight or circular, with a dark gutter between the speaker's outline and the clip. Hard frames make the clip look pasted on. Build organic edges and pools of light from overlapping soft radial gradients at seeded positions; displacement filters rendered as ripples and seams. Check an edge on a full-size still, not only on the sheet.
- A clip starts on the first word of the sentence it illustrates and lasts about the sentence; check every clip, generated or from a library, over its whole length for faces, and crop or trim to hide one.
- Clip and speaker moves are synced (both ~1.2 s) so nothing jumps.
- Clip beats last at least 5 s (6-12 s typical), with at most one short line or one number on the clip's faded side. Motion graphics may sit on top of clips for spoken facts.
- Place every approved clip.

## 7. Chapter cards and transitions
- A 2 s card in every black slot of the cut: "PART N" + title in big rising words + progress marks (current lit). A journey-style card (a dot travelling along a path to the new step) also works.
- **The card moves the whole time** (`references/motion.md`, section 9): marks cascade in, the previous step hands over, a dot travels the path to the new step while the line draws, the new step pops on as the dot arrives, title words rise in one after another, the backdrop pushes in slowly and the current step pulses softly. A held card reads as a still.
- **No hard cuts, no frozen speaker:** the card fades in over the live footage just before the slot, stays opaque through the whole black gap, and fades out over the live footage after it; the picture is held only inside the gap. Voice fades over 4 frames; music lifts slightly under the card.
- **Nothing semi-transparent over the face** at any card, full-screen or clip edge: the plain cover rises first, then the content lands; on the way out the content leaves first, then the room returns. Bare room or empty cover between two graphics at most ~0.6 s, measured on frames.
- Nothing straddles a slot. No blank frames or leftover text at transitions.

## 8. Motion
- **Calm and premium:**
  - calm entrances: spring in (no overshoot on text, light overshoot on objects); the camera moves first, content lands ~0.5 s later
  - exits eased and only after the point is finished; a board's content leaves first and its blur clears over ~12 frames
  - at most two things moving at once; no fast moves
  - a held graphic stays alive by changing on the words; idle life comes from the camera push, ticking clocks, typing dots, a pulse on the one active item and at most ~4 px of GPU-composited bob on objects. **Never scale a whole graphic slowly over its beat**: text steps by a pixel at preview size and reads as a glitch (`references/motion.md`, section 4)
  - every element lands on the word that names it; groups cascade; one state change at a time; a board's first element lands within ~0.4 s
  - no graphic held more than about 8-10 s unless it keeps changing; break long holds into steps, or return to the face
  - every state change animated; nothing pops in and out within 1.5 s; panels stay ≥ ~3 s (text holds: section 3)
  - nothing jumps: reserve the final space before items arrive, and open containers at their final size
- **Hero hits** (~8 per video): a hold before, a push-in, a hero number, a low hit plus chime.
- **Layout:** one hero per beat, aligned grid, ≥ 0.025 `H` (36 px) between rows, 0.04 `H` (56 px) between groups, ≥ 0.08 `H` (120 px) margins, nothing touching the edge.

## 9. Numbers and facts
- Numbers exactly as spoken and backed by a source, copied from `plan/fact-check.md`. No invented figures, even in mock-ups. Illustrative icon counts only with no printed number.
- Never put a number on screen as the speaker's own claim (a name tag, "my target") unless they say so.
- Nothing on screen may break the profile's Never claim or Compliance rules.
