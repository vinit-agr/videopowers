# Workspace settings

The maker reads the same `## Shorts` section of `videopowers.md` as the finder (`atomize-extract-short-video/references/workspace-settings.md`), and only that section. Every key is optional; with no workspace the neutral defaults hold.

| Key | The maker uses it for |
|---|---|
| `style package` | the look: copied into the studio at `design/active/<name>/` |
| `shorts settings` | the settings below (default file: `shorts-settings.json` at the top of the workspace) |
| `shorts notes` | read before planning: who the shorts are for, what never to show, lessons from review; the ending they ask for counts when the settings have no `end.mode` |
| `shorts feedback log` | where to write the user's notes on drafts (date, video, id, time, note); `draft --user-fix` writes its note there too |
| `shorts ledger` | the used-clips list: `handover` sets the made clips to `made` |
| `libraries` | b-roll, music, sound-effect and logo folders the plans may use (rows labelled `music` and `sfx` are the music library and the sound-effect set: Libraries, below); none when absent |
| `video service` | a name, not a path: the service that may generate b-roll clips, only with the user's OK on the cost for each short; none when absent |
| `music service` | a name, not a path: the service that may generate one music track for a short when neither the long video's music nor the library fits (for example a music model on the user's own account), only after quoting the price and the user's OK; none when absent (`sound.md`) |

## The style package

The repo's mg-design format, in a folder:

- `tokens.ts` exports `TOKENS` (the `BaseTokens` contract: stage, panel, panelBorder, ink, muted, accent, highlight, radius, strokeWidth, shadow, fonts, motion). Required. It may import the type from `../../../src/design/tokens-base` as the design skills do; the studio has that file.
- `tokens.ts` may export `SHORTS`, how the shorts runtime draws its own parts. Every key is optional:

```ts
export const SHORTS = {
  captions: { font: "display", size: 58, weight: 800, edge: "shadow", maxWordsPerLine: 4, color: "#ffffff", active: "#7be08a", mode: "karaoke" },
  hook: { plate: false, size: 62, settleAfterSec: 3, settleScale: 0.85, holdSec: 3 },
  highlight: { good: "#7be08a", bad: "#ff8a8a", policy: "key-payoff" },
  endCard: { mode: "card" },
  backdrop: "grid",
  gridCell: 72,
  layoutChange: "cut",
};
```

  `captions.font` is `display` or `body` (from `TOKENS.fonts`); `edge` is `shadow`, `plate` or `none`. `captions.mode` is `karaoke` (the default: text in `color`, white when unset, and the word being spoken in `active`, else `highlight.good`, else `TOKENS.highlight`) or `keywords` (no karaoke; only the plan's highlights coloured). `layoutChange` is `cut` (the default) or `crossfade` (0.2 s, whole frames); the speaker never moves between layouts either way. `highlight.good` defaults to `TOKENS.highlight`; with no `bad`, a cost or loss is plain. `policy: "payoff"` limits highlights to payoff words. `endCard.mode` is `card` (a plate behind the call to action) or `plain`. `backdrop` is `plain`, `grid` (lines in the panel colour) or `{ css: "<a CSS background>" }` (a gradient or a bloom), which the runtime draws over the whole stage, edge to edge (the stack's stage area x 0 to 1080, y 0 to 1020 included), never as a box inside it. `TOKENS.stage` stays a flat hex: the colour the checks render the graphics on (a backdrop is left out of the balance and object-size checks) and the end fade's colour.
- Any other export of `tokens.ts` (a palette, rules, a helper function) reaches graphics as `STYLE`.
- `parts.tsx` (optional): shared components for graphics (a card, a bubble, a chip with the look's surfaces). Builders import them from the studio's `src/style-parts` (`import { Card } from "../../style-parts"`), so every short draws them the same. An exported `Backdrop` component (`{width, height, frame}`) is drawn by the runtime over the whole stage instead of `SHORTS.backdrop`. It imports only React, Remotion and the package's own files.
- `fonts.ts` exporting `loadFonts()` (for example with `@remotion/google-fonts`, which the studio has) is called once.
- `assets/` is copied to the studio's `public/style/` (logos the speaker names, textures). Icons ship as files there, in `assets/icons/` (one-colour SVGs, named for what they show): graphics draw them with `<Icon name="calendar" size={88} color={look.ink} />` and reach any other file with `styleAsset("textures/grain.png")`. The studio has no icon package of its own.
- `design-system.md`: its rules and bans hold for every graphic; builders read it.

**Preview a package before any clip is approved:** `mk look <package>` (`--out <dir>`) renders a hook frame, a stack frame and a swatch board (its colours, type sizes and icons) with the studio's own runtime into one sheet, without footage. Show it to the user with a new or changed look.

With no style package: a plain neutral look (dark stage, white type, one highlight colour, system sans).

## Settings file

The finder's settings file, with the maker's keys. Keys starting with `_` are comments.

| Key | Default | Means |
|---|---|---|
| `maker.stills_stop` | true | false skips the stills stop, like `no stills` |
| `maker.max_pause_s` | 0.5 | a pause longer than this is tightened |
| `maker.keep_pause_s` | 0.3 | what is left of a tightened pause |
| `maker.fix_rounds` | 2 | fix rounds after the first draft (at most 2) |
| `maker.framing_step` | 1.06 | the closer framing of a framing step |
| `maker.structure` | `stack` | what `mk plan` proposes: `stack` or `classic` (`layouts.md`). With the stack, `mk plan` proposes the classic structure for a short whose face cannot be framed in the bottom window and prints why; `apply` warns when another plan is classic |
| `maker.reward` | `graphics` | the stack's reward in the proposal: `graphics` (on the stage) or `speaker` (one move back) |
| `maker.motion` | `playful` | the graphics' motion in the proposal: `playful` or `calm` |
| `maker.join` | `dissolve:4` | the picture at every join: `dissolve:N` (N frames, the outgoing frame held under the incoming span so no word moves; a hard cut during the stack's move and over black frames) or `cut` (`sound.md`, Joins) |
| `maker.join_fade_s` | 0.05 | the sound's fade where a join's edge is quiet (a word right at the cut gets 12 ms) |
| `captions.max_words` | 4 | words per caption page (at most 4) |
| `captions.max_chars` | 26 | characters per caption page |
| `captions.break_gap` | 0.35 | a pause this long starts a new page |
| `captions.case` | `as-said` | `sentence`: capitalise the first word of every sentence and every piece |
| `hook.max_chars` | 40 | the hook title's limit |
| `hook.hold` | 3.2 | seconds the hook stays; -1 until the first graphic or the call to action |
| `hook.audience_words` | none | words for the people the shorts are for (their niche, role or place) that a hook title may use although the clip never says them (`plan-format.md`, The hook title); every number, name and claim still comes from the clip. The finder reads the same key |
| `audio.lufs` | -14 | integrated loudness |
| `audio.true_peak` | -1 | the true peak ceiling (never above -1) |
| `end.mode` | the shorts notes' ending, else `note` | the ending: `loop` (back to the first frame, nothing added), `thumbnail` (an end card: a cut to the split layout, the speaker in the card, and the long video's real thumbnail rises above it with one line), `cta` (one line, and a second, in the top zone over the full-screen speaker), or `note` (the default; no card: a very small quiet line with a down arrow at the bottom right of the graphics stage for the last 4 s, `layouts.md`). `card` means `thumbnail`, `pill` means `cta` |
| `end.thumbnail` | none | the long video's thumbnail image for `thumbnail` (relative to the workspace root, or absolute). A per-video thumbnail goes to `mk start SH --thumbnail <file>` instead, which wins over this key; with neither there is none, and `start` says so |
| `end.line`, `end.sub` | none (`thumbnail`: "Watch the full video") | the ending's line and second line |
| `end.note` | "Watch full · link in description" | the `note` ending's line: short (about 32 characters), quiet, no claim about the video |
| `end.dur` | 2.6 | seconds the end card or call to action stays |
| `end.tail_s` | 1.0 | the close: seconds of the speaker's own footage after the last word (at most 1.2). It stops 0.15 s before the next word or sound in the long video, so it is shorter where the speaker goes straight on (`layouts.md`, The close) |
| `end.sound_fade_s` | 0.5 | the sound's fade-out over the end (inside the tail, never over the last word) |
| `end.fade_s` | 0.35 | the whole frame's ease to the stage colour at the very end; 0 for none. Never on a loop |
| `sound.music_db` | -20 | the music's level under the speech while words are said, dB (aim -18 to -22; at most -6). A plan's `music.gain_db` overrides it for one short |
| `sound.music_lift_db` | 4 | how much the music rises in a pause of 0.6 s or more (0 to 10 dB) |
| `sound.music_fade_in_s` | 0.4 | the music's fade-in at the start (0 to 2; 0 for an energetic hook). A plan's `music.fade_in_s` overrides it |
| `sound.sfx_db` | -28 | a sound effect's level under the speech, from the file's loudest 400 ms (soft is -24 to -32; always at least 4 dB under the music: speech first, music second, effects third) |
| `sound.sfx_min_gap_s` | 3 | at most about one sound effect per this many seconds (closer is a warning) |
| `sound.sfx` | true | false: `mk plan` and `mk sfx` propose no sound effects |
| `fixes` | none | spelling fixes for captions: `{"heard": "right"}` |
| `hashtags` | none | offered in the post scaffold |
| `platforms` | the four | which post texts to write: `youtube-shorts`, `instagram-reels`, `tiktok`, `linkedin` |

`templates/shorts-settings.json` holds the maker's keys with their defaults, to copy into the workspace's settings file. The finder's template (`atomize-extract-short-video/templates/shorts-settings.json`) holds the keys of both skills in one file; each skill ignores the other's keys.

## Libraries

The `libraries` key names a folder, or a file listing folders (or single files). In the file, each line may hold a bare path, a list item (`- sfx/` or `- Sound effects: assets/sfx`), a path in backticks, or a markdown table whose cells hold paths; headings and lines that are not existing paths are skipped. A relative path resolves against the workspace root first, then the file's own folder.

```markdown
# Libraries
- Sound effects: `assets/sfx`
- B-roll: `media/broll`
```

**Music and sound effects.** A row's label says what its folder holds: `music` (or score, soundtrack, cues) is the music library, `sfx` (or sound effects, sounds) the sound-effect set, `b-roll` (or clips, footage) the b-roll; anything else (logos, maps) is listed as it is. In a table, the label is the first cell that is not a path and the cells after the path are its note (a licence or where it comes from: the credit of last resort for its files). A path may be followed by words in brackets. For example:

```markdown
| What | Where | Licence / notes |
|---|---|---|
| music | assets/music (index.json, mood map) | made on our own plans, credited per video |
| SFX set | assets/sfx (sfx-map.md) | licensed set |
| b-roll | media/broll | owned footage |
```

The music folder's `index.json` gives each track's mood: a `cues`, `tracks`, `clips`, `files` or `items` list of `{file, id, mood (or moods), tags, duration, energy, licence (or credit), source}`, matched on the file name. The sound-effect folder may hold a role map, `sfx-map.md`, `sfx-map.json` or roles in its `index.json` (`sound.md`, Sound effects): role (`move`, `land`, `count`, `air`, `close`) to file. The long video's own music and sound effects are found under its folder, not here (`sound.md`; `start --music-dir`, `--sfx-dir`).

`mk libraries SH` lists every media file in each folder with its credit file (or says it has none) and its tags: a `<file>.tags.txt` next to it, or the line naming it in the folder's index (`index.md`, `INDEX.md`, `index.csv` or `tags.csv`; for example `- phone-ringing.mp4: desk phone, ringing, office`), or its entry in the folder's `index.json` (a `clips` list of `{file, tags, subject, licence}`; the subject is printed under the file). Each video shows its size, its length and how much of its width a 9:16 crop keeps. `mk libraries SH --frames` also writes one frame of every video clip, with a grid of tenths, to `MK/library-frames/`, and marks very dark clips. Plans name a file by its path inside one of the folders (or an absolute path). A credit sits next to a file as `<file>.credit.txt`, in a `CREDITS.md` in its folder, as the `credit` or `licence` of its `index.json` entry, or (so nothing is written into a shared asset folder) on a line naming the file in a `CREDITS.md` or `library-credits.md` next to the libraries file in the workspace; the plan's `credit` field carries it into the credits list. A file with no credit is used only after the user says where it comes from. Only use what the shorts notes allow.

## Changes to the workspace

Every command reads the `## Shorts` keys and the settings file again, so an edit there (a new libraries line, a settings value) counts at once. A new or changed style package needs `start` again: it is installed into the studio.
