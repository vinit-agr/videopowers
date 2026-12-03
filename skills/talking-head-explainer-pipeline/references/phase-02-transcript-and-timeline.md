# Phase 2. Transcript and timeline

One sub-agent, which can start as soon as the voice is at the delivery loudness. Run it on the rough cut first if that is what exists, and again on the final cut (2.5).

## 2.1 Word-level transcript
- Use faster-whisper with `word_timestamps=True`, `condition_on_previous_text=False` and `vad_filter=False`. Otherwise Whisper drops restarts and repeats, or invents false ones. Use the model, device and compute type `env_check.py` recommends (`analysis/env.json`, `recommend.whisper`; `references/platforms.md`). Decode the audio with ffmpeg to 16 kHz mono first; passing the video file straight in crashes some decoders. If the decoder still fails on the WAV (newer PyAV versions), load it with Python's `wave` module into a float32 array and pass the array to `transcribe()`. On a CPU, large-v3 takes about twice the cut's length; run heavy analysis jobs one after another, not alongside.
- Save `transcript/words.json` as `[{w, s, e}]` in cut seconds.
- **Fix names** against the script and the workspace (the speaker file, `profile.md`): the speaker's name, organisations, product names and acronyms.

## 2.2 Align with the script
- When the video folder has `said.md` (the words of the final cut, `references/workspace.md`), align against it instead of the script, and still list where it differs from the script.
- Align script words to transcript words (a sequence match on normalized words; above ~90% matched is normal for a scripted read).
- **Report** lines the speaker cut, lines added off-script, and numbers spoken differently from the script. These go to the fact check and the plan.
- When an earlier transcript or the editor's report flags a doubtful line, compare it with this transcript and listen where they disagree, before it becomes a fact flag.
- **Where they differ, what was actually said wins** for timing and for on-screen wording. Numbers on screen follow what was said **and** the source; flag any conflict.

## 2.3 Timeline files
- **Sentences:** `transcript/sentences.json`, one entry per sentence with `s`, `e`, text and section id.
- **Sections:** `transcript/sections.json`, the chapters between slots (from `analysis/slots.json`), plus the cold open before the first slot. Each gets a title from the script's headings.
- **Build segments:** `plan/segments.json`, one per chapter (the builders' unit). A chapter over ~3 minutes splits at a sentence end; a segment never crosses a slot.
- **Timing API** in `motion/src/timing.ts`. All cues are phrase anchors, never typed seconds, so a re-timed transcript moves every graphic with it:
  - `at(phrase, {in: section})`: start of the phrase
  - `end(phrase)`: end of the phrase
  - `atWord(word, {nth})`: one word, by occurrence
  - `kin(text, anchorPhrase)`: kinetic words timed to the speech
  - `SLOTS`, `CUTS`: the chapter slots and the jump cuts

  Phrases match by one rule everywhere (the motion kit's `findPhrase(phrase, from, beat)` in `templates/motion/cue.tsx` and `scripts/word_times.py`): exact match of normalised words (lowercase, apostrophes dropped, punctuation stripped, digits and words as written), searched at or after the given time with a fixed 0.3 s look-back; no fuzzy match. A phrase that doesn't match throws an error naming the phrase, the beat and the nearest candidate, so builders fix it instead of guessing.

## 2.4 Subtitles draft
Write `youtube/subtitles.srt` from `words.json` now (phase 8 remakes it from the final transcript). **Never burn subtitles into the video.**

## 2.5 Rough cut first, then re-anchor on the final cut
- Plan, devices, one-off graphics, logos and music auditions start on the rough cut; nothing that depends on the exact picture (cutout, lip sync, shot edges on jump cuts, face-time balance, storyboard) does.
- **The moment the final cut lands,** switch to it: stop rough-cut jobs, re-run the transcript, slots, jump cuts and timeline on it.
- **Re-anchor by quoted words, not times.** Every beat in the edit plan and every cue in code is a phrase; re-resolve them all on the final transcript. A phrase that no longer matches is a changed line, never a time to nudge.
- **Write `plan/final-cut-changes.md`:** lines cut, added, reordered or reworded; slots added or moved; chapter lengths that changed; which beats, devices and facts each change touches. Re-plan only the touched beats, and tell the user if a change removes a hero moment or a device's callback.

**Done when:** words, sentences, sections and segments exist on the final cut, the timing API resolves every heading of the script and every beat of the edit plan, the script-versus-speech differences are listed, and `plan/final-cut-changes.md` is written (when there was a rough cut).
