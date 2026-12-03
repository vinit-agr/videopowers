"""Platform check for the talking-head explainer pipeline (standard library only).
Usage: python3 env_check.py [--json out.json] [--renderer CLI]
Reports OS, CPU, RAM, disk, GPU, ffmpeg encoders, decoders and hardware decoders, node/npm/uv/python, and recommends
the H.264 encoder, hardware decoder, model execution provider and Whisper setting for this machine. Warns when VP9
with alpha (the speaker cutouts) cannot be encoded or decoded: that needs ffmpeg's libvpx-vp9 encoder and decoder
(ffmpeg's built-in vp9 decoder drops the alpha channel).
--json: also write the report to this file (its folder is created).
Optional: a cloud renderer CLI, checked only when one is named, with --renderer CLI or the CLOUD_RENDERER_CLI
environment variable (the CLI the workspace renderer file names). Skipped otherwise; rendering is then local.
Other scripts import auto_encoder() from here for their `--encoder auto` default."""
import json, os, platform, shutil, subprocess, sys

def run(cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
    except Exception:
        return ""

def ram_gb():
    try:
        if sys.platform == "win32":
            import ctypes
            class M(ctypes.Structure):
                _fields_ = [("l", ctypes.c_ulong), ("m", ctypes.c_ulong), ("t", ctypes.c_ulonglong), ("a", ctypes.c_ulonglong),
                            ("tp", ctypes.c_ulonglong), ("ap", ctypes.c_ulonglong), ("tv", ctypes.c_ulonglong), ("av", ctypes.c_ulonglong), ("e", ctypes.c_ulonglong)]
            m = M(); m.l = ctypes.sizeof(M); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return round(m.t / 2**30, 1)
        if sys.platform == "darwin":
            return round(int(run(["sysctl", "-n", "hw.memsize"]).strip() or 0) / 2**30, 1)
        return round(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30, 1)
    except Exception:
        return None

def gpu():
    if shutil.which("nvidia-smi"):
        out = run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"]).strip()
        if out:
            return {"kind": "nvidia", "detail": out}
    if sys.platform == "darwin":
        if platform.machine() == "arm64":
            return {"kind": "apple", "detail": "Apple Silicon (Metal/MPS, VideoToolbox)"}
        return {"kind": "mac", "detail": "Intel Mac (VideoToolbox)"}
    return {"kind": "none", "detail": ""}

H264 = ["h264_nvenc", "h264_videotoolbox", "h264_mf", "h264_qsv", "libx264", "libopenh264"]

def ffmpeg_caps():
    if not shutil.which("ffmpeg"):
        return {"present": False}
    enc = run(["ffmpeg", "-hide_banner", "-encoders"])
    dec = run(["ffmpeg", "-hide_banner", "-decoders"])
    hw = run(["ffmpeg", "-hide_banner", "-hwaccels"])
    return {"present": True, "encoders": [n for n in H264 + ["libvpx-vp9"] if f" {n} " in enc],
            "decoders": [n for n in ["h264", "hevc", "vp9", "libvpx-vp9"] if f" {n} " in dec],
            "hwaccels": [l.strip() for l in hw.splitlines()[1:] if l.strip()]}

ENCODER_ORDER = {"nvidia": ["h264_nvenc", "h264_mf", "libx264", "libopenh264"],
                 "apple": ["h264_videotoolbox", "libx264", "libopenh264"],
                 "mac": ["h264_videotoolbox", "libx264", "libopenh264"],
                 "none": ["libx264", "h264_mf", "h264_qsv", "libopenh264"]}

def whisper_setting(kind, ram=None):
    """One line, the same one the report prints (references/platforms.md has the same table): large-v3 on an NVIDIA
    GPU, medium.en on Apple Silicon's CPU (or mlx-whisper), small.en on any other CPU."""
    return {"nvidia": "device=cuda compute_type=float16 model=large-v3",
            "apple": "device=cpu compute_type=int8 model=medium.en (or mlx-whisper)",
            "mac": "device=cpu compute_type=int8 model=small.en",
            "none": "device=cpu compute_type=int8 model=small.en"}[kind]

def recommend(g, f, ram=None):
    encs = f.get("encoders", [])
    enc = next((e for e in ENCODER_ORDER[g["kind"]] if e in encs), None)
    hw = f.get("hwaccels", [])
    dec = next((d for d in {"nvidia": ["cuda", "d3d11va"], "apple": ["videotoolbox"], "mac": ["videotoolbox"]}.get(g["kind"], [])
                if d in hw), None)
    prov = {"nvidia": "CUDAExecutionProvider", "apple": "CoreMLExecutionProvider", "mac": "CoreMLExecutionProvider",
            "none": "CPUExecutionProvider"}[g["kind"]]
    shell = "Git Bash for .sh scripts" if sys.platform == "win32" else "bash/zsh"
    return {"h264_encoder": enc, "hw_decoder": dec, "onnx_provider": prov, "whisper": whisper_setting(g["kind"], ram),
            "shell": shell,
            "alpha_codec": "libvpx-vp9 -pix_fmt yuva420p" if "libvpx-vp9" in encs else "MISSING libvpx-vp9 encoder",
            "alpha_decode": "-c:v libvpx-vp9" if "libvpx-vp9" in f.get("decoders", []) else "MISSING libvpx-vp9 decoder"}

def auto_encoder():
    """The H.264 encoder this machine should use (what `--encoder auto` means in the other scripts), or None."""
    return recommend(gpu(), ffmpeg_caps())["h264_encoder"]

def version(cmd):
    exe = shutil.which(cmd[0])  # resolves npm.cmd and other .cmd wrappers on Windows
    out = run([exe] + cmd[1:]).strip() if exe else ""
    return out.splitlines()[0] if out else None

def renderer_check(name):
    """Optional cloud renderer CLI, only when named; skipped otherwise."""
    name = (name or os.environ.get("CLOUD_RENDERER_CLI", "")).strip()
    if not name:
        return {"checked": False, "note": "no cloud renderer named (--renderer or CLOUD_RENDERER_CLI); render locally"}
    found = shutil.which(name)
    return {"checked": True, "cli": name, "found": bool(found), "version": version([name, "--version"]) if found else None}

def main():
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json", metavar="OUT.json", help="also write the report to this file")
    ap.add_argument("--renderer", metavar="CLI", help="cloud renderer CLI to check (default: $CLOUD_RENDERER_CLI)")
    a = ap.parse_args()
    g, f, ram = gpu(), ffmpeg_caps(), ram_gb()
    free = shutil.disk_usage(os.getcwd()).free / 2**30
    rec = recommend(g, f, ram)
    report = {
        "os": f"{platform.system()} {platform.release()} ({platform.machine()})",
        "cpu_threads": os.cpu_count(), "ram_gb": ram, "free_disk_gb": round(free, 1),
        "gpu": g, "ffmpeg": f,
        "tools": {t: version(c) for t, c in {"node": ["node", "-v"], "npm": ["npm", "-v"], "uv": ["uv", "--version"],
                                              "python": [sys.executable, "--version"]}.items()},
        "cloud_renderer": renderer_check(a.renderer),
        "recommend": rec,
        "warnings": [w for w in [
            "free disk under 30 GB" if free < 30 else "",
            "ffmpeg missing" if not f.get("present") else "",
            "no H.264 encoder in ffmpeg: install one (libx264, libopenh264 or a hardware encoder)"
            if f.get("present") and not rec["h264_encoder"] else "",
            "ffmpeg has no libvpx-vp9 encoder: speaker cutouts (VP9 with alpha) cannot be written"
            if f.get("present") and rec["alpha_codec"].startswith("MISSING") else "",
            "ffmpeg has no libvpx-vp9 decoder: VP9 alpha decodes without its alpha channel"
            if f.get("present") and rec["alpha_decode"].startswith("MISSING") else "",
            "RAM under 16 GB: render 1 lane at low concurrency" if (ram or 99) < 16 else "",
        ] if w],
    }
    rc = report["cloud_renderer"]
    if rc["checked"] and not rc["found"]:
        report["warnings"].append(f"cloud renderer CLI '{rc['cli']}' not found: install it as the workspace renderer file says, or render locally")
    print(json.dumps(report, indent=2))
    if a.json:
        os.makedirs(os.path.dirname(os.path.abspath(a.json)), exist_ok=True)
        with open(a.json, "w", encoding="utf-8") as fh:
            json.dump(report, fh, indent=2)

if __name__ == "__main__":
    main()
