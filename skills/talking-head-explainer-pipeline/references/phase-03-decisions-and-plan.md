# Phase 3. Fact check, decisions and the edit plan → Gate G1

Inputs: script, transcript (the rough cut is enough), sections, analysis, the last video's notes, and the workspace (style file, editing notes, component library, `profile.md`; `references/workspace.md`). The fact check and the decisions run in parallel with the lead's edit plan. **The order inside the phase:**
1. The lead drafts the plan's fixes, devices and beat sheet (3.3) and the decisions and look options (3.2).
2. Chapter planners draft their beat rows from that draft (3.4); nothing is approved yet.
3. The lead merges the rows into `plan/edit-plan.md` and checks every number against the fact check.
4. **G1 approves the whole plan at once** (3.5): devices, beats, look and decisions. Only then is anything built or rendered, and `plan/beats.json` is written (3.6).

## 3.1 Fact check (sub-agent, mandatory, before any graphic)
Open every source in the script's sources table and verify each number, name, place, year and quote against what was **actually said**. Write `plan/fact-check.md`: first a short "needs a decision" list (hero moments, speech-versus-source conflicts), then one row per claim:

| # | Claim (as spoken) | Verdict | Exact supporting quote | URL | On screen | Description note |
|---|---|---|---|---|---|---|
| … | … | verified / verified (derived) / partly contradicted / not found / company claim | … | … | the exact on-screen wording | … |

- **This table is the only place on-screen numbers come from.** Planners and builders copy the "On screen" column; the lead checks every number in the beat tables and code against it before G1 and again before each render.
- **Numbers on screen** exactly as spoken and backed by the source. Never invent figures, even in mock-ups (mock times and illustrative icon counts carry no printed claim). A number the speaker doesn't say in that stretch doesn't go on screen, and none is shown as the speaker's own claim unless they say so (`taste.md`, section 9).
- **Quotes** on screen use the source wording.
- **When the speech and the source disagree:** show the source-safe version on screen and put the correction in the description. Ask only if it changes a hero moment.
- **Company claims without a public source:** on screen only after the speaker confirms them.
- **Profile rules:** check every claim against the profile's **Never claim** and **Compliance rules**. A claim that breaks one is a fact flag: it never goes on screen or in the description, and the user hears about it at G1.

## 3.2 Design decisions (lead, using `references/decisions.md`)
Fill the table in `references/decisions.md` into `plan/decisions.md`, each with a one-line reason and where it came from. Take every answer the workspace style file and editing notes give; decide the rest with the user at G1.
1. **Grade:** none by default. If the footage needs it, show 3 looks on one real frame (part of G1).
2. **Palette:** the style file's colours, or the brand's colours mapped onto the fixed meanings (good, loss, caution, neutral, brand); either way checked against the room colours from `analysis.md`.
3. **Fonts:** headline and body from the style file, or 2 pairings shown at G1.
4. **Icon, illustration, people-figure and clip-edge style:** from the style file, or options shown at G1 on real frames of this video; the clip-edge rules in `taste.md` always apply.
5. **Music moods per section, and the energy curve.**
6. **Look test:** needed when the look is new (no style file, or a changed one). It is a **sheet of stills**, not a render: one 40–60 s section's key beats drawn in the proposed look as 1-frame compositions over real frames of the cut at their moments (three per beat at most), part of the G1 package. Nothing renders before G1; motion of the new look is judged on the storyboard and the first 360p.

## 3.3 The edit plan (lead, first)
Write `plan/edit-plan.md` (phase 0 copied the template there once; never copy it again over a plan in progress) from the word-timed transcript before anything is built:
1. **Fixes from the last video:** every note of the last video (its `feedback.md`, its approvals, the workspace editing notes) turned into a concrete, checkable fix for this one.
2. **Recurring devices (proposed):** invent 6-9 for this story. Each is an object from the speaker's words (not a generic chart or a box), built once with states, and called back when the speaker refers back to it, changed by what was learned. The hook seeds 3-5 of them; the close returns to the opening device. One device per idea: related beats live inside one scene and the camera moves inside it.
3. **Beat sheet:** go through the transcript sentence by sentence; every beat quoted from the speaker's words, with what the viewer sees acting out those words, what changes on which key word, and the mode (below). When the reviewer names earlier videos as the bar, study them first and write the playbook (`references/motion.md`, section 1).
4. **Rough cut vs final cut:** what can be done now and what waits (phase 2, 2.5).
5. **Decisions for the user**, each with a default.

**Components:** a component from the workspace library (`components` key) or an earlier video is used only at a **100 % fit**: the same idea, the same order of beats, every element matching the speaker's words. At 90 % it is a new purpose-built graphic in the video's style (it can be offered back to the library at phase 9). Write the fit in each beat ("100 % <name>" or "new").

## 3.4 Beat tables (parallel planners, one per chapter)
Each planner gets the lead's draft devices and its chapter of the draft beat sheet, the taste, the editing notes and the fact check, and turns them into a table: start words | mode | visual | what changes on which word | sound | fit. Planners **follow the lead's draft; they don't re-invent it.** A beat that can't work (timing, budget, fit) goes back to the lead before G1, so the user approves one consistent plan. Modes:
- **Face:** speaker only.
- **Side:** the speaker pushed in and slid aside, with a panel on the free side.
- **Full:** a full-screen graphic, within the face-time share the decisions set.
- **Emerge:** words or echo words rising from behind the head (needs the cutout).
- **Clip:** a side split, or full screen for beats the viewer must imagine.
- **Card:** a chapter card in a slot.

Rules:
- **Every sentence gets a graphic that acts out exactly what is said at that moment** (`taste.md`, section 5; `references/motion.md`, section 2), mostly beside the speaker so the person stays on screen. Speaker-only moments are planned breaths (the name intro, an honesty line, a question to the viewer, a punch line), marked in the table, never left by omission; no bare face over ~4 s otherwise.
- **The opening:** something on screen by ~0.3 s, a reveal or camera beat every 2-4 s and nothing bare over ~1.5 s until the first chapter card; the opening graphic minimal and exactly what the speaker names; the audience named on screen as the speaker names it.
- **Numbered moments:** "Number 1/2/3" and "step N" become numbered tiles or big dropping numerals; items in a series share one layout.
- **Named things:** named organisations and products get their real logo; earlier videos the speaker mentions get their real thumbnail and title; named places get a pin headline or a map.
- **Repetition:** a content component at most twice per video (planned device callbacks don't count); plain text lines only for true punch lines, a handful per video.
- **Shot edges** sit on a jump cut or in a word gap, never mid-word and never a few frames off a cut.
- **Hero hits:** mark about 8, the moments the video is remembered for.

The lead merges the tables into `plan/edit-plan.md`, together with:
- the structure: cold open plus chapters, one per slot
- the energy curve, energy 1–5 per section, and the face-time share per chapter
- the photoreal clip list (no faces), logos, captures and earlier-video thumbnails
- the music cue list and the SFX palette
- the fact flags
- the asset budget, with the estimated cost of each batch (from each provider's own pricing) and which account pays

## 3.5 Gate G1
Present `plan/edit-plan.md`, the decisions, any look options and the look test sheet (if the look is new) in one message, with a ten-line summary in the message itself (structure, devices, hero hits, clips, music, the decisions with their defaults): a long plan file can't be approved from a question alone. Ask: approve, approve with changes, or rework. Log the answer in `plan/approvals.md`. After approval, nothing in the plan is asked again, and the builders start (phase 5).

## 3.6 After G1: the beats file
Write `plan/beats.json` from the approved plan: `[{"id", "s", "e", "kind"}]`, one entry per beat, `s` and `e` in output seconds (the timeline = the cut 1:1; resolve each beat's quoted start words with `scripts/word_times.py`; a `MISSING` line (exit 1) means the quoted words don't match the transcript: fix the phrase in the plan, never skip the beat), `kind` `"clip"`, `"card"` or `"beat"`. `scripts/edit_sheet.py` reads it for the storyboard and review sheets (phase 5, 5.4). Regenerate it whenever the edit plan changes (a re-anchor on the final cut, a notes round).
