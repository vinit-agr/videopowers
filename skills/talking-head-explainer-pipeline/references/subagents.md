# Sub-agents: who does what, when

The lead reads the workspace (phase 0, 0.0), creates the project folders and keeps the edit plan, the shared kit, the main composition, the gates and every message to the user. Sub-agents do bounded jobs and report back with files, not opinions. Work runs in parallel by chapter: graphics, music and SFX at the same time.

| When | Sub-agent | Job | Output | Runs |
|---|---|---|---|---|
| Phase 0 | **Setup** | Checks the platform, installs tools, downloads the Whisper and matting models into the per-user model cache, scaffolds or copies and installs `motion/` (the lead has read the workspace and passes the paths it needs) | `analysis/env.json`, the model cache (SKILL.md, "Project layout"), `motion/` | background, first |
| Phase 1 | **Footage analyst** | Probe, chapter slots, jump cuts and flashes, H.264 4K master | `probe.json`, `slots.json`, `jumpcuts.json`, notes | parallel |
| Phase 1 | **Audio analyst** | Loudness, voice gain, silences, repeat candidates | `loudness.json`, voice track, notes | parallel |
| Phase 1 | **Visual analyst** | Frames and contact sheet, head and mouth box, room colours, lip sync check, cutouts (preview, later 4K), footage sets | `head-box.json`, `lipsync-check.json`, `cutouts.json`, `public/footage/cutout_<startframe>.webm`, `public/footage/proxy.mp4` (4K: `public-master/footage/cut_<startframe>.webm`) | parallel; the cutout is a background job |
| Phase 2 | **Transcriber** | Word-level transcript, script alignment, sentences, sections, segments, timing API, draft SRT; again on the final cut, with the change list | `transcript/*`, `timing.ts`, `plan/final-cut-changes.md` | after the voice exists |
| Phase 3 | **Fact checker** | Opens every source and verifies claims against the speech | `plan/fact-check.md` | parallel with the edit plan |
| Phase 3 | **Chapter planners** (one per chapter) | Draft beat rows for the chapter, from the lead's draft devices and beat sheet, before G1 | rows the lead merges into `plan/edit-plan.md`, approved as a whole at G1 | parallel |
| Phase 4 | **Asset makers** (logos and captures, clips, music, SFX) | Price each batch, get approval, generate or fetch, critique, regenerate rejects; music auditions under the voice | `assets/*` (the lead copies them into `motion/public/`), `assets/music/auditions/`, `CREDITS.md` rows | parallel with phase 5 |
| Phase 5 | **Chapter builders** | Build their one-off graphics first, then their chapters; still-sheet critique ×2 | `src/segs/*`, `src/one-off/*`, sheets | parallel, right after G1 |
| Phase 5 | **SFX pass** | Logs every sound, merges, makes reveals audible (`references/audio.md`) | `motion/sfx-plan.md`, fixes | before every render |
| Phase 5 | **Transitions check** | Frames at every layout, cover and card edge (`references/phase-05-build.md`, 5.5) | issues list with frames | before every render |
| Phase 5 | **Independent auditors** (two, each half the video) | Read only the review sheets and the rules, list concrete mistakes most-severe first; the lead checks each against approved rules | issues list | before each sheet set is shown |
| Phase 5–7 | **QA** (or the lead) | Gap audit, flash, slot, text-zone, fact and lip sync checks, on the build and on each downloaded render | issues list | after each integration and each render |
| Phase 6 | **Fixers** (the builders, one per chapter) | Fix every note in their chapter, apply the direction, pick up notes added during the round, make the before/after pairs and short clips | fixes, `plan/roundN/` | parallel |
| Phase 8 | **Sources researcher** | Opens every description link | sources list | parallel |
| Phase 8 | **Packager** | Titles, thumbnails, description, SRT, checklist | `youtube/*` | parallel |

## Rules for every sub-agent
- **One shared brief:** the goal, input paths, output paths, the files it owns, the rules to read (the approved edit plan, `taste.md`, `segment-rules.md`, the workspace style file, editing notes and component library, as absolute paths), the user's own words from this video's notes so far, what "done" means, and the shape of its final reply. Keep the brief current as notes arrive. A sub-agent knows only its brief.
- **One owner per file.** Builders never edit the kit, the main composition or the index.
- **Agents never render the full video, show anything to the user, or ask the user.** The lead does.
- **No edits while a render bundles:** the lead says when; agents stop and wait.
- **Light on the machine:** stills at scale 0.25-0.4, at most 18 per sheet, one browser session; delete their bundles when done; each agent renders with its own `TMPDIR` (Remotion's cleanup in one process deleted another's bundle). Never 3–4 heavy renders at once on 24 GB.
- **Check files on disk** when a sub-agent reports done, especially after a restart or usage limit; work was lost once.
- **Paid work** goes only through the asset makers, inside the approved budget, with every batch logged.
- **Paths:** sub-agents don't know where this skill or the workspace lives: write every path in the brief as an absolute path.

## Builder brief template
```
You build chapter <X> ("<title>", <m:ss-m:ss>) of a talking-head explainer in Remotion.
Project: <path>/motion (<W>x<H>, <fps> = the cut's own frame rate from analysis/probe.json, e.g. 30000/1001, never 30
unless the cut is 30; timeline = final cut 1:1).
Read first: <path>/plan/edit-plan.md (APPROVED: follow it; flag a beat that can't work, don't re-invent it),
plan/segment-rules.md, <skill>/references/taste.md, <skill>/references/motion.md, plan/reference-playbook.md (if any),
<workspace style file>, <workspace editing notes>,
src/segs/hook.tsx (the reference), src/lib/*. Placement zones come from analysis/head-box.json (proportions of the frame).
Component library: <path>. Use a library component only at a 100 % fit (same idea, same beats, every element matches
the words); otherwise build a new one in the style. Approved designs in plan/approvals.md are locked.
Your beats: <rows>. Your devices: <list, with their callbacks elsewhere>. Your assets: <list>. Facts: <fact-check rows>.
The user's words so far: <list>.
Own only: src/segs/<x>.tsx, src/one-off/<names>.tsx. Do not edit lib/, the main composition or index; ask in your reply.
First build each one-off graphic with its states and check it as stills on a real frame at its moment.
Cue every element to the word that names it (the motion kit's Cue/Say/Count, phrases copied exactly from the
transcript, never seconds; a CUE MISSING error means the phrase is wrong: fix it, never work around it); groups cascade;
a board's first element lands within ~0.4 s; nothing frozen, no slow scale on whole graphics. Respect slots: end by
slot-0.3 s, start after slot+2.3 s. Phones only where the phone is the point; one surface style for every card.
Shot edges on a jump cut or in a word gap.
Loop: beat table comment → build → review sheet from the real edit (three frames per beat; from <path>:
uv run --no-project --with pillow python <skill>/scripts/edit_sheet.py <x> FROM TO --beats plan/beats.json
--captions transcript/sentences.json --motion motion --comp <Video>-vN-Preview --out <your sheet folder>; your own TMPDIR) → critique as a demanding creative director (sizes in pixels, free area used, every word acted out)
→ fix. At least 2 rounds.
Reply with: beat list (anchor → framing → what is shown → fit), fixes after critique, last sheet path,
new components worth offering to the library, requests for the lead.
```

## Round brief template (phase 6)
```
Round N notes (direction first): <pattern applied to the whole video>.
Framework changes already made by the lead: <list>.
Your notes (final-cut time, the user's numbering): <list>. Apply the direction to your whole chapter, not only these times.
New notes may arrive during the round: check <path>/feedback.md before you report and fix those in your chapter too.
For each note: before = <current render> at that time, after = the fixed still at the same moment
(<path>/plan/roundN/<NN>_before.png, <NN>_after.png); for a motion note a local clip of a few seconds with the voice
(<NN>.mp4, preview size). One line per note in plan/roundN/captions-<x>.txt.
Do not render the full video. Same loop and reply as before.
```
