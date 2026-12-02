/**
 * The runtime's own parts: backdrop, speaker, captions, hook title, call to action, graphic slots and sound.
 * Look values come from LOOK (style.ts); sizes from defaults.ts. Clips never edit this file.
 */
import React from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { LOOK, StyleBackdrop } from "../style";
import { CANVAS, CAPTIONS, END, GRAPHIC_SIZES, HOOK, LAYOUT, STACK } from "./defaults";
import { activeWord, captionRect, ctaRect, ease, endFadeAt, endVolumeAt, FrameState, holdAt, hookRect, inset, mediaFit, noteRect } from "./geometry";
import { calm, easeOut, GraphicProps, Graphics, momentOn, phraseFrame, stretchMoments } from "./slot";
import { NamedContext, NamedFile } from "./logo";
import { musicGainAt, musicSegments, segmentWeight } from "./sound";
import type { CaptionPage, Moment, ShortData } from "./types";

/** B-roll in its box: cover fit with the plan's focus kept in frame, an optional zoom on it and a gentle lift. */
function mediaStyle(m: NonNullable<Moment["media"]>, box: { w: number; h: number }): React.CSSProperties {
  const f = mediaFit(m, box);
  return {
    objectFit: "cover", objectPosition: f.position,
    ...(f.zoom > 1 ? { transform: `scale(${f.zoom})`, transformOrigin: f.origin } : {}),
    ...(f.brightness > 1 ? { filter: `brightness(${f.brightness.toFixed(3)})` } : {}),
  };
}

/**
 * The stage behind everything, edge to edge (the whole frame; the stack's stage area x 0 to 1080, y 0 to 1020 at
 * rest): the style package's own `Backdrop` component (parts.tsx) when it has one, else SHORTS.backdrop's CSS
 * (a gradient), else a grid or the flat stage colour. The checks never see it: they render the graphics alone
 * on the flat stage colour (TOKENS.stage), which is also the end fade's colour.
 */
export const Backdrop: React.FC = () => {
  const frame = useCurrentFrame();
  if (StyleBackdrop) return <AbsoluteFill style={{ background: LOOK.stage }}><StyleBackdrop width={CANVAS.w} height={CANVAS.h} frame={frame} /></AbsoluteFill>;
  if (LOOK.backdropCss) return <AbsoluteFill style={{ background: LOOK.stage }}><AbsoluteFill style={{ background: LOOK.backdropCss }} /></AbsoluteFill>;
  if (LOOK.backdrop !== "grid") return <AbsoluteFill style={{ background: LOOK.stage }} />;
  const c = LOOK.gridCell;
  return (
    <AbsoluteFill
      style={{
        background: LOOK.stage,
        backgroundImage: `linear-gradient(${LOOK.panel} 1px, transparent 1px), linear-gradient(90deg, ${LOOK.panel} 1px, transparent 1px)`,
        backgroundSize: `${c}px ${c}px`,
        backgroundPosition: `${(CANVAS.w / 2) % c}px 0px`,
      }}
    />
  );
};

type SpeakerBox = FrameState["speaker"];

/**
 * The speaker in its layout. Drafts read the cut (data.video, one file with the sound). With `source` (the
 * final), the picture comes straight from the source footage span by span (data.source), so the final is one
 * encode from source; the sound then comes from the cut, which carries the joins' fades and the loudness.
 */
export const Speaker: React.FC<{ sp: SpeakerBox; data: ShortData; source?: boolean; opacity?: number; muted?: boolean }> =
  ({ sp, data, source, opacity = 1, muted }) => {
    const { win, place, radius } = sp;
    const r = radius * LOOK.radius;
    const border = LOOK.panelBorder !== "transparent" && radius > 0 ? `${LOOK.strokeWidth}px solid ${LOOK.panelBorder}` : undefined;
    const style: React.CSSProperties = {
      position: "absolute", left: place.x - win.x, top: place.y - win.y,
      width: data.video.w * place.scale, height: data.video.h * place.scale, maxWidth: "none",
    };
    const fromSource = Boolean(source && data.source && data.source.spans.length);
    // a join's dissolve or a clear frame over black (from the cut): the same in the draft and the final
    const hold = holdAt(data, useCurrentFrame());
    return (
      <>
        <div
          style={{
            position: "absolute", left: win.x, top: win.y, width: win.w, height: win.h, overflow: "hidden",
            borderRadius: r, border, opacity: sp.visible ? opacity : 0,
          }}
        >
          {fromSource ? data.source!.spans.map((x, i) => (
            <Sequence key={i} from={x.out} durationInFrames={x.frames} layout="none">
              <OffthreadVideo muted src={staticFile(data.source!.src)} trimBefore={Math.round(x.at * data.fps)} style={style} />
            </Sequence>
          )) : <OffthreadVideo muted={muted || fromSource} src={staticFile(data.video.src)} style={style} />}
          {hold && !muted ? <Img src={staticFile(hold.src)} style={{ ...style, opacity: hold.opacity }} /> : null}
        </div>
        {fromSource && !muted ? <Audio src={staticFile(data.video.src)} /> : null}
      </>
    );
  };

function toneColor(tone: "good" | "bad" | null): string {
  if (tone === "good") return LOOK.good;
  if (tone === "bad") return LOOK.bad ?? LOOK.captions.color;
  return LOOK.captions.color;
}

/**
 * Captions in their one fixed place. Karaoke (the default): white text, the word being spoken in the style's
 * active colour, nothing else coloured. Keywords mode: only the plan's highlights are coloured.
 */
export const Captions: React.FC<{ s: FrameState; pages: CaptionPage[]; frame: number }> = ({ s, pages, frame }) => {
  const page = pages.find((p) => frame >= p.from && frame < p.to);
  if (!page) return null;
  const cap = LOOK.captions;
  const lit = cap.mode === "karaoke" ? activeWord(page.words, frame) : -1;
  let width = page.width;
  try {
    width = measureText({ text: page.text, fontFamily: cap.family, fontSize: cap.size, fontWeight: cap.weight }).width;
  } catch {
    /* the estimate stands */
  }
  const scale = Math.max(CAPTIONS.minScale, Math.min(1, CAPTIONS.maxWidth / Math.max(1, width)));
  const size = cap.size * scale;
  const rect = captionRect(s, Math.min(width * scale, CAPTIONS.maxWidth), size);
  const plate = cap.edge === "plate";
  return (
    <div
      style={{
        position: "absolute", left: rect.x - (plate ? 18 : 0), top: rect.y - (plate ? 8 : 0),
        width: rect.w + (plate ? 36 : 0), textAlign: "center", whiteSpace: "nowrap",
        fontFamily: cap.family, fontWeight: cap.weight, fontSize: size, lineHeight: CAPTIONS.lineHeight,
        textShadow: cap.edge === "shadow" ? "0 2px 14px rgba(0,0,0,0.55)" : undefined,
        background: plate ? LOOK.panel : undefined, borderRadius: plate ? LOOK.radius / 2 : undefined,
        padding: plate ? "8px 18px" : undefined,
      }}
    >
      {page.words.map((w, i) => (
        <span key={i} style={{ color: cap.mode === "karaoke" ? (i === lit ? cap.active : cap.color) : toneColor(w.tone) }}>{(i ? " " : "") + w.text}</span>
      ))}
    </div>
  );
};

function accentSplit(text: string, accent: string): { t: string; on: boolean }[] {
  if (!accent) return [{ t: text, on: false }];
  const i = text.toLowerCase().indexOf(accent.toLowerCase());
  if (i < 0) return [{ t: text, on: false }];
  return [
    { t: text.slice(0, i), on: false },
    { t: text.slice(i, i + accent.length), on: true },
    { t: text.slice(i + accent.length), on: false },
  ];
}

export const Hook: React.FC<{ s: FrameState; data: ShortData; frame: number }> = ({ s, data, frame }) => {
  if (!s.hook) return null;
  const h = LOOK.hook;
  const rect = hookRect(data.hook.lines.length, h.size, h.plate);
  const settleAt = h.settleAfterSec > 0 ? h.settleAfterSec * data.fps : Infinity;
  const k = frame >= settleAt ? ease(Math.min(1, (frame - settleAt) / (0.4 * data.fps))) : 0;
  const scale = 1 + (h.settleScale - 1) * k;
  return (
    <div
      style={{
        position: "absolute", left: rect.x, top: rect.y, width: rect.w, display: "flex", justifyContent: "center",
        opacity: s.hook.opacity, transform: `scale(${scale})`, transformOrigin: "50% 0%",
      }}
    >
      <div
        style={{
          fontFamily: h.family, fontWeight: h.weight, fontSize: h.size, lineHeight: HOOK.lineHeight,
          color: LOOK.ink, textAlign: "center", padding: h.plate ? "18px 28px" : 0,
          background: h.plate ? LOOK.panel : undefined, borderRadius: h.plate ? LOOK.radius : undefined,
          textShadow: !h.plate && LOOK.captions.edge === "shadow" ? "0 2px 14px rgba(0,0,0,0.55)" : undefined,
        }}
      >
        {data.hook.lines.map((line, li) => (
          <div key={li}>
            {accentSplit(line, data.hook.accent).map((p, i) => (
              <span key={i} style={{ color: p.on ? LOOK.good : LOOK.ink }}>{p.t}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * The note ending: one very small, quiet line in the muted colour with a tiny arrow pointing down (to the description below), right-aligned at the bottom of
 * the graphics stage (or just above the captions full screen), fading in for the last seconds. Not a card: the
 * last graphic stays.
 */
export const EndNote: React.FC<{ s: FrameState; data: ShortData }> = ({ s, data }) => {
  if (!s.note || data.end.mode !== "note") return null;
  const r = noteRect(data.end.line.length, s.note.stack);
  const size = END.noteSize;
  return (
    <div style={{ position: "absolute", left: r.x - 200, top: r.y, width: r.w + 200, height: r.h, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8,
      opacity: s.note.opacity * 0.9, fontFamily: LOOK.fonts.body, fontWeight: 600, fontSize: size, lineHeight: 1, color: LOOK.muted, whiteSpace: "nowrap" }}>
      <span>{data.end.line}</span>
      <svg width={size * 0.8} height={size * 0.8} viewBox="0 0 20 20"><path d="M10 4 V15 M5 10.5 L10 15.5 L15 10.5" fill="none" stroke={LOOK.muted} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
  );
};

export const EndCta: React.FC<{ s: FrameState; data: ShortData }> = ({ s, data }) => {
  if (!s.cta || data.end.mode !== "cta") return null;
  const size = LOOK.hook.size;
  const rect = ctaRect(size, Boolean(data.end.sub));
  const card = LOOK.endCard.mode === "card";
  return (
    <div style={{ position: "absolute", left: rect.x, top: rect.y, width: rect.w, display: "flex", justifyContent: "center", opacity: s.cta.opacity }}>
      <div
        style={{
          textAlign: "center", padding: "18px 30px", background: card ? LOOK.panel : undefined,
          borderRadius: card ? LOOK.radius : undefined,
        }}
      >
        <div style={{ fontFamily: LOOK.fonts.display, fontWeight: LOOK.fonts.displayWeight, fontSize: size, lineHeight: HOOK.lineHeight, color: LOOK.ink }}>
          {data.end.line}
        </div>
        {data.end.sub ? (
          <div style={{ fontFamily: LOOK.fonts.body, fontWeight: 600, fontSize: size * 0.62, color: LOOK.muted, marginTop: 6 }}>
            {data.end.sub}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * The thumbnail ending: in the end card stretch (layout "card", moment "end") the long video's real thumbnail
 * rises into the panel above the speaker's card, with one line under it. The speaker stays on screen below.
 */
export const EndCard: React.FC<{ s: FrameState; data: ShortData; frame: number }> = ({ s, data, frame }) => {
  if (data.end.mode !== "thumbnail" || !s.panel || s.panel.moment !== "end" || s.panel.rect.h <= 0) return null;
  const full = s.panel.full;
  const clip = s.panel.rect;
  const size = Math.round(LOOK.hook.size * 0.9);
  const text = 28 + size * HOOK.lineHeight + (data.end.sub ? size * 0.62 * 1.3 + 6 : 0);
  // the thumbnail as wide as the panel allows, its line and sub-line still inside (the stack's stage is shorter)
  const w = Math.round(Math.min(full.w * END.thumbnailWidth, ((full.h - text - 8) * 16) / 9));
  const h = Math.round((w * 9) / 16);
  const block = h + text;
  const rise = 1 - ease(Math.min(1, Math.max(0, (frame - data.end.from) / Math.max(1, Math.round(0.6 * data.fps)))));
  const top = full.y + Math.max(0, (full.h - block) / 2) + rise * 80;
  return (
    <div style={{ position: "absolute", left: clip.x, top: clip.y, width: clip.w, height: clip.h, overflow: "hidden", opacity: s.panel.opacity }}>
      <div style={{ position: "absolute", left: full.x + (full.w - w) / 2 - clip.x, top: top - clip.y, width: w, textAlign: "center" }}>
        {data.end.image ? (
          <Img src={staticFile(data.end.image)} style={{ width: w, height: h, objectFit: "cover", borderRadius: LOOK.radius, display: "block" }} />
        ) : null}
        <div style={{ marginTop: 28, fontFamily: LOOK.fonts.display, fontWeight: LOOK.fonts.displayWeight, fontSize: size, lineHeight: HOOK.lineHeight, color: LOOK.ink }}>
          {data.end.line}
        </div>
        {data.end.sub ? (
          <div style={{ fontFamily: LOOK.fonts.body, fontWeight: 600, fontSize: size * 0.62, color: LOOK.muted, marginTop: 6 }}>{data.end.sub}</div>
        ) : null}
      </div>
    </div>
  );
};

const Placeholder: React.FC<GraphicProps> = ({ box, moment, look }) => (
  <AbsoluteFill
    style={{
      width: box.w, height: box.h, border: `${look.strokeWidth}px dashed ${look.muted}`, borderRadius: look.radius,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 40, boxSizing: "border-box",
      color: look.muted, fontFamily: look.fonts.body, fontSize: 40, textAlign: "center",
    }}
  >
    {`placeholder ${moment.id}: ${moment.idea}`}
  </AbsoluteFill>
);

/**
 * The graphics of the current stretch. Inside a stretch of the split layout the moments carry over: the optional
 * `stage` stays for the whole stretch, a moment holds until the next opens, and the next crossfades in over it
 * (LAYOUT.momentFadeSec) with no empty frame. A full-screen b-roll moment covers the frame; the voice continues.
 * In a stack, a moment with `media` fills the whole top above the speaker's window (s.broll), edge to edge, with
 * the same crossfade; the stage keeps running under it.
 */
export const GraphicLayer: React.FC<{ s: FrameState; data: ShortData; graphics: Graphics; frame: number; check?: boolean }> =
  ({ s, data, graphics, frame, check }) => {
    if (!s.panel || s.panel.opacity <= 0 || s.panel.rect.h <= 0 || !s.graphics || s.graphics.opacity <= 0) return null;
    // the stretch whose graphics show: this layout's, or (stack) the one the speaker is moving out of or the end card follows
    const seg = s.graphics.seg;
    const layout = seg.layout;
    const list = stretchMoments(data.moments, seg);
    const fadeF = Math.max(1, Math.round(LAYOUT.momentFadeSec * data.fps));
    const on = momentOn(list, frame, fadeF);
    const m = on.cur;
    if (!m) return null;
    const clip = s.panel.rect;
    const ids = list.map((x) => x.id);
    if (m.media && (layout === "broll" || layout === "graphic")) {
      return (
        <AbsoluteFill style={{ background: LOOK.stage }}>
          <Sequence from={seg.from} layout="none">
            <OffthreadVideo muted src={staticFile(m.media.src)} trimBefore={m.media.trimBefore}
              style={{ width: CANVAS.w, height: CANVAS.h, ...mediaStyle(m.media, { w: CANVAS.w, h: CANVAS.h }) }} />
          </Sequence>
        </AbsoluteFill>
      );
    }
    const box = inset(s.panel.full, layout === "stack" ? STACK.slotPad : LAYOUT.slotPad);
    const namedOf = (xs: Moment[]): NamedFile[] => xs.flatMap((y) => (y.named || []).filter((n) => n.src).map((n) => ({ name: n.name, src: n.src!, source: n.source })));
    const allNamed = namedOf(data.moments);
    const propsFor = (x: Moment, origin: number, named: NamedFile[] = namedOf([x])): GraphicProps => {
      const local = frame - origin;
      const at = (key: string) => {
        if (key in x.builds) return x.builds[key] - origin;
        const f = phraseFrame(data.words, key, x.from - data.fps * 2);
        return f < 0 ? 0 : f - origin;
      };
      const enter = (k: string | number, sec = LOOK.motion.enterSec) => {
        const start = typeof k === "number" ? k : at(k);
        return easeOut((local - start) / Math.max(1, sec * data.fps));
      };
      const index = Math.max(0, ids.indexOf(x.id));
      const landOn = (k: string | number, sec = 0.5) => {
        const end = typeof k === "number" ? k : at(k);
        const n = Math.max(1, sec * data.fps);
        return Math.min(1, Math.max(0, (local - (end - n)) / n));
      };
      const countUp = (value: number, k: string | number, decimals = 0, sec = 0.5) =>
        (value * calm(landOn(k, sec))).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      return {
        box: { w: box.w, h: box.h }, frame: local, fps: data.fps, moment: x, look: LOOK, sizes: GRAPHIC_SIZES, at, enter, landOn, countUp,
        words: data.words.map((w) => ({ ...w, from: w.from - origin, to: w.to - origin })),
        wordFrames: (phrase: string) => {
          const f = phraseFrame(data.words, phrase, x.from - data.fps * 2);
          if (f < 0) return [];
          const i = data.words.findIndex((w) => w.from === f);
          const n = phrase.split(/\s+/).filter(Boolean).length;
          return data.words.slice(i, i + n).map((w) => w.from - origin);
        },
        stretch: { ids, index, prev: ids[index - 1] ?? null, next: ids[index + 1] ?? null, frame: frame - seg.from },
        named,
      };
    };
    const draw = (x: Moment) => {
      // the stack's b-roll fills the whole top (below), not the stage's box
      if (x.media && layout === "stack") return null;
      if (x.media) {
        return (
          <Sequence from={x.open ?? x.from} layout="none">
            <OffthreadVideo muted src={staticFile(x.media.src)} trimBefore={x.media.trimBefore}
              style={{ width: "100%", height: "100%", borderRadius: LOOK.radius, ...mediaStyle(x.media, { w: box.w, h: box.h }) }} />
          </Sequence>
        );
      }
      const G = graphics[x.id] ?? Placeholder;
      return <G {...propsFor(x, x.open ?? x.from)} />;
    };
    const Stage = layout === "card" || layout === "stack" ? graphics.stage : undefined;
    const layer: React.CSSProperties = { position: "absolute", inset: 0 };
    return (
      <>
        {layout === "graphic" && !check ? <Backdrop /> : null}
        <div style={{ position: "absolute", left: clip.x, top: clip.y, width: clip.w, height: clip.h, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: box.x - clip.x, top: box.y - clip.y, width: box.w, height: box.h, overflow: "hidden", opacity: s.panel.opacity * s.graphics.opacity }}>
            <NamedContext.Provider value={allNamed}>
              {Stage ? <div style={layer}><Stage {...propsFor({ ...list[0], builds: Object.assign({}, ...list.map((x) => x.builds)) }, seg.from, namedOf(list))} moment={m} /></div> : null}
              {on.prev ? <div style={{ ...layer, opacity: 1 - on.k }}>{draw(on.prev)}</div> : null}
              <div style={{ ...layer, opacity: on.k }}>{draw(m)}</div>
            </NamedContext.Provider>
          </div>
        </div>
        {s.broll && !check ? <StackBroll s={s} data={data} /> : null}
      </>
    );
  };

/**
 * The stack's b-roll: the footage of a stack moment with `media` over the whole top of the frame (s.broll.rect: x 0
 * to 1080, y 0 to the speaker window's top), edge to edge, no rounded box, cropped with the plan's focus, zoom,
 * lift and start_s, fading in and out with the moments' crossfade. Never over the speaker's window.
 */
export const StackBroll: React.FC<{ s: FrameState; data: ShortData }> = ({ s, data }) => {
  if (!s.broll) return null;
  const r = s.broll.rect;
  return (
    <div style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, overflow: "hidden" }}>
      {s.broll.shots.map((shot) => {
        const m = data.moments.find((x) => x.id === shot.moment);
        if (!m?.media) return null;
        // laid out on the full area at rest (1080x1020), so the crop does not change while the move uncovers it
        return (
          <div key={m.id} style={{ position: "absolute", left: 0, top: 0, width: CANVAS.w, height: STACK.top, opacity: shot.opacity, overflow: "hidden" }}>
            <Sequence from={m.open ?? m.from} layout="none">
              <OffthreadVideo muted src={staticFile(m.media.src)} trimBefore={m.media.trimBefore}
                style={{ width: CANVAS.w, height: STACK.top, ...mediaStyle(m.media, { w: CANVAS.w, h: STACK.top }) }} />
            </Sequence>
          </div>
        );
      })}
    </div>
  );
};

export const SoundEffects: React.FC<{ data: ShortData }> = ({ data }) => (
  <>
    {data.sfx.map((x, i) => (
      <Sequence key={i} from={x.at} layout="none">
        <Audio src={staticFile(x.src)} volume={(f: number) => x.volume * endVolumeAt(data, x.at + f)} />
      </Sequence>
    ))}
  </>
);

/**
 * The one music track under the speech (data.music): played from its trim, looped with a crossfade when the file
 * is shorter than the short, ducked under the words and lifted in the pauses, faded in at the start and out with
 * the close (runtime/sound.ts holds the curve, so the checks measure what plays).
 */
export const Music: React.FC<{ data: ShortData }> = ({ data }) => {
  const m = data.music;
  if (!m) return null;
  return (
    <>
      {musicSegments(m, data.durationInFrames).map((sg, i) => (
        <Sequence key={i} from={sg.from} durationInFrames={sg.frames} layout="none">
          <Audio src={staticFile(m.src)} trimBefore={sg.trim}
            volume={(f: number) => musicGainAt(data, sg.from + f) * segmentWeight(sg, f)} />
        </Sequence>
      ))}
    </>
  );
};

/**
 * The close on picture: over the last few frames (data.end.fade) the whole frame eases to the stage colour, so
 * the short settles instead of stopping dead. Not black, not a card; the stage colour is the frame's own
 * background, so a platform's replay opens from it. None on a loop.
 */
export const EndFade: React.FC<{ data: ShortData; frame: number }> = ({ data, frame }) => {
  const k = endFadeAt(data, frame);
  if (k <= 0) return null;
  return <AbsoluteFill style={{ background: LOOK.stage, opacity: k }} />;
};
