"""Platform check for the talking-head explainer pipeline (standard library only).
Usage: python3 env_check.py [--json out.json] [--renderer CLI]
Reports OS, CPU, RAM, disk, GPU, ffmpeg encoders/decoders, node/npm/uv/python, and recommends the encoder,
hardware decoder and model execution provider for this machine.
Optional: a cloud renderer CLI, checked only when one is named, with --renderer CLI or the CLOUD_RENDERER_CLI
environment variable (the CLI the workspace renderer file names). Skipped otherwise; rendering is then local."""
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
    if sys.platform == "darwin" and platform.machine() == "arm64":
        return {"kind": "apple", "detail": "Apple Silicon (Metal/MPS, VideoToolbox)"}
    return {"kind": "none", "detail": ""}

def ffmpeg_caps():
    if not shutil.which("ffmpeg"):
        return {"present": False}
    enc = run(["ffmpeg", "-hide_banner", "-encoders"])
    hw = run(["ffmpeg", "-hide_banner", "-hwaccels"])
    names = ["h264_nvenc", "h264_videotoolbox", "h264_mf", "h264_qsv", "libx264", "libopenh264", "libvpx-vp9"]
    return {"present": True, "encoders": [n for n in names if f" {n} " in enc],
            "hwaccels": [l.strip() for l in hw.splitlines()[1:] if l.strip()]}

def recommend(g, f):
    encs = f.get("encoders", [])
    order = {"nvidia": ["h264_nvenc", "h264_mf", "libx264", "libopenh264"],
             "apple": ["h264_videotoolbox", "libx264", "libopenh264"],
             "none": ["libx264", "h264_mf", "h264_qsv", "libopenh264"]}[g["kind"]]
    enc = next((e for e in order if e in encs), None)
    hw = f.get("hwaccels", [])
    dec = next((d for d in (["cuda", "d3d11va"] if g["kind"] == "nvidia" else ["videotoolbox"] if g["kind"] == "apple" else []) if d in hw), None)
    prov = {"nvidia": "CUDAExecutionProvider", "apple": "CoreMLExecutionProvider", "none": "CPUExecutionProvider"}[g["kind"]]
    whisper = {"nvidia": "device=cuda compute_type=float16 model=large-v3",
               "apple": "device=cpu compute_type=int8 model=medium.en (or mlx-whisper)",
               "none": "device=cpu compute_type=int8 model=small.en"}[g["kind"]]
    shell = "Git Bash for .sh scripts" if sys.platform == "win32" else "bash/zsh"
    return {"h264_encoder": enc, "hw_decoder": dec, "onnx_provider": prov, "whisper": whisper, "shell": shell,
            "alpha_codec": "libvpx-vp9 -pix_fmt yuva420p" if "libvpx-vp9" in encs else "MISSING libvpx-vp9"}

def version(cmd):
    exe = shutil.which(cmd[0])  # resolves npm.cmd and other .cmd wrappers on Windows
    out = run([exe] + cmd[1:]).strip() if exe else ""
    return out.splitlines()[0] if out else None

def renderer_check():
    """Optional cloud renderer CLI, only when named; skipped otherwise."""
    name = sys.argv[sys.argv.index("--renderer") + 1] if "--renderer" in sys.argv[:-1] else os.environ.get("CLOUD_RENDERER_CLI", "")
    name = name.strip()
    if not name:
        return {"checked": False, "note": "no cloud renderer named (--renderer or CLOUD_RENDERER_CLI); render locally"}
    found = shutil.which(name)
    return {"checked": True, "cli": name, "found": bool(found), "version": version([name, "--version"]) if found else None}

g, f = gpu(), ffmpeg_caps()
free = shutil.disk_usage(os.getcwd()).free / 2**30
report = {
    "os": f"{platform.system()} {platform.release()} ({platform.machine()})",
    "cpu_threads": os.cpu_count(), "ram_gb": ram_gb(), "free_disk_gb": round(free, 1),
    "gpu": g, "ffmpeg": f,
    "tools": {t: version(c) for t, c in {"node": ["node", "-v"], "npm": ["npm", "-v"], "uv": ["uv", "--version"],
                                          "python": [sys.executable, "--version"]}.items()},
    "cloud_renderer": renderer_check(),
    "recommend": recommend(g, f),
    "warnings": [w for w in [
        "free disk under 30 GB" if free < 30 else "",
        "ffmpeg missing" if not f.get("present") else "",
        "RAM under 16 GB: render 1 lane at low concurrency" if (ram_gb() or 99) < 16 else "",
    ] if w],
}
rc = report["cloud_renderer"]
if rc["checked"] and not rc["found"]:
    report["warnings"].append(f"cloud renderer CLI '{rc['cli']}' not found: install it as the workspace renderer file says, or render locally")
print(json.dumps(report, indent=2))
if "--json" in sys.argv:
    with open(sys.argv[sys.argv.index("--json") + 1], "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
