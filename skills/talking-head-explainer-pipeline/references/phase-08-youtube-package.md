# Phase 8. YouTube package (optional)

There are two sub-agents: a **sources researcher**, which checks every link in the description, and a **packager**, which writes titles, thumbnails, the description, subtitles and the checklist. Work without interruptions, then ask once for the title and thumbnail pick. Never publish without the user's explicit go-ahead and destination.

**Start from the video's packaging when it exists.** When the video folder has `packaging.md` and `thumbnail.html` (`references/workspace.md`), don't regenerate: its title and alternates are the title candidates, checked against the finished video and topped up only to the count below; its thumbnail concept and mockup are the first thumbnail option, rebuilt on real frames of the final cut. Add one dated line to its `## Changes` section for what changed and why; never rewrite its idea block. Without it, make everything below.

## Titles
- **How many:** 5–8, grouped as curiosity, number-led and outcome-led. Keep the working title as one of them, show each one's character count, and stay under ~60 characters.
- **Accuracy:** every claim must hold up against the video's numbers. Add accuracy notes.
- **Top pick:** one line on why, paired with a thumbnail that shows the answer without repeating the title.

## Thumbnails (1280×720 PNG + editable HTML/CSS)
- **Speaker:** their real face, using a worried, sceptical or surprised pose from the cut (note the timecodes). Generated backgrounds only with the speaker's real cutout composited in, and quoted first.
- **Look:** the thumbnail look in the workspace style file (layout, colours, how the speaker appears). Without one, propose it with the options: a short headline (two lines at most), one visual idea (an icon tile or a number card), the meaning colours of the video.
- **Legibility:** check a contact sheet at 320 px and 168 px, and drop text that becomes unreadable. Numbers must differ by colour, not only by value. Make 3–5 options.
- **Series:** match the previous video in the series.
- **Text:** nothing that breaks the profile's Never claim or Compliance rules.

## Description
- **Opening:** the first two lines are the hook with its key number.
- **Previous video:** a link to it.
- **Chapters:** start at `0:00`, one per chapter card, each over 10 s.
- **Sources:** every number with its study and link, all opened and checked by the researcher. Correct anything that was said imprecisely here.
- **Length:** under 5,000 characters, with no angle brackets.

## Subtitles
- Regenerate `subtitles.srt` from the final `words.json`. A stale SRT drifts by seconds after any re-timing.
- Fix names and terms, and keep what was actually said.
- Upload it as edited captions. Never burn it in.

## Upload checklist (`youtube/upload-notes.md`)
- **Files:** which file to upload, the title pick and the thumbnail pick.
- **Chapters:** check they show up after publishing.
- **Cards:** at the moment the speaker mentions the previous video.
- **End screen:** over the held ending (previous video + subscribe), in the series' end-screen layout so the saved template fits.
- **Settings:** tags, category, playlist; audience: not made for kids.
- **Pinned comment:** optional, echoing the closing question.
