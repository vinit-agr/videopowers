# Phase 9. Teach → Gate G4

After delivery (G3b, and phase 8 if it ran), turn this video's notes into lasting rules, so the next video starts where this one ended. The lead runs it; nothing is written to the workspace without the user's tick.

## 9.1 The feedback log (kept from the first note on)
Every note the user or a stakeholder gives, from the edit plan to the 4K, is one line in `feedback.md` at the project root, logged the moment it arrives. `## ` headings name the round; time and target are optional; indented lines continue a note.

```
## Round 1 (360p v1, <YYYY-MM-DD>)
- [rule] 1:23 echo words read small at 360p; make them span most of the frame -> taste: text
- [component] 2:40 the card's main button sits behind the head when the speaker leans in -> PriceCard
- [one-off] 5:12 use the clip of the empty desk here
- [rule] 6:10-6:30 too many words while they list the three steps
  (keep one idea per beat)
```

| Type | Means | Can end up in |
|---|---|---|
| `rule` | a taste, layout, text, motion, audio or planning rule that should hold in every video | the workspace editing notes (or the style file, for the look) |
| `component` | a graphic's design or behaviour is wrong, or a new graphic is worth keeping | the component library (`components` key) |
| `one-off` | only this video (wording, a specific clip or beat) | fixed in this video; not taught |

Keep the reviewer's own words in each line; the reason is worth as much as the rule.

## 9.2 Proposals
Write `plan/teach-proposals.md`, one page, one numbered item per proposal:
- **Rules:** each `rule` note (and each pattern that repeats across notes: the same words in several notes are a direction) as one row for the editing notes: the rule, the reason in the reviewer's words, the video, the date. Say if it changes or contradicts an earlier row.
- **Components:** each `component` note as a change to a library component (what changes, which earlier videos use it), and each new purpose-built graphic of this video that came out well as an offer to the library (name, when to use it, its props, a still at the settled frame).
- **Skipped:** the `one-off` notes, listed in one line each so nothing is lost silently.

## 9.3 Gate G4: the user ticks
Show the page and ask the user to tick what to keep. Nothing is applied before the tick.

## 9.4 Apply
- **Rules** go into the workspace editing notes as new rows, appended (`references/workspace.md`, "Writing to the workspace"); look rules into the style file only when the user says so.
- **Component changes** go into the component library. New behaviour comes behind a new option whose default keeps the old behaviour, or as a new component, so videos already delivered don't change.
- **Re-check earlier videos:** render stills of one or two earlier videos that use each changed component, at the same frames as before, and compare. Any difference is a regression: fix it before the change is kept.
- Record what was taught in `plan/versions.md` (date, rows added, components changed).

**Done when:** the user ticked the proposals, the ticked ones are in the workspace, earlier videos still render the same, and the next video's edit plan can read this video's notes as fixes.
