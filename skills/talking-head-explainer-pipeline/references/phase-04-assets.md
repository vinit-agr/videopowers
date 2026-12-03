# Phase 4. Assets → Gate G1c (music)

After G1, run one sub-agent per asset type in parallel, alongside the chapter builders (phase 5). Logos, captures and music auditions can start on the rough cut. Services, accounts, the budget and what is pre-approved come from the workspace services file, or from the intake card (`references/questions.md`). Model and service names below are examples only.

**Before each paid batch:** work out its cost from the provider's own pricing page or estimate, log the cost and the account that pays in `plan/decisions.md`, and ask the user, unless the services file (or the intake answer) pre-approves batches inside the budget. A batch that would pass the budget is always asked. Read each model's prompting guide before its first batch. Reuse what the libraries file lists before generating anything. Generate only what the approved plan places.

## Illustrations (only where the plan places one, one style)
- **Model:** the image service in the services file (for example an image model on your image-generation account), square, transparent background.
- **Prompt:**
  > "<subject>. <illustration style from the style file>, limited palette of <the style file's colours, as hex>, single centered subject with generous padding, transparent background, no text, no letters, no numbers, no logos."

  Without a style file, use the style and palette decided at G1.
- **People:** as the style file says (people figures); ask if it doesn't. One figure style for every person in the video.
- **Critique** each one composited on the video background, not on black. Check the transparency and halos, and reject cartoonish or off-palette images and anything outside the chosen style. Regenerate rejects once.

## Photoreal clips (only those the plan places)
- **Model:** the video service in the services file, or the one confirmed at intake (for example a text-to-video or image-to-video model), 6 s each.
- **What they show:** only human, emotional or imagined beats, with no faces (from behind, hands, objects, places). Keep them dignified and never show anything sensitive literally.
- **Prompts** describe light and mood that match the room; no signs, logos, writing or clocks in the prompt's picture.
- **Text, dates and numbers** are code-drawn over the clip in Remotion, because AI can't render them reliably.
- **Files:** save a still `.jpg` of each clip next to its `.mp4` for builder stills. Critique each clip composited in the frame, not on black.
- **Reused library clips** get the same no-face check over their whole length (an index that says "no faces" can be wrong); note the usable range or the crop that hides a face.

## Music (auditions, then the user picks: G1c)
1. **Cues:** one per chapter mood, matched to the emotion and energy curve (e.g. hook, human, evidence, fixes, close), from the music service in the services file (for example a music-generation service) or the music library in the libraries file. The editing notes say whether this reviewer wants new cues per video or reuse. Instrumental only; never a track with an unknown licence in a delivered video without the user's OK.
2. **Prep:** cut each cue to its window and normalise it to −18 LUFS. The first cue hits from frame 0, with no slow creep-in.
3. **Auditions under the voice:** for each cue, a ~20 s preview of the take mixed at its planned level under the real voice of that chapter (`assets/music/auditions/`; the mix recipe is in `references/audio.md`). A second take where a cue is in doubt. Put the series' last finished cues next to them, labelled as reference.
4. **The user listens and picks.** Present each cue as a choice (cue, mood, take, the file to play). A cue is locked only after the user has heard it and picked; log it in `plan/approvals.md`. Never lock music from a ranking or a description.
5. **Card lift:** once placed, measure how much the music rises under the chapter cards on an audition or render and set the lift so it lands about 2 dB over the bed. New cues swell differently: never copy another video's value.

## SFX
- **The set:** soft ticks, a landing tone, deny, fix, a chime, a muted phone ring, a pen scribble.
- **Source:** reuse the SFX set the libraries file points to (often the last video's); otherwise generate it with the services file's sound service, or take it from a licensed library.
- Listen to every file once: bright files (energy above ~5 kHz) sound cheap and are left out. Measure every file's peak once: a file below about −40 dB is silent and is dropped or flagged before builders can pick it. How the sounds are placed: `references/audio.md` (the SFX pass).

## A real product demo
When the speaker walks through a product, record the real product (`references/demo-capture.md`): a sharp headless capture, a speed-ramped continuous cut timed to the words, shown on a laptop with focus moves.

## Logos, captures and earlier videos
- **Logos:** the real mark from the organisation's own site or press page, an official badge page, Wikimedia Commons or simple-icons, only for organisations and products the speaker names, following the style file's logo rules. Never a generated or redrawn logo. Save it with its source and licence.
- **Earlier videos the speaker mentions:** their real thumbnails and titles from the channel; ask the user for the channel if you don't know it.
- **Web captures:** one large browser window at a time, never two small ones side by side. Crop to the one key line or block the speaker talks about, with crop edges in margins or between lines, never through words. If the platform can't record the screen, ask the user for their own recording.

## Where assets go
Every asset is saved under `assets/` (`ill/`, `clips/`, `music/`, `sfx/`, `logos/`), never only inside `motion/`. The lead copies them into `motion/public/` for the builders and previews and into `motion/public-master/` for the master bundle; a changed asset is a new file in `assets/` (phase 6, 6.4), then copied again.

## Credits
Add every asset to `CREDITS.md` with its source, model, payer, licence and date.

**Done when:** every asset in the plan exists, has passed critique, and is in `assets/` with a still for each clip (`assets/` is the source of truth; the lead copies what the builders use into `motion/public/`, and into `motion/public-master/` before the master), and the music is picked (G1c).
