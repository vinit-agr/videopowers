---
name: atomize-extract-short-video
description: Use when a finished long talking-head video should become short vertical videos (Shorts, Reels, TikTok, LinkedIn video) cut from the speaker's own footage - stage 1 of short-video atomization. Not for text or image posts (that is atomize-extract). Maps every sentence, finds 20 to 30 candidate clips that each stand alone with a hook, a reason to keep watching and a payoff, checks them (stands alone, true to what was said, scores, a fresh-viewer test by a separate agent, repeats of earlier clips), picks 8 to 10 plus backups, makes rough 480p previews and one phone-width review page, then stops for approval. The approved clips are made by atomize-create-short-video. Also for auto-approval, re-running into another folder, changing a clip after review, or a test run.
---

# atomize-extract-short-video (stage 1)

Find the clips in one long video that work on their own: a viewer who never saw the long video watches 30 to 90 seconds, understands it, and takes something away. Each clip is one content unit: a **hook** that works in the first 3 seconds, a **reason to keep watching** (a list, steps, a story, an open question), and a **payoff** that keeps the hook's promise. Judgment comes first; the kit checks what judgment shouldn't have to. The user reviews rough previews on one page, and only approved clips go on to `atomize-create-short-video`.

This stage decides what each clip says, never how it looks. The look comes later, from the style package.

`KIT` = the `kit` folder in this skill's folder and `REF` = this skill's `references` folder: write them as absolute paths in every command and in every agent prompt, since agents don't know where the skill lives. `SH` = the shorts folder (see Call), also as an absolute path.

Needs Python 3.10+ and ffmpeg and ffprobe on PATH. Nothing else. Commands say `python3`; where only `python` is on PATH (often on Windows), use that. The face position comes from movement in the picture (ffmpeg only); when OpenCV is installed it uses a face detector instead (`uv run --with "opencv-python-headless<5" python3 KIT/finder.py prepare ...`).

## Call

- `atomize-extract-short-video <video>`: the full run, then a stop for review. Output in `<video folder>/shorts/`.
- `atomize-extract-short-video <video> auto`: the same run without the stop. Every pick that passes is approved and recorded as approved automatically. The workspace setting `finder.auto_approve` does the same.
- `atomize-extract-short-video <video> into <folder>`: output in `<video folder>/<folder>/` instead (for example `shorts-v2`). `<folder>` is a folder name inside the video folder: an absolute path or a `..` that leaves it is refused. The kit never writes into a folder it did not make (an empty one inside the video folder is fine).
- `atomize-extract-short-video <video> test run`: a test, always with `into` (default `shorts-test`). Pass `--test` to `prepare`; the used-clips list then gets only `test` rows, which never overwrite real rows. The kit refuses a test run in a folder named `shorts`.

`<video>` is the long video's folder. A re-run updates every file in place; ids stay, and a dropped id is never reused.

## Inputs

Needed: the words with timings, and a video of the approved long edit. Better: the clean speaker footage with no graphics on it, on the same timeline, plus the lip-sync fixes, so shorts get a clean picture with lips in sync. Optional: the script and research, for spelling and facts.

`prepare` finds them on its own in two layouts:

| Layout | Words | Clean footage | Long edit | Lip sync | Script |
|---|---|---|---|---|---|
| talking-head-explainer-pipeline | `transcript/words.json` | `motion/public/footage/proxy.mp4`, else `source/final-cut.mp4` | newest `renders/*master*.mp4` or `renders/**/final/*.mp4`, else the final cut | `analysis/lipsync.json` | `source/script.md` |
| mg-setup | `remotion/src/data/words.json` | `remotion/public/footage.mp4` | the same file | none | `script.md` |

Anything else is passed by path: `--words`, `--video`, `--footage`, `--sync`, `--script`, `--research` (paths relative to the video folder work). A flag always wins over the layout.

- **Words:** a JSON list of `{w|word|text, s|start, e|end}` in seconds, `{"words": [...]}` (with spacing items, which are skipped), Whisper-style `segments[].words`, or Deepgram-style results. Never guess timings: with no words file, transcribe first with any word-level tool.
- **Lip sync:** a list of stretches, or `{"shifts": [...]}`, each `{from, to, shift_s}` or `shift_frames` (also `shift` in seconds or `frames`; frames count at the footage's own frame rate; `to` defaults to the next stretch's `from`). It means: at timeline time t, show footage time t + shift. A file holding only measurements is not a fix and is skipped. The shifts apply to the clean footage only; they go into each `clip.json` so the maker applies them too.

## Workspace

Everything specific to a company lives in the content workspace (the folder holding `videopowers.md`; its format: `references/workspace.md` in the `content-ideation` skill, the folder next to this skill's folder, so `<this skill's folder>/../content-ideation/references/workspace.md`). `prepare` walks up from the video folder to find it, then looks in the folders beside the video folder and beside its parent and uses the one that holds `videopowers.md`, or takes `--workspace <dir>`. With none found (or several beside it) it prints a WARNING: ask the user for the workspace and run `prepare` again with `--workspace` rather than carry on without notes and the used-clips list. Every key is optional; with no workspace the neutral defaults hold and there is no used-clips list. The keys go in a `## Shorts` section, as `- name: path` lines:

```markdown
## Shorts
- style package: brand/
- shorts settings: shorts-settings.json
- shorts notes: shorts-notes.md
- shorts ledger: shorts-ledger.csv
- libraries: editing/libraries.md
```

What each holds, and the templates for the settings and the notes: `REF/workspace-settings.md`. Read the shorts notes on every run, before finding and scoring.

## How the work is split

- **You (the main session):** read, map, find, judge the gates, score, pick, run every command, start the agent, handle every change.
- **Fresh viewer:** 1 agent, started by you with the Agent tool, with `REF/fresh-viewer-brief.md`. It reads only the clips' own words and never your scores or reasons. You picked and scored the clips, so you are the wrong judge of whether they land. Subagents cannot start subagents, so every re-test is started from the main session.
- **When you cannot start agents** (no Agent tool in this session): stop after `finder.py fresh`. Tell the user plainly that the fresh-viewer test needs a separate session, and ask them to run it in a new session with the brief, `SH/fresh-viewer/clips.md`, `SH/fresh-viewer/payoffs.md` and the path to write, `SH/fresh-viewer.json` (all as absolute paths). Continue from step 6 once the file is there. Never judge the clips yourself and never write that file yourself.

## Steps

A person is waited for at the stop for review (step 10) and, with no Agent tool, at the fresh-viewer test (step 6). `auto` covers the clip approval; the fresh viewer still needs an agent.

1. **Prepare.** `python3 KIT/finder.py prepare <video folder> [--into <folder>] [--test] [--auto] [paths]`. It finds the workspace and the inputs, reads the settings, writes `SH/inputs.json`, `words.json`, `sync.json`, a 480p working copy in `SH/work/` and `SH/face.json`. Read every `note:` and WARNING it prints; when the layout holds the transcript's own check (`transcript/alignment.md`), a note points at it and counts its lines marked DIFFERS: read those before mapping. A missing input stops it with the flag to pass.
2. **Map.** `python3 KIT/finder.py sentences SH`, then read all of `SH/sentences.md`. Read the script and research if given. Fix a misheard name, number or word with `python3 KIT/finder.py fix SH "<as transcribed>" "<as said>" [--at S065] [--note "<evidence>"]`: it changes `SH/words.json` (the kit's copy; the original stays untouched), keeps one token per timed word (several words in one token are fine; a token that goes is merged into the one before), records the fix in `SH/fixes.json`, rewrites the sentences, and says when sentence ids moved. A new `prepare` applies the recorded fixes again. Fix only what the script or the clip itself confirms (for example a later line that only makes sense with the fixed number), and note each fix and its evidence in the content map. A fix not checked by ear (`--heard` once someone has listened) puts a "check it by ear" caveat on the card and the review page of every clip that holds it. `python3 KIT/finder.py words SH S065 [S070]` prints each word with its start time, for trims by time. A sentence flagged FRAG is a sliver of a word left at a cut of the long video, not a sentence: never start or end on it; a piece that crosses it skips it on its own (a join the kit lists). Read the shorts notes, `REF/finding.md`, `REF/stand-alone.md` and `REF/scoring.md`. Write `SH/content-map.md` by `REF/finding.md`: every idea, where it starts and ends, and what it promises and pays.
3. **Repeat check.** `python3 KIT/ledger.py recent SH` lists the clips already used from other videos. Keep them beside you while you find.
4. **Find 20 to 30 candidates** in one pass with the map, by `REF/finding.md`, and write `SH/candidates.json`. Each is one complete idea, from 1 to 5 pieces of the same argument, in the speaker's order. Write each hook title last, after reading the clip's whole words, as the short's own headline (`REF/finding.md`, Hook titles). Judge both gates and score each one honestly by `REF/stand-alone.md` and `REF/scoring.md`.
5. **Check.** `python3 KIT/finder.py check SH`. It snaps every piece to word edges, merges pieces with no word between them, and fails what breaks a rule: length, more than 5 pieces, an opening joining word, a line that needs the long video, a he or she in the opening before the clip introduces the person (or they at the very start), a join with no reason, a number in the hook title or the brief the clip never says, a payoff not found word for word, a gate not passed, a score under the bar, a missing or stale fresh-viewer verdict. It warns about a black picture inside a piece (from the working copy), an edit fragment it cut out, a pointing first word, a phrase that may point outside the clip ("from above", "the same study", "the second reason" with no first, "step 3" with no step 2), an ending without a full stop, a qualifier ("not", "only", "unless") just outside a cut, near copies, a clip close to a used one, and a clip holding a word fix nobody has heard. Fix every mechanical fail (length, pieces, opener, pointer, unnamed person, hook title, payoff, numbers, joins) by changing the candidate. A judgment fail (a gate you failed, a score under the bar) stays in the file as a record, with `why_not`; never delete a candidate. Read every warning, and run it again. The last line says how many distinct clips pass once near copies are set aside, and whether that is under the minimum.
6. **Fresh viewer.** `python3 KIT/finder.py fresh SH` writes `SH/fresh-viewer/clips.md` (each clip's on-screen line and words, with a hash) and `payoffs.md`. Start the fresh-viewer agent with `REF/fresh-viewer-brief.md`, those two files and the shorts notes path; with no workspace or no notes, tell it so, and that the viewer is the long video's own audience. It writes `SH/fresh-viewer.json`. Run `python3 KIT/finder.py check SH` again: a fail, a payoff that did not come through, or a reward under 3 fails the clip. A pass whose `concerns` name a gate problem (a word pointing to something unseen, a topic change, a join that jumps) also fails until you act: fix the clip and re-test it, or, when the gate still holds, write why in the candidate's `fresh_answer` (it then shows as a warning). A he, she or they in the opening before the person is introduced fails in `check` whatever `fresh_answer` says: start on the line that introduces them, or drop the clip. Later in the clip, a concern about a person the viewer could not place fails until fixed, or until `fresh_answer` names who it is and where the clip introduces them. Concerns that name no gate problem (style, wording, jargon) show as warnings. Read every `why` too, also on a pass: a reservation there is handled like a warning (the kit flags the ones that read like one). A clip you change after the test gets a stale verdict and goes back to the agent (`python3 KIT/finder.py fresh SH --ids C05`; `clips.md` then holds only those clips and the agent keeps the other entries), at most twice: the kit counts re-tests in `SH/fresh-viewer/retests.json` and refuses a third (drop the clip, or ask the user). `fresh SH` without `--ids` after a first test sends only new or changed clips (an unchanged clip keeps its verdict), and each changed one counts as a re-test. A new candidate written to fill a gap gets its first test the same way. With no Agent tool, see How the work is split.
7. **Pick.** By `REF/picking.md`: first `python3 KIT/finder.py pick SH --dry-run` shows the picks and backups it would propose (backups are the distinct passing clips left after the picks, up to `clips.backups`) and any shortfall, writing nothing; fill a shortfall now (gap candidates, checked and tested) rather than after picking. Then `python3 KIT/finder.py pick SH` proposes picks and backups by the rules there; pass `--ids` and `--backups` when your judgment of variety differs. It writes `SH/picks.json`, one folder per pick and backup with `clip.json` and `card.md` (`REF/clip-output.md`), `SH/candidates.md` with every candidate's result and reason, and `SH/index.md`. Then `python3 KIT/ledger.py add SH` records them (`--test` in a test run). With no workspace there is no used-clips list: skip it (if run, it only says so and changes nothing).
8. **Previews.** `python3 KIT/finder.py previews SH`: a rough 480x854 preview per pick and backup in `SH/previews/`, cut from the working copy with the lip-sync shifts applied, cropped around the face, with plain burned captions and the hook line, marked DRAFT. A plain look is right here: the previews show the cut and the words, not the finished short.
9. **Review page.** `python3 KIT/finder.py review SH`, then open `SH/review/index.html` in a browser (macOS `open`, Linux `xdg-open`, Windows `start`). With `auto`, open nothing: print the path. By `REF/review-page.md`.
10. **Stop.** Tell the user how many candidates passed and were picked, the top three in one line each, every pick's hook title for their OK (a title they change is a clip change), and how to answer (`approve`, `drop C03, use B2`, or a change to one clip). With `auto`: run `python3 KIT/finder.py approve SH --auto` and `python3 KIT/ledger.py add SH` (skipped with no workspace), and do not stop.

## Review and approval

The user answers in chat, by id. After every change the kit rewrites `index.md` and the review page.

- **Approve:** `python3 KIT/finder.py approve SH`. It refuses while any pick fails a check, has an out-of-date `clip.json` or has no preview. It writes `approved: user <date>` in `index.md`.
- **Drop and swap** ("drop C03, use B2"): `python3 KIT/finder.py drop SH C03 --reason "<why>"`, then `python3 KIT/finder.py use SH B2`. A backup becomes a pick and keeps its B id. A passing candidate that was not picked can be used too (`use SH C14`, then `previews SH --ids C14`). A drop or a swap clears an earlier approval: when the user's message also approves, run `approve` after it.
- **Change a clip** ("C05: start one sentence later"): edit its candidate in `candidates.json`, run `check`, the fresh viewer for that id, `check` again, `pick SH` (it keeps the picks and updates their files, never touching other keys in `clip.json`), `previews SH --ids C05` and `review SH`.
- After any change, run `python3 KIT/ledger.py add SH` again (`--test` in a test run; skipped with no workspace).
- A note that is a rule for future videos (not just this clip) is offered to the user as a line for the shorts notes. A note about the look is passed on to the maker.

## Hard rules

- **The speaker's own words only.** Never reword, never reorder. Pieces play in the order they were said, come from one argument, and every join is listed with its reason. A join never drops a "not", "sometimes" or "in our case", and never changes what the speaker meant.
- **Stands alone.** No opening "so" or "and", no "as I said" or "in this video", no unnamed "he", "she", "they", "this" or "that", no ending mid-thought, no topic change. A person is introduced before any pronoun points to them; when that cannot be done, drop the clip.
- **Numbers.** Every number in the hook title or the brief is said inside the clip. In the brief's descriptions (`about`, a moment's `idea`) only digits count as claims: write every count the speaker gives as a digit there.
- **The hook title** is the short's own headline, at most about 40 characters: it names the subject, makes sense with no long video, and is true to what the clip says (every number and claim in it is said in the clip). It may use the workspace's audience words (`hook.audience_words`) the speaker never says, on some titles, not all.
- **Never lower the bar** to reach a count. Hand over fewer clips and say why.
- **No look here.** The brief describes moments in words; it never copies or names the long video's graphics, nor the script's directions for what to show on screen.
- The workspace's notes, and the profile's never-claim and compliance rules when the workspace has a profile, hold for every clip.

## Finish

Tell the user in three or four lines: the video, how many candidates passed, the picks and backups, any shortfall with its reason, where the review page is, and that once approved the next step is `atomize-create-short-video <video folder>`. With `auto`, say that every passing pick was approved automatically and the page says so.
