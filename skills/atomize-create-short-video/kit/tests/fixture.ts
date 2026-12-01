/**
 * A synthetic finder output for tests: one approved 10 s clip made of two pieces, with a lip-sync stretch and
 * a long pause to tighten. clipFixture() is pure; writeFixture() also writes the files (and, with media, a
 * test-pattern video with a tone).
 */
import fs from "node:fs";
import path from "node:path";
import type { Clip, ClipWord } from "../finder";
import { h264 } from "../media";
import { must } from "../util";
import { DEFAULT_SETTINGS, Settings } from "../workspace";

/** The classic structure with calm motion, which most layout tests use (the default is the stack, playful). */
export const CLASSIC: Settings = { ...DEFAULT_SETTINGS, maker: { ...DEFAULT_SETTINGS.maker, structure: "classic", motion: "calm" } };

const SCRIPT: [number, string][] = [
  // [pause before, sentence] on the long video's timeline, starting at 1.0 s
  [0, "Most teams answer only 2 in 10 calls."],
  [0.2, "That costs about 300 dollars a week."],
  [1.6, "Here is the fix."],
  [0.2, "Answer every call within 5 minutes."],
  [0.9, "Then you keep every lead."],
  [0.2, "That is all it takes."],
];

export function timedWords(): ClipWord[] {
  const out: ClipWord[] = [];
  let t = 1.0;
  for (const [pause, sentence] of SCRIPT) {
    t += pause;
    for (const w of sentence.split(" ")) {
      out.push({ w, s: +t.toFixed(3), e: +(t + 0.26).toFixed(3), clip_s: 0, clip_e: 0 });
      t += 0.34;
    }
  }
  return out;
}

export function clipFixture(): Clip {
  const all = timedWords();
  // piece 1: the first two sentences; piece 2: the last three (the stretch between is skipped)
  const p1 = all.slice(0, 15);
  const p2 = all.slice(15);
  const fps = 30;
  const piece = (n: number, ws: ClipWord[]) => {
    const start = ws[0].s, end = ws[ws.length - 1].e;
    const cut_in = +(start - 0.1).toFixed(3), cut_out = +(end + 0.12).toFixed(3);
    return { n, start, end, cut_in, cut_out, start_frame: Math.round(cut_in * fps), end_frame: Math.round(cut_out * fps), text: ws.map((w) => w.w).join(" ") };
  };
  // skip the third sentence: piece 2 starts at "Answer"
  const p2b = p2.filter((w) => !["Here", "is", "the", "fix."].includes(w.w));
  const pieces = [piece(1, p1), piece(2, p2b)];
  let clipT = 0;
  const words: ClipWord[] = [];
  for (const p of pieces) {
    const ws = all.filter((w) => w.s >= p.start - 1e-3 && w.e <= p.end + 1e-3);
    for (const w of ws) words.push({ ...w, clip_s: +(clipT + w.s - p.start).toFixed(3), clip_e: +(clipT + w.e - p.start).toFixed(3) });
    clipT += p.end - p.start;
  }
  return {
    id: "C01",
    role: "pick",
    status: "approved",
    approved: { by: "user", date: "2026-01-01" },
    topic: "answering calls",
    hook_title: "Most teams answer only 2 in 10 calls",
    payoff: "Answer every call within 5 minutes.",
    duration_s: +clipT.toFixed(2),
    fps,
    sources: { words: "", video: "", footage: "", picture: "footage", script: null, research: [] },
    pieces,
    joins: [{ after_piece: 1, why: "skips the aside" }],
    sync: [{ from: 8.0, to: 12.0, shift_s: 0.0667, shift_frames: 2 }],
    words,
    text: words.map((w) => w.w).join(" "),
    hash: "abc123",
    brief: {
      about: "Most calls go unanswered; answer within 5 minutes and keep the lead.",
      key_words: ["2 in 10", "300 dollars", "5 minutes"],
      payoff_words: ["every lead"],
      graphic_moments: [{ words: "Answer every call ... 5 minutes", idea: "a phone with a timer that stops before 5 minutes" }],
      rule: "Make every graphic new for portrait.",
    },
    face: { x: 0.5, y: 0.42, method: "motion" },
  } as Clip;
}

export function writeFixture(root: string, withMedia: boolean): { sh: string; workspace: string; clip: Clip } {
  fs.rmSync(root, { recursive: true, force: true });
  const video = path.join(root, "video");
  const sh = path.join(video, "shorts");
  const ws = path.join(root, "workspace");
  const clip = clipFixture();
  const footage = path.join(video, "footage.mp4");
  clip.sources = { ...clip.sources, words: path.join(video, "words.json"), video: footage, footage };
  fs.mkdirSync(path.join(sh, "C01-most-teams-answer-only-2-in-10-calls"), { recursive: true });
  fs.writeFileSync(path.join(sh, "C01-most-teams-answer-only-2-in-10-calls", "clip.json"), JSON.stringify(clip, null, 2));
  fs.writeFileSync(path.join(sh, "C01-most-teams-answer-only-2-in-10-calls", "card.md"), `# C01: ${clip.hook_title}\n\n${clip.text}\n`);
  fs.writeFileSync(path.join(sh, "index.md"), "# Shorts: video\n\npicks: C01\nbackups: \napproved: user 2026-01-01\n");
  fs.writeFileSync(path.join(sh, "inputs.json"), JSON.stringify({ workspace: { root: null } }));
  fs.mkdirSync(path.join(sh, "review"), { recursive: true });
  fs.writeFileSync(path.join(sh, "review", "index.html"), "<!doctype html><html><head><style>body{font-family:sans-serif}</style></head><body><div class=\"wrap\"><h1>Review</h1><nav></nav></div></body></html>");
  // a workspace with a small style package (no web fonts, so no network)
  fs.mkdirSync(path.join(ws, "design", "plain"), { recursive: true });
  fs.writeFileSync(path.join(ws, "videopowers.md"), "# workspace\n\n## Shorts\n- style package: design/plain\n- shorts settings: shorts-settings.json\n\n## Other\n- libraries: elsewhere/\n");
  fs.writeFileSync(path.join(ws, "shorts-settings.json"), JSON.stringify({ end: { line: "Follow for more" }, hashtags: ["#calls"] }));
  fs.writeFileSync(path.join(ws, "design", "plain", "tokens.ts"), `import type { BaseTokens } from "../../../src/design/tokens-base";

export const TOKENS: BaseTokens = {
  name: "plain", stage: "#1b1d24", panel: "#2a2d38", panelBorder: "transparent", ink: "#ffffff", muted: "#a0a4b4",
  accent: "#9db4ff", highlight: "#7be08a", radius: 26, strokeWidth: 3, shadow: "rgba(0,0,0,0)",
  fonts: { display: "Arial, sans-serif", displayWeight: 800, body: "Arial, sans-serif" },
  motion: { enterSec: 0.5, drawSec: 1, annotationDelaySec: 0.4 },
};

export const SHORTS = { captions: { size: 60 }, highlight: { bad: "#ff8a8a" }, endCard: { mode: "card" } };
`);
  fs.writeFileSync(path.join(ws, "design", "plain", "design-system.md"), "# plain\n\nA test look.\n");
  if (withMedia) {
    fs.mkdirSync(video, { recursive: true });
    must("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=16", "-f", "lavfi", "-i",
      "sine=frequency=220:sample_rate=48000:duration=16", "-shortest", ...h264("draft"), "-pix_fmt", "yuv420p",
      "-c:a", "aac", footage]);
    writeSoundFixture(video, ws);
  }
  return { sh, workspace: ws, clip };
}

/**
 * Sound for the smoke test: the long video's own music (a 6 s cue, so the short loops it) with a cue sheet, its
 * own sound effects (soft tones named by role) and a credits file; the workspace's music library (with an
 * index.json of moods) and sound-effect set, listed in a libraries file with a licence note per row.
 */
export function writeSoundFixture(video: string, ws: string): void {
  const tone = (out: string, sec: number, freq: number, vol = 0.3) => {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    must("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `anoisesrc=color=pink:duration=${sec}:amplitude=${vol}`, "-f", "lavfi", "-i",
      `sine=frequency=${freq}:duration=${sec}`, "-filter_complex", "[0][1]amix=inputs=2:normalize=0,afade=t=out:st=" + Math.max(0, sec - 0.05).toFixed(2) + ":d=0.05", "-ar", "48000", out]);
  };
  tone(path.join(video, "edit", "audio", "music", "cue-1.m4a"), 6, 330);
  fs.writeFileSync(path.join(video, "edit", "music-cues.json"), JSON.stringify({ cues: [{ id: "cue-1", src: "audio/music/cue-1.m4a", from_s: 0, to_s: 30, mood: "warm", licence: "own test tone" }] }, null, 2));
  for (const [n, f] of [["whoosh", 600], ["land", 300], ["chime", 880], ["tick", 1200]] as const) tone(path.join(video, "edit", "audio", `${n}.wav`), 0.4, f, 0.2);
  fs.writeFileSync(path.join(video, "CREDITS.md"), "# Credits\n\n| File | Source |\n|---|---|\n| edit/audio/*.wav | own test tones |\n");
  tone(path.join(ws, "assets", "music", "calm-1.m4a"), 20, 220);
  fs.writeFileSync(path.join(ws, "assets", "music", "index.json"), JSON.stringify({ tracks: [{ file: "calm-1.m4a", mood: "calm", tags: ["soft", "piano"], licence: "own test tone" }] }, null, 2));
  tone(path.join(ws, "assets", "sfx", "air.wav"), 0.5, 500, 0.15);
  fs.writeFileSync(path.join(ws, "libraries.md"), "# Libraries\n\n| What | Where | Licence |\n|---|---|---|\n| music | assets/music (index.json) | own test tones |\n| SFX set | assets/sfx | own test tones |\n");
  const vp = path.join(ws, "videopowers.md");
  fs.writeFileSync(vp, fs.readFileSync(vp, "utf8").replace("- shorts settings: shorts-settings.json\n", "- shorts settings: shorts-settings.json\n- libraries: libraries.md\n- music service: an example music model\n"));
}
