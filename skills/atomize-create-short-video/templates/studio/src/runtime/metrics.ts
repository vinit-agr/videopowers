/**
 * A font-independent estimate of how wide a line of text is. It errs wide (bold sans), so a caption the
 * toolkit pages as fitting will fit; the runtime measures the real font and shrinks a line only when needed.
 * Pure module, shared by the runtime and the toolkit.
 */

const NARROW = new Set([..."iljtfrI.,;:'!|()[]` "]);
const WIDE = new Set([..."mwMWOQ@%&"]);

export function charWidth(ch: string): number {
  if (ch === " ") return 0.28;
  if (NARROW.has(ch)) return 0.33;
  if (WIDE.has(ch)) return 0.92;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[0-9$€£]/.test(ch)) return 0.62;
  return 0.58;
}

/** Estimated width in px of `text` at `size` px, for a bold sans; `weight` above 700 adds a little. */
export function estimateWidth(text: string, size: number, weight = 800): number {
  const bold = weight >= 700 ? 1.04 : 1;
  let w = 0;
  for (const ch of text) w += charWidth(ch);
  return Math.ceil(w * size * bold);
}

/** Lines `text` needs at `size` within `maxWidth`, wrapping at spaces. */
export function wrapLines(text: string, size: number, maxWidth: number, weight = 800): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && estimateWidth(next, size, weight) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
