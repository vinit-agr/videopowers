# Brief: build one short's graphics

You build the graphics of one short: one React component per moment in its plan (and an optional `stage` under a graphics stretch), drawn new for portrait in the style package's look, at a moderate size, moving as one continuous piece. You edit one file only.

`SKILL`, `REF`, `SH`, `MK` and `STUDIO` are the absolute paths the main session gives you in the prompt, with the short's id.

## You are given

Paths only: the short's plan `MK/<id>/plan.json`, its words `MK/<id>/words.md`, the clip card, the style's `design-system.md` and the shorts notes when the workspace has them, and on a fix round every earlier note for this short.

## Read

1. `REF/graphics.md`: what to show, size and balance, the motion language (carry-over), the slot API, the bans.
2. `REF/layouts.md`: the box each layout gives you.
3. The style's `design-system.md`: its rules and bans are law, and so are its colour meanings (which colour means time, a good outcome, a loss): use each colour only for what it means (`REF/graphics.md`, Colour means what the style says). `STUDIO/src/style.ts` shows what `LOOK` and `STYLE` hold; `STUDIO/src/style-parts.ts` the package's shared components (use them), and `STUDIO/public/style/icons/` its icon files (draw them with `<Icon>`).
4. The plan: each moment's `idea`, `builds`, `text` and `named`, and the words around it in `words.md`.
5. `STUDIO/src/runtime/slot.ts` for the props.

## Do

1. Edit only `STUDIO/src/shorts/<id>/graphics.tsx`. Export `GRAPHICS` with one component per moment id (moments with `media` and b-roll moments need none), and a `stage` when the moments of a stretch share one. Never touch another file: the plan, the data, the runtime and the registry belong to the main session.
2. Draw each moment as its `idea` says, showing exactly the texts in its `text` and nothing else with a number. Colour a label only as its `tones` says (`moment.tones[text]`): `look.good` for good, `look.bad` (or the style's loss colour) for bad, else ink. Real logos or screenshots only from its `named` files, each drawn with `<Logo name="..." height={88} />` (from `../../runtime/slot`; `props.named` lists them with a ready `src`): the real file in its own colours and aspect ratio, never recoloured, traced or redrawn, at label scale (about 64 to 110 px tall) beside the idea it belongs to, never the hero; a wordmark alone on a small light card with a short label of what it is (`REF/graphics.md`, Logos). Draw every `named` entry: the "named logos drawn" check warns about one you leave out. When a moment names an organisation or product with no `named` file, show its name as a label and say so in `notes`; never draw a stand-in.
3. Size and balance: sizes from `props.sizes` only (key numbers 120 px, labels 40 px, icons 112 px, gaps 32 px, one 8 px baseline). The caps: icons 72 to 112 px; one hero object (a card, a phone, a calendar, a form) at most about 60 % of the box's width and 50 % of its height (in a stack, of the whole stage), the others smaller; real padding around every text in a card, chip, button or bubble (at least 16 px, about half the font size across; nothing touching or running past its box); hero numbers 110 to 150 px, hero words at most 96 px; titles and headers like a label (40 to 56 px), never hero size. Stage usage comes from the composition's spread (a hero, its label, a bar or a row across), never from scaling one thing up. One calm composition centred in the box, using about 35 to 65 % of the panel; nothing against the box's edge. Colours and fonts from `look` (or `STYLE`), each by the style's meaning; layout from `box`.
4. Carry over: when moments follow each other in one stretch (`props.stretch`), let the next grow out of the last (shared positions as constants at the top of the file, `morph`, a `stage` that stays; `countTo` only under Numbers that count in `REF/graphics.md`) instead of clearing and building again.
5. Never an empty panel: the stage or the first element enters at frame 0 with `enter(0)` (frame 0 is the layout change, or the start of the crossfade for a later moment). Time every later step on its spoken phrase with `enter("phrase")` or `at("phrase")`, using the plan's `builds`. Before its word a shape may wait quietly, never its label or number. This holds for the `stage` too: a label drawn by the stage (an axis name, a column title, a row name) waits for its word like any other, even though the stage's shapes are in at frame 0, so the panel is never empty without giving a word away early. Waiting shapes stay clearly visible (opacity 0.35 or more), never ghosts. Motion by the plan's `motion`: with `playful` (the default) use the runtime's helpers (`REF/graphics.md`, Playful motion): `Pop` for objects, `Rise` for cards, `Words` (with `wordFrames`) for every spoken line of two words or more, `Cascade` for groups, `Typewriter` for bubbles, one `Sweep` on the payoff, `Pulse` on the one active item, `StepBack` for what the next idea replaces; with `calm`, eased entrances. Either way: each step lands on its word, at most two things start at once, settled text never keeps scaling, one main idea on screen at a time, items carry over between moments rather than rebuild.
6. Check, at most 3 rounds: `pnpm --dir STUDIO exec tsc --noEmit`, then `pnpm --dir SKILL mk stills SH --ids <id> --tag <id>-build`, then look at `MK/<id>/stills/sheet-<id>-build.jpg` and read the `graphics balanced`, `panel never empty`, `stage usage`, `graphic sizes`, `object size`, `text padding`, `waiting shapes visible` and `named logos drawn` lines it prints. Fix what fails (too empty, crowded, off centre, cut off at an edge, text tight in its box, a shape too faint to see), and what does not read at a glance, enter on its word or follow the style.
7. If a moment cannot be drawn honestly (its idea needs a number the speaker did not say, or it fights its layout), stop on it and say so; do not invent around it.

On a fix round, fix every earlier note for your graphics, and do not undo what an earlier note asked for.

## Return

One JSON line: `{"id": "C04", "built": ["g1", "g2"], "skipped": [{"moment": "g3", "why": "..."}], "sheet": "<path of the last stills sheet>", "notes": "anything the main session must decide"}`. Nothing else.
