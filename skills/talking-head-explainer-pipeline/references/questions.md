# What to ask, and when

Read the workspace first (`references/workspace.md`): the `## Editing` files, `profile.md` and the speaker's file. Then put every question the workspace doesn't answer on one card, defaults first and pre-selected. Show what the workspace answered as one line per item ("Look: from editing/style.md") so the user can override it. If the workspace answers everything, skip the card and send those lines as one short message. Never ask what `taste.md`, the workspace or `plan/decisions.md` already decides.

## Intake card (once, before phase 0 finishes)
| # | Question | Where the answer comes from first | Default when nothing says |
|---|---|---|---|
| Q1 | Files: the cut and the script (with its sources). Rough or final cut? Is it already paced? | the request | Start on what is there; the final cut replaces a rough cut when it arrives. Already paced: cut only true repeated sentences. |
| Q2 | Speaker name and title, company and what it does | the speaker file, `profile.md` | Ask. Spell the name exactly. |
| Q3 | Brand colours, logo and brand font, if any | the style file | Ask for the brand's site or logo; the look is then decided at G1. |
| Q4 | Is there an earlier project or a component library to reuse (kit, components, SFX, cards)? And the last video's notes? | the libraries file, the `components` key, the last video's `feedback.md` | Reuse the latest approved one as the method and the quality bar; components only at a 100 % fit; the last video's notes become fixes in the edit plan. |
| Q5 | Paid generation: which services (images, clips, music, SFX), on whose account, the budget cap, and what is pre-approved | the services file | No paid generation without a yes: show each batch with its cost from the provider's pricing and ask. |
| Q6 | Look | the style file | The style file as is. Without one: a look test (a sheet of stills of one section on real frames) at G1. |
| Q7 | Photoreal clips: how many and which model | the services file | Up to ~10, no faces, 6 s each. The user names the model (for example a text-to-video model on their video service). |
| Q8 | Colour grade | the style file | None. Alternative: 3 looks on a real frame at G1. |
| Q9 | Where to render, the cap, and how many full renders the user wants to see | the renderer file | Local: 360p previews at scale 0.25, the 4K master as resumable chunks. Each full render on the user's go (the first 360p may be pre-approved here); with a cloud renderer, inside the cap the user gives. The 4K master is always asked separately at G3a. |
| Q10 | YouTube package after the master? | - | Yes. |
| Q11 | Who reviews? | the editing notes | The user; stakeholder notes may arrive pasted. |

## At the gates
- **G1:** "Approve the edit plan (and look)?" Options: approve; approve with changes (type below); rework.
- **G1b:** "Approve the storyboard sheets, or send notes?" (one sheet per chapter, real final-cut frames, finished graphics)
- **G1c:** "Which take for each cue?" (auditions under the voice; the user listens first)
- **G2, the go:** after readiness, "Ready for the 360p of vN: render it?" (with the cap or the estimated time). Each fix round asks again.
- **G2, each 360p:** "Approve this preview for 4K, or send notes?" The first time, also ask about the music level, unless the editing notes settle it.
- **G2, each notes batch:** "Approve these fixes?" (all before/after pairs and clips of the round at once)
- **G3a, before the 4K render:** "Approve the 4K render of vN at high quality: est. <time locally, or $X, Y GB, Z frames on the cloud renderer>?" Show any renderer block.
- **G3b, after the render:** give the path of the verified master. Ask nothing unless verification failed. Unattended: no stop; log it in `plan/approvals.md` and go on (phase 8 or 9).
- **Readiness (phase 5):** reported, not asked. Unattended: no stop of its own; log it and stop at the G2 go that follows.
- **G4, teach:** "Tick the proposals to keep." (`references/phase-09-teach.md`)
- **Phase 8:** "Which title and which thumbnail?" Log the pick in `plan/approvals.md` (the user's words).

## Only when it comes up
- **A paid batch would pass the cap, or isn't pre-approved:** show the batch, cost and payer, and ask.
- **A fact can't be verified, the speech contradicts the source, or a claim breaks the profile's Never claim or Compliance rules:** show the quote and the suggested wording, then ask: correct it on screen, in the description, or both?
- **The final cut differs from the script or plan:** say what changed (`plan/final-cut-changes.md`). Go with the cut unless it removes a hero moment.
- **Lips and voice are out of sync somewhere:** show the stretches, offsets and a short clip, and ask: a re-synced export from the editor, or fix it here per stretch?
- **A tool or model can't be installed on this platform:** name the fallback and ask only if there is none.
- **Deleting shared files, or publishing anything:** always ask.

## Never ask
These are already decided, by `taste.md` or, once G1 is approved, by `plan/decisions.md`:
- palette meanings, clip edges, text sizes and hold times, chapter-card structure, SFX style
- fonts, colours, icon and illustration style once the style file or G1 has set them
- render quality, naming
- whether to preview at 360p first, and whether to version after a major change
- anything marked approved in `plan/approvals.md`

## Unattended runs
When the request says no one is watching (an automated runner), nothing is asked mid-run:
- **Every question above becomes a stop.** At the intake card, a gate, or an "only when it comes up" case: write `pipeline-progress.md`, add the question to it, and end the run with one line naming the file. Defaults on the intake card apply without asking; paid batches and renders still need an approval written in the workspace files or `plan/approvals.md`.
- **Several workspaces and no path in the request:** stop with the list; the next request names the path. **A sign-in is needed** (cloud renderer, a service): stop with what to sign in to; never wait or sign in.
- **Waiting on the final cut:** when everything the rough cut allows is done (the plan approved or waiting at G1, one-off graphics, logos, captures, music auditions) and the next step needs the final cut (lip sync, cutouts, storyboard, renders), write `pipeline-progress.md` with status `waiting`, gate `final cut`, the question "Put the final cut at `source/final-cut.mp4` (or name its path)" and what was done on the rough cut, then stop. The next run checks `source/` (or the path in the request) first, and goes on with the re-anchor (phase 2, 2.5) when it is there.
- **Long jobs** (downloads, cutouts, proxies, renders) never run as one long foreground command: an agent's shell cuts a foreground command off after a few minutes (10 in Claude Code), and a background job dies when the run ends unless the runner tracks it. Split each into resumable steps that each finish well inside that limit, skipping any step whose output is already on disk: the cutouts one behind-head window per step (`scripts/matte_onnx.py --start --dur --provider auto`, skipping windows whose file is already listed in `analysis/cutouts.json` and on disk); the proxy in stretches of the cut (ffmpeg `-ss -t`, same settings, keyframes at the joins), joined with ffmpeg's concat without re-encoding; the 360p and 4K renders with `sh <skill>/scripts/render_4k_chunks.sh BUNDLE COMP TOTAL_FRAMES ../renders/OUT.mp4 STEP` from `motion/` and `MAX_CHUNKS=1`, one chunk of about 5 minutes per step (`references/render-delivery.md`); downloads one file per step. Or, when the runner tracks background jobs, start them in the background and check their logs. List any job still running, and the steps still to do, in the progress file.
- **No live preview** between gates (phase 6); show results only in the batch at the gate.

`pipeline-progress.md` (rewritten at every stop, also in interactive runs, so any run can resume):
```
# Pipeline progress
- status: waiting | stopped | done
- phase: <N> <name>
- gate: <G1 ... G4, phase 8 pick, final cut, or the stop reason>
- question: <what the user must answer, with the files to look at>
- answer goes in: plan/approvals.md (the user's words), or the file named here
- next step: <what the next run does first>
- inputs: workspace <path>; project <path>; cut <file>; options (unattended, package yes/no)
- jobs: <none, or each running job: command, log, output>
- updated: <YYYY-MM-DD HH:MM>
```
**Resume:** read the progress file first, then `plan/approvals.md`, then the new request.
- **The answer is in the new request** (for example "approved", "go with option B", "approved, but make the title bigger"): first add a row to `plan/approvals.md` with the date and time, the gate, the user's words exactly as written and `from request`, then go on from the next step. This is what keeps a resume from stopping again on a question already answered.
- **The answer is already in `plan/approvals.md`:** it unlocks the next step.
- **No answer in either:** stop again with the same question.
- **Only the user's own words approve.** Never write an approval row that isn't the user's words from a request or a file they wrote: not a default, not a guess from silence, not your own summary. A request that doesn't answer the waiting question (a new note, a question back) is handled as such, and the gate stays closed.
- Check jobs and outputs on disk, never the file's word alone.
