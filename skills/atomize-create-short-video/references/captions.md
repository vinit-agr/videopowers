# Captions and the hook title

The kit pages the captions from the words on the short's timeline (`apply`). Sizes, font, colours and edge come from the style's `SHORTS.captions` (else the runtime defaults); `references/workspace-settings.md` lists the settings.

## Pages

- Up to 4 words a page (`captions.max_words`, and never more than the style's `maxWordsPerLine`), on one line that fits 860 px at the caption size (`captions.max_chars` caps the characters).
- A page breaks at a sentence end and at a pause of `captions.break_gap` (0.35 s) or more.
- **Never a number split from its unit or the word it counts:** "300 dollars", "5 minutes", "2 in 10", "twenty five thousand", "5 enquiries", "100 website visitors" stay on one page. Such a group may run one or two words (and a quarter of the characters) past the limit, so "That is 5 enquiries" / "per 100 website visitors" pages cleanly.
- **Split words are joined:** a transcript that splits a hyphenated word ("front -end", "walk -ins", "follow- up") shows it as one word ("front-end") on the page and in the captions file. No settings fix is needed.
- A page never ends on "the", "a", "to", "of", "in", "your", "at", "$" and the like. The pager weighs every way to break a phrase, so it re-packs the phrase rather than leave one (a pause right after such a word does not break the page either). Its pages always pass the caption check; the plan has no paging controls and needs none.
- **No orphan words:** a one-word page inside a sentence takes a word from its neighbour or joins it, and a pause under a second before a sentence's last word ("more [pause] inquiries.") does not break the page. A one-word sentence on its own ("Exactly.") is fine.
- A page stays up until the next starts when the gap is short, else 0.3 s after its last word.
- Spelling fixes from the settings (`fixes`) apply to captions, the hook and the captions file; the words themselves never change.
- **Case:** as said by default. `captions.case: "sentence"` capitalises the first word of the short, of every sentence and of every piece (a piece may start mid-sentence: "nobody visits" becomes "Nobody visits").

## One fixed place

Captions never move. One position for the whole short, the same in every layout: one line centred across the frame at y 1500 (`CAPTIONS.y`), inside the band y 1440 to 1560 (`CAPTIONS.band`) in the lower part of the safe box. In the full-screen framing that is below the face; in the split layout it lies over the lower part of the speaker card, also below the face; over a full-screen graphic or b-roll it is the same place (the full-screen graphic ends above it at y 1280). The geometry check `captions in one place` walks every frame, and `face never covered` fails a caption on the face (a face framed unusually low is fixed by the framing, never by moving the captions).

## Colour: karaoke by default

- **White text, the word being spoken lit.** Every caption is white (`SHORTS.captions.color`, else white); the word being spoken turns the style's highlight colour (`SHORTS.captions.active`, else `SHORTS.highlight.good`, else `TOKENS.highlight`) and stays lit until the next word starts. Nothing else in a caption is coloured: no keyword colouring, no payoff or loss tones. Those tones stay for graphics (`graphics.md`, a moment's `tones`).
- The plan's `highlights` are not drawn in karaoke mode; `apply` warns when a plan lists some.
- **Keywords mode (optional):** a style that wants the older look sets `SHORTS.captions.mode: "keywords"`: no karaoke, and only the plan's `highlights` are coloured, by these rules:
  - `tone: "good"`: the style's highlight colour, for payoff words and good outcomes; `tone: "bad"`: the style's loss colour (`SHORTS.highlight.bad`) when it has one, else plain; `tone: "plain"`: listed but not coloured.
  - **Never a cost or a loss in the good colour.** Money and loss words ("cost", "lost", "missed", "fee", "waste", "never") count as a cost; `good_because` lets a reasoned exception through ("never miss a call").
  - Keep it rare: about one page in four at most carries a highlight. `SHORTS.highlight.policy: "payoff"` limits highlights to payoff words.

## The hook title

- On screen from the first frame, so it is in the first second and in the thumbnail frame.
- The short's own headline: one idea that stands on its own, written for the niche (the workspace's `hook.audience_words` allowed), at most `hook.max_chars` (40) characters, one or two lines. Every number and name in it is said in the clip (`plan-format.md`, The hook title).
- A word or two may take the good colour (`hook.accent`): only the good part, never the whole title, never a cost or a loss.
- It leaves before the first graphic reaches the top zone and before a call to action, after `hook.hold` seconds (3.2 by default; `-1` keeps it until the first graphic). The style may let it settle smaller after a few seconds (`SHORTS.hook.settleAfterSec`).

## Captions file

`final` writes `<id>-<slug>.srt` from the same pages, so the file matches the burned captions. Upload it where a platform takes one; it also helps search.
