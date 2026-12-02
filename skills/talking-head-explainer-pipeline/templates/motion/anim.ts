// Two-stage cover with carried backdrops and a soft board exit (references/motion.md, sections 4-5).
// room: the backdrop (side wash, or the board's blur of the live footage); content: the graphic on top.
// Entrance: room first, content second. Exit: content first, then the room clears over the whole exit (eased), so a
// board's blur never snaps off in one frame. Same-layout neighbours carry the room and only swap content.
import { Easing, interpolate } from "remotion";
import type { Beat } from "./ctx";

const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.out(Easing.cubic), inn = Easing.in(Easing.cubic);
export const fades = (b: Beat | null) => {
  if (!b) return { room: 1, content: 1, rise: 0, scale: 1, slide: 0 };
  const rin = b.roomIn === false ? (b.f >= (b.carryF ?? 0) ? 1 : 0) : interpolate(b.f, [0, b.inF], [0, 1], { ...cl, easing: out });
  const rout = b.roomOut === false || !b.outF ? 1
    : 1 - interpolate(b.f, [b.dur + b.outF * 0.25, b.dur + b.outF], [0, 1], { ...cl, easing: Easing.inOut(Easing.sin) });
  const cin = interpolate(b.f, b.roomIn === false ? [0, 9] : [b.inF * 0.45, b.inF * 1.25], [0, 1], { ...cl, easing: out });
  const cout = b.outF ? interpolate(b.f, [b.dur, b.dur + Math.max(5, b.outF * 0.6)], [0, 1], { ...cl, easing: inn }) : 0;
  // no slow scale over the beat: it makes text step by a pixel at preview size (motion.md, section 4)
  return { room: rin * rout, content: cin * (1 - cout), rise: (1 - cin) * 34 - cout * 30, scale: 0.982 + 0.018 * cin, slide: 1 - cin };
};
