// Two-stage cover with carried backdrops and a soft board exit (references/motion.md, sections 4-5).
// room: the backdrop (side wash, or the board's blur of the live footage); content: the graphic on top.
// Entrance: room first, content second. Exit: content first, then the room clears over the whole exit (eased), so a
// board's blur never snaps off in one frame. Same-layout neighbours carry the room and only swap content.
// A zero entrance or exit length is a hard cut (instant), never an error. fps: the composition's rate (useVideoConfig);
// inside a component, useFades() reads both the beat and the rate.
import { Easing, useVideoConfig } from "remotion";
import { useBeat, type Beat } from "./ctx";
import { ramp, sec } from "./cue";

const out = Easing.out(Easing.cubic), inn = Easing.in(Easing.cubic);
export const fades = (b: Beat | null, fps: number) => {
  if (!b) return { room: 1, content: 1, rise: 0, scale: 1, slide: 0 };
  const rin = b.roomIn === false ? (b.f >= (b.carryF ?? 0) ? 1 : 0) : ramp(b.f, 0, b.inF, out);
  const rout = b.roomOut === false || !b.outF ? 1 : 1 - ramp(b.f, b.dur + b.outF * 0.25, b.dur + b.outF, Easing.inOut(Easing.sin));
  const cin = b.roomIn === false ? ramp(b.f, 0, sec(0.3, fps), out) : ramp(b.f, b.inF * 0.45, b.inF * 1.25, out);
  const cout = b.outF ? ramp(b.f, b.dur, b.dur + Math.max(sec(0.17, fps), b.outF * 0.6), inn) : 0;
  // no slow scale over the beat: it makes text step by a pixel at preview size (motion.md, section 4)
  return { room: rin * rout, content: cin * (1 - cout), rise: (1 - cin) * 34 - cout * 30, scale: 0.982 + 0.018 * cin, slide: 1 - cin };
};
export const useFades = () => { const b = useBeat(), { fps } = useVideoConfig(); return fades(b, fps); };
