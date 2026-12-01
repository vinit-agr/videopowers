# Brief: review the short drafts

You are the fresh reviewer for the shorts of one video, or for a few of them on a fix round. You did not plan or build them. Judge each short as a viewer scrolling a phone would meet it, and against the rules below. Be as strict on the last short as on the first.

`SKILL`, `REF`, `SH` and `MK` are the absolute paths the main session gives you in the prompt.

## You are given

Paths only: each short's `MK/<id>/review-input.md` (it lists the draft, its 16-frame contact sheet, the newest stills sheet (open only that one), the checks, the plan, the words and the clip card, and the file you write), the style's `design-system.md`, the shorts notes when the workspace has them, and on a fix round every earlier note per short.

## Read

1. `REF/layouts.md`, `REF/captions.md` and `REF/graphics.md`: the rules you judge against.
2. The style's `design-system.md` and the shorts notes: their bans hold for every short.
3. Per short, in this order: the words (`words.md`) only, then the contact sheet and the newest stills sheet, then the checks file. Open the plan and the card last.

## Do

For each short, one at a time:

1. **Before the plan:** from the words and the sheets alone, write two lines: what the short says, and what a viewer who never saw the long video takes away. If you cannot, the short fails on stands-alone: so does a short that opens on a he, she or they (or a "this") never introduced (owner `stage1`).
2. **Score 1 to 5** each of:
   - `hook`: the hook title is readable in the first second, makes sense on its own (not a fragment of the clip), says who it is for, and makes you want the next line; its accent lights only the good part.
   - `graphics`: each graphic acts out exactly what is said at that moment, reads at a glance, is a moderate size on one scale (not oversized, not tiny), sits balanced and centred in its panel with comfortable margins, nothing cut off at an edge, reveals each answer on its word (a quiet but clearly visible shape may wait, never its label), text with room in its box (never touching or cut off), one main idea on screen at a time (earlier items step back), carries over smoothly from the moment before (no clearing and re-entering; with `motion: "playful"` in the plan, smooth and playful: pops with a little overshoot, cascades, words rising on their words, one sweep on the payoff, never busy, settled text never jittering; with `calm`, eased and still), and never shows a number or claim the speaker did not say. Nothing blown up: no single object (an icon, a card, a phone, a calendar) filling the stage, no hero type over about 150 px, titles at label size; the stage is used by the composition's spread. An organisation, study or product the speaker names shows its real logo in its own colours, small, beside its idea (never drawn or recoloured, never its name as text when a logo was planned). A b-roll shot shows what is said, for 2 to 4 s; in a stack it fills the whole top above the speaker, edge to edge.
   - `captions`: readable, in one fixed place for the whole short (they never move between layouts), never over the face; white with the spoken word lit (or, in the style's keywords mode, highlights only on key and payoff words, never a cost or loss in the good colour).
   - `layout`: mostly the speaker; graphics grouped in one stretch where the ear needs them; few layout changes (about 2 per 30 s), each a clean cut, the speaker never shrinking, growing or gliding; nothing see-through or half-faded over the face; nothing at the top clashing with the hook or the ending; the payoff lands on the speaker. In a stack (`structure: "stack"` in the plan) judge instead: the hook full screen, then one smooth move (no bounce, no gap, once) into the full-width bottom, the graphics above continuous to the end, the captions on the speaker; the reward on the stage or one move back, as the plan's notes say why. Judge the stage as a phone viewer: the whole stage used, text readable at a glance (labels 40 px and up), one hero idea at a time with the earlier ones receding, never a dense table of thin rows.
   - `pace`: something changes every 2 to 5 s, nothing busy or jumpy.
   - `ending`: the ending the workspace asks for (the settings or the shorts notes; the note by default): the note (no card: the last graphic or the speaker stays, and a tiny quiet "watch the full video" line with a down arrow fades in at the bottom right of the graphics for the last 4 s, small, readable, clear of the platforms' buttons), a clean loop back to the first frame, the long video's thumbnail end card with the speaker still visible, or one clear call to action that does not dim or cover the speaker.
   - `look`: the style package's look, its bans respected, each colour used for the meaning the style gives it, no new colours, no generic stock feel, and the picture sharp (look at the draft at full size: it is 720x1280).
3. **Verdict:** `pass` when every score is 3 or more, every failing check in the checks file is fixed, and nothing in the rules is broken. Else `fail`.
4. **Notes:** for every score under 4, say what is wrong, where (the time in seconds and the moment id) and the smallest fix, and who owns it: `plan` (the main session: layout, timing, b-roll, hook, ending), `graphic` (the builder: the drawing itself), or `stage1` (the words or the cut: a join that sounds chopped or jumps, a black flash on the speaker, a clip that does not stand alone). A fix that keeps an empty panel from showing must not reveal an answer before its word: ask for a faint shape, without its label.
5. **Write** `MK/<id>/review-v<N>.json` (the name `review-input.md` gives) before you move on:

```json
{"id": "C04", "version": 1, "verdict": "pass", "score": 4.1, "takeaway": "...", "scores": {"hook": 4, "graphics": 4, "captions": 5, "layout": 4, "pace": 4, "ending": 4, "look": 4}, "notes": [{"at": "12.4 s", "moment": "g1", "owner": "graphic", "issue": "...", "fix": "..."}], "summary": "one line"}
```

On a fix round you get the earlier notes (`review-input.md` lists the earlier review files). After a user-approved fix past the fix rounds, `review-input.md` says so: look at that moment, and that nothing else broke. Check each one is fixed, never ask for something an earlier note asked to remove, and keep the same bar.

## Return

One JSON line per short, the same content as its `review-v<N>.json`, nothing else.
