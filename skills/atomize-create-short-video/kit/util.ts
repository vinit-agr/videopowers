import { spawnSync, SpawnSyncOptions } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KIT = path.dirname(fileURLToPath(import.meta.url));
export const SKILL = path.resolve(KIT, "..");
export const TEMPLATES = path.join(SKILL, "templates");
export const STUDIO_TEMPLATE = path.join(TEMPLATES, "studio");

export function readJson<T = any>(file: string, fallback?: T): T {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`missing file: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

export function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

export function writeText(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

export function slug(text: string, n = 40): string {
  const s = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s.slice(0, n).replace(/-+$/, "") || "short";
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export type RunResult = { code: number; stdout: string; stderr: string };

export function run(cmd: string, args: string[], opts: SpawnSyncOptions & { quiet?: boolean } = {}): RunResult {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, ...opts });
  const out = { code: r.status ?? 1, stdout: String(r.stdout ?? ""), stderr: String(r.stderr ?? "") };
  if (r.error) out.stderr += String(r.error);
  return out;
}

export function must(cmd: string, args: string[], opts: SpawnSyncOptions = {}): RunResult {
  const r = run(cmd, args, opts);
  if (r.code !== 0) {
    const tail = (r.stderr || r.stdout).trim().split("\n").slice(-15).join("\n");
    throw new Error(`${path.basename(cmd)} failed (${r.code}):\n${tail}`);
  }
  return r;
}

export function which(name: string): string | null {
  const r = run("/bin/sh", ["-c", `command -v ${name}`]);
  return r.code === 0 ? r.stdout.trim() || null : null;
}

export function copyDir(src: string, dst: string, skip: (rel: string) => boolean = () => false, overwrite = true): void {
  const walk = (rel: string) => {
    const s = path.join(src, rel);
    const d = path.join(dst, rel);
    const st = fs.statSync(s);
    if (st.isDirectory()) {
      fs.mkdirSync(d, { recursive: true });
      for (const n of fs.readdirSync(s)) {
        const r = rel ? path.join(rel, n) : n;
        if (!skip(r)) walk(r);
      }
    } else if (overwrite || !fs.existsSync(d)) {
      fs.copyFileSync(s, d);
    }
  };
  walk("");
}

export const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/** A relative path with `/` on every system (stored, printed and matched paths; Windows would give `\\`). Pure: tested. */
export function relPosix(from: string, to: string): string {
  return toPosix(path.relative(from, to));
}

export const toPosix = (p: string, sep: string = path.sep) => p.split(sep).join("/");

/** The Python to run: the first of `names` that answers --version (python3, then python), or null. */
export function findPython(names: string[] = ["python3", "python"], probe: (cmd: string) => boolean = (c) => run(c, ["--version"]).code === 0): string | null {
  return names.find((n) => probe(n)) ?? null;
}
