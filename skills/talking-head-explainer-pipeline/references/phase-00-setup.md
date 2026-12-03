# Phase 0. Setup: workspace, platform, tools, models

The lead reads the workspace itself (0.0), because the intake card depends on it; then it creates the project folders (0.1), and the rest of setup (0.2-0.5) starts as a **background sub-agent**, so downloads finish while phases 1-2 run. Package and model downloads can take 40-70 minutes; never wait for them in the foreground.

## 0.0 Read the workspace
Find the content workspace and read its `## Editing` section (including the component library, if the `components` key names one), `profile.md` and the speaker's file (`references/workspace.md`). Find the last video of the series and its `feedback.md`: its notes become the edit plan's fixes. Note which editing files exist; what is missing is asked on the intake card (`references/questions.md`). No workspace: carry on with the neutral defaults.

## 0.1 Create the project (the lead, first)
Make the folder layout from SKILL.md ("Project layout") before anything writes into it. Copy the user's files into `source/` unchanged (a rough cut as `rough-cut.mp4`, the final cut as `final-cut.mp4` when it arrives). Copy `templates/edit-plan.md` to `plan/edit-plan.md` once, only when that file doesn't exist yet (never over a plan in progress; phase 3 writes into this copy). Start `plan/approvals.md` (one row per gate: item, time, status with the user's words) and `feedback.md`.

## 0.2 Check the machine
Run `python3 <skill>/scripts/env_check.py --json analysis/env.json` from the project folder (standard library only; it creates `analysis/` if it is missing). It reports:
- OS and CPU, RAM, free disk
- GPU: NVIDIA (CUDA), Apple Silicon (Metal/MPS) or none
- ffmpeg/ffprobe present, and which H.264 encoders and hardware decoders work
- node, npm, uv, python
- a cloud renderer CLI, only when one is named (`--renderer <cli>` or the `CLOUD_RENDERER_CLI` environment variable); skipped otherwise

Then pick the commands for this machine from `references/platforms.md`:
- the H.264 encoder (h264_nvenc, h264_videotoolbox, h264_mf, libopenh264 or libx264)
- the hardware decoder
- the torch / onnxruntime provider (CUDA, CoreML/MPS or CPU)
- the shell for scripts (bash/zsh, or Git Bash on Windows)

**Needs:** about 30 GB free disk for one ~12-minute 4K project (master, cutouts, proxies, bundles, renders) and 16 GB RAM or more. If the disk is short, tell the user before starting.

## 0.3 Install what is missing
- **ffmpeg:** `brew install ffmpeg` (Mac), the package manager on Linux, or `winget install ffmpeg` (Windows). Some ffmpeg builds come without libx264; that is fine (`references/platforms.md`).
- **Node 18+.** The Remotion project itself is made in 0.5.
- **Python tools:** run them with `uv run --no-project --with <pkg> python script.py`; never install into the system Python.
  - transcript: `faster-whisper`
  - cutout: `onnxruntime`, plus `onnxruntime-gpu` on NVIDIA or the CoreML provider on Mac; `numpy`, `pillow`
  - product demo recording (only if the plan shows one): `playwright` and its Chromium (`references/demo-capture.md`)
  - analysis: `numpy`
- **Icons and fonts in the Remotion project:** the icon set and fonts named in the workspace style file (or decided at G1). If the style file's icon set can't be reached through the tool it names, use the closest public package of the same set and note it in `plan/decisions.md`. Fonts load through `@remotion/google-fonts` or from font files in `motion/public/`. For real logos, `simple-icons` or official marks (and the libraries file).

## 0.3b Cloud renderer (only if the workspace names one)
If the workspace renderer file names a cloud renderer, run its check command from that file. If the CLI is missing, install it the way the file says. If it isn't signed in, ask the user to sign in themselves (unattended: stop with that message, `references/questions.md`); never sign in for them, and never read or print anything in the renderer's secrets folder. Details: `references/render-delivery.md`. No renderer file: skip this step; everything renders locally.

## 0.4 Download the models (one per-user cache, reused across projects)
Cache them in `~/.cache/talking-head-explainer-pipeline/models/` (on Windows `%LOCALAPPDATA%/talking-head-explainer-pipeline/models/`), never in the project or the workspace: pass that folder as `cache_dir` / `local_dir` to `huggingface_hub.snapshot_download` and point the scripts at the files in it (`matte_onnx.py <src> <cache>/modnet.onnx ...`). Check the cache before downloading.
| Model | Use | Source | Notes |
|---|---|---|---|
| faster-whisper: the model `env_check.py` recommends (`large-v3` float16 on an NVIDIA GPU; on CPU int8, `medium.en` on Apple Silicon and `small.en` with no GPU) | word-level transcript | Hugging Face (`Systran/faster-whisper-*`), MIT licence | Pre-download with `huggingface_hub.snapshot_download`. `small.en` is acceptable for a clean studio voice; `large-v3` on CPU is possible but takes about twice the cut's length. |
| MODNet portrait matting, ONNX (~25 MB) | speaker cutout | the MODNet project (`github.com/ZHKKKe/MODNet`, which links its ONNX export) or an ONNX copy on Hugging Face (search "modnet onnx") | **Apache-2.0** licence. Check the licence on the page you download from and note it in `CREDITS.md`. Runs on every OS with onnxruntime (CPU, CUDA or CoreML). The dependable fallback when other downloads stall. |
| RobustVideoMatting (optional, higher quality) | speaker cutout | GitHub / torch hub `PeterL1n/RobustVideoMatting` | GPL-3.0 licence. Needs torch. Confirm it runs on the GPU (`cuda` or `mps`); the CPU build of torch takes hours. |

If a download stalls, switch mirrors or models rather than waiting. MODNet through onnxruntime is the dependable fallback.

## 0.5 The Remotion project
- **An earlier project of the series** (the libraries file says where: its Remotion kit, timing API, chapter cards, SFX set): copy it into `motion/` instead of starting from zero; reuse the method, not its content, and keep its pinned version.
- **No earlier project: scaffold `motion/` from scratch.**
  - `motion/package.json` with `remotion`, `@remotion/cli` and every other `@remotion/*` package pinned to exactly the same version (no `^` or `~`), plus `react` and `react-dom` at the versions that Remotion release asks for. If the workspace renderer file names a version, use that one; otherwise the current release. Changing the pin of an existing project needs the user's okay.
  - `motion/remotion.config.ts` (the image format and any overrides the renderer file asks for) and a `tsconfig.json`.
  - `motion/src/index.ts` calling `registerRoot`, and a root that registers `<Video>-v1-Preview` and `<Video>-v1-Master` (the master wraps the same edit in `MasterCtx`), both at the cut's frame rate from `analysis/probe.json` (probe the cut here if phase 1 hasn't yet; write a rate like 30000/1001 as that division, never rounded to 29.97 or 30), the composition size (2560x1440 for a 16:9 cut works well; phase 5, 5.1), and `durationInFrames` = the cut's frame count (updated when the final cut replaces the rough cut).
  - The motion kit: copy `templates/motion/*` into `motion/src/lib/`.
  - `motion/public/footage/` and `motion/public-master/footage/` (filled in phase 1).
- Then `npm install` in `motion/` and check it bundles (`npx remotion bundle src/index.ts --out-dir build-check`, then delete `build-check`).
- Record the source (scaffold or earlier project) and the Remotion version in `plan/versions.md`.

**Done when:** the project folders exist, `analysis/env.json` exists, every tool runs, the models are in the cache and `motion/` installs and bundles.
