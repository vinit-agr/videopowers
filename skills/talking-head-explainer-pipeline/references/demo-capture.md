# A real product demo: record it sharp, cut it to the words, show it on a laptop

When the speaker walks through what a product does, the real product on screen beats any drawn mock-up. These steps
gave a demo that looked professional in 4K and played as one smooth scene.

## 1. Record at twice the size, headless
- Use a public demo page or a test account the user named; never type real personal data and never submit a form
  that sends anything. Ask before recording a logged-in product.
- Record with a headless browser and its screencast, not a screen recorder: a **3200x2000 viewport with the page
  zoomed to 2x** gives text that stays sharp when the camera later zooms into one answer. A device-scale-factor of 2
  alone gave a 1600x1000 capture.
- Script the session: open the chat or product, then type each question with a human typing delay, send it and wait
  long enough for the full answer (read the step times into a log). Click buttons and focus inputs through the page's
  own script (`element.click()`, `focus()` then keyboard typing): zoomed pages break coordinate clicks.
- Widgets inside iframes may take seconds to load; poll for the input element instead of a fixed wait, and pause a
  minute between attempts if the service starts returning empty panels (rate limits).
- `scripts/demo_record.py` does all of this from a small JSON list of questions; it writes frames, a timing log and an
  assembled constant-rate video (the recording's own rate, 30 fps by default; `demo_ramp.py` retimes it to the cut's).
  Times in its timing log start at the video's first frame, so they can be used as recording times in `demo_ramp.py` directly.

## 2. Cut it to the speaker's words without cuts
- Map each moment of the recording to the word the speaker says about it: "types a question" → the typing,
  "a direct answer" → the answer appearing, "checks the delivery date" → that answer.
- Build **one continuous clip with speed ramps** (`scripts/demo_ramp.py`): typing and "thinking" waits run fast,
  answers appear at about real speed, idle stretches pass in a fraction of a second, and holds are slowed. No cuts, so
  nothing jumps. Pass the composition's frame rate (`--fps`, the cut's) so the clip's frames line up with the edit.
- Check the first frames of each step: a chat that loads its greeting late shows an empty window; start the ramp so the
  content the speaker names is already on screen on their word.

## 3. Show it as one scene on a laptop
- Put the clip on a drawn laptop (`templates/motion/laptop.tsx`), large on a full-screen board, with a **virtual
  camera inside the screen**: focus moves glide to the region the speaker talks about (the greeting, the latest answer)
  over ~0.7 s, eased, on their words.
- **One scene, entered once.** When the speaker lists several things the product does, keep the laptop on screen for
  the whole list and step a small progress row and one short line above it. Re-entering the laptop for every point
  makes the recording look like it starts again and again.
- No phone frame unless the speaker talks about the phone itself.
