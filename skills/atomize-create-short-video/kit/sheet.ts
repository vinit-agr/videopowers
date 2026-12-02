/**
 * What the stills sheet shows and what `apply` prints about a short's layout. Pure: tested.
 *
 * The sheet covers the whole short with no cap: the hook, every graphic once open, every build, every graphic built,
 * every b-roll shot (its start, middle and end), every return to the speaker, every framing step, the call to action and the last frame.
 */
import fs from "node:fs";
import path from "node:path";
import { LIMITS } from "../templates/studio/src/runtime/defaults";
import { budgetChanges, moveFrames, stretchMoments } from "../templates/studio/src/runtime/geometry";
import type { ShortData } from "../templates/studio/src/runtime/types";

export type KeyFrame = { frame: number; label: string };

export function keyFrames(d: Pick<ShortData, "fps" | "moments" | "layouts" | "framing" | "end" | "durationInFrames">): KeyFrame[] {
  const fps = d.fps;
  const last = d.durationInFrames - 1;
  // must: never dropped when two frames fall close together
  const out: (KeyFrame & { must?: boolean })[] = [{ frame: Math.round(0.5 * fps), label: "hook", must: true }];
  for (const seg of d.layouts) {
    if (seg.layout === "speaker" || seg.moment === "end") continue;
    const list = stretchMoments(d.moments, seg);
    list.forEach((m, k) => {
      const open = m.open ?? m.from;
      const end = k + 1 < list.length ? (list[k + 1].open ?? list[k + 1].from) : seg.to;
      if (m.layout === "broll" || m.media) {
        // the start, the middle and the end of the shot: footage moves (a push-in, a pan), so one frame cannot show the crop
        out.push({ frame: open + Math.round(0.5 * fps), label: `${m.id} b-roll`, must: true });
        if (end - open >= 2 * fps) {
          out.push({ frame: Math.round((open + end) / 2), label: `${m.id} b-roll middle`, must: true });
          out.push({ frame: end - Math.round(0.3 * fps), label: `${m.id} b-roll end`, must: true });
        }
        return;
      }
      // the first element in, past the first word
      out.push({ frame: Math.max(open + Math.round(LIMITS.mainInSec * fps), m.from + Math.round(0.3 * fps)), label: `${m.id} open`, must: true });
      for (const [key, f] of Object.entries(m.builds)) out.push({ frame: f + Math.round(0.6 * fps), label: `${m.id} ${key}` });
      out.push({ frame: Math.max(m.from, end - Math.round(0.5 * fps)), label: `${m.id} built`, must: true });
    });
  }
  const mv = moveFrames(fps);
  d.layouts.forEach((l, i) => {
    const prev = d.layouts[i - 1];
    if (!prev) return;
    // the stack's move: halfway, and settled
    if (l.layout === "stack" && prev.layout !== "stack") {
      out.push({ frame: l.from + Math.round(mv / 2), label: "move", must: true });
      out.push({ frame: l.from + mv + 1, label: "stack", must: true });
    } else if (l.layout === "speaker" && prev.layout === "stack") {
      out.push({ frame: l.from + Math.round(mv / 2), label: "move back", must: true });
      out.push({ frame: l.from + mv + 1, label: "speaker" });
    } else if (l.layout === "speaker") out.push({ frame: l.from + 2, label: "speaker" });
  });
  for (const fr of d.framing) out.push({ frame: fr.at + 2, label: `framing ${fr.zoom}` });
  if (d.end.mode === "cta") out.push({ frame: d.end.from + Math.round(0.6 * fps), label: "call to action", must: true });
  if (d.end.mode === "thumbnail") out.push({ frame: d.end.from + Math.round(0.8 * fps), label: "end card", must: true });
  if (d.end.mode === "note") out.push({ frame: d.end.from + Math.round(1.0 * fps), label: "end note", must: true });
  // with the close's ease to the stage colour, the last frame is the stage itself: show the frame before the fade
  const fade = Math.max(0, Math.round(d.end.fade ?? 0));
  out.push(fade > 1 ? { frame: Math.max(0, last - fade), label: "last frame (then the frame eases out)", must: true }
    : { frame: last, label: d.end.mode === "loop" ? "last frame (loops)" : "last frame", must: true });
  const inRange = out.filter((x) => x.frame >= 0 && x.frame <= last).sort((a, b) => a.frame - b.frame || Number(Boolean(b.must)) - Number(Boolean(a.must)));
  // frames closer than 4 frames apart show the same picture: keep one, the must-have when there is one
  const kept: (KeyFrame & { must?: boolean })[] = [];
  for (const x of inRange) {
    const prev = kept[kept.length - 1];
    if (prev && x.frame - prev.frame < 4) {
      if (x.must && !prev.must) kept[kept.length - 1] = x;
      continue;
    }
    kept.push(x);
  }
  return kept.map(({ frame, label }) => ({ frame, label }));
}

/** The layout as `apply` prints it: each stretch, the framing steps and when the hook leaves. */
export function layoutReport(d: Pick<ShortData, "fps" | "layouts" | "moments" | "framing" | "hook" | "end" | "durationInFrames"> & { words?: ShortData["words"] }): string[] {
  const t = (f: number) => `${(f / d.fps).toFixed(2)}`;
  const lines = d.layouts.map((l) => {
    const m = l.moment ? d.moments.find((x) => x.id === l.moment) : null;
    const inside = l.layout === "speaker" || l.moment === "end" ? [] : d.moments.filter((x) => x.layout === l.layout && x.from >= l.from && x.from < l.to && x.id !== l.moment);
    const more = inside.length ? `; then ${inside.map((x) => `${x.id} crossfades in ${t(x.open ?? x.from)} s, first word ${t(x.from)} s`).join("; ")}` : "";
    const extra = m ? ` (${m.id}: panel opens ${t(m.open ?? m.from)} s, first word ${t(m.from)} s${Object.keys(m.builds).length ? `, builds ${Object.entries(m.builds).map(([k, f]) => `"${k}" ${t(f)}`).join(", ")}` : ""}${more})` : "";
    return `${l.layout.padEnd(7)} ${t(l.from)}-${t(l.to)} s${extra}`;
  });
  const changes = budgetChanges(d).length;
  if (d.layouts.some((l) => l.layout === "stack")) {
    const mv = moveFrames(d.fps);
    d.layouts.forEach((l, i) => {
      const prev = d.layouts[i - 1];
      if (prev && l.layout === "stack" && prev.layout !== "stack") lines.push(`move into the stack ${t(l.from)}-${t(l.from + mv)} s (speaker to the bottom, full width)`);
      if (prev && l.layout === "speaker" && prev.layout === "stack") lines.push(`move back to full screen ${t(l.from)}-${t(l.from + mv)} s`);
    });
  }
  const shots = d.layouts.filter((l) => l.layout === "broll").length;
  const endCard = d.layouts.some((l) => l.moment === "end");
  lines.push(`layout changes: ${changes} between the speaker and the graphics (${d.layouts.some((l) => l.layout === "stack") ? "each one smooth move" : "each a clean cut"}), about ${(changes / Math.max(1, d.durationInFrames / d.fps / 30)).toFixed(1)} per 30 s` +
    `${shots ? `; ${shots} b-roll shot(s), counted on their own` : ""}${endCard ? "; the end card not counted" : ""}`);
  lines.push(`hook ${t(d.hook.from)}-${t(d.hook.to)} s`);
  lines.push(d.framing.length ? `framing steps: ${d.framing.map((f) => `${t(f.at)} s x${f.zoom}`).join(", ")}` : "framing steps: none");
  lines.push(d.end.mode === "cta" ? `call to action ${t(d.end.from)}-${t(d.durationInFrames)} s`
    : d.end.mode === "thumbnail" ? `end card (thumbnail, "${d.end.line}") ${t(d.end.from)}-${t(d.durationInFrames)} s`
    : d.end.mode === "note" ? `end note ("${d.end.line}", small, bottom right of the stage) ${t(d.end.from)}-${t(d.durationInFrames)} s; the last graphic stays`
    : `ends as a loop at ${t(d.durationInFrames)} s`);
  const lastTo = d.words?.length ? d.words[d.words.length - 1].to : null;
  if (lastTo !== null) {
    lines.push(`close: ${((d.durationInFrames - lastTo) / d.fps).toFixed(2)} s of the speaker after the last word, the sound fading out` +
      `${d.end.fade ? `, the frame easing to the stage colour over the last ${((d.end.fade ?? 0) / d.fps).toFixed(2)} s` : ""}`);
  }
  return lines;
}

/** The next stills version from the names in the stills folders: "v1" when none, else one past the highest sheet-vN. */
export function nextStillsTag(names: string[]): string {
  const vs = names.map((n) => /^(?:sheet-)?v(\d+)(?:\.jpg)?$/.exec(n)).filter(Boolean).map((m) => Number(m![1]));
  return `v${(vs.length ? Math.max(...vs) : 0) + 1}`;
}

/**
 * One version per round across every short: after a stills run for some shorts only, each other short of the
 * run gets its newest numbered sheet carried to the same version (unchanged), so the stills stop shows one
 * version for all ("v10, v10, v10", not "v9, v9, v10"). Returns what was carried.
 */
export function carrySheets(mk: string, others: string[], tag: string): { id: string; from: string }[] {
  const out: { id: string; from: string }[] = [];
  if (!/^v\d+$/.test(tag)) return out;
  for (const id of others) {
    const dir = path.join(mk, id, "stills");
    if (!fs.existsSync(dir) || fs.existsSync(path.join(dir, `sheet-${tag}.jpg`))) continue;
    const vs = fs.readdirSync(dir).map((n) => /^sheet-v(\d+)\.jpg$/.exec(n)).filter(Boolean).map((m) => Number(m![1]));
    if (!vs.length) continue;
    const from = `sheet-v${Math.max(...vs)}.jpg`;
    fs.copyFileSync(path.join(dir, from), path.join(dir, `sheet-${tag}.jpg`));
    // the copy is not new stills: remember where it came from (the stills OK compares the source's time)
    const carried = path.join(dir, "carried.json");
    const map = fs.existsSync(carried) ? JSON.parse(fs.readFileSync(carried, "utf8")) : {};
    map[`sheet-${tag}.jpg`] = from;
    fs.writeFileSync(carried, JSON.stringify(map, null, 2) + "\n");
    out.push({ id, from });
  }
  return out;
}

/**
 * When a sheet's stills were made: a carried sheet (carrySheets) goes back to the sheet it was copied from, so a
 * copy is never newer than the stills it shows. 0 when the file is missing.
 */
export function sheetMadeMs(dir: string, sheet: string): number {
  const carried = path.join(dir, "carried.json");
  const map: Record<string, string> = fs.existsSync(carried) ? JSON.parse(fs.readFileSync(carried, "utf8")) : {};
  const seen = new Set<string>();
  while (map[sheet] && !seen.has(sheet)) { seen.add(sheet); sheet = map[sheet]; }
  const f = path.join(dir, sheet);
  return fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0;
}

/** A sheet rendered for real under this name is no longer a carried copy. */
export function forgetCarried(dir: string, sheet: string) {
  const carried = path.join(dir, "carried.json");
  if (!fs.existsSync(carried)) return;
  const map = JSON.parse(fs.readFileSync(carried, "utf8"));
  if (!(sheet in map)) return;
  delete map[sheet];
  fs.writeFileSync(carried, JSON.stringify(map, null, 2) + "\n");
}

/** The newest stills sheet of a short (by time written), or null. */
export function newestSheet(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const sheets = fs.readdirSync(dir).filter((x) => /^sheet-.*\.jpg$/.test(x)).map((x) => path.join(dir, x));
  sheets.sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
  return sheets.pop() ?? null;
}
