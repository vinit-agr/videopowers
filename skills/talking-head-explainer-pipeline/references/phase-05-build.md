# Phase 5. Build by chapter → Gate G1b (storyboard), then readiness

Starts the moment G1 is approved, alongside phase 4. Work that needs exact picture (behind-head words, shot edges on jump cuts, face-time balance, the storyboard) waits for the final cut; everything else starts on the rough cut.

## 5.0 One-off stills on the rough cut (before the final cut)
- One 1-frame composition per beat over an extracted frame of the cut at its moment; captions under each still: time and
  the quoted words; at most 18 per sheet.
- **Behind-head words:** make a cutout of the few rough-cut frames they need from the start (`scripts/matte_onnx.py`
  with `--start/--dur` on the window, `--provider auto`; named and indexed like the final-cut cutouts, phase 1, C.4, and
  remade on the final cut) and show the word's motion as a strip of frames, so the device is judged as it
  will play. A word lifted above the head because no cutout exists looked broken to the reviewer.

## 5.1 The lead builds the framework and the reference
- **Composition:** Remotion at the cut's own frame rate (from `analysis/probe.json`, e.g. 30000/1001; never a hard-coded 30), timeline = final cut 1:1. A 2560×1440 composition works well: scale 1.5 gives 4K and 0.25 gives 360p. Every position and size is a proportion of the frame (`references/taste.md`), so another size only changes the scales.
- **Shared kit (lead-only)** in `motion/src/lib/`:
  - the shot system: full, left/right with the dark side fade, nudge, clip split, broll, full-screen graphics; a two-stage cover (room cover first, content second; content leaves first, room returns last) at every full-screen and card edge
  - Emerge and echo words over the cutout
  - numbered tiles and dropping numerals
  - solid highlight bars
  - the look tokens (colours with their meanings, fonts, weights, the one bevel strength) from the style file or `plan/decisions.md`, in one file that every segment imports
  - icon tiles in the style file's icon style; one people-figure component used for every person
  - feathered clip masks (wide Bézier or noise-based edge)
  - chapter card, entrances and exits at the durations in `taste.md`
  - count-ups with ticks and an SFX helper that logs every sound it plays
  - the timing API and the per-stretch footage shifts from the lip sync check
  - the **motion kit** from `templates/motion/` (word cues, kinetic text, counts, typing, cascade, sweep, small float,
    the beat context and the two-stage fades with carried rooms) and the rules in `references/motion.md`
  - the **camera layer:** live footage per segment with a slow push on face shots and a creep on side shots; the
    cutout layer follows the same transform and picks its file from `cutouts.json` (read with `staticFile()`): the window
    that contains the source frame (start_frame <= frame <= end_frame), played offset by (frame - start_frame); never a
    lookup by the beat's start frame
  - **boards blur the live footage** (same footage, same camera, blur and darkening ramping with the room); the camera
    returns to the full frame under every board
  - the **beat table** in the main composition: start on the cue word, end at the next beat or a hold limit; extend a
    beat over a gap under ~0.6 s; carry the room when two beats in a row share a layout; never cross a slot
  - a **4K master composition** (`<Video>-vN-Master`) that switches to the final file names through a React context
    (`MasterCtx`), not an input prop, so it renders the same on a renderer that can't pass props; it is bundled with
    `--public-dir public-master` (phase 1, "Two footage sets")
- **Layer order:** side/cutaway above the cutout, full-screen above all. That stops a double speaker.
- **The footage switch** between the preview set (`public/`) and the final set (`public-master/`).
- **The hook is the reference.** Build it fully, render its review sheet from the real edit (three frames per beat,
  5.4), and critique it until it meets `taste.md` and `references/motion.md`.
- **Builder rules:** write `plan/segment-rules.md`, the binding rules every builder gets:
  - the approved edit plan, the taste rules, the workspace style file and editing notes, the component library (100 % fit only), and the placement zones taken from `analysis/head-box.json`
  - the timing API, with examples
  - the slot rules: end beats by slot − 0.3 s, start after slot + 2.3 s
  - each builder's assets (no clip used twice)
  - file ownership, and how to render stills
  - the critique checklist (`taste.md` plus the edit plan's fixes)

## 5.2 Chapter builders (one per chapter or group of chapters, in parallel)
Brief each one with the template in `references/subagents.md`. They start while the lead builds the kit.
- **Ownership:** each builder owns its chapter files and its own one-off graphics (`src/segs/<chapter>.tsx`, `src/one-off/<name>.tsx`). No builder edits the kit, the main composition or the index; it asks the lead for framework changes in its final reply. A recurring device has one owner (the builder of its first use); the others call it.
- **First the one-off graphics:** build each device and purpose-built graphic of the chapter as a component with its states, and check it as stills on a real frame of the cut at its moment (rough-cut frames are fine at this stage).
- **Then the chapter**, from the beat table:
  1. Put the beat table as a comment at the top of the file.
  2. Build it.
  3. Bundle to its own folder with the preview footage set.
  4. Render stills at every beat's entry, each build step, its settled frame and its exit (scale 0.4, at most 18 per sheet).
  5. Critique the sheet like a demanding creative director: does each graphic act out exactly the words under it, read instantly, and stay clear of the face and of other graphics? "Would this pass on a top YouTube explainer channel?" Also check, in pixels at the composition size, not by eye at sheet size:
     - the smallest label against `taste.md`'s minimums (labels ≥ 0.024 `H`, body ≥ 0.033 `H`)
     - the graphic uses its free area (no quarter of the frame empty while the text is small), nothing touches an edge
     - every element lands on its word, groups cascade, no board opens empty, nothing sits frozen (`references/motion.md`)
  6. Fix and repeat, **at least 2 rounds**.
- **Final reply:** the beat list (with fit), what was fixed after critique, the path of the last sheet, new components worth offering to the library, and requests for the lead.
- **Keep it light:** builders share the machine, so they delete their bundles when done, and each renders with its
  own `TMPDIR`: Remotion's cleanup in one process deleted another builder's bundle mid-render.
- **Merge point after the first round:** the lead folds repeated local copies (three similar chat windows, two phones)
  and the builders' kit requests into `lib/`, so each device stays one component, before the next round.

## 5.3 Lead integration and gap audit
- Merge the chapters into the main composition, with a card in every slot.
- **Gap audit:** render a quick local preview (for checking, not for showing) and run `scripts/gap_audit.py` (it compares the edit with the bare proxy). Flag:
  - any stretch over 6 s with nothing added on screen, and any graphic held over ~8-10 s without a change
  - any beat straddling a slot
  - any text below 0.85 of the frame height (the caption area)
  - any face overlap, and anything semi-transparent over the face at a cover edge
  - any hard-edged clip
  - any number on screen that isn't in the "On screen" column of `plan/fact-check.md`
- **Density and coverage:** every sentence of `transcript/sentences.json` has a graphic or is a planned breath; no bare
  face over ~4 s; no full-screen run over ~8 s; no still run over ~2-3 s outside cards (`scripts/motion_density.py` on the
  check render). When the reviewer named reference videos, compare with them (`references/motion.md`, section 1).
- **B-roll:** every clip starts on the first word of its sentence and lasts about the sentence, no face anywhere in it,
  no flash of the speaker between two clips.
- Fix everything the audit finds before the storyboard.
- **After a restart or usage limit,** check the files on disk, not what the agents reported.

## 5.4 Storyboard (Gate G1b)
- **Sheets of exact frames from the real edit, per chapter:** three frames per beat (landing, mid-build, settled), one
  per clip, each labelled with its time and the words spoken at that moment (`scripts/edit_sheet.py`, which renders by
  frame number from the full composition with `scripts/edit_frames.mjs`). From the project folder:
  `uv run --no-project --with pillow python <skill>/scripts/edit_sheet.py <chapter> FROM TO --beats plan/beats.json
  --captions transcript/sentences.json --motion motion --comp <Video>-vN-Preview` (FROM and TO in seconds; the frame rate
  comes from the composition; sheets go to `plan/storyboard/`). `plan/beats.json` is written in phase 3 after G1 (3.6)
  and regenerated whenever the plan changes.
- **Finished graphics only.** No "before" frames, no isolated stills on a plain background, no placeholders.
- Look at every sheet yourself first (overlaps, empty frames, text overflow, the wrong graphic for the words, two beats
  saying the same line), fix, re-make. Open sheets under a new file name each time: image viewers can cache an older
  file at the same path.
- **An independent audit before showing:** two fresh reviewers (sub-agents given only the sheets and the rules, not your
  conclusions), each taking half the video, list concrete mistakes most-severe first. Check each finding against the
  approved rules (an approved blur or echo is not a bug) and fix the real ones.
- **Keep one current review board:** numbered sections in video order (stills, demo, clips, music, plan) and a start-here
  note; remove superseded rows each round (their files stay on disk).
- Show the sheets; log the answer in `plan/approvals.md`. Notes on sheets are a notes batch (phase 6, 6.3). Nothing is shown as a 360p before G1b.

## 5.5 SFX pass, transitions check, readiness
Run as two sub-agents, then the lead's checklist:
1. **SFX pass:** `references/audio.md` ("The SFX pass").
2. **Transitions check:** frames at every layout change, cover edge and card edge, at full frame rate: nothing semi-transparent over the face, no one-frame speaker snaps, no fast moves, no empty background between back-to-back full-screen graphics (bare room or empty cover at most ~0.6 s), no flash or dark dip, no board blur clearing in one frame, no blink of the bare shot between two graphics.
3. **Readiness:** final-cut footage with the lip sync shifts, voice at delivery loudness, every graphic, the picked music, the SFX pass, b-roll and logos in place; the gap audit, the fact check and the lip sync check pass.
4. **Snapshot** the source as `versions/v1-src` and log it in `plan/versions.md`.

Then report readiness in one short paragraph and ask for the go for the first 360p (G2).
