# Audio

## Voice
- Integrated **−14 LUFS**, true peak **≤ −1 dBTP**. Measure with ffmpeg `ebur128` / `loudnorm` print.
- **The editor's voice as delivered, gain only,** with a limiter for rare peaks. A high-pass, compressor and loudnorm levelling on an already mixed cut made the voice sound processed; level it only if the voice is clearly uneven, and play the user a before/after first.
- One continuous voice track; never cut the voice at layout changes, and never move it to fix lip sync (the picture moves; `references/phase-01-ingest-and-analyze.md`, D).
- Cut only true repeated sentences, inside silence below −45 dBFS, leaving ~0.3 s pause (`scripts/quiet_points.py`; a `NO QUIET` line means no safe cut at that point). Confirm with a re-transcription first.
- At chapter cards the voice fades out and in over 4 frames.

## Music
- **Instrumental only**, matched to the emotion and intensity of each section. No placeholder beds.
- **Source:** the music service or library in the workspace (services and libraries files), or asked at intake. Either of these:
  - per-section cues (e.g. hook, human, evidence, fixes, close), normalised to −18 LUFS before mixing
  - two beds, data (light tech pulse or keys) and emotional (soft piano and pad), crossfaded at section changes
- **Picked by ear:** auditions under the voice, the user picks, then it is locked (`references/phase-04-assets.md`).
- **Placement that worked:** one cue per group of chapters, each starting on its chapter card and fading out across the
  next card; a cue shorter than its window loops from a point about 15 s in with a 3 s crossfade; gain per file from its
  own measured loudness, so every cue sits at the same level under the voice (about −28 LUFS against a −14 LUFS voice);
  a fade over the last seconds into the end screen.
- **Level:** the editing notes may record what this reviewer likes. The right level differs between reviewers and videos: too low reads as silent, too high overpowers the voice.
  - Start **12–15 dB under the voice**.
  - Swell with the energy curve and lift under chapter cards, by a lift measured for this video's cues (about 2 dB over the bed).
  - Rise on the held ending that fades to black.
  - Ask about the level once, with the first 360p.

## Sound effects (subtle)
- **The set:**
  - soft mechanical **ticks** while numbers count and bars grow, plus a soft landing tone
  - a landing tone on key reveals
  - a deny sound on ✕, strikes and red flags; a fix sound when something turns the good colour; a chime on a payoff
  - a muted ring for phones; a pen scribble for calendar circles
- **Whooshes only soft and rare:** a low, soft whoosh at low gain on a board entry or a big camera move is fine; sharp
  swooshes and swells get irritating over a long explainer. No sound for every decorative motion.
- **Gains that sat well under a −14 LUFS voice:** peaks of each effect landing around −20 dBFS; ticks and pops a little
  louder than landing tones and whooshes.
- Reuse the SFX set the libraries file points to when there is one; otherwise generate a small set with the services file's sound service, or use a licensed library.

## Checks before builders use any sound
- **Measure every library file's peak once** (`ffmpeg -i f -af volumedetect -f null -`): a file peaking below about
  −40 dB is silent in the mix; drop or flag it, or a reveal ships mute.
- **Audition mix recipe** (music under the real voice): voice `loudnorm I=-14`, music `loudnorm I=-18` then
  `volume=-9dB` (about 13 dB under), `amix normalize=0`, a limiter; about 22 s from the chapter's start. One loudnorm to
  a very low target fails (it rejects a true peak below −9 dBTP).
- When the reviewer refers to the music of earlier videos, put those cues next to the auditions, labelled as
  reference. If they only exist inside published videos, separate the voice with a stem-separation model, cut 30 s cues
  and level them; stems leak voice and effects, so they are for listening only.

## The SFX pass (one sub-agent, before every render)
1. **Log every sound** the composition plays: time, beat, file, gain, the word under it. Write `motion/sfx-plan.md`: what changed, what is kept per event type, what is silent on purpose.
2. **Every key reveal is audible.** A reveal on a muted or near-silent file is a bug.
3. **One sound per moment:** sounds within 0.2-0.4 s of each other merge into one, keeping the loudest (a frame, a mark and a tag landing together = one landing).
3b. **Space decorative sounds when the motion is dense:** with a graphic on nearly every sentence, keep pops and
   whooshes at least ~1.6 s from any other sound; a content swap inside a carried layout gets at most a soft pop.
4. **Never two negatives for one event** (a deny then a drop for the same loss: keep one).
5. **Decorative motion stays silent,** listed as such.
6. **Check the mix:** no SFX above the voice anywhere; sounds in the speech band (chimes, rings, fixes) not on a stressed syllable; music plus SFX well under the voice.
Mix priority: voice > music > SFX.
