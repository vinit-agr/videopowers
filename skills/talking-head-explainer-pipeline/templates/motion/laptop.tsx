// A recorded product demo on a drawn laptop with a virtual camera inside the screen (references/demo-capture.md).
// Focus keys glide the screen's camera to a region of the recording on the speaker's words; the first view is the whole
// screen. Recording sizes: the capture's pixel size (3200x2000 from scripts/demo_record.py).
// The recording is offset with trimBefore (the current Remotion 4 name; older 4.0 releases call it startFrom).
import React from "react";
import { Easing, Img, OffthreadVideo, staticFile, useVideoConfig } from "remotion";
import { LiveCtx, useBeat } from "./ctx";
import { cueFrame, ramp, sec } from "./cue";

export type Focus = { at: string | number; x: number; y: number; w: number };
type Rect = { x: number; y: number; w: number };
const mix = (a: Rect, b: Rect, p: number): Rect => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p });

/** The screen camera's region at local frame f. Each glide starts `lead` frames before its cue and lasts `glide` frames,
 *  from wherever the camera actually is at that moment (a cue that comes mid-glide continues smoothly, no snap). */
export const focusRect = (full: Rect, keys: { frame: number; rect: Rect }[], f: number, glide: number, lead: number): Rect => {
  const ease = Easing.inOut(Easing.cubic);
  let from = full, to = full, t0 = -Infinity;
  for (const k of [...keys].sort((a, b) => a.frame - b.frame)) {
    const ti = k.frame - lead;
    if (f < ti) break;
    from = mix(from, to, ramp(ti, t0, t0 + glide, ease)); // the position reached when this glide starts
    to = k.rect; t0 = ti;
  }
  return mix(from, to, ramp(f, t0, t0 + glide, ease));
};

export const LaptopDemo: React.FC<{ src: string; width: number; recW?: number; recH?: number; from?: number; still?: string; focus?: Focus[] }> =
  ({ src, width, recW = 3200, recH = 2000, from = 0, still, focus = [] }) => {
    const live = React.useContext(LiveCtx), b = useBeat(), { fps } = useVideoConfig();
    const keys = focus.map(k => ({ frame: cueFrame(k.at, 0, b, fps) ?? 0, rect: k }));
    const sw = width * 0.9, sh = sw * (recH / recW), f = b ? b.f : 1e9;
    const r = focusRect({ x: 0, y: 0, w: recW }, keys, f, sec(0.73, fps, 1), sec(0.13, fps));
    const s = recW / r.w, k = sw / recW;
    const media: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: sw, height: sh, maxWidth: "none", transformOrigin: "0 0",
      transform: `translate(${-r.x * k * s}px, ${-r.y * k * s}px) scale(${s})` };
    return (
      <div style={{ width, display: "flex", flexDirection: "column", alignItems: "center", filter: "drop-shadow(0 40px 60px rgba(0,0,0,0.45))" }}>
        <div style={{ width: sw + width * 0.04, padding: width * 0.02, paddingTop: width * 0.026, borderRadius: width * 0.028,
          background: "linear-gradient(180deg,#2b2a33,#16151c)", boxShadow: "inset 0 0 0 2px rgba(255,255,255,0.08)" }}>
          <div style={{ width: sw, height: sh, overflow: "hidden", borderRadius: width * 0.006, background: "#f7f6f2", position: "relative" }}>
            {live ? <OffthreadVideo src={staticFile(src)} trimBefore={Math.round(from * fps)} muted style={media} />
              : still ? <Img src={staticFile(still)} style={media} /> : null}
          </div>
        </div>
        <div style={{ width, height: width * 0.03, borderRadius: `0 0 ${width * 0.04}px ${width * 0.04}px`,
          background: "linear-gradient(180deg,#c9c8cf,#8d8c96 60%,#5c5b64)" }} />
      </div>
    );
  };
