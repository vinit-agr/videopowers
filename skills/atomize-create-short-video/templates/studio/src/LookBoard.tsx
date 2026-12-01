/**
 * A preview of the style package before any clip is approved (`mk look <package>`): a hook frame, a stack frame
 * and a swatch board, drawn with the runtime's own parts and the package's look. A stand-in shape takes the
 * speaker's place; no footage is needed.
 */
import React from "react";
import { AbsoluteFill } from "remotion";
import { LOOK } from "./style";
import { CAPTIONS, GRAPHIC_SIZES, HOOK, STACK } from "./runtime/defaults";
import { hookRect } from "./runtime/geometry";
import { Icon } from "./runtime/kinetic";
import { Backdrop } from "./runtime/parts";

export type LookBoardProps = { board: "hook" | "stack" | "swatches"; icons?: string[] };

const Stand: React.FC<{ top: number }> = ({ top }) => (
  <div style={{ position: "absolute", left: 0, top, width: 1080, height: 1920 - top, overflow: "hidden", background: "linear-gradient(180deg, #3a3d44, #24262b)" }}>
    <div style={{ position: "absolute", left: 540 - 150, top: (1920 - top) * 0.12, width: 300, height: 360, borderRadius: "50%", background: "#5b5f68" }} />
    <div style={{ position: "absolute", left: 540 - 380, top: (1920 - top) * 0.12 + 400, width: 760, height: 900, borderRadius: "380px 380px 0 0", background: "#5b5f68" }} />
    <div style={{ position: "absolute", right: 24, top: 16, color: "#c9ccd3", fontFamily: LOOK.fonts.body, fontSize: 28 }}>speaker</div>
  </div>
);

const Caption: React.FC = () => {
  const words = ["what", "the", "speaker", "says"];
  const c = LOOK.captions;
  return (
    <div style={{ position: "absolute", left: 0, width: 1080, top: CAPTIONS.y - (c.size * CAPTIONS.lineHeight) / 2, textAlign: "center", fontFamily: c.family, fontWeight: c.weight,
      fontSize: c.size, lineHeight: CAPTIONS.lineHeight, textShadow: c.edge === "shadow" ? "0 2px 14px rgba(0,0,0,0.55)" : undefined }}>
      {words.map((w, i) => <span key={i} style={{ color: i === 2 ? c.active : c.color }}>{(i ? " " : "") + w}</span>)}
    </div>
  );
};

const HookFrame: React.FC = () => {
  const h = LOOK.hook;
  const lines = ["A sample hook title", "that lights one part"];
  const r = hookRect(lines.length, h.size, h.plate);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Stand top={0} />
      <div style={{ position: "absolute", left: r.x, top: r.y, width: r.w, display: "flex", justifyContent: "center" }}>
        <div style={{ fontFamily: h.family, fontWeight: h.weight, fontSize: h.size, lineHeight: HOOK.lineHeight, color: LOOK.ink, textAlign: "center",
          padding: h.plate ? "18px 28px" : 0, background: h.plate ? LOOK.panel : undefined, borderRadius: h.plate ? LOOK.radius : undefined }}>
          <div>{lines[0]}</div>
          <div>that lights <span style={{ color: LOOK.good }}>one part</span></div>
        </div>
      </div>
      <Caption />
    </AbsoluteFill>
  );
};

const StackFrame: React.FC<{ icons: string[] }> = ({ icons }) => {
  const s = GRAPHIC_SIZES;
  const P = STACK.panel, pad = STACK.slotPad;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", left: P.x + pad, top: P.y + pad, width: P.w - 2 * pad, height: P.h - 2 * pad, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", gap: s.gap }}>
        <div style={{ fontFamily: LOOK.fonts.display, fontWeight: LOOK.fonts.displayWeight, fontSize: 140, color: LOOK.good, lineHeight: 1 }}>38%</div>
        <div style={{ fontFamily: LOOK.fonts.body, fontWeight: 700, fontSize: s.label, color: LOOK.ink }}>a label at {s.label} px</div>
        <div style={{ display: "flex", gap: s.gap }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ width: 128, height: 128, borderRadius: LOOK.radius, background: LOOK.panel, border: LOOK.panelBorder !== "transparent" ? `${LOOK.strokeWidth}px solid ${LOOK.panelBorder}` : undefined,
              display: "flex", alignItems: "center", justifyContent: "center", opacity: i === 3 ? 0.4 : 1 }}>
              {icons[i] ? <Icon name={icons[i]} size={72} color={i === 1 ? LOOK.accent : LOOK.ink} /> : <div style={{ width: 56, height: 56, borderRadius: 999, background: i === 1 ? LOOK.accent : LOOK.muted }} />}
            </div>
          ))}
        </div>
        <div style={{ padding: "16px 28px", borderRadius: LOOK.radius, background: LOOK.panel, fontFamily: LOOK.fonts.body, fontWeight: 700, fontSize: s.label, color: LOOK.ink }}>
          a card with room around its text
        </div>
      </div>
      <Stand top={STACK.top} />
      <Caption />
    </AbsoluteFill>
  );
};

const Swatches: React.FC<{ icons: string[] }> = ({ icons }) => {
  const sw: [string, string | null][] = [["stage", LOOK.stage], ["panel", LOOK.panel], ["ink", LOOK.ink], ["muted", LOOK.muted], ["accent", LOOK.accent], ["good", LOOK.good], ["bad", LOOK.bad]];
  const t = { fontFamily: LOOK.fonts.body, color: LOOK.ink } as const;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", left: 90, top: 160, width: 900, display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ ...t, fontSize: 40, fontWeight: 700 }}>{LOOK.name}{LOOK.backdropCss ? " (backdrop: css)" : ""}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          {sw.map(([n, c]) => (
            <div key={n} style={{ width: 200, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ height: 120, borderRadius: LOOK.radius, background: c ?? "transparent", border: `2px dashed ${LOOK.muted}` }} />
              <div style={{ ...t, fontSize: 28 }}>{n}</div>
              <div style={{ ...t, fontSize: 24, color: LOOK.muted }}>{c ?? "none"}</div>
            </div>
          ))}
        </div>
        <div style={{ fontFamily: LOOK.fonts.display, fontWeight: LOOK.fonts.displayWeight, fontSize: 120, color: LOOK.ink, lineHeight: 1 }}>Display 120</div>
        <div style={{ fontFamily: LOOK.fonts.display, fontWeight: LOOK.fonts.displayWeight, fontSize: 48, color: LOOK.ink }}>Heading 48 px</div>
        <div style={{ ...t, fontSize: 40 }}>Body label 40 px, the smallest graphic text is 36</div>
        {icons.length ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
            {icons.slice(0, 12).map((n) => <Icon key={n} name={n} size={88} color={LOOK.ink} />)}
          </div>
        ) : <div style={{ ...t, fontSize: 32, color: LOOK.muted }}>no icons in assets/icons/</div>}
      </div>
    </AbsoluteFill>
  );
};

export const LookBoard: React.FC<LookBoardProps> = ({ board, icons = [] }) =>
  board === "hook" ? <HookFrame /> : board === "stack" ? <StackFrame icons={icons} /> : <Swatches icons={icons} />;
