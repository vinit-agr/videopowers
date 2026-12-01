# Graphics

A short's graphics are made for it, for portrait, every time. They act out exactly what the speaker says at that moment, in the style package's look, at a calm, moderate size, and they move as one continuous piece.

## What to show

- **Always new for portrait.** Never copy, crop or rebuild the long video's graphics, and never describe them in a plan. The brief's moments say what is said, not what the long video showed.
- **Act out the sentence.** A number becomes a quantity you can see (a bar that grows to it, a share of a group lit up); a list builds item by item on the words that name them; steps follow each other; a comparison sits side by side. One idea per moment.
- **The speaker's words and numbers only.** Every text and number the graphic shows goes in the moment's `text` in the plan; each number must be said in the clip. Never a target, total or label the speaker did not say.
- **Real things only when named.** A real logo, product or web page appears only when the speaker names it in the clip. List it in the moment's `named` with its file and source (`{ "name": "Example Corp", "file": "logos/example.svg", "source": "the company's press page" }`); the lint checks the name is said, and the credits list the source. Files come from the style package's `assets/`, the workspace libraries, or `MK/assets/`. Never draw or generate a stand-in for a real logo, and never a likeness of a real person.

### Logos

Like a long-form edit: when the speaker names an organisation, a study or a product, show its real logo instead of its name as text, as often as the clip allows.

- **Draw it with the helper:** `<Logo name="Example Corp" height={88} />` (from `../../runtime/slot`). `apply` copies every `named` file into the studio (`public/shorts/<id>/named/<file name>`), and the props' `named` lists them with a ready `src` (`{name, src, source}`; the `stage` gets every moment's). The helper draws the real file in its own colours, keeps its aspect ratio (the height sets the size, the width follows) and never recolours it; position it with a wrapper or its `style` (layout only). The check "named logos drawn" warns about a `named` entry `graphics.tsx` never draws with `<Logo name="...">`.
- **Original colours.** Use the version made for the stage's background (a white or dark-background version when one exists). Never a filter, a tint, a mask, an outline or a redraw.
- **A wordmark alone** sits on a small light card (the style's light neutral, a little padding, the style's radius) with a short label of what it is under or beside it ("a national survey"), so it reads as a logo, not as text. The own brand's wordmark only where the own brand is named.
- **Official files only**, from the workspace libraries or the organisation's own site or press kit; never drawn, generated or approximated. With no official file, show the name as a label.
- **An accent at label scale:** about 64 to 110 px tall (`LOGO` in the runtime; the helper keeps it in that range), beside the idea it belongs to. Never the hero, never blown up to fill the stage.

## Size and balance

- **Moderate and consistent.** Sizes from `props.sizes` (`GRAPHIC_SIZES` in `defaults.ts`), one scale and one baseline per short: key numbers 120 px (hero numbers 110 to 150, a hero word at most 96), secondary numbers 72 px, headings and titles 48 px (like a label, 40 to 56, never hero size), labels 40 px (36 to 44, never under 36), icons 72 to 112 px, logos 64 to 110 px tall, gaps 32 px, everything on an 8 px unit. Bigger is not better: a 168 px number in a 680 px panel shouts.
- **One hero object at most, never one object scaled up.** One object (a card, a phone, a calendar, a form, a message bubble) takes at most about 60 % of the box's width and 50 % of its height (in a stack, judged against the whole stage: about 540 x 368 px); that size is for the one hero of a beat, the others stay smaller; an icon stays 72 to 112 px. The stage is used by the composition's spread (a hero number about 150 px, its label at 40 to 48 px, a bar or a row of icons across), never by scaling one thing up: a 260 px icon or a 120 px title word reads as too big. The checks: no literal font size over 150 px ("graphic sizes": an error in a stack, a warning in the split layout) and no single solid shape past the object caps on the built render ("object size", a warning).
- **Comfortable margins.** The box a graphic draws in is the panel less 60 px on every side in the split layout (780x560; 780x900 full screen) and the stage less 24 px in a stack (852x688: the stage already sits inside the safe box, so use it). Nothing is drawn against its edge; anything past it is clipped, and the check fails it.
- **Room around text.** Text in a card, a chip, a button or a bubble keeps real padding: at least 16 px, about half the font size across, and room for its longest label (no text touching or running past its box: it reads cut off). Size the box from the text, not the text to the box. The check "text padding" (a warning) flags a filled or bordered box with a font size and no padding.
- **Balanced, not filled.** The built graphic covers roughly 35 to 65 % of its panel: not empty, not crowded. One centred composition: its centre within a few percent of the panel's centre across and down. A small drawing floating at the top of an empty panel fails, and so does a panel packed edge to edge.
- **One main idea on screen at a time.** When the next idea lands, the earlier one steps back (blurred, smaller, quieter: `StepBack`) or leaves; it never stays at full strength beside the new one. A crowded stage of equal items fails at a glance.
- **Fewer, clearer things.** A grid of people or calls uses fewer, bigger items (a 10 by 10 grid of 32 px icons, or 20 items, not 100 dots); a list shows at most four items; a chart has at most four bars. Read at phone size, at a glance.
- When a number and a grid share the panel, the number sits above the grid on the same centre line, not squeezed beside it.

## Motion language

Graphics in one stretch are one continuous piece, not a slide show. The viewer should feel one stage that changes, not things clearing and re-entering. With `motion: "playful"` (the default) the motion is smooth and playful, like a careful long-form edit: things pop and rise onto their words, groups cascade, text arrives word by word, and the payoff gets one light sweep.

- **Carry over.** When the next moment continues the idea, its elements come from the last one: the bar that showed 2.3 % grows into the chart that compares it with 5 %; a 5 becomes the 10 the speaker says next (a count only under the rule in Numbers that count, below); the grid of 100 visitors stays, and 5 of them light up; a step's box moves into its place in the next diagram. Define shared positions once at the top of `graphics.tsx` and use them in both moments.
- **A persistent stage.** An optional `stage` component (a track, a baseline, an axis, a frame for the list) stays under every moment of the stretch and never re-enters.
- **Crossfade, never an empty frame.** Between two moments of a stretch the runtime crossfades the next over the last (0.3 s); a moment holds until the next opens.
- **Calm easing for what carries over.** `enter()` eases out (cubic) and `calm()` eases in and out: for bars growing, things moving into the next diagram, morphs. Nothing spins or glows unless the style allows it. Entrances take about 0.3 to 0.6 s; at most two things start at once (a cascade counts as one).
- **Each step lands on its word.** Every entrance starts a few frames before the word that names it (the helpers below do this) and is in by the word.
- **Settled things rest.** Once in, text never keeps scaling or drifting (it jitters on a phone); only one item at a time may pulse, never text.
- **Earlier items step back, they do not pile up.** As the next idea lands, the one before blurs, shrinks a little and quiets (`StepBack`), or leaves quickly (0.2 to 0.3 s, up and out); the whole stretch leaves at once with the cut back to the speaker.
- **Keep the pace.** In a long stretch, something lands every 2 to 5 s (a build, a count, a carry-over). Simplifying a graphic can leave a long still stretch: keep a build on a nearby phrase.

### Playful motion (`motion: "playful"` in the plan)

Smooth and playful, never busy. The proposal's default (`maker.motion: "playful"`); `calm` when the user or the shorts notes ask for stiller graphics. The style's bans still hold. Use the runtime's helpers (from `../../runtime/slot`) rather than writing your own; each takes the graphic's `frame` and the local frame its word lands on (`at("phrase")`, or `wordFrames("phrase")` for text):

- `<Pop frame at>`: an object (a tile, a chip, an icon, a bubble) scales 0.4 to 1 with a back overshoot over 16 frames, from 3 frames before its word. The main entrance for objects (`pop()` gives the numbers).
- `<Rise frame at>`: text or a larger card comes up 46 px, scale 0.94 to 1, over 14 frames (`rise()`).
- `<Words frame text at={wordFrames("...")} size>`: kinetic text, each word rising with a blur on its own spoken word (spread across the phrase when the counts differ); `lit` lights only the good word or two.
- `<Cascade frame at gap>`: a group (a row of tiles, people, dots) pops in one after another, 3 frames apart, left to right. Never a whole group at once.
- `<Typewriter frame text from to size>`: a chat bubble's or a field's text types in across its spoken phrase, with a blinking caret while typing; the bubble keeps its size.
- `<Sweep frame at>`: one soft light bar across the payoff (the key number or verdict) on its word, once per moment at most.
- `<Pulse frame at>`: a gentle breathing (2.5 %) on the one active item after it lands; one at a time, never text.
- `<StepBack frame at leave?>`: an earlier item steps back (blur 6 px, smaller, opacity about 0.3) when the next idea lands at `at`, or leaves with `leave`.
- `soft(p, over)`: a soft spring that settles at most `over` past its target (4 % by default, never more than 6 %): bars growing to their length.
- `stagger(p, i, n)`: item `i` of `n` starts a little after the one before, on one progress.
- Count-ups: `countUp(value, word, decimals)` counts from 0 and reaches the value on the word's first frame (it starts 0.5 s before), so the viewer never sees 3 % while the speaker says 5 %; grow the bar with `landOn(word)` so it lands with it. Only to a said number, never held between. A count timed from the word (`countTo`, `Math.round(5 * p)`, `(2.3 * p).toFixed(1)`) fails the check "counts land on the word". Count only numbers of about 10 or more, or percentages: a small whole number with a unit ("3 days", "2 hours") would flash wrong words on the way ("1 days"), so show it whole on its word with `enter(word)`.
- `idle(frame, fps, amp)`: a small looping motion (2 to 4 px) on one held element at a time (an arrow drifting, a clock hand turning), so a held graphic never feels frozen for more than about 2 s. Stop it when the next thing lands.
- After a group lands, one thing changes at a time (a tile lights, one item steps out). Still at most two things starting at once, moderate sizes, the style's colours.

### The stack's stage

**Readable on a phone, one hero at a time.** The stage is the top of a phone screen, so it is used whole: the built content spans at least 70 % of the stage's width and half its height (the stage usage check), centred. That usage comes from spreading the composition, never from blowing up one object: the approved look keeps one hero number about 150 px tall, labels 40 to 48 px, and a bar or a row of small things across the stage. Labels 40 px and up (never under 36, the text size check), hero numbers 110 to 150 px, hero words at most 96 px, titles and headers like a label (40 to 56 px), bars at least 56 px thick (a scale that carries the values through the stretch about 72 px), tags sized like labels (40 to 48 px text), icons 72 to 112 px. When a beat has a group to show ("5 in 100"), the group is the hero (a grid about 480 to 560 px wide of small items, the lit items lit one by one), and the number before it moves onto its marker. An object beat ("a shop", "a phone", "a form") gets the object at a moderate size (the beat's one hero object at most about 60 % of the stage's width and 50 % of its height, an icon 72 to 112 px) with the idea said beside it ("a lot better" as an arrow and its words), spread across the stage; never one object scaled up until it fills the stage, and never a small icon alone in empty space. One hero idea at a time, centred; as the next arrives, the earlier ones recede (`StepBack`: blurred, smaller, quieter, or moved up into a context line or down onto a marker of the shared scale) instead of piling up into a table of thin rows. Each beat gets its own visual, grown out of the one before: a fraction drawn with icons over people, a number counting up on a scale, a page stack for a count of pages, a dot grid for "5 in 100", an object for the thing named, the real logo of an organisation named. At the reward the takeaway is the hero (in the good colour when it is good news, at most 150 px), with the earlier values small beside it on the same scale for comparison. A morph that scales text down (a hero number shrinking onto its marker) ends at 40 px or more.

In the stack structure (`layouts.md`) the stage is the top of the frame, x 90 to 990, y 260 to 996: the graphic box is the stage less 24 px, 852x688. One stretch runs from the move to the end card, so the whole retain and reward is one piece. When elements carry across moments (a lane that becomes a bar, a label that turns into the next one, a tag that changes its word), draw everything in the `stage` component, each element timed on its spoken word through `at` (the stage knows every moment's builds) or `words`, and give each moment a component that draws nothing (`const none = () => null`), so the placeholder check sees them. Lay the stage out once at the top of the file (rows, lanes, one scale for every number of the same kind), with quiet shapes for what is still to come (a lane without its label; quiet, never invisible: see Timing), so the composition is centred and balanced from the first frame to the last. The stage is uncovered by the move: let its first shapes enter during the move (from about frame 4). In a reward on the stage the takeaway lands on its word, on the same scale as what came before, in the good colour when it is good news; the end card then takes the stage (the runtime fades the graphics).

## Colour means what the style says

- Before drawing, read the colour meanings in the style's `design-system.md` and `STYLE` (for example "amber = time and waiting", "green = the good outcome"). Use each colour only for its meaning: a task, an object or a channel never takes the colour the style keeps for time, and a plain item is ink or the panel's neutral tones, not an accent picked for variety.
- Tones from the plan (`moment.tones`) decide the good and bad colours; the style's meanings decide every other colour. When the style names no meanings, use ink, muted and one accent only.

## Timing

- **What counts as the main element:** a solid shape, filled, at least about 12 px thick at full size (a bar or its filled track, a filled cell or tile, an icon, a key number). Outlines of 3 to 4 px, axes, labels and headings do not count. When the style draws empty tracks as outlines, give the track a faint fill in a colour the style already has (its panel or muted tone), not a new colour.
- **Never an empty panel.** Frame 0 is the first frame the moment shows: the layout change (0.4 s before the first word) for the first moment of a stretch, the start of its crossfade for a later one. The stage or the first element enters at frame 0 with `enter(0)` and its main element is in by about 0.5 s (`enter(0, 0.4)` when the style's entrance is slower). The `panel never empty` check samples the panel from then every second, the gaps between moments included.
- **The reveal comes on the word.** What answers the speaker (a label, a number, which item lights up) appears only on the phrase that says it, never before. Before the word, the stage and the main element's shapes may wait quietly (the empty track, the grid of grey people, the outline of the next box) without their labels or numbers: that keeps the panel from being empty without giving the answer early. A waiting shape is quiet but clearly visible on the stage: the muted colour or the panel tone at an opacity of 0.35 or more, never a near-invisible ghost (the check "waiting shapes visible" warns under it). It never carries its label.
- Enter on the word: build steps are spoken phrases in the plan's `builds`, and the component times them with `at("phrase")` and `enter("phrase")`. Copy phrases from `words.md`: a phrase that is never said gives frame 0 (the step shows from the start), and the check "graphics phrases are said" lists it.

## The slot API

`STUDIO/src/shorts/<id>/graphics.tsx` exports `GRAPHICS`, one component per moment id, and optionally a `stage`:

```tsx
import React from "react";
import type { Graphics } from "../../runtime/slot";
import { morph } from "../../runtime/slot";

// shared positions: both moments use the same bar, so it carries over from g1 into g2
const BAR = { x: 0.15, y: 0.62, w: 0.7, h: 0.14 };

export const GRAPHICS: Graphics = {
  stage: ({ box, enter, look }) => (       // stays for the whole stretch: the bar's faint track
    <div style={{ position: "absolute", left: box.w * BAR.x, top: box.h * BAR.y, width: box.w * BAR.w, height: box.h * BAR.h,
      background: look.muted, opacity: 0.3 * enter(0), borderRadius: look.radius }} />
  ),
  g1: ({ box, enter, look, sizes }) => {
    const p = enter("two percent");          // the said number enters on its word (no count: see Numbers that count)
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <div style={{ position: "absolute", top: box.h * 0.2, width: box.w, textAlign: "center", fontSize: sizes.keyNumber,
          fontFamily: look.fonts.display, color: look.ink, opacity: p }}>2%</div>
        <div style={{ position: "absolute", left: box.w * BAR.x, top: box.h * BAR.y, height: box.h * BAR.h,
          width: box.w * BAR.w * 0.2 * p, background: look.accent, borderRadius: look.radius }} />
      </div>
    );
  },
  g2: ({ box, enter, look }) => {          // the same bar grows on from where g1 left it
    const q = enter("five percent");
    return (
      <div style={{ position: "absolute", left: box.w * BAR.x, top: box.h * BAR.y, height: box.h * BAR.h,
        width: box.w * BAR.w * morph(0.2, 0.5, q), background: look.good, borderRadius: look.radius }} />
    );
  },
};
```

Props: `named` (the real logos this moment may show, `{name, src, source}`, drawn with `<Logo name height />`), `box` (w, h of the box to draw in), `frame` (frame inside the moment, 0 = its first frame), `sizes` (the scale above), `fps`, `moment` (id, idea, builds, text, tones), `look` (the resolved look: `stage`, `panel`, `ink`, `muted`, `accent`, `good`, `bad`, `radius`, `strokeWidth`, `fonts`, `motion`), `at(key)` (local frame of a build key or any spoken phrase), `enter(keyOrFrame, sec?)` (calm 0 to 1 progress), `landOn(keyOrFrame, sec?)` (0 to 1 progress that ends on the word), `countUp(value, keyOrFrame, decimals?)` (a count that reaches the value on the word), `words` (all words with local frames), `wordFrames(phrase)` (the local frame of each word of a spoken phrase, for `<Words>`), and `stretch` (`ids` of the moments in this stretch, this moment's `index`, the `prev` and `next` ids, and `frame` inside the stretch). The `stage` gets the same props with frame 0 at the stretch's first frame and `moment` set to the moment on screen.

Helpers from `../../runtime/slot`: `calm(t)` (ease in and out, no overshoot), `easeOut(t)`, `morph(a, b, p)` (a value carried from a to b), `morphRect(a, b, p)` (a box moving into the next diagram), `countTo(a, b, p, decimals)` (a number counting, as text: see Numbers that count), `Logo` (a named real logo in its own colours: Logos, above), the playful set (Playful motion, above: `Pop`, `Rise`, `Words`, `Cascade`, `Typewriter`, `Sweep`, `Pulse`, `StepBack`, and their numbers `pop`, `rise`, `wordRise`, `typed`, `caret`, `sweep`, `pulse`, `stepBack`), `Icon` (an icon file of the style package, in a look colour) and `styleAsset(path)` (a file of the package's `assets/`).

### Numbers that count

A count shows every number between its ends, and the checks read only the code, so they cannot see those numbers. "Every number on screen is said" still holds for them. Use `countTo` only from 0 up to a said number, quick (about 0.5 s, so no in-between value holds still to be read). Never count between two said numbers (2.3 to 5 shows 3.4, which nobody said), and never count down. When in doubt, show the said number on its word with `enter`.

Extra exports of the style package (a palette, rules) are in `STYLE` from `../../style`: `look` has only the runtime's colours, so a graphic that needs more (a second series, a warning colour) reads them from `STYLE`. `look.bad` is null when the style has no loss colour: use the style's own loss colour from `STYLE` if it has one, else plain ink. Images and files: `styleAsset("...")` (or `staticFile("style/...")`) for the package's assets, `staticFile("lib/<id>/...")` for library files. Icons ship as files in the package's `assets/icons/` (SVG, one colour): draw one with `<Icon name="calendar" size={88} color={look.ink} />`, 72 to 112 px, in a colour by its meaning. Shared components of the package (a card, a bubble) come from `../../style-parts` when the package has a `parts.tsx` (`workspace-settings.md`, The style package): use them instead of drawing the same card again.

## B-roll

Footage can replace the full frame for a moment (`layout: "broll"`), sit in the panel of the split layout (a card moment's `media`), or fill the whole top above the speaker's window in a stack (a stack moment's `media`: x 0 to 1080, y 0 to 1020, edge to edge, crossfading in and out over the stage, which keeps running under it). A moment with footage needs no component.

- **When:** on a phrase that names something concrete you can film (a ringing phone, a waiting room, a cash register), for 2 to 4 s. Never for an abstract idea, never for the payoff, never in the first 1.4 s or at the end. At most about 30 % of the short (`apply` fails past it).
- **The voice continues** under it and the captions stay in their place.
- **Where it comes from:** the workspace libraries (`mk libraries SH` lists every clip with its credit and tags), or a clip generated through the workspace's video service when the workspace names one (`- video service:` under `## Shorts`) and the user approved the cost. Never invent the face of a real person, and never a likeness of one.
- How the main session picks it is in `plan-format.md` (B-roll).

## Never

- Raw colours or font names in a graphic: use `look` or `STYLE`. Sizes from `props.sizes`, layout from `box`.
- Anything outside the box (it is clipped, and the check fails it), anything over the speaker card, anything see-through over the face.
- One object scaled up to fill the stage, hero type over 150 px, a title at hero size.
- A real logo drawn, traced, generated, recoloured or replaced by its name as text when the file exists.
- A graphic that answers before the speaker does: the reveal comes on the word.
- Each moment clearing the panel and building again from nothing when the next continues the same idea.
- The design system's bans, which hold for every graphic. When a brief's idea asks for something the design system bans (formula text, say), draw the same idea another way (objects, a bar, a share of a group) and keep what is said.
