# Platform notes (Mac, Linux, Windows)

Run `scripts/env_check.py` first. It prints the right row below for the machine.

| Need | macOS (Apple Silicon) | Linux (NVIDIA) | Windows (NVIDIA) | Any OS, no GPU |
|---|---|---|---|---|
| H.264 hardware encode | `-c:v h264_videotoolbox -b:v 6M` | `-c:v h264_nvenc -b:v 6M` | `-c:v h264_nvenc` (or `h264_mf`) `-b:v 6M` | `-c:v libx264 -crf 18` if present, else `libopenh264 -b:v 6M` |
| Hardware decode | `-hwaccel videotoolbox` | `-hwaccel cuda` | `-hwaccel cuda` (or `d3d11va`) | none |
| Whisper (what `env_check.py` recommends) | CPU `int8`, model `medium.en` (or MLX Whisper) | `cuda`, `float16`, model `large-v3` | `cuda`, `float16`, model `large-v3` | CPU `int8`, model `small.en` |
| Matting (onnxruntime provider; `matte_onnx.py --provider auto` picks it) | `CoreMLExecutionProvider` | `CUDAExecutionProvider` | `CUDAExecutionProvider` (or `DmlExecutionProvider`) | `CPUExecutionProvider` |
| Matting (torch, RVM) | `mps` | `cuda` | `cuda` | avoid (hours) |
| Remotion `--gl` (`GL` overrides it in `render_4k_chunks.sh`) | `angle` | `angle-egl` | `angle` (or `vulkan`) | `swangle` |
| Shell for `.sh` scripts | zsh / bash | bash | Git Bash | - |
| Shutdown (only if asked) | `sudo shutdown -h +10` | `shutdown -h +10` | PowerShell `shutdown /s /t 600` | - |

## Notes
- **Remotion's Chrome renders on its own GPU path.** On Windows laptops it draws on the integrated GPU, so the NVIDIA card helps only ffmpeg and the models.
  - Start from the `--gl` row above; on Windows try `--gl=vulkan` too (about 20% faster), and keep the fastest that renders correctly. With no GPU, `swangle` is the software path.
  - Concurrency is usually best at about half the cores; 8 on a 16-thread laptop. Higher was slower.
- **Memory:** each local render takes ~7–8 GB RAM. Close other apps. Run one render at a time on 24 GB.
- **ffmpeg without libx264:** some ffmpeg builds (bundled with apps, or LGPL builds) leave out libx264. Check with `ffmpeg -encoders` (`scripts/env_check.py` does), then use the hardware encoder or libopenh264. For delivery, H.264 or VP9 WebM; never MPEG-4 Part 2.
- **10-bit HEVC sources:** convert to 8-bit H.264 (`-pix_fmt yuv420p`) before Remotion. Remotion's Chrome (locally and on cloud renderers) can't decode them.
- **Alpha cutouts:** VP9 WebM with `-pix_fmt yuva420p` (`libvpx-vp9`) works on every OS and in Remotion. Decoding the alpha needs ffmpeg's `libvpx-vp9` decoder (the built-in `vp9` decoder drops it); `scripts/env_check.py` reports it as `alpha_decode`.
- **Intel Macs:** use the macOS column for encoding, decoding and matting (`h264_videotoolbox`, `videotoolbox`, CoreML), but Whisper as in the no-GPU column (`small.en`, `int8`).
- **Paths:** use forward slashes in scripts, and quote paths with spaces. On Windows, write text files with LF line endings (CRLF broke a range file once).
- **Python:** `uv run --no-project --with <pkgs> python script.py` on every OS; no global installs.
- **Keep the machine awake** for long jobs: `caffeinate -i` (Mac), `systemd-inhibit` (Linux), power settings (Windows).
