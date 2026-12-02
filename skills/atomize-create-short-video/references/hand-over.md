# Hand-over

Everything the user posts comes from `MK/final/`, and every file is ready as it is.

## Per short

| File | What |
|---|---|
| `<id>-<slug>.mp4` | the final, 1080x1920, 30 fps, H.264 (crf 14, slow preset, lossless frames, rendered from the source footage) and AAC, -14 LUFS, at most -1 dBTP |
| `<id>-<slug>.srt` | the captions file, the same pages as the burned captions |
| `<id>-<slug>-post.md` | the post texts, one section per platform in the settings |
| `<id>-<slug>-checks.json` | the final's checks |

And once: `credits.md`, and the shorts page `SH/review/shorts.html` (linked from the top of the finder's review page). Publish it with the files in `SH/review/files.json` the same way the finder's page is published.

## Post texts

`final` writes the scaffold; you fill it from the clip's card and words; `mk post SH --lint` checks it.

- **Only what the speaker says in the clip.** Numbers as said; nothing from the long video the clip does not contain; the workspace's never-say rules hold.
- **YouTube Shorts:** a title of at most 100 characters (aim for about 60): the short's headline (the hook title, or close to it: standing on its own, for the niche, every number said in the clip). A description of two or three plain lines, then the hashtags.
- **Instagram Reels:** the hook as the first line (it shows before "more"), the payoff in one or two lines, 3 to 5 hashtags.
- **TikTok:** one short line with the hook (aim under 150 characters), 3 to 5 hashtags.
- **LinkedIn:** a first line that stops the scroll, the point in short lines, one question or ask at the end. The link to the full video goes in the first comment, never in the post.
- No em dashes. One ask per post. Hashtags from the settings, plus the topic's own when they fit.

## Credits

`credits.md` lists the style package, its fonts, every b-roll clip (library clips with their credit, generated clips with the service that made them), each short's music track with its source (the long video's own music, the workspace's music library, or generated with the service and who approved its price) and licence, every sound effect with its role, source and licence, and every logo and screenshot with its source, each with the shorts that use it. When you hand over, tell the user each short's music and where it comes from. A line saying `NO CREDIT GIVEN` is a problem: find the source or take the file out.

## Tell the user

In a few lines: which shorts are ready and where, what each shows beyond the speaker, what the checks and the review fixed, the joins files to listen to (`MK/<id>/joins.m4a`), any short stopped after two fix rounds with its open notes, and: "Check one private upload per platform the first time: the safe box clears today's buttons, but each app changes them." The user posts; this skill never does.

## Notes from the user

A note on a draft or a final goes in the workspace's shorts feedback log (date, video, id, time, note) when it has one. A note that is a rule for future shorts is offered to the user as a line for the shorts notes; a note about the look goes to the style package (through the design skill), never into the runtime.
