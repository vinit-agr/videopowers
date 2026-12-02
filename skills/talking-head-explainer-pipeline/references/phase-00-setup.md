# Phase 0. Setup: workspace, platform, tools, models

The lead reads the workspace itself (0.0), because the intake card depends on it; then setup (0.1-0.4) starts as a **background sub-agent**, so downloads finish while phases 1-2 run. Package and model downloads can take 40-70 minutes; never wait for them in the foreground.

## 0.0 Read the workspace
Find the content workspace and read its `## Editing` section (including the component library, if the `components` key names one), `profile.md` and the speaker's file (`references/workspace.md`). Find the last video of the series and its `feedback.md`: its notes become the edit plan's fixes. Note which editing files exist; what is missing is asked on the intake card (`references/questions.md`). No workspace: carry on with the neutral defaults.

## 0.1 Check the machine
Run `python3 scripts/env_check.py` (standard library only). It reports:
- OS and CPU, RAM, free disk
- GPU: NVIDIA (CUDA), Apple Silicon (Metal/MPS) or none
- ffmpeg/ffprobe present, and which H.264 encoders and hardware decoders work
- node, npm, uv, python
- a cloud renderer CLI, only when one is named (`--renderer <cli>` or the `CLOUD_RENDERER_CLI` environment variable); skipped otherwise

Save the output to `analysis/env.json` (`--json analysis/env.json`). Then pick the commands for this machine from `references/platforms.md`:
- the H.264 encoder (h264_nvenc, h264_videotoolbox, h264_mf, libopenh264 or libx264)
- the hardware decoder
- the torch / onnxruntime provider (CUDA, CoreML/MPS or CPU)
- the shell for scripts (bash/zsh, or Git Bash on Windows)

**Needs:** about 30 GB free disk for one ~12-minute 4K project (master, cutouts, proxies, bundles, renders) and 16 GB RAM or more. If the disk is short, tell the user before starting.

## 0.2 Install what is missing
- **ffmpeg:** `brew install ffmpeg` (Mac), the package manager on Linux, or `winget install ffmpeg` (Windows). Some ffmpeg builds come without libx264; that is fine (`references/platforms.md`).
- **Node 18+** and the Remotion project: `npm install` in `motion/`. **Pin one Remotion version per project**: all `remotion` and `@remotion/*` packages on exactly the same version, written into `motion/package.json` when the project is created. If the workspace renderer file names a version, use that one. Changing the pin of an existing project needs the user's okay.
- **Python tools:** run them with `uv run --no-project --with <pkg> python script.py`; never install into the system Python.
  - transcript: `faster-whisper`
  - cutout: `onnxruntime`, plus `onnxruntime-gpu` on NVIDIA or the CoreML provider on Mac; `numpy`, `pillow`
  - product demo recording (only if the plan shows one): `playwright` and its Chromium (`references/demo-capture.md`)
  - analysis: `numpy`
- **Icons and fonts in the Remotion project:** the icon set and fonts named in the workspace style file (or decided at G1). If the style file's icon set can't be reached through the tool it names, use the closest public package of the same set and note it in `plan/decisions.md`. Fonts load through `@remotion/google-fonts` or from font files in `motion/public/`. For real logos, `simple-icons` or official marks (and the libraries file).

## 0.2b Cloud renderer (only if the workspace names one)
If the workspace renderer file names a cloud renderer, run its check command from that file. If the CLI is missing, install it the way the file says. If it isn't signed in, ask the user to sign in themselves (unattended: stop with that message, `references/questions.md`); never sign in for them, and never read or print anything in the renderer's secrets folder. Details: `references/render-delivery.md`. No renderer file: skip this step; everything renders locally.

## 0.3 Download the models (cache in `models/`, reuse across projects)
| Model | Use | Source | Notes |
|---|---|---|---|
| faster-whisper `large-v3` (int8 on CPU when RAM ≥ 16 GB and the model is cached; `medium.en` or `small.en` as the fast fallback) | word-level transcript | Hugging Face (`Systran/faster-whisper-*`), MIT licence | Pre-download with `huggingface_hub.snapshot_download`. On CPU, `small.en` is acceptable for a clean studio voice. |
| MODNet portrait matting, ONNX (~25 MB) | speaker cutout | the MODNet project (`github.com/ZHKKKe/MODNet`, which links its ONNX export) or an ONNX copy on Hugging Face (search "modnet onnx") | **Apache-2.0** licence. Check the licence on the page you download from and note it in `CREDITS.md`. Runs on every OS with onnxruntime (CPU, CUDA or CoreML). The dependable fallback when other downloads stall. |
| RobustVideoMatting (optional, higher quality) | speaker cutout | GitHub / torch hub `PeterL1n/RobustVideoMatting` | GPL-3.0 licence. Needs torch. Confirm it runs on the GPU (`cuda` or `mps`); the CPU build of torch takes hours. |

If a download stalls, switch mirrors or models rather than waiting. MODNet through onnxruntime is the dependable fallback.

## 0.4 Create the project
Make the folder layout from SKILL.md. Copy the user's files into `source/` unchanged (a rough cut as `rough-cut.mp4`, the final cut as `final-cut.mp4` when it arrives). Copy `templates/edit-plan.md` to `plan/edit-plan.md`, and start `plan/approvals.md` (one row per gate: item, time, status with the user's words) and `feedback.md`. If an earlier project of the series is available (the libraries file says where: its Remotion kit, timing API, chapter cards, SFX set), copy it into `motion/` instead of starting from zero; reuse the method, not its content. Record the source and version in `plan/versions.md`.

**Done when:** `analysis/env.json` exists, every tool runs, the models are cached and `motion/` installs and bundles.
