// Beat context for word-timed motion (references/motion.md). The main composition wraps every beat in a
// <BeatCtx.Provider> with its local frame and timing; graphics read it through useBeat(). Outside the edit (single
// stills) there is no beat: graphics then draw their settled state.
import React from "react";

export type Beat = {
  id?: string; // the beat's id from the edit plan (named in cue errors)
  f: number; // local frame (0 = the beat's first frame)
  dur: number; // frames the beat is fully on, before its exit
  inF: number; // entrance length in frames
  outF: number; // exit length in frames (0 = hands straight to the next beat)
  srcStart: number; // frame of the source cut under the beat's first frame (word cues and cutout sync)
  roomIn?: boolean; // false = the backdrop is already up from the previous beat of the same layout (carried)
  roomOut?: boolean; // false = the next beat of the same layout keeps the backdrop
  carryF?: number; // carried backdrop: frames before this beat draws its own
};
export const BeatCtx = React.createContext<Beat | null>(null);
export const useBeat = () => React.useContext(BeatCtx);
/** True inside the full edit (shots draw no still frame; the camera layer draws the live footage under them). */
export const LiveCtx = React.createContext(false);
/** The camera transform of the current frame, so layers that follow the footage (the cutout) move with it. */
export const CamCtx = React.createContext<React.CSSProperties | null>(null);
/** True in the 4K master composition. Use a context, not an input prop: some cloud renderers can't pass input props. */
export const MasterCtx = React.createContext(false);
