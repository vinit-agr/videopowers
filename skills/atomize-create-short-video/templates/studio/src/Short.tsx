/**
 * One short: the stage, the speaker in its layout, the graphic slot, captions, the hook title, the ending, the
 * sound effects and the music.
 * mode "fill-check" draws only the graphic on the plain stage, for the balance check's stills.
 */
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { LOOK } from "./style";
import { stateAt } from "./runtime/geometry";
import { Backdrop, Captions, EndCard, EndCta, EndFade, EndNote, GraphicLayer, Hook, Music, SoundEffects, Speaker } from "./runtime/parts";
import type { Graphics } from "./runtime/slot";
import type { ShortData } from "./runtime/types";

/** mode "full" draws the short; "fill-check" only its graphics. source: the final's picture straight from the footage. */
export type ShortProps = { id: string; mode: "full" | "fill-check"; source?: boolean };

export const Short: React.FC<{ data: ShortData; graphics: Graphics; mode: ShortProps["mode"]; source?: boolean }> = ({ data, graphics, mode, source }) => {
  const frame = useCurrentFrame();
  const s = stateAt(data, frame);
  if (mode === "fill-check") {
    return (
      <AbsoluteFill style={{ background: LOOK.stage }}>
        <GraphicLayer s={s} data={data} graphics={graphics} frame={frame} check />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: LOOK.stage }}>
      <Backdrop />
      <Speaker sp={s.speaker} data={data} source={source} />
      <GraphicLayer s={s} data={data} graphics={graphics} frame={frame} />
      {s.fade && s.fade.speaker.visible ? <Speaker sp={s.fade.speaker} data={data} source={source} opacity={1 - s.fade.k} muted /> : null}
      <EndCard s={s} data={data} frame={frame} />
      <Captions s={s} pages={data.pages} frame={frame} />
      <Hook s={s} data={data} frame={frame} />
      <EndCta s={s} data={data} />
      <EndNote s={s} data={data} />
      <EndFade data={data} frame={frame} />
      <SoundEffects data={data} />
      <Music data={data} />
    </AbsoluteFill>
  );
};
