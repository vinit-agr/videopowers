// A recorded product demo on a drawn laptop with a virtual camera inside the screen (references/demo-capture.md).
// Focus keys glide the screen's camera to a region of the recording on the speaker's words; the first view is the whole
// screen. Recording sizes: the capture's pixel size (3200x2000 from scripts/demo_record.py).
import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, staticFile, useVideoConfig } from "remotion";
import { LiveCtx, useBeat } from "./ctx";
import { useCueFrame } from "./cue";

export type Focus = { at: string | number; x: number; y: number; w: number };
const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const LaptopDemo: React.FC<{ src: string; width: number; recW?: number; recH?: number; from?: number; still?: string; focus?: Focus[] }> =
  ({ src, width, recW = 3200, recH = 2000, from = 0, still, focus = [] }) => {
    const live = React.useContext(LiveCtx), b = useBeat(), { fps } = useVideoConfig();
    const fr = focus.map(k => useCueFrame(k.at) ?? 0); // eslint-disable-line react-hooks/rules-of-hooks
    const sw = width * 0.9, sh = sw * (recH / recW), f = b ? b.f : 1e9;
    let cur = { x: 0, y: 0, w: recW }, prev = cur, t0 = -1e9;
    focus.forEach((k, i) => { if (f >= fr[i] - 4) { prev = cur; cur = k; t0 = fr[i] - 4; } });
    const p = interpolate(f, [t0, t0 + 22], [0, 1], { ...cl, easing: Easing.inOut(Easing.cubic) });
    const r = { x: prev.x + (cur.x - prev.x) * p, y: prev.y + (cur.y - prev.y) * p, w: prev.w + (cur.w - prev.w) * p };
    const s = recW / r.w, k = sw / recW;
    const media: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: sw, height: sh, maxWidth: "none", transformOrigin: "0 0",
      transform: `translate(${-r.x * k * s}px, ${-r.y * k * s}px) scale(${s})` };
    return (
      <div style={{ width, display: "flex", flexDirection: "column", alignItems: "center", filter: "drop-shadow(0 40px 60px rgba(0,0,0,0.45))" }}>
        <div style={{ width: sw + width * 0.04, padding: width * 0.02, paddingTop: width * 0.026, borderRadius: width * 0.028,
          background: "linear-gradient(180deg,#2b2a33,#16151c)", boxShadow: "inset 0 0 0 2px rgba(255,255,255,0.08)" }}>
          <div style={{ width: sw, height: sh, overflow: "hidden", borderRadius: width * 0.006, background: "#f7f6f2", position: "relative" }}>
            {live ? <OffthreadVideo src={staticFile(src)} startFrom={Math.round(from * fps)} muted style={media} />
              : still ? <Img src={staticFile(still)} style={media} /> : null}
          </div>
        </div>
        <div style={{ width, height: width * 0.03, borderRadius: `0 0 ${width * 0.04}px ${width * 0.04}px`,
          background: "linear-gradient(180deg,#c9c8cf,#8d8c96 60%,#5c5b64)" }} />
      </div>
    );
  };
