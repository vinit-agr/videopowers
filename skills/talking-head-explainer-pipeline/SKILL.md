---
name: talking-head-explainer-pipeline
description: End-to-end editing of a talking-head explainer (a founder or expert speaking to camera) in one run. Use for "here is the final cut and the script, take it all the way to the master", "here is the rough cut, start the plan", "edit my talking-head video end to end", "make the next explainer", "add b-roll and motion graphics to this founder video". Turns the cut and its script into a finished b-roll and motion-graphics video in Remotion on Mac, Linux or Windows - footage and audio analysis, a lip sync check, speaker cutout, word-level transcript, fact check, an approved edit plan with recurring story devices, assets and music auditions, parallel chapter builders, storyboard sheets, 360p review rounds with versions, and a verified high-quality 4K master, then an optional YouTube package and a teach step that turns review notes into rules for the next video. Starts on the rough cut and re-anchors on the final cut. For one motion-graphics stage at a time use the mg-* skills instead.
---

# Talking-head explainer pipeline

**Input:** the editor's cut (talking head, already paced, with ~2 s black gaps between chapters) and the script (with its sources). A rough cut is enough to start; the final cut replaces it when it arrives. **Output:** a verified 4K master with motion graphics, b-roll, photoreal clips, chapter cards, music and SFX; optionally the YouTube package; and the lessons of this video taught to the workspace.

What the pipeline adds to the talking head, layer by layer:
1. **Motion graphics** on the spoken word: side panels, boards and data scenes invented for this story, a graphic for every sentence, every element landing on the word that names it, nothing frozen (`references/motion.md`).
2. **Audio and SFX:** voice at the delivery loudness, emotion-matched music picked from auditions, subtle ticks and chimes.
3. **Photoreal clips** for human and imagined moments.
4. **Feathered, organic clip presentation:** clips fade into the real room with soft, irregular edges, never hard frames or cards.
5. **Chapter-style presentation:** a 2 s card in every chapter gap, soft dissolves.
6. **Text behind the head:** words rise from behind the speaker using a speaker cutout.

The craft rules in `references/taste.md` are binding: apply them without asking again. The look (colours, fonts, icons, people figures, thumbnails) comes from the content workspace, or is decided with the user at G1.

## This skill and the mg-* skills
- **This skill** is the whole job in one run: from the cut and the script to a verified 4K master (then the package and the teach step), with its own plan, look file (the workspace `style` key), Remotion kit, transcript and render steps. Use it when the user wants the finished video.
- **mg-setup, mg-layout, mg-design** (and the later mg-* stages) are stage-by-stage skills for a chapter-gap final cut: each makes one output (the project and beat sheet, the layout timeline, the style package) and stops. Use them when the user asks for one stage, or drives the stages one by one.
- **One path per project.** Don't mix them in one project: this skill doesn't read mg-setup's project or mg-layout's layout file, and the mg-* skills don't read this skill's plan.
- **An mg-design style package** (`design-system.md` + `tokens.ts`) made for this video, when the user wants it, is the look proposed at G1: map its colours and fonts onto the look tokens (phase 5), and take what it doesn't cover (colour meanings, icons, people figures, clip edges) from the style file or G1. Without the user asking for it, the workspace style file is the look. This skill never writes a style package; its look is saved through the style file.

## Workspace

Everything specific to one company (its look, its reviewer's rules, its renderer, its paid services, its libraries, its component library) lives in the content workspace, the folder that holds `videopowers.md`, under an optional `## Editing` section. How to find it, the keys, the fallbacks and the starter files: `references/workspace.md` (starter files in `templates/`). Read it at intake, before phase 0 finishes. With no workspace, the skill uses neutral defaults and the intake questions. Never hard-code a workspace path. When the workspace keeps one folder per video (`videos/<NN>-<slug>/`), that folder is the project, and its `script.md`, `said.md` and `packaging.md` are read in place.

## Paths in this skill
`scripts/...`, `references/...` and `templates/...` mean this skill's own folders. Call the scripts by absolute path (`<skill>/scripts/...`, where `<skill>` is the folder holding this file), from the project folder or `motion/` as each step says; sub-agents get the absolute paths in their brief.

## Unattended runs
When the request says the run is unattended (an automated runner, no one watching), never ask mid-run: where this skill would ask or reach a gate, write `pipeline-progress.md` at the project root and stop with a one-line message; the next run reads it first and resumes. Several workspaces and no path given, a sign-in needed, or the next step waiting on the final cut (everything the rough cut allows is done): stop the same way. An answer to the waiting question that arrives in the new request is written word for word into `plan/approvals.md` before going on; only the user's own words ever approve. Long jobs run as resumable steps that each finish well inside the shell's foreground limit (10 minutes in Claude Code), or in the background when the runner tracks them: a background job dies when the run ends. Details: `references/questions.md`, "Unattended runs".

## How the work runs
1. **Plan first.** Nothing is built before the edit plan (`plan/edit-plan.md`, template `templates/edit-plan.md`) is approved at G1: the last video's notes as checkable fixes, 6-9 recurring devices invented for this story, a beat sheet quoted from the speaker's words, what changes between rough and final cut, and the decisions for the user (`references/phase-03-decisions-and-plan.md`). The lead proposes the devices and the look, chapter planners draft their beat rows from that draft, the lead merges them, and G1 approves the whole plan. Look options and a new look's test are sheets of stills on real frames, part of the G1 package; nothing renders before G1.
2. **Start on the rough cut.** The plan, the one-off graphics (stills on rough-cut frames), logos, captures and music auditions all run on the rough cut. When the final cut lands, re-anchor everything on it by quoted words and list what changed (`references/phase-02-transcript-and-timeline.md`, 2.5). The lip sync check, cutout, face-time balance, shot edges on jump cuts and the storyboard wait for the final cut.
3. **Parallel by chapter.** Chapter builders start their one-off graphics as soon as the plan is approved; graphics, music and SFX run at the same time. One shared brief, one owner per file; the lead integrates and checks the files on disk (`references/subagents.md`).
4. **Show real frames, render on the user's go.** Review sheets are exact frames of the real edit, three per beat (landing, mid-build, settled), with the spoken words under each. A full render (360p or 4K) starts only when the user says so, inside any render budget the user sets; motion questions are answered with short local renders of the moment. The agent downloads and checks every render before showing it.

## Phases (run in order; each file is a full procedure)
| # | Phase | File | Runs as | Gate |
|---|---|---|---|---|
| 0 | Setup: workspace, project folders, platform, tools, models, Remotion project | `references/phase-00-setup.md` | lead (workspace, folders), then a background sub-agent | - |
| 1 | Ingest and analyze footage, audio and visuals; lip sync check; cutout; two footage sets | `references/phase-01-ingest-and-analyze.md` | 3 parallel sub-agents | lip sync: tell the user before fixing |
| 2 | Transcript and timeline; re-anchor on the final cut | `references/phase-02-transcript-and-timeline.md` | sub-agent | - |
| 3 | Fact check, decisions and the edit plan | `references/phase-03-decisions-and-plan.md` | lead + parallel planners + fact checker | **G1 edit plan (and look)** |
| 4 | Assets (logos, captures, clips, music auditions, SFX) | `references/phase-04-assets.md` | parallel sub-agents, alongside phase 5 | **G1c music picked after listening** |
| 5 | Build by chapter; storyboard; SFX pass, transitions and readiness | `references/phase-05-build.md` | lead + chapter builders | **G1b storyboard**, then readiness |
| 6 | 360p review, notes rounds and versioning | `references/phase-06-review-and-versions.md` | lead + fixers | **G2 each 360p go; each notes batch** |
| 7 | 4K master (local, or the workspace's cloud renderer), verification | `references/phase-07-final-render.md` | lead | **G3a approve the 4K render → G3b verified master** |
| 8 | YouTube package (optional) | `references/phase-08-youtube-package.md` | 2 sub-agents | pick title + thumbnail |
| 9 | Teach: typed notes → proposals → the workspace | `references/phase-09-teach.md` | lead | **G4 the user ticks proposals** |

Phases 0-2 overlap: setup downloads models in the background while the analysis runs. Phases 4 and 5 overlap. Long jobs (model downloads, cutouts, renders) run as background commands that write a log: Claude Code reports when they exit, and you check on them by reading the log (`tail -n 20 <log>`), never by waiting in the foreground. Unattended, they run as short resumable steps instead (above).

## References (read when the phase says so)
- `references/workspace.md`: the `## Editing` keys in `videopowers.md`, the workspace files this skill reads, fallbacks.
- `references/taste.md`: the craft rules: speaker, layout, graphics, text, colour use, icons, clips, cards, motion. **Every builder reads it**, together with the workspace style file.
- `references/motion.md`: dense, word-timed, smooth motion: studying reference videos, covering every sentence, cues on words, cascades, idle life without shimmer, board backdrops, one surface style, data scenes, moving chapter cards, review sheets. **Every builder reads it.**
- `references/demo-capture.md`: recording a real product demo sharply, cutting it to the words with speed ramps, and showing it on a laptop as one scene.
- `references/decisions.md`: the creative decisions to make for each video (grade, palette, fonts, icon and clip style, music, energy) and how each one is made.
- `references/subagents.md`: which sub-agent does what, when, and the brief each one gets.
- `references/questions.md`: the one intake card, the gate questions, and what never to ask.
- `references/audio.md`: voice, music, SFX, the SFX pass, loudness.
- `references/render-delivery.md`: local rendering (the default), an optional cloud renderer, versions, approvals, QA on each render, verification.
- `references/platforms.md`: Mac, Linux and Windows commands (GPU, encoders, paths, shell).
- `references/lessons.md`: failures that cost hours, and the fix.
- `templates/`: starter files:
  - `templates/edit-plan.md`: the edit plan, copied once to `plan/edit-plan.md` for every video (phase 0)
  - `templates/editing-section.md`: the `## Editing` snippet to paste into `videopowers.md`
  - `templates/style.md`, `templates/notes.md`, `templates/renderer.md`, `templates/services.md`, `templates/libraries.md`
  - `templates/speaker-on-camera.md`: an optional section for a speaker file
  - `templates/motion`: the motion kit for Remotion (`templates/motion/cue.tsx`: word cues, kinetic text, counts, typing, cascade, sweep, float; `templates/motion/ctx.ts`: the beat, camera and master contexts; `templates/motion/anim.ts`: two-stage fades with carried rooms and a soft board exit; `templates/motion/laptop.tsx`: a demo on a laptop with focus moves)
- `scripts/`:
  - `env_check.py`: platform, GPU and encoder check
  - `matte_onnx.py`: speaker cutout
  - `lipsync_check.py`: lips against voice, per stretch between jump cuts
  - `gap_audit.py`: finds stretches with nothing on screen
  - `quiet_points.py`: silent points for cuts and cards
  - `render_4k_chunks.sh`: resumable chunked local render (the 4K master; previews too when a run is unattended)
  - `word_times.py`: when a phrase is spoken (placing beats and cue words), by the same exact-match rule as the motion kit; it prints `MISSING <phrase> (<reason>; nearest: ...)` and exits 1 when a phrase isn't found: fix the phrase in the plan, never ignore it
  - `edit_frames.mjs` and `edit_sheet.py`: review sheets of exact frames from the real edit, three per beat
  - `motion_density.py`: how much of a video moves and where it sits still (versions against reference videos)
  - `text_jitter.py`: whether settled text holds still
  - `demo_record.py` and `demo_ramp.py`: a sharp headless recording of a product demo, and its speed-ramped cut
  - `tests/test_skill_text.py` and `tests/test_scripts.py`: checks on this skill's text, and smoke and unit checks on its scripts and motion kit (`python3 -m unittest discover -s scripts/tests`; set `SKILL_PRIVATE_WORDS` to a word-list file kept outside the repo to also check for private words, and `SKILL_NODE_MODULES` to a node_modules folder with typescript to parse the motion kit)

Helpers along the way, if the user has them: a Remotion best-practices skill (code), any image, video and music generation tools or skills the workspace services file names (generation and prompting guides), and ffmpeg for all media work.

## Interruptions: one card and the gates
1. **Intake card once, at the start** (`references/questions.md`), after reading the workspace, with defaults pre-selected. Ask only what the workspace doesn't answer. Its answers approve local analysis jobs and stills for this video; paid generation and renders follow the approvals in the workspace services and renderer files, or are asked.
2. **Gates, in this order** (one row each in `plan/approvals.md`; G1c runs alongside the build and can come before G1b):
   - **G1:** the edit plan (and look). Nothing is built before it.
   - **G1b:** the storyboard: contact sheets of real final-cut frames per chapter, finished graphics only.
   - **G1c:** the music, picked by the user after listening to auditions under the voice.
   - **Readiness** (reported, not asked): SFX pass, transitions check, everything in place, checks pass. Unattended, it is logged in `plan/approvals.md` and the run goes straight on to the G2 question.
   - **G2:** the go for each 360p, then each notes batch. No render starts in a fix round without a new go.
   - **G3a:** approval of the 4K render: its estimated time locally, or its estimated cost on a cloud renderer. Always asked.
   - **G3b:** the verified master (reported, not asked unless verification failed; unattended, logged and the run goes on).
   - **G4:** the teach proposals the user ticks.
   - Phase 8 adds one pick (title and thumbnail), logged in `plan/approvals.md`.
3. **Stop between gates only when:**
   - a paid batch or render would pass the budget or needs approval
   - a fact can't be verified
   - the footage contradicts the script or plan, or the lip sync is off
   - something would be deleted or published
   - a needed tool can't be installed
   - the next step needs the final cut and it hasn't arrived (`references/questions.md`)
4. **Never re-ask** what `taste.md`, the workspace files, `plan/decisions.md` or `plan/approvals.md` already decide. An approved design is locked: a later, wider revision never changes it unless the user names it.
5. **Status:** one short paragraph when asked. Notes typed while you work arrive queued: they are binding; log each one, apply it and confirm it.
6. **Feedback is direction:** write the pattern behind the notes and apply it to the whole video, not only the quoted timestamps.

## Project layout (create at the start of phase 0)
The project is the video's folder in the workspace (`videos/<NN>-<slug>/`) when it has one, else the folder the user names.
```
<project>/
  pipeline-progress.md  phase, gate, next step and inputs (written at every gate; read first on a resume)
  source/        rough-cut.mp4, final-cut.mp4, script.md (originals, never modified; in a video folder the script stays at its root)
  analysis/      env.json, probe.json, slots.json, jumpcuts.json, loudness.json, lipsync-check.json, lipsync-shifts.json,
                 cutouts.json (the behind-head windows, both sets), frames/, head-box.json, analysis.md
  transcript/    words.json, sentences.json, sections.json
  plan/          edit-plan.md, approvals.md, fact-check.md, decisions.md, segments.json, beats.json, segment-rules.md,
                 reference-playbook.md (if any), final-cut-changes.md, storyboard/, roundN-feedback.md,
                 roundN/ (before/after pairs), versions.md, teach-proposals.md
  feedback.md    every note, one typed line each (phase 9 reads it)
  assets/        ill/, clips/, music/ (+ auditions/), sfx/, logos/ (the source of truth; copied into motion/public/)
  CREDITS.md     every generated or third-party asset with its source and licence
  motion/        Remotion project (package.json with the pinned version, src/, remotion.config.ts, sfx-plan.md)
    public/          preview set: footage/proxy.mp4, footage/cutout_<startframe>.webm, copies of cutouts.json and
                     lipsync-shifts.json; the assets builders use
    public-master/   final set: footage/master-4k.mp4, footage/cut_<startframe>.webm, the same JSON copies and assets
  versions/      vN-src snapshots
  renders/       <video>_vN_preview_360p_<change>.mp4, <video>_vN_master_4k_raw.mp4, <video>_vN_master_4k.mp4
  youtube/       subtitles.srt (draft in phase 2), titles, thumbnails, description, upload-notes.md (phase 8)
```
Models are not kept in the project: they live in one per-user cache, `~/.cache/talking-head-explainer-pipeline/models/` (on Windows `%LOCALAPPDATA%/talking-head-explainer-pipeline/models/`), so every video reuses them (phase 0, 0.3).

## Definition of done
- **The 4K master is verified and handed over** (its path given to the user): frame count, 3840×2160, −14 LUFS, ≤ −1 dBTP, lips in sync across the whole video, no timecode, no burned subtitles, no flashes.
- **Dense and smooth:** every sentence has a graphic or is a planned breath, no unplanned still run over ~2-3 s, settled text steady, board exits soft (`references/motion.md`).
- **Versions are kept:** every rendered version's source is in `versions/`, `plan/versions.md` says what changed in each, and no delivered file was overwritten.
- **`CREDITS.md`** lists every generated or third-party asset with its source and licence.
- **Taught:** the typed notes became proposals, and the ones the user ticked are in the workspace (phase 9).
- **Registry:** when the workspace registry has a row for this video, its note has the delivered master appended (`references/workspace.md`, "Video folder and registry"); `pipeline-progress.md` says done.
- **Cleanup:** stale bundles, stills and chunks are removed. The source, cutouts, proxies, assets and deliverables are kept.
