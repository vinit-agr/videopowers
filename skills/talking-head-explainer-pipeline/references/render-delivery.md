# Rendering: local (default) and an optional cloud renderer

Everything renders locally unless the workspace renderer file (`references/workspace.md`) names a cloud renderer. Both routes follow the same versions, approvals and verification.

## Approvals
| Render | When | Local | Cloud renderer |
|---|---|---|---|
| 360p previews (each review round) | Phase 6 | Only on the user's go (G2); the intake may give the first one; each fix round needs a new go | The same, and inside the cap the user gave: estimate every time, log the quote and the bill; ask if over the cap or if the renderer reports a block |
| Checks and short clips (gap audit pass, before/after clips of a few seconds, a 5 s test range) | Phases 5-6 | Approved at intake as local jobs; never shown as a preview | Local only, unless the renderer file allows them |
| **4K master** | Phase 7 | **Always asks (Gate G3a)** with the estimated time | **Always asks (Gate G3a)** with the estimate, size and frames, even with intake approval |

Log every render's go (the user's words, the cap, the quote) in `plan/approvals.md`. Cloud estimates can run well above the bill (and sometimes below it); still estimate every time.

**A render budget the user sets wins** ("only one more render on the cloud renderer"). From then on every check is a
short local render of the moments in question, and the full render waits for the single go. Uploading a build and
reading its estimate is not a render.

## Background jobs
Renders, cutouts and model downloads run as background commands with a log, never in the foreground:
- In Claude Code, start the command in the background (the Bash tool's background option); Claude Code reports when it exits.
- Or from any shell, in `motion/`: `nohup sh <skill>/scripts/render_4k_chunks.sh ... > ../renders/render-4k.log 2>&1 &`.
- Check on it by reading the log (`tail -n 20 ../renders/render-4k.log`) and the files on disk, never by trusting the exit code alone.
- **Unattended runs:** nothing reports a background exit and a background job dies when the run ends, and a foreground command is cut off after a few minutes (10 in Claude Code). So split the job into resumable steps that each finish well inside that limit, or let the runner track it; list it in `pipeline-progress.md` (`references/questions.md`).
  - **Renders (360p and 4K):** `<skill>/scripts/render_4k_chunks.sh` with `MAX_CHUNKS=1` and a STEP small enough that one chunk takes about 5 minutes (from the estimate's short range). Each step renders one chunk and ends with `MORE` (exit 3); run the same command again until `DONE`. A chunk cut off twice stops with exit 5 instead of looping: run again with a smaller STEP, which keeps the finished chunks. A render left running by a step that was killed is stopped by the next step before it renders.
  - **Cutouts:** one window per step with `matte_onnx.py --start --dur`.

## Remotion version
One version per project: `remotion` and every `@remotion/*` package pinned to exactly the same version in `motion/package.json` (check with `npx remotion versions`). A cloud renderer file that names a version wins. Changing the pin of an existing project needs the user's okay.

## Versions
- **Compositions per version:** `<Video>-vN-Preview` (preview footage set) and `<Video>-vN-Master` (final footage set, 4K cutouts). Both are registered in the index. The master switches its files through a React context (`MasterCtx`), never an input prop or environment variable: a cloud renderer may not pass them.
- On a cloud renderer, one renderer project per version (named as the renderer file says), reused for that version's rounds, so earlier versions stay renderable. Log each project and render id in `plan/versions.md`.
- Every rendered version keeps a source snapshot, and nothing is edited while a render bundles (`references/phase-06-review-and-versions.md`, 6.4). On a cloud renderer, attach the 4K's source snapshot to that render, not the project's newest build.

## Short local checks (any time, never shown as a preview)
A few seconds around one moment, from the full composition, at preview size or at 4K, from `motion/`:
```sh
npx remotion render src/index.ts <Composition> ../renders/<video>_check_<what>.mp4 --frames=<from>-<to> --scale=0.5
```
A check of the master composition bundles with the final set: add `--public-dir public-master`.
Use them for motion notes (a card transition, a board exit, a demo), for before/after clips, and before the 4K for
samples of every risky moment from the 4K composition (`references/phase-07-final-render.md`).

## Each 360p preview
Local, from `motion/`, bundled with the default public dir (the preview footage set in `public/`):
```sh
npx remotion bundle src/index.ts --out-dir build-vN
npx remotion render build-vN <Video>-vN-Preview ../renders/<video>_vN_preview_360p_<change>.mp4 --scale=0.25 --concurrency=8 --gl=<per OS>
```
Unattended, render it in steps instead: `SCALE=0.25 MAX_CHUNKS=1 sh <skill>/scripts/render_4k_chunks.sh build-vN <Video>-vN-Preview <frames> ../renders/<video>_vN_preview_360p_<change>.mp4 <STEP>` (`<frames>` is the composition's length; the script checks it).

`--gl` per OS (`references/platforms.md`): `angle` on Mac, `angle-egl` on Linux with a GPU, `swangle` with no GPU; `render_4k_chunks.sh` picks it the same way, and a `GL` environment variable overrides it. On a cloud renderer: bundle the same way, then the upload, estimate, render and download commands from the renderer file.

## The 4K master (Gate G3a, then render)
1. Bundle with the **final footage set** (`master-4k.mp4` and the per-window `cut_<frame>.webm` cutouts in `public-master/`), with no timecode or review overlays. From `motion/`:
   ```sh
   npx remotion bundle src/index.ts --public-dir public-master --out-dir build-vN-master
   ```
2. **Estimate:** locally, render a short range and scale up (a chunk's time × chunks); on a cloud renderer, its estimate command at the highest quality.
3. **Ask:** "Approve the 4K render of vN at high quality: est. <time, or cost, size and frames>?" Show any renderer block.
4. On a yes, render:
   - **Local: always resumable chunks**, from `motion/`, as a background command:
     ```sh
     CONC=5 MATCH=../renders/<video>_vN_preview_360p_<change>.mp4 sh <skill>/scripts/render_4k_chunks.sh \
       build-vN-master <Video>-vN-Master <frames> ../renders/<video>_vN_master_4k_raw.mp4 [STEP]
     ```
     - The arguments are BUNDLE COMP TOTAL_FRAMES OUT.mp4 [STEP]. The script reads the composition's real length from the bundle and refuses (exit 2) when TOTAL_FRAMES differs; `MATCH=` (the approved 360p) refuses when that file's frame count differs. TOTAL_FRAMES and STEP must be positive whole numbers.
     - It writes the **raw** master (`_master_4k_raw.mp4`); the loudness step below reads it and writes the final `_master_4k.mp4`.
     - Every chunk renders its own sound from this bundle, so a sound or level fix made after the last 360p is in the master. Finished chunks are kept. After the join the script checks the frame count and that sound and picture are the same length. The join doesn't re-encode the picture.
     - BUNDLE is the bundle folder (`build-vN-master`). Finished chunks are reused only for the same inputs: the chunk folder (`chunks-<OUT's name without .mp4>` next to OUT) keeps a fingerprint of the bundle's files (full content, symlinks followed), `remotion.config`, the Remotion and browser versions and the render settings (including CRF), and any change, even a revised cut of the same length, clears it and renders everything again. `FRESH=1` always starts clean.
     - A single multi-hour render can die near the end and save nothing.
     - One run per OUT (a second run into the same chunk folder stops), with 5 browsers (`CONC=5`) on 24 GB. If a run was killed, the next run stops the render it left behind before rendering again.
   - **Cloud:** its render command at the highest quality, then download only the master (parallel downloads on a slow link crawl).
5. **Quality:** locally, the script's high-quality default (`CRF`, set for any render at SCALE 1 or more); never raise CRF for the master. On a cloud renderer, its highest quality. Never use a "standard" or draft quality for the master; around 8.5 Mbps at 4K looked soft, around 20 Mbps looked right.
6. If the render fails: read the log or the renderer's status, explain, try a 5 s range at 360p, and don't loop.
7. **Never overwrite a delivered master.** A re-render gets a new file name (`_master_4k_r2_raw.mp4`, then `_master_4k_r2.mp4`).

## QA on each render (before showing it)
Download the render (one file at a time) and check it yourself; a render that fails is not shown:
- the gap audit (`scripts/gap_audit.py`), and the black, freeze and decode checks below
- flashes and dark dips: frame-to-frame brightness jumps of a frame or two, especially at cover and card edges
- loudness and true peak (below), and the card music lift
- lip sync on stretches where the speaker is full frame: `scripts/lipsync_check.py` on the render with `--from/--to` per stretch, or frame strips at the same moments as the approved fix
- safe zones: nothing over the face, nothing below 0.85 `H`, no text cut off or overflowing
- every on-screen number against `plan/fact-check.md`
Then watch it once as a viewer, and show it with the list of anything you found.

## Verify every master (any route)
Paths from `motion/`: RAW is `../renders/<video>_vN_master_4k_raw.mp4` (the chunk render, kept), OUT is `../renders/<video>_vN_master_4k.mp4` (the final master, written by the limiter step). On a cloud renderer the downloaded file is RAW.
- Frame count equals the composition; 3840×2160 at the composition's frame rate; it decodes end to end (on RAW, and again on OUT):
  ```sh
  ffprobe -v error -select_streams v -count_packets -show_entries stream=width,height,r_frame_rate,nb_read_packets -of json OUT.mp4
  ffprobe -v error -show_entries format=duration -of csv=p=0 OUT.mp4
  ffmpeg -v error -i OUT.mp4 -f null -            # any output is a decode error
  ```
- −14 LUFS ±1 and ≤ −1 dBTP. Remotion's mix often peaks near 0 dBTP: limit the audio only (to about −1.5 dBTP, so the encoded file stays under −1), copy the video stream, keep the raw render, and measure OUT again:
  ```sh
  ffmpeg -i RAW.mp4 -vn -af ebur128=peak=true -f null -                         # summary: I and true peak
  ffmpeg -i RAW.mp4 -map 0:v -map 0:a -c:v copy -af "alimiter=limit=0.84:attack=5:release=50:level=false,aresample=48000" \
    -c:a aac -b:a 320k -movflags +faststart OUT.mp4                              # never over an existing file
  ffmpeg -i OUT.mp4 -vn -af ebur128=peak=true -f null -                         # measure the final file
  ```
  If RAW already meets both, copy it to OUT unchanged.
- No unplanned black or frozen picture (the held ending that fades to black is planned):
  ```sh
  ffmpeg -i OUT.mp4 -vf blackdetect=d=0.1:pix_th=0.10 -an -f null -
  ffmpeg -i OUT.mp4 -vf freezedetect=n=-60dB:d=2 -an -f null -
  ```
- No timecode or review overlays, and no burned subtitles.
- Frames at every chapter slot and chunk join match the approved 360p; lips in sync as in QA above.
- Then give the user the path (Gate G3b).

## Cleanup
Delete builder bundles (`build-*`), still sheets, chunk folders (`chunks-*`), superseded renders and old Remotion temp folders. Keep `source/`, both proxy sets, the cutouts, assets, `versions/` and the deliverables.
