# Phase 1. Ingest and analyze (footage, audio, visuals; lip sync; cutout; proxies)

Run three sub-agents in parallel as soon as a cut is in `source/`: **A. footage**, **B. audio**, **C. visual and speaker**. The lead merges their notes into `analysis/analysis.md`. A rough cut is enough for probing, loudness, frames and the transcript; the lip sync check, the cutout and the final proxies run on the **final cut** the moment it arrives (stop rough-cut jobs then; keep the rough cut in `source/` for reference).

## A. Footage analysis
1. **Probe:** run `ffprobe -show_streams -show_format`, save it to `analysis/probe.json`, and note the duration, fps, resolution, codec, bit depth and colour space.
2. **Chapter slots:** run `ffmpeg -i source/<cut>.mp4 -vf blackdetect=d=1.0:pix_th=0.10 -an -f null -` on whichever cut is present (the rough cut until the final cut arrives, then again on the final cut).
   - Each ~2 s black gap the editor left is a chapter slot. Save them to `analysis/slots.json` with start and end.
   - **The timeline maps 1:1 to the final cut, and every slot gets a card.** A plan that assumes fewer slots than the cut has leaves blank transitions.
3. **Cut hygiene:** read the jump cuts from the editor's XML, EDL or FCPXML when one comes with the cut; otherwise a scene-change scan at a low threshold (0.05-0.08) on a crop around the head (a scan at 0.3 on the whole frame found only the black gaps, not the soft jump cuts). Save them to `analysis/jumpcuts.json` (seconds) and check for one- or two-frame flashes. Cuts can hide hundreds of jump cuts and single-frame flashes: report them, and fix flashes only if the user wants. Shot edges and the lip sync check use the jump-cut list.
4. **Masters:** if the source is 10-bit HEVC or another codec Chrome can't decode, make an H.264 8-bit 4K master with a keyframe every 1 s (`-g` = the frame rate), using the hardware encoder from `references/platforms.md`. The master and the preview proxy go into the two footage sets below (`motion/public-master/footage/master-4k.mp4`, `motion/public/footage/proxy.mp4`), both with the voice at delivery loudness.

## B. Audio analysis
1. **Loudness:** run `ffmpeg -af loudnorm=print_format=json` (or `ebur128`) and save `analysis/loudness.json` (integrated LUFS, true peak, LRA). Raw cuts are often far below the target (around −23 LUFS).
2. **Voice to the delivery loudness:** gain only, to −14 LUFS integrated, with a limiter for rare peaks (`references/audio.md`). Put the result into the masters as one continuous voice track.
3. **Silences:** list the quiet runs below −45 dBFS. They are where cuts and card fades go (`scripts/quiet_points.py`). A point it reports as `NO QUIET` (exit code 1) has no safe cut there: move it, widen `--span`, or listen; never cut at the asked time.
4. **Repeats:** list sentences said twice. Confirm each one by re-transcribing that stretch (phase 2) before suggesting a cut.

## C. Visual and speaker analysis
1. **Frames:** take a still every 10 s plus one at every slot edge into `analysis/frames/`, and make a contact sheet.
2. **Head box and free space:** from the stills, measure where the head and shoulders sit, how far the speaker moves, the free regions left and right, the eyeline height, the **mouth box** and the mic position, as fractions of the frame width and height (so they hold at any render size). Compare with the speaker file's `## On camera` notes if there are any. Save `analysis/head-box.json`; builders take every framing constant and placement zone from it (`references/taste.md`, section 2).
3. **Room and light:** note the dominant colours of the room, the wall brightness left and right of the head, skin tones and the existing grade. When the room measured differs from the speaker file or the style file (a wall described as violet that measures grey-blue), say so at G1 and re-derive the accent contrast rule for this video; never apply a rule measured on another video blindly. These feed the grade and palette decision (`references/decisions.md`) and the contrast check of every accent colour against the wall (`taste.md`, section 4). A take that is visibly brighter or darker than its neighbours is skin-matched for that stretch only; otherwise no grade.
4. **Speaker cutout (alpha):** run `<skill>/scripts/matte_onnx.py` (MODNet ONNX, any OS; `--provider auto` picks CUDA, CoreML or CPU) or RobustVideoMatting on the GPU, as a background job, on the final cut.
   - Cut out **only the moments with words behind the head**: one file per window from the edit plan, padded about 1 s each side (the one padding rule, here and in phase 7). Before the plan exists, wait.
   - **One file per window, named by the source frame the padded window starts on:** preview `cutout_<startframe>.webm`, final `cut_<startframe>.webm` (`<startframe>` = round(padded start in seconds × the cut's frame rate)). Write each window into `analysis/cutouts.json`, `[{"file", "start_frame", "end_frame"}]`, one list for both sets, whenever a window is added or changes.
   - **Lookup:** the footage layer picks the window that contains the beat's source frame (start_frame <= frame <= end_frame) and plays that file offset by (frame - start_frame). Never look a cutout up by the beat's own start frame: a padded window starts earlier, so that name never matches.
   - Make the **preview cutouts** at the preview proxy size (`--w 1280 --h 720` for a 16:9 source) into `motion/public/footage/`, for builders and the 360p (from the project folder, with the packages its usage line names): `matte_onnx.py source/final-cut.mp4 <cache>/modnet.onnx motion/public/footage/cutout_<startframe>.webm --start S --dur D --cuts analysis/jumpcuts.json --provider auto`.
   - Make the **final cutouts** of the same windows at full resolution from the 4K master (`--w 3840 --h 2160`) into `motion/public-master/footage/`, **just before the master render** (phase 7), when the windows no longer move. A 720p cutout in the 4K makes the speaker soft.
   - Reset the matte at every jump cut (`--cuts analysis/jumpcuts.json`), or the old head lingers a frame or two.
   - Check a sheet of cutout frames on a bright colour for halos, hair, hands and props glued to the head (a chair back, a headrest).

## D. Lip sync check (the moment the final cut arrives)
Offsets between lips and voice are common in exported cuts and usually start at one jump cut and hold to a later one. Check the whole cut, not samples:
1. Run `uv run --no-project --with numpy python <skill>/scripts/lipsync_check.py motion/public/footage/proxy.mp4 --mouth X,Y,W,H --cuts analysis/jumpcuts.json --out analysis/lipsync-check.json` from the project folder (the mouth box from the head box). It lists every stretch between jump cuts with its offset in frames (positive = the picture is late).
2. **Calibrate first:** run the check on a known-good stretch (or the approved rough cut) and read every offset relative to that baseline; jaw motion trails the voice onsets, so the method has a steady bias of a few frames of its own. Then confirm every flagged stretch by eye: a strip of 4K frames around a lip-closing consonant (p, b, m), using the word timings. Within about 3 frames of the baseline is fine.
3. **Off anywhere: tell the user before fixing**, with the stretches, the offsets and a short clip. The editor may prefer to send a re-synced export.
4. **Fix per stretch** when the user says so: re-time only that stretch's footage by its offset (picture late by N frames: the stretch shows source frame t + N at timeline time t, so its footage starts N frames further in; picture early: the other way). The voice track is never moved. Write the shifts to `analysis/lipsync-shifts.json` (never the check's own file: a re-run of the check rewrites it) and copy it into `motion/public/` and `motion/public-master/`; the footage layer reads it there (`staticFile`), so every proxy, cutout and master gets the same fix.
5. Show before/after clips of the fixed stretches for the user's OK. Re-check sync on every render before showing it (`references/render-delivery.md`).

## Two footage sets (two public folders in `motion/`)
| Set | Folder | Files | Used for |
|---|---|---|---|
| **Preview set** | `motion/public/footage/` | `proxy.mp4` (720p H.264, a keyframe every 1 s, ~6 Mbps) and `cutout_<startframe>.webm` (720p alpha, one per behind-head window) | builder stills, Studio, review sheets, 360p previews (up to 6× faster than decoding 4K) |
| **Final set** | `motion/public-master/footage/` | `master-4k.mp4` (H.264 4K, voice at delivery loudness) and `cut_<startframe>.webm` (4K alpha, one per window; phase 7) | the 4K master only |

- **Both folders hold copies of `cutouts.json` and `lipsync-shifts.json`** (copied from `analysis/` whenever they change) and the same assets (copied from `assets/`), so the footage layer reads them with `staticFile()` in either bundle.
- Builders, sheets and previews bundle with the default public dir (`public/`); the master bundles with `--public-dir public-master` (phase 7). The master composition also sets a React context (`MasterCtx` in `templates/motion/ctx.ts`) so the footage layer uses the final file names; the preview composition doesn't, and the same graphics render in both. Never an input prop or an environment variable: a cloud renderer may not pass them.

**Done when:** `analysis/analysis.md` lists the slots, jump cuts, loudness before and after, repeats, flashes, the head box and mouth box, room colours, the lip sync result per stretch (and the user's decision if it was off), and the paths of both footage sets.
