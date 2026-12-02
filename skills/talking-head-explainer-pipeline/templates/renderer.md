Built from: <sources>, <YYYY-MM-DD>

# Cloud renderer (optional)

Without this file every render runs locally (`scripts/render_4k_chunks.sh` for 4K). With it, the talking-head pipeline renders previews and masters on the renderer below. Never put a key or a token here; say where it lives.

## The renderer
- **Name and CLI:** <e.g. a Remotion Lambda setup, or your own render service>
- **Install:** <command>
- **Check / sign in:** <command; the user signs in themselves, never the agent>
- **Secrets live in:** <path or env var; never read or printed>
- **Remotion version it needs:** <exact version; every remotion and @remotion/* package pinned to it>

## Commands
Each with `<placeholders>`; results read as JSON where the CLI offers it.
- **Bundle:** `npx remotion bundle src/index.ts --out-dir build-vN`
- **Upload:** <command>
- **Estimate (cost, size, frames):** <command>
- **Render:** <command>
- **Status:** <command>
- **Download:** <command>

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
