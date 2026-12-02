# Phase 7. 4K master and verification → Gate G3

## 7.1 Render
- **The 4K master footage:** if the cut is 10-bit HEVC or another codec the browser can't decode, convert it once to
  H.264 8-bit 4K (hardware encoder, about 45 Mbps, constant frame rate, the cut's) and check it lines up with the preview proxy frame
  for frame (a mean difference of a few frames sampled across the video, near zero).
- **Make the final cutout now:** only the behind-head windows, one file per window (`<frame>` = the source frame the window starts on), cut straight from the 4K master
  (`scripts/matte_onnx.py MASTER model.onnx cut_<frame>.webm --start S --dur D --w 3840 --h 2160 --mw 1024 --mh 576`),
  each padded to the beat's exit. Map them in code by the source frame each beat starts on; the preview keeps the 720p
  cutout. Confirm each file lines up with its beat after the last timing change. Never render 4K from the proxy or the
  720p cutout.
- Switch to the **final footage set** through the 4K master composition (the `MasterCtx` React context; no input props or environment variables).
- Remove the timecode badge and any review-only overlays.
- **Same graphics as approved:** if the kit, a segment or an asset changed after the approved 360p, list what changed and get the user's OK first; otherwise render from that version's snapshot.
- **Local (default):** `scripts/render_4k_chunks.sh`, which renders muted chunks that resume after a crash (reused only while the bundle and settings are unchanged, so a revised cut never keeps the old picture) and joins them with the approved 360p soundtrack without re-encoding. A single multi-hour render can die near the end and save nothing; chunks don't. Run it as a background command with a log (`references/render-delivery.md`). Two lanes × 5 browsers is the limit on a 24 GB machine. Settings per OS are in `references/platforms.md`.
- **Cloud, only if the workspace renderer file names one:** follow "The 4K master" in that file: bundle, upload to this version's project, estimate at the highest quality.
- **Local 4K samples before the go:** render a few seconds of each risky moment from the 4K composition on this machine
  (a behind-head word with its cutout, a board entry and exit, the product demo, a chapter card, an inserted clip),
  check them and show them. Then upload the 4K build without rendering and confirm the renderer lists the 4K
  composition and quotes it. On a cloud renderer with a render budget, the 4K should be the one render left.
- **Gate G3a, approve the 4K render (always asked, even with intake approval).** Ask: "Approve the 4K render of vN at high quality: est. <time locally, or $X, Y GB, Z frames on the cloud renderer>?" Render only after a yes; on a cloud renderer, download only the master.
- **Quality:** always the highest quality setting. For a ~12-minute 4K master, around 20 Mbps looks right; a master around 8.5 Mbps looked soft.
- **Name it** `renders/<video>_vN_master_4k.mp4`. Never overwrite a delivered master: a re-render gets a new name (`_master_4k_r2.mp4`).

## 7.2 Verify (all must pass before handing it over)
- Frame count equals the composition (`ffprobe -count_packets`); 3840×2160; the composition's frame rate; it decodes end to end.
- Integrated −14 LUFS (±1), true peak ≤ −1 dBTP. Remotion's mix often peaks near 0 dBTP, so expect the limiter pass on the audio only, video stream copied (`references/render-delivery.md`); keep the raw render next to it.
- Lips in sync across the whole master (`references/render-delivery.md`, "QA on each render").
- No timecode badge and no burned subtitles.
- Frames on both sides of every chunk join and every chapter slot match the approved 360p (no flash, no blank).
- The ffmpeg media checks in `references/render-delivery.md` ("Verify every master") are clean: duration, loudness and true peak, no unplanned black, no unplanned freezes. Expected still runs: chapter cards, boards holding a result, a demo waiting between answers, the end screen; anything else is looked at on frames.
- A whole-video overview (one frame every 5 s) shows a graphic all the way through.

## 7.3 Hand over (Gate G3b) and clean up
- Give the user the path of the verified master, with its version, size, loudness and the render time or cost.
- Record it in `plan/versions.md`.
- **Clean up:** delete builder bundles, still sheets, chunk files, superseded renders and old Remotion temp folders. Keep `source/`, both proxy sets, the cutouts, assets, `versions/` and the deliverables.
- Shut the computer down only if the user asked, and only after verification.

Then phase 8 (the YouTube package), if the intake asked for it, and then phase 9 (the teach step, `references/phase-09-teach.md`).
