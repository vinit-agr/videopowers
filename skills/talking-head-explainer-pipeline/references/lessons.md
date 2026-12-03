# Lessons that cost hours (and the fix)

Each line: what went wrong, then the rule now. The rule itself lives in the file named; this list is the why.

## Inputs and planning
- **Waited for the final cut before planning:** start the plan, devices, logos and music on the rough cut; re-anchor by quoted words (phase 2, 2.5).
- **Kept working on the rough cut after the final cut arrived:** switch immediately; stop rough-cut jobs.
- **Built before there was a plan; graphics were generic:** the edit plan first, with devices invented from the speaker's words; it was the biggest single improvement (phase 3, 3.3).
- **Reused library graphics read as boring, and near-fits looked forced:** library components only at a 100 % fit.
- **The plan assumed fewer chapter slots than the cut had:** blackdetect first, map 1:1.
- **Speaker off screen in a first version:** look test of one section first if the look is new.
- **Notes treated as a fix list, not direction:** write the pattern and apply it everywhere.
- **A reviewer's rule forgotten on the next video:** log every note typed, teach after every video, and carry the last video's notes into the edit plan as fixes (phase 9).
- **Too much text on a first pass:** start from one hero per beat; a picture and one short label.
- **The palette took several rounds:** use the workspace style file; if exploring, show options next to the brand colour.
- **Options shown as isolated stills were rejected again and again:** show options in context, on real frames of the video.
- **An approved design was changed by a wider revision:** approved is locked (`plan/approvals.md`).
- **Decisions came late and one at a time:** collect them in the edit plan's decisions section with defaults.

## Motion and density
- **A first full version looked static next to the reviewer's earlier videos** (34 frozen holds over 3 s, 40 % of sentences bare, graphics appearing whole): measure the references and the version, plan every sentence, cue every element to its word (`references/motion.md`).
- **Too many phone screens:** a phone only where the phone is the point; invent the object the words describe.
- **Checklists and labels carried too much text, with tinted highlight boxes:** short labels, one big animated visual for the active item, an outline instead of a fill.
- **Mixed surfaces (flat dark boxes next to translucent ones, coloured glows) looked unfinished:** one surface style for every card, map and grid.
- **Text looked "glitchy" in a preview:** a slow scale on whole graphics made letters step by a pixel; no scale drift, measure with `scripts/text_jitter.py`.
- **A dark flash every time a board ended:** the board's backdrop was a still frame crossfading with the live picture; blur the live footage itself and clear it over ~12 frames.
- **A product demo looked amateur, restarting at every point:** one continuous laptop scene with a speed-ramped recording timed to the words (`references/demo-capture.md`).
- **Chapter cards read as stills:** animate the journey (dot travels, step pops, words rise).
- **A behind-head word showed words the speaker never said:** exact words, timed to the word.
- **Settled still sheets hid the builds:** review sheets of three exact frames per beat from the real edit.

## Picture and sync
- **Lip sync drift found by the reviewer, late:** check the whole cut on arrival, per stretch between jump cuts; tell the user before fixing; re-check every render (phase 1, D).
- **Ghosting over the face at full-screen and card fades:** two-stage covers, checked on frames (`taste.md`, section 7).
- **The speaker looked frozen around chapter cards:** the card fades over live footage and holds the picture only inside the gap.
- **Double head at a dissolve over a jump cut, and an old head carried across a cut by the matte:** punch-in instead of a dissolve; reset the matte at every cut.
- **One-frame speaker snaps and empty backgrounds between graphics:** the transitions check before every render (phase 5, 5.5).
- **Items jumped when a line was added:** reserve the final space; containers open at their final size.
- **Text shimmered at preview size:** no scale drift on whole graphics; at most a few pixels of GPU-composited bob on objects.

## Audio
- **Levelled voice sounded processed:** gain only, a limiter for rare peaks (`references/audio.md`).
- **Music locked before the user heard it:** auditions under the voice, then the user picks.
- **Card music lift too loud with new cues:** measure the lift per video, never copy it.
- **Stacked sounds and silent reveals:** the SFX pass before every render.
- **Every Remotion mix peaked near 0 dBTP:** a limiter pass after the render, video stream copied.

## Review and rendering
- **A render was shown before the agent had watched it, and one had failed checks:** download, QA and watch every render first (`references/render-delivery.md`).
- **A render was started before the changes were seen:** fixes come back as one batch of before/after pairs and short clips; the next render only on the user's go (phase 6, 6.3).
- **Notes were hard to check one by one:** a before/after pair per note at the same moment, in the user's numbering.
- **A version couldn't be re-rendered after later edits; QA tested a source that changed during a bundle:** snapshot every rendered version; no edits while a render bundles.
- **4K at standard quality from the proxy:** always high quality, real 4K master, 4K cutout.
- **Timecode badge baked into a final:** toggle it off; check in verification.
- **Ghost second speaker:** frames restart at 0 inside a Remotion Sequence; offset the cutout; check layer order.
- **A React hook after an early return crashed a 4K render:** call all hooks first.
- **Per-chunk compressed audio left gaps at the joins:** chunks carry uncompressed sound and the join encodes it once. A soundtrack taken from an earlier render missed the fixes made after it.
- **Exit codes reported failure after success:** verify the output file.
- **Cloud estimates ran two to three times the bill:** still estimate every time; log quote and bill.

- **Freezing frames inside a short "sheet" composition dropped every beat past its length:** render review frames by frame number from the full composition.
- **Parallel builders broke each other's renders:** Remotion's temp cleanup in one process deleted another's bundle; one `TMPDIR` per agent.
- **An image viewer showed an old sheet after a re-render:** open each new sheet under a new file name.
- **Only one of six 4K cutouts was made:** ffmpeg inside a `while read` loop swallowed the list on stdin; `-nostdin` and `< /dev/null`.
- **The cloud renderer had no way to pass input props to the 4K composition:** switch footage through a React context in a separate master composition.

## Setup and models
- **CPU-only torch for matting, CRLF range files:** force CUDA torch, LF line endings, or the Hugging Face model.
- **Slow model downloads (40–70 min):** download Whisper and matting models before the session.
- **Whisper crashed reading the video file:** decode to 16 kHz mono with ffmpeg first.
- **The matte glued a chair back to the head (ghost shapes behind words):** check the cutout sheet; remove islands and props touching the head.

## Files and safety
- **An approved version's source was overwritten, and builder work was lost after a restart:** snapshot every version; check files on disk.
- **A delivered file was nearly overwritten by a re-render:** a re-render always gets a new name.
- **The disk filled to 2 GB:** clean bundles and temp folders after each round.
- **Shared drive files were trashed:** never replace shared files.
- **An API secret was printed in the chat:** never print keys; rotate if it happens.

## Communication
- **Long admin messages cost the reviewer's attention:** one short paragraph.
