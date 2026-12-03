# Creative decisions to make

Every video makes the decisions below once, in phase 3, and records them in `plan/decisions.md` with a one-line reason and where the answer came from. Take each answer from the workspace first (the style file, then the editing notes; `references/workspace.md`). Decide with the user at G1 only what the workspace leaves open. After G1 nothing here is asked again.

## plan/decisions.md (copy, then fill)

| Decision | Choice | Reason | From (style file / notes / user / rule) |
|---|---|---|---|
| Colour grade | | | |
| Palette: good, loss, caution, neutral, brand, ink | | | |
| Graphics background | | | |
| Fonts: headline, body, weights | | | |
| Icon set and how icons sit | | | |
| Illustration style and people figures | | | |
| Clip edges | | | |
| Layout balance and face-time share | | | |
| Surfaces: one card style (gradient, rim, frosted blur, glow), boxed vs open | | | |
| Reference videos for motion and density (and the measured targets) | | | |
| End screen layout | | | |
| Text density | | | |
| Music moods per section and energy curve | | | |
| Music level under the voice | | | |
| Pacing | | | |
| Paid services, budget and approvals | | | |
| Where to render | | | |

## How each one is made

### Looking like earlier videos
- When the reviewer says "like the previous videos", pull frames from those renders first and show options next to them
  on real frames of this video, before designing anything; the background alone once took four rounds without this.
- The same videos are the motion bar: measure them (`references/motion.md`, section 1) and write the targets here.

### Colour grade
- **Default: none.** An editor's final cut is usually already balanced.
- **Grade only if** the footage is visibly off: a colour cast, flat contrast, or mismatched shots.
  - Show 3 looks on one real frame, as FFmpeg curves, colorbalance and vignette chains, at G1.
  - Skin must stay natural. Grade once into the final master, not per render.

### Palette
- **Meanings are fixed for the whole video:** good outcome ("after" numbers, ticks, fixes, growth), loss, time or caution, neutral emphasis, brand identity, plus a dark ink for text on light tiles.
- **From the style file** when it has colours. Otherwise take the brand's colours from its site (ask the user for the site or the logo) and map them onto the meanings; a meaning the brand has no colour for gets a colour that contrasts with the brand and the room.
- Check contrast against the room colours in `analysis.md` (text over a bright wall needs the dark side fade).
- **Show one sheet with the brand colour beside the options.** Options seen without the brand colour next to them take many more rounds.

### Fonts
- **From the style file**, else ask for the brand's typeface. Use a brand typeface only if it is actually available (Google Fonts through `@remotion/google-fonts`, or a font file the user provides); never invent or substitute a brand font.
- Without a brand typeface, offer two pairings (a headline face with character, a plain readable body face) on one sheet at G1.
- At most 2 weights.

### Icons, illustrations, clip edges
- **Icons:** one set, one way of showing them (from the style file, or picked from 2 options on one sheet at G1). Never emojis.
- **Illustrations:** one style for the whole video, from the style file or picked at G1 from 2-3 test images of the same subject on the video background.
- **People figures:** from the style file, or ask.
- **Clip edges:** a wide feather along a Bézier curve, or a noise-based organic edge, with a dark gutter next to the speaker (`taste.md`, section 6). Hard borders, bands and circular masks look pasted on.
- **Clip motion:** the clip and the speaker move together (~1.2 s) so nothing jumps.

### Layout balance and face-time share
- **Default:** the speaker is always visible in the real room. Side panels carry the explanations. Full-screen clips (5-9 s) go to beats the viewer must imagine. Every sentence gets a graphic except planned breaths (`references/motion.md`, section 2); side layouts keep the speaker on screen. About 55-62 % speaker visible worked well with dense graphics.
- Use full-screen graphics without the speaker only if the user asks, or the editing notes set a face-time target (the share of seconds the speaker is visible, e.g. 50-60 %). Then measure it per chapter from the beat tables and keep each chapter near it.

### Surfaces and end screen
- **Surfaces:** one card style for every surface (`references/motion.md`, section 6): soft gradient, thin light rim, frosted blur, a gentle glow in the same family, no coloured halos; boxes only for real objects (`taste.md`, section 4). The style file may say otherwise.
- **End screen:** the series' existing layout (slot positions and sizes), so the platform's end-screen template fits without changes; a new layout only for the first video of a series. Slot positions are measured once from a screenshot of a live published end screen.

### Text density
- **Default:** one hero per beat, at most ~6 words of body, showing only what the speaker stresses.

### Music and energy
- **Energy curve:** 1-5 per section. The hook is high, human stories are low, proof sections build, and the close is calm.
- **Music:** cues follow the curve, and cards lift slightly.
- **Level:** from the editing notes if they have one, else start 12-15 dB under the voice and ask once at the first 360p (`references/audio.md`).

### Pacing
- **Default:** the final cut is already paced. Cut only true repeated sentences, inside silences. Don't cut for tempo.

### Services and rendering
- **Services, budget, approvals:** from the services file, else asked at intake (`references/questions.md`).
- **Where to render:** local, unless the renderer file names a cloud renderer (`references/render-delivery.md`).
