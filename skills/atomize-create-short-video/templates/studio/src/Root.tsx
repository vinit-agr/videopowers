import React from "react";
import { Composition, Folder } from "remotion";
import { loadStyleFonts } from "./style";
import { Short, ShortProps } from "./Short";
import type { Graphics } from "./runtime/slot";
import type { ShortData } from "./runtime/types";
import { CANVAS } from "./runtime/defaults";
import { LookBoard, LookBoardProps } from "./LookBoard";

loadStyleFonts();

export type ShortEntry = { data: ShortData; graphics: Graphics };

/**
 * The root for a set of shorts: src/index.ts passes every short (the studio), the toolkit's render entries
 * (src/entries/) only the shorts being rendered, so one short's broken graphics never break another's render.
 */
export const makeRoot = (SHORTS: ShortEntry[]): React.FC => {
  const ById: React.FC<ShortProps> = ({ id, mode, source }) => {
    const entry = SHORTS.find((x) => x.data.id === id);
    if (!entry) return null;
    return <Short data={entry.data} graphics={entry.graphics} mode={mode} source={source} />;
  };
  const Root: React.FC = () => (
    <>
    <Composition id="look" component={LookBoard} durationInFrames={1} fps={CANVAS.fps} width={CANVAS.w} height={CANVAS.h}
      defaultProps={{ board: "swatches" } as LookBoardProps} />
    <Folder name="shorts">
      {SHORTS.map(({ data }) => (
        <Composition
          key={data.id}
          id={`short-${data.id}`}
          component={ById}
          durationInFrames={data.durationInFrames}
          fps={data.fps}
          width={CANVAS.w}
          height={CANVAS.h}
          defaultProps={{ id: data.id, mode: "full" as const }}
        />
      ))}
    </Folder>
    </>
  );
  return Root;
};
