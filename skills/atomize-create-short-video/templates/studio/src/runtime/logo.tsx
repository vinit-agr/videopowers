/**
 * Real logos in a graphic. A plan's moment lists what the speaker names in `named` ({name, file, source}); `apply`
 * copies each file into the studio (public/shorts/<id>/named/<file name>) and gives it a ready `src`. A graphic
 * draws one with
 *
 *   <Logo name="Example Corp" height={88} />
 *
 * The real file in its own colours: its aspect ratio kept (the height sets the size, the width follows), never
 * recoloured, filtered, cropped or redrawn. A name with no file draws nothing (the "named logos drawn" check warns).
 * Logos are accents at label scale: about 64 to 110 px tall (LOGO), never the hero.
 */
import React from "react";
import { Img, staticFile } from "remotion";

export type NamedFile = { name: string; src: string; source: string };

/** The short's named files (every moment's), provided by the graphic layer. */
export const NamedContext = React.createContext<NamedFile[]>([]);

/** A logo's height range, px at 1080 wide: an accent at label scale, never the hero. */
export const LOGO = { min: 64, max: 110 } as const;

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The named file for a name (case and punctuation do not matter), or null. */
export function findNamed(list: NamedFile[], name: string): NamedFile | null {
  return list.find((n) => key(n.name) === key(name)) ?? null;
}

export const Logo: React.FC<{
  /** The name exactly as in the plan's `named` (case and punctuation do not matter). */
  name: string;
  /** Height in px; clamped to LOGO.min to LOGO.max. */
  height: number;
  /** Layout only (position, margin, opacity). Never a filter or a colour: the logo keeps its own colours. */
  style?: Omit<React.CSSProperties, "filter" | "mixBlendMode" | "color" | "background" | "backgroundColor">;
}> = ({ name, height, style }) => {
  const list = React.useContext(NamedContext);
  const n = findNamed(list, name);
  if (!n) return null;
  const h = Math.min(LOGO.max, Math.max(LOGO.min, height));
  return (
    <Img
      src={staticFile(n.src)}
      alt={n.name}
      style={{ ...(style as React.CSSProperties), height: h, width: "auto", maxWidth: "none", objectFit: "contain", display: "block", filter: "none", mixBlendMode: "normal" }}
    />
  );
};
