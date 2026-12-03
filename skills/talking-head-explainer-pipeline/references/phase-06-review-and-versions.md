# Phase 6. 360p review, notes rounds and versioning → Gate G2

## 6.1 Render the 360p preview (only on the user's go)
- **When:** after readiness (phase 5), when the user says so. The intake may pre-approve the first one; in a notes round no render starts without a new go.
- **What renders:** the full composition from the **preview footage set**: cards, music, SFX, the held ending, and the voice as one continuous track.
- **Where:** locally by default, at scale 0.25 with the preview footage set, as a background command (`references/render-delivery.md`, "Each 360p preview"; flags per OS in `references/platforms.md`).
- **Cloud, only if the workspace renderer file names one:** follow that file: bundle, upload to the version's project, estimate, render, download, inside the cap the user gave.
- **Name it** `renders/<video>_vN_preview_360p_<what-changed>.mp4`.
- **Check it before showing it:** download it, run QA on the render (`references/render-delivery.md`, "QA on each render", including lip sync) and watch it once as a viewer. A render that fails QA is not shown: fix and re-render. Show it with a short list of anything you found yourself.
- **Ask once,** with the first preview: is the music level right?
- **Timecode:** a timecode badge is allowed on review renders only.
- **A render budget the user sets wins.** When the user limits full renders (for example "no more previews, one final
  4K"), every check after that is a short local render of the moments in question (a few seconds each, preview size or
  4K), shown for approval; the full render waits for the single go.

## 6.2 Log the notes, find the direction
Notes can arrive as long dictated messages with approximate timestamps, screenshots, drawings or comments on the sheets, and sometimes a stakeholder's notes pasted from chat.
- **Log every note** as one typed line in `feedback.md` the moment it arrives (format: `references/phase-09-teach.md`).
- Write `plan/roundN-feedback.md` in three parts:
  1. **Direction:** the pattern behind the notes, applied to the whole video. A note at one timestamp usually describes a direction for every similar moment, not a fix for that second.
  2. **Framework fixes** (lead): kit, cards, audio, transitions.
  3. **Per-timestamp items,** in final-cut time, assigned to the fixer who owns that chapter.
- Check each note against the workspace editing notes: a note that repeats an earlier rule means a builder missed it; say so in the round brief.
- **Timed notes on a render** (a review tool's comments at a time and a point in the frame): look at the frame and the
  seconds around it, name the beat, fix it, and answer each note with the span you changed.
- **"Something shakes" or "glitchy movement":** measure it before guessing (`scripts/text_jitter.py` on settled text;
  frame strips at full frame rate around the moment). A slow scale on whole graphics was the cause once.

## 6.3 The fix round: fix everything, then show one batch
1. **Fixers per chapter** (the builders, re-briefed) fix every note and apply the direction everywhere. Notes that arrive during the round go into `feedback.md` and to the fixer who owns that time; fixers pick them up before they report.
2. **Interactive runs only: keep showing the current preview** (its path, or the sheets) so the user can keep adding notes while the round runs. Unattended, nothing is shown until the batch.
3. **When every note is fixed and checked,** show the whole batch at once:
   - **a before/after still pair per note,** at the same moment: before = the last shown render at that time, after = the fixed still; titled with the user's own numbering
   - **motion notes as short local clips** of a few seconds around the moment, with the voice, rendered locally at preview size
   - one line per note saying what changed
4. **Approval per batch.** Notes the user rejects are reverted or redone and come back in the next batch. Log each batch in `plan/approvals.md`.
5. **Then ask for the next render.** After the last batch is approved, the next render can be the 4K directly (phase 7); an extra 360p only if the user asks.
Expect 2–4 rounds. Keep every new rule or rejection in `feedback.md` for phase 9.

## 6.4 Versioning (keep every rendered state reachable)
- **Snapshot every rendered version's source** (`versions/vN-src`, plus the kit and the asset list it used), so that version can be re-rendered later, also in 4K, whatever changed afterwards.
- **No edits while a render bundles:** builders and fixers pause until the bundle is written or uploaded.
- **Minor round** (fixes inside the same direction): keep the version number and add a round suffix in the render name, e.g. `v2_r2`.
- **Major change after a 360p** (new direction, restructured sections, new look, swapped assets): **start a new version**:
  1. Freeze the current source in `versions/vN-src`, or keep the new work in a parallel folder (`src-v(N+1)`) so the old one still renders.
  2. Register a composition per version (`<Video>-vN-Preview`, `<Video>-vN-Master`) so any version can be rendered at any time.
  3. On a cloud renderer, create a new renderer project per version (as its workspace file says), so earlier versions stay renderable.
  4. Log the date, what changed, why, and the render paths in `plan/versions.md`.
- **Never overwrite an approved or delivered version.** If the user prefers an earlier version, restore it from `versions/` and render that.
- **Approved is locked:** a design the user approved keeps its look; a later, wider revision never touches it unless the user names it.
- **Assets** are shared across versions. A version that changes an asset adds a new file (`ill/x-v3.png`) and never replaces the old one.

## 6.5 Gate G2
"Approve this preview for 4K, or send notes?" On approval, record the approved version in `plan/versions.md` and go to phase 7.
