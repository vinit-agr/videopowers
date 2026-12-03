# The content workspace (editing)

This skill holds the method. Everything about one company (its look, what its reviewers have rejected, its renderer, its paid services, where its music and logos live) lives in that company's **content workspace**, the folder that holds `videopowers.md`. The format of the workspace and its shared files (`profile.md`, `speakers/<name>.md`) is defined by the content-ideation skill (`../content-ideation/references/workspace.md`). This file adds the editing part.

## Finding the workspace

The same way content-ideation does:
1. Start from the current folder, or from a path the user names (the video folder, the folder the final cut is in).
2. Walk up from there, folder by folder, looking for `videopowers.md`.
3. Nothing found: search down from the start folder, up to 4 levels deep. Skip `node_modules`, `.git` and `templates`.
4. One found: use it. Several: list them and ask which; never pick (unattended: stop with the list and ask for the path in the next request; SKILL.md, "Unattended runs"). None: carry on without one (below).

All paths inside `videopowers.md` are relative to the folder that holds it.

## The `## Editing` section

An optional section of `videopowers.md`. Paste it from `templates/editing-section.md`:

```markdown
## Editing
- style: editing/style.md          # colours with meanings, fonts, icon style, people figures, thumbnail look, logo rules
- editing notes: editing/notes.md  # reviewer rules and rejections learned video by video
- renderer: editing/renderer.md    # optional cloud renderer; without it everything renders locally
- services: editing/services.md    # image, video, music, voice and transcription services; budget; approvals
- libraries: editing/libraries.md  # where music, SFX, b-roll and logos live
- components: <folder>             # optional component library: reusable graphics with when-to-use, props, stills
```

A key with no line falls back to the file of that name at the top of the workspace, the same rule as every other section (`style.md`, `editing-notes.md`, `renderer.md`, `services.md`, `libraries.md`; `components` has no fallback: without the key there is no library). The starter section names `editing/` paths, so a pasted section keeps the editing files together. A file that doesn't exist means that part is not set: ask at intake (`references/questions.md`) or use the neutral default.

| Key | Holds | Read in | Starter file |
|---|---|---|---|
| `style` | each colour with its meaning (good, loss, caution, neutral, brand), the graphics background, fonts and weights, icon set and how icons sit, illustration style and people figures, clip edges, thumbnail look, logo rules | phase 3 (decisions), 4 (prompts), 5 (kit), 8 (thumbnails); every builder | `templates/style.md` |
| `editing notes` | rules and rejections the reviewers gave, video by video, each with its reason | phase 3, every builder, every round brief | `templates/notes.md` |
| `renderer` | an optional cloud renderer: its CLI, how to sign in, bundle and upload, estimate, render and download, the Remotion version it needs, the preview cap and cost rules | phases 0, 6, 7 | `templates/renderer.md` |
| `services` | which image, video, music, voice and transcription services to use (and whose account), the budget per video, which batches are pre-approved | intake, phase 4 | `templates/services.md` |
| `libraries` | where music, SFX, b-roll, logos and earlier projects (kit, cards, SFX set) live, and their licences | phases 0 and 4 | `templates/libraries.md` |
| `components` | a folder of reusable graphics components, one per folder: the code, when to use it (the moment it fits), its props and limits, a still at the settled frame, and which videos use it | phase 3 (fit check), 5 (builders), 9 (changes and new components offered back) | - (it grows from phase 9) |

## Video folder and registry

When `## Paths` has a `videos` key, each video has a folder `videos/<NN>-<slug>/` (content-ideation's format):
- **The project is that folder.** Find it by the registry row's `folder`, or by the title or number the user gives; create the editing folders (SKILL.md, "Project layout") inside it. No such folder: the folder the user names.
- **Read in place:** `script.md` (the script), `said.md` (when present: the words of the final cut when it wasn't read word for word; it wins over `script.md` for what was said, in phase 2's alignment and on-screen wording), `packaging.md` and `thumbnail.html` (phase 8 starts from them), `research.md` (sources for the fact check).
- **Registry: this skill never changes the status.** It doesn't run content-ideation's status sync: by the edit the status is the human's (`recorded`, `published`), and the registry has no status for an edited video. At the end it appends ` · edited <YYYY-MM-DD>: <master file>` to the row's note, and never changes a human's text.

## Shared files this skill reads

- **`profile.md`** (the `profile` key in `## Paths`): the company in one line, approved proof, **Never claim** and **Compliance rules**. The fact check (phase 3) treats a claim that breaks Never claim or Compliance as a fact flag, and no on-screen text or description line may break them. **No profile:** use the script's own sources table for company claims, mark them "company claim, unverified here", and list "no profile: Never claim and Compliance not checked" in the fact check's needs-a-decision list.
- **`speakers/<name>.md`** (the `speakers` key; the default speaker in `## Defaults`, or the one the user names): the exact spelling of the name and title. If the file has an `## On camera` section (`templates/speaker-on-camera.md`), its notes on the room, framing, how far they move, mic position and lip-sync go into phase 1's head box check and the builder rules. Measured stills still win over the notes when they disagree; say so.

## Without a workspace

Everything still works:
- **Look:** decided with the user at G1 (`references/decisions.md`), from the brand's site and the room colours, with a neutral default: a dark graphics background, white text, one accent, and the meaning colours chosen for contrast with the room.
- **Rendering:** local (`references/render-delivery.md`).
- **Services and budget:** asked at intake; no paid generation without a yes.
- **Notes, libraries and components:** none; start from the craft rules only, and build every graphic new.
At the end, offer to create the `## Editing` section and the files from `templates/`, filled with what this video decided. Write them only with the user's yes.

## Writing to the workspace

- **Human edits always win.** Re-read a file from disk right before writing it, change only the lines you mean to change, and never rewrite a human's text.
- **Editing notes grow video by video.** At the teach step (`references/phase-09-teach.md`) the rules the user ticked are **appended** to the notes file, each with its reason, the video and the date. Never edit or delete earlier rows.
- **The component library changes only through the teach step,** with the user's tick, and only so that videos already delivered render the same (new options default to the old behaviour; re-check earlier videos).
- The style, renderer, services and libraries files are written only when the user asks (for example "save this look to the workspace").
- Never write secrets (API keys, tokens, sign-in files) into the workspace or print them; the services and renderer files name where a key lives (an environment variable, a keychain entry), never the key.
- Never move, rename or rewrite the company's own files.
