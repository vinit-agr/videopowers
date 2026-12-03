Built from: <sources>, <YYYY-MM-DD>

# Cloud renderer (optional)

Without this file every render runs locally (the skill's `scripts/render_4k_chunks.sh` for 4K). With it, the talking-head pipeline renders previews and masters on the renderer below. Never put a key or a token here; say where it lives.

## The renderer
- **Name and CLI:** <e.g. a Remotion Lambda setup, or your own render service>
- **Install:** <command>
- **Check / sign in:** <command; the user signs in themselves, never the agent>
- **Secrets live in:** <path or env var; never read or printed>
- **Remotion version it needs:** <exact version; every remotion and @remotion/* package pinned to it>

## Commands
Each with `<placeholders>`; results read as JSON where the CLI offers it.
- **Bundle (previews):** `npx remotion bundle src/index.ts --out-dir build-vN` (from `motion/`, default public dir)
- **Upload:** <command>
- **Estimate (cost, size, frames):** <command>
- **Render:** <command>
- **Status:** <command>
- **Download:** <command>

## The 4K master
The steps for a master on this renderer, each with its command and `<placeholders>`; the agent follows them after the
local 4K samples and stops at the approval.
1. **Bundle** with the final footage set: `npx remotion bundle src/index.ts --public-dir public-master --out-dir build-vN-master` (from `motion/`).
2. **Upload** that bundle to this version's project (never another version's): <command>
3. **Check** the renderer lists `<Video>-vN-Master` with the composition's frame count: <command>
4. **Estimate** at the highest quality (cost, size, frames, time): <command and the quality flag>. Ask for the go with that estimate (always, even with intake approval).
5. **Render** at the same quality after a yes: <command>; log the render id. **Status:** <command>
6. **Download only the master**, one file, to `renders/<video>_vN_master_4k_raw.mp4` (the loudness step writes the final `_master_4k.mp4`): <command>
7. **Bill:** <where the actual cost shows>; log it next to the estimate.

## Projects and versions
- **One project per version:** <naming, e.g. "[<user>] <video> vN"> so earlier versions stay renderable.

## Costs and approvals
- **360p previews:** <pre-approved up to $X each, or ask every time>
- **4K master:** always asked at G3a with the estimate, size and frames.
- **Cost cap per video:** <$X>
- **Quality:** <the setting for masters, and settings never to use>
- **Reference numbers:** <time, cost, size and bitrate of a typical preview and master>

## Rules
- Estimate before every render.
- Never overwrite a delivered master: a re-render gets a new file name.
- On failure: read the status, explain, try a short range at 360p, and don't loop.
