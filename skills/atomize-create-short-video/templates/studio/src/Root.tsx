import React from "react";
import { Composition, Folder } from "remotion";
import { loadStyleFonts } from "./style";
import { Short, ShortProps } from "./Short";
import { SHORTS } from "./shorts";
import { CANVAS } from "./runtime/defaults";
import { LookBoard, LookBoardProps } from "./LookBoard";

loadStyleFonts();

const ById: React.FC<ShortProps> = ({ id, mode, source }) => {
  const entry = SHORTS.find((x) => x.data.id === id);
  if (!entry) return null;
  return <Short data={entry.data} graphics={entry.graphics} mode={mode} source={source} />;
};

export const Root: React.FC = () => (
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
