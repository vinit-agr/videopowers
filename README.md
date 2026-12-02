# videopowers

A factory for making YouTube videos with Claude Code — inspired by
[superpowers](https://github.com/obra/superpowers), aimed at one-person video
studios.

Free tools do the heavy lifting (DaVinci Resolve, Remotion, ffmpeg); Claude
Code is the only paid thing in the loop. Each skill captures one stage of the
pipeline so it can be repeated video after video.

## The pipeline

```
ideation ─► research + outline ─► script ─► record ─► rough cut ─► FINAL CUT (you, in Resolve) ─► packaging (late)
(+ packaging v1)  (gate 1: Approved)  (gate 2: Locked)                     │
                         render ◄─ polish ◄─ visuals ◄─ layout ◄─ setup ◄──┤
                                   (motion graphics, in Remotion)          │
                                                                           ├─► atomize-extract ─► atomize-create
                                                                           │   (micro content: LinkedIn posts + a newsletter article)
                                                                           └─► atomize-extract-short-video ─► atomize-create-short-video
                                                                               (short vertical videos: Shorts, Reels, TikTok, LinkedIn)
```

The micro content and short video branches start at the final cut (the
short video branch also reads the finished long edit when there is one), in parallel with the motion
graphics: it needs only what was said and the research, not the graphics. The
posts are ready when the video goes live; the video's link is added afterwards
with one command.

## Skills

| Skill | Stage | Responsibility | Status |
|---|---|---|---|
| `content-ideation` | pre-production | plan a month or the next video, test one idea, review a plan; packaging v1 (overview, titles, first line, thumbnail concept + HTML mockup) with a Reach / Sales score | **built** |
| `research-and-outline` | pre-production | planned idea → research (desk, your own study behind a criteria gate, or conversation prep) + an approved one-page story outline with stand-alone chapters | **built** |
| `script-writing` | pre-production | approved outline + craft, niche and speaker layers → a `script.md` to read on camera without edits, plus `read-aloud.md`, `teleprompter.md` and `natural_script.md`; syncs and learns from the speaker's hand edits | **built** |
| `packaging-kit` | post | late packaging: chapters with timestamps and the final description (early packaging lives in content-ideation) | planned |
| `footage-rough-cut` | edit | camera recordings + script → retake-cleaned rough cut on a Resolve timeline | **built** |
| `natural-footage-rough-cut` | edit | improvised recordings from prompt cards (`natural_script.md`) → finished rough cut, retakes found by meaning, with judgment-call markers + a review reel | **built** |
| `mg-setup` | motion graphics | final-cut MP4 + script → per-video Remotion project, beat sheet, word timestamps | **built** |
| `mg-layout` | motion graphics | layout timeline (doc = source of truth) → placeholder composition for review | **built** |
| `mg-design` | motion graphics | look & feel → style package (design-system.md + tokens.ts), previewed as a probe reel on real footage in Studio | **built** |
| `mg-visuals` | motion graphics | placeholders → real graphics, chapter by chapter, per the design system | planned |
| `mg-polish` | motion graphics | tightening + sound effects, in Remotion | planned |
| `mg-render` | delivery | machine-aware parallel chunk render with retry/recover, 4K stitch | planned |
| `atomize-extract` | micro content | finished video → scored post ideas (3 per account plus backups), one review page, then infographic and carousel visuals in the company's brand, plus a newsletter article plan; stops for review after the ideas and after the visuals | **built** |
| `atomize-extract-short-video` | short video | finished long video → 20 to 30 candidate clips that each stand alone (hook, reason to keep watching, payoff), checked for truth to what was said and by a separate fresh-viewer agent, 8 to 10 picks plus backups with standalone headline titles, rough previews and one review page; stops for approval | **built** |
| `atomize-create-short-video` | short video | approved clips → finished 1080x1920 shorts in Remotion: smooth joins, new graphics that act out each line with playful motion, karaoke captions, one music track and soft sound effects; stops at a stills sheet, renders checked and reviewed drafts, then finals with captions files and post texts per platform | **built** |
| `atomize-create` | micro content | matches each post to the account that can tell it best, writes every post in that account's voice and the article, checks them against the quality bar, and hands them over ready to post, with copy and download buttons | **built** |

### The content workspace

The plugin holds only the method. Everything about one company (its
profile, approved proof, buyers' words, speakers, framework and the list of
every video and idea) lives in that company's own repo, in a folder marked
by a `videopowers.md` file. The three pre-production skills find it, read
it and keep it up to date; the first run offers a short setup interview that
builds it from whatever you already have. Formats:
`skills/content-ideation/references/workspace.md`.

Worked example: Tars, which makes chat and voice AI agents for behavioral
health providers, plans, outlines and scripts its videos this way from its
own private workspace.

### Two rough-cut skills: pick by how you recorded

- **Read word for word from `script.md`** → `footage-rough-cut`. Code aligns
  every take to the script's sentences and drops retakes keep-last.
- **Improvised from prompt cards in `natural_script.md`** (sections → cards →
  free bullets + `> 🔒` fixed lines you say nearly verbatim) → `natural-footage-rough-cut`.
  The words on camera match no script, so Claude Code is the editor, in three steps:
  `prepare` (transcribe, write `transcript.md` with restart/cut-off hints) →
  Claude writes `edit.json` (which attempt of each thought to keep) →
  `build` (MP4, Resolve XML with yellow "Call N" markers, a review reel of the
  alternatives for each judgment call, and a report that leads with any
  🔒 line never said). Natural pauses are kept; only dead air is shortened.

### Micro content: two stages, two stops

- **`atomize-extract`** reads the video's words (`script.md`, or `said.md` for
  the words of the final cut) and its research, scores 20 to 24 candidate
  ideas, checks them against what the accounts posted recently, and writes
  one card per idea. It stops so you can review the ideas on one page, then
  makes the visuals (infographics and carousels, rendered from HTML in
  headless Chrome) and stops again so you can check them.
- **`atomize-create`** scores each post's fit for each account, picks the
  best allocation with a small solver, has one writer agent per account
  write in that account's voice, and one reviewer check every post and the
  article. The review page then shows each post with copy and download
  buttons.
- Scripts check what judgment shouldn't have to: every number traces to a
  word-for-word excerpt, banned words and characters, links only in the
  first comment, look-alike visuals. The accounts, voices, brand and records
  live in the content workspace (`skills/content-ideation/references/workspace.md`,
  *Micro content files*). Needs Python 3.10+ with `pyyaml` and `pillow`, and
  Google Chrome or Chromium.

### Short videos: two stages, two stops

Not the same as the micro content skills above: `atomize-extract` and
`atomize-create` make text (LinkedIn posts, a newsletter article and their
images); the `-short-video` skills make vertical video files (1080x1920 MP4s)
and read their own `## Shorts` workspace section, not `## Atomize`.

- **`atomize-extract-short-video`** maps every sentence of the long video and
  finds clips of 30 to 90 seconds that a stranger can follow: no pointer to
  something unseen, every person introduced before a pronoun, the speaker's
  own words in the order said. Each clip's title is its own headline, written
  for the audience and true to the clip. A separate agent that knows nothing
  of the long video watches the words of each clip; only the clips it follows
  are picked. It stops for your approval on a review page of rough previews.
- **`atomize-create-short-video`** cuts each approved clip on the quiet
  between words, with soft dissolves, and builds a short in a per-run Remotion
  studio: the speaker full screen for the hook, then at the bottom of the
  frame while new graphics on the stage above act out what is said. The look
  comes from a style package (`mk look` previews one before any clip is
  picked). It stops at a stills sheet for your OK, renders 720p drafts that
  pass automatic checks and a fresh review, then the 1080x1920 finals with a
  captions file and post texts for each platform.
- Needs Python 3.10+, Node.js 20+ with pnpm 11 or newer, and ffmpeg (with an
  H.264 encoder, such as libx264). Every render runs on your own machine. Each
  video's Remotion studio installs from a lockfile; pnpm's global store
  hard-links the packages, so only the first install downloads them (about
  500 MB). Remotion has its own license: free for individuals and
  small companies, a company license above that
  ([remotion.dev/license](https://www.remotion.dev/license)).

The final cut is deliberately **not** a skill — pacing decisions belong to a
human in the edit bay.

## Install

```
/plugin marketplace add vinit-agr/videopowers
/plugin install videopowers@videopowers
```

> ⚠️ Work in progress: the skills below are being built in the open, one at a
> time. A skill marked *planned* is a placeholder — installing the plugin is
> safe, but placeholders announce themselves and stop when invoked.

## Layout of this repo

```
.claude-plugin/   plugin + marketplace manifests
skills/           one folder per skill (SKILL.md + supporting scripts)
templates/        scaffolds skills copy from (e.g. the per-video Remotion project)
scripts/          shared helpers used by multiple skills
```

## License

MIT — see [LICENSE](LICENSE).
