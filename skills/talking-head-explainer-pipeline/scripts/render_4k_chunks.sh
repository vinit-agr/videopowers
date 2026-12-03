#!/bin/sh
# Resumable chunked render for a Remotion composition (the 4K master, or a preview), with its own sound. Plain POSIX
# shell; needs npx (Node), ffmpeg and ffprobe. Run from the Remotion project folder (motion/), as a background
# command with a log, for example:
#   nohup sh <skill>/scripts/render_4k_chunks.sh build-vN <Video>-vN-Master 19964 \
#     ../renders/<video>_vN_master_4k_raw.mp4 > ../renders/render-4k.log 2>&1 &
#   tail -n 20 ../renders/render-4k.log        # check on it
# (In Claude Code, start it with the Bash tool's background option instead; it reports when the command exits.)
# - Arguments: BUNDLE (a bundle folder: npx remotion bundle ... --out-dir build-vN), COMP (the composition id),
#   TOTAL_FRAMES, OUT.mp4 and an optional STEP. TOTAL_FRAMES and STEP are positive whole numbers; anything else
#   prints the usage line and stops (exit 2) before any folder is made.
# - Checks before rendering (exit 2): the composition's real length (durationInFrames, read from the bundle with
#   "remotion compositions") must equal TOTAL_FRAMES; with MATCH=<an approved render.mp4>, that file's frame count
#   must equal it too.
# - Renders chunks of STEP frames (default 3500) into a folder next to OUT (chunks-<OUT's name without .mp4>), each
#   named by its frame range; a finished chunk is kept, so re-running after a crash only redoes the chunk that was in
#   progress, and a run with a different STEP keeps the finished chunks and splits only the frames still to render.
# - Finished chunks are reused only for the same inputs: the folder keeps a fingerprint of the bundle's files
#   (symlinks followed), remotion.config, the Remotion and browser versions and the render settings (composition,
#   frame count, scale, CRF, GL, the Remotion command). Any change (a revised cut, even one of the same length)
#   clears the folder and renders everything again. FRESH=1 always starts clean.
# - Sound: every chunk renders its own sound from this bundle (uncompressed, so the chunks join without gaps) and
#   the join encodes it once, so a sound fix made after the last preview is always in the render. (Remotion's
#   audio-only pass, --codec=wav, still renders every frame, so it saves nothing.)
# - Joins everything without re-encoding the picture, then checks the frame count and that sound and picture are
#   the same length.
# - One run per OUT: a second run into the same chunk folder while the first is alive stops (exit 6). The lock is a
#   folder (run.lock, made atomically with mkdir) holding the run's pid and its render child's pid.
# - Killed runs: the Remotion render (and its browser) runs as a recorded child. If this shell is stopped with a
#   signal it can catch, it stops the child first; if it is killed outright (a time limit's kill -9), the next run
#   finds the dead run's lock, stops that leftover child and everything under it, then renders.
# - Time limits (an agent's shell cutting a command off): MAX_CHUNKS=N renders at most N new chunks, then stops with
#   "MORE" (exit 3): run the same command again to continue. Size STEP so one chunk finishes well inside the limit.
#   A chunk started twice without finishing stops the run (exit 5) instead of looping: run again with a smaller
#   STEP (finished chunks are kept), or delete that chunk's .tries file to try it again.
# - Env: GL=the Chrome GL backend; default by platform: angle on macOS, angle-egl on Linux with a GPU, swangle on
#   Linux with no GPU, angle elsewhere (references/platforms.md); set GL to override. CONC=browser tabs (default 8;
#   5 for the 4K on a 24 GB machine), SCALE=render scale (default 1.5: a 2560x1440 composition to 3840x2160; 0.25
#   for a 360p preview), CRF=quality passed as --crf (default 16 when SCALE >= 1, the master's high quality;
#   Remotion's own default for smaller previews; never raise it for the master), MATCH=see above,
#   REMOTION=the command that runs the Remotion CLI (default "npx remotion").
# - Exit codes: 2 bad arguments or a failed check, 3 MORE, 4 a chunk failed, 5 a chunk cut off twice, 6 another run
#   is alive, 7 the join failed, 8 the joined file failed its checks.
usage() { echo "usage: sh render_4k_chunks.sh BUNDLE COMP TOTAL_FRAMES OUT.mp4 [STEP]   (TOTAL_FRAMES, STEP: positive whole numbers)"; exit 2; }
posint() { case "$1" in ''|0*|*[!0-9]*) return 1 ;; esac; return 0; }
B=$1; COMP=$2; TOTAL=$3; OUT=$4; STEP=${5:-3500}
[ -n "$COMP" ] && [ -n "$OUT" ] && [ -z "$6" ] || usage
posint "$TOTAL" && posint "$STEP" || usage
case "$OUT" in *.mp4) ;; *) echo "OUT must be an .mp4 file: $OUT"; usage ;; esac
[ -d "$B" ] || { echo "BUNDLE must be a bundle folder (npx remotion bundle ... --out-dir build-vN): $B"; exit 2; }
[ -d "$(dirname "$OUT")" ] || { echo "OUT's folder does not exist: $(dirname "$OUT")"; exit 2; }
REMOTION=${REMOTION:-npx remotion}
SCALE=${SCALE:-1.5}
awk -v s="$SCALE" 'BEGIN { exit !(s + 0 > 0) }' || { echo "SCALE must be a positive number: $SCALE"; exit 2; }
if [ -z "$CRF" ] && awk -v s="$SCALE" 'BEGIN { exit !(s + 0 >= 1) }'; then CRF=16; fi
[ -z "$CRF" ] || posint "$CRF" || { echo "CRF must be a whole number (1-51): $CRF"; exit 2; }
if [ -z "$GL" ]; then
  case "$(uname -s)" in
    Darwin) GL=angle ;;
    Linux) if [ -e /dev/dri/renderD128 ] || [ -e /dev/nvidiactl ]; then GL=angle-egl; else GL=swangle; fi ;;
    *) GL=angle ;;
  esac
fi
echo "gl: $GL  scale: $SCALE  crf: ${CRF:-remotion default}"
frames() { ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 "$1" 2>/dev/null; }
seconds() { ffprobe -v error -select_streams "$2" -show_entries stream=duration -of csv=p=0 "$1" 2>/dev/null | head -n 1; }

# the frame count must be the composition's own (a stale number would cut the ending off or render past it)
if [ -n "$MATCH" ]; then
  [ -f "$MATCH" ] || { echo "MATCH file not found: $MATCH"; exit 2; }
  m=$(frames "$MATCH")
  [ "$m" = "$TOTAL" ] || { echo "MATCH $MATCH has ${m:-no} frames, TOTAL_FRAMES is $TOTAL: refusing"; exit 2; }
fi
# "remotion compositions" prints one row per composition: id, fps, size, "<frames> (<seconds> sec)"
# $REMOTION is split into words on purpose ("npx remotion").
dur=$($REMOTION compositions "$B" --gl="$GL" 2>&1 </dev/null |
  awk -v c="$COMP" '$1 == c { for (i = 2; i < NF; i++) if ($(i + 1) ~ /^\(/) { print $i; exit } }')
posint "$dur" || { echo "could not read the length of composition $COMP from $B (is the id right?)"; exit 2; }
[ "$dur" = "$TOTAL" ] || { echo "composition $COMP is $dur frames long, TOTAL_FRAMES is $TOTAL: refusing"; exit 2; }

name=$(basename "$OUT"); D="$(dirname "$OUT")/chunks-${name%.*}"
mkdir -p "$D" || exit 2

# A process and everything under it (it still owns its browser after its parent run died).
tree() {
  { ps -A -o pid= -o ppid= 2>/dev/null || ps -ef 2>/dev/null | awk 'NR > 1 { print $2, $3 }'; } |
    awk -v r="$1" '{ p[$1] = $2 } END { s[r] = 1; do { n = 0; for (k in p) if (!(k in s) && (p[k] in s)) { s[k] = 1; n = 1 } } while (n); for (k in s) print k }'
}
started() { ps -o lstart= -p "$1" 2>/dev/null; }
alive() { for p in "$@"; do kill -0 "$p" 2>/dev/null && return 0; done; return 1; }
stop_tree() {
  pids=$(tree "$1"); [ -n "$pids" ] || pids=$1
  # shellcheck disable=SC2086
  kill -TERM $pids 2>/dev/null
  n=0; while [ "$n" -lt 10 ] && alive $pids; do sleep 0.5 2>/dev/null || sleep 1; n=$((n + 1)); done
  # shellcheck disable=SC2086
  kill -KILL $pids 2>/dev/null
  return 0
}
# One run per chunk folder (a second run would share list.txt and the .tries counts and render the same chunks).
# mkdir is atomic: only one run can make the lock folder.
L="$D/run.lock"
if ! mkdir "$L" 2>/dev/null; then
  old=$(cat "$L/pid" 2>/dev/null)
  # a run that has just made the lock may not have written its pid yet
  [ -n "$old" ] || { sleep 2; old=$(cat "$L/pid" 2>/dev/null); }
  if [ -n "$old" ] && kill -0 "$old" 2>/dev/null; then
    echo "another run (process $old) is rendering into $D: wait for it, or render to another OUT"; exit 6
  fi
  # an earlier run died (a time limit's kill -9): stop the render it left behind before rendering beside it
  child=$(cat "$L/child" 2>/dev/null); when=$(cat "$L/child.start" 2>/dev/null)
  if [ -n "$child" ] && kill -0 "$child" 2>/dev/null && [ "$(started "$child")" = "$when" ]; then
    echo "stopping the render left behind by an earlier run (process $child)"
    stop_tree "$child"
  fi
  rm -rf "$L"
  mkdir "$L" 2>/dev/null || { echo "another run took $D just now: wait for it, or render to another OUT"; exit 6; }
fi
echo $$ > "$L/pid"
cpid=
cleanup() { [ -n "$cpid" ] && kill -0 "$cpid" 2>/dev/null && stop_tree "$cpid"; rm -rf "$L"; }
trap cleanup EXIT
trap 'echo "stopped by a signal"; exit 143' HUP INT TERM

# What the chunks were rendered from: every file of the bundle by its full content, symlinks followed (about 2 s per
# GB, so a re-bundle of the same project still matches and any change to the media is seen), remotion.config, the
# Remotion and browser versions, and the settings that change the picture. Plain POSIX tools only.
fingerprint() {
  {
    echo "comp=$COMP total=$TOTAL scale=$SCALE crf=${CRF:-default} gl=$GL sound=1 remotion=$REMOTION"
    for f in remotion.config.ts remotion.config.js remotion.config.mjs node_modules/@remotion/renderer/package.json \
      node_modules/.remotion/chrome-headless-shell/VERSION; do
      [ -f "$f" ] && { printf '%s ' "$f"; cksum < "$f"; }
    done
    (cd "$B" && find -L . -type f | LC_ALL=C sort | while IFS= read -r f; do printf '%s ' "$f"; cksum < "$f"; done)
  } | cksum | awk '{print $1 "-" $2}'
}
FP=$(fingerprint)
if [ "${FRESH:-0}" = 1 ] || [ "$(cat "$D/inputs.txt" 2>/dev/null)" != "$FP" ]; then
  if ls "$D"/chunk* >/dev/null 2>&1; then echo "inputs changed (or FRESH=1): clearing the old chunks in $D"; fi
  rm -f "$D"/chunk* "$D/list.txt"
  echo "$FP" > "$D/inputs.txt"
fi
EXT=mkv; CODEC="--codec=h264-mkv --audio-codec=pcm-16"
QUALITY=; [ -n "$CRF" ] && QUALITY="--crf=$CRF"
a=0; rendered=0; : > "$D/list.txt"
while [ "$a" -lt "$TOTAL" ]; do
  # a finished chunk that starts here is used as it is, whatever STEP it was rendered with
  fin=$(ls "$D/chunk-$a-"*".$EXT.done" 2>/dev/null | head -n 1)
  if [ -n "$fin" ]; then
    out=${fin%.done}; b=${out##*/chunk-$a-}; b=${b%.$EXT}
  else
    b=$((a + STEP - 1)); [ "$b" -ge "$TOTAL" ] && b=$((TOTAL - 1))
    out="$D/chunk-$a-$b.$EXT"
  fi
  if [ ! -s "$out.done" ] && [ -s "$out" ] && [ "$(frames "$out")" = "$((b - a + 1))" ]; then echo ok > "$out.done"; fi
  if [ ! -s "$out.done" ]; then
    if [ -n "$MAX_CHUNKS" ] && [ "$rendered" -ge "$MAX_CHUNKS" ]; then
      echo "MORE: $rendered chunk(s) rendered in this step; run the same command again to continue"; exit 3
    fi
    # counted before the render and cleared after it: a count left behind means the run was cut off mid-chunk
    tries=$(cat "$out.tries" 2>/dev/null || echo 0)
    if [ "$tries" -ge 2 ]; then
      echo "frames $a-$b were started twice and never finished (cut off by a time limit?): run again with a smaller STEP (finished chunks are kept), or delete $out.tries to try them again"
      exit 5
    fi
    echo $((tries + 1)) > "$out.tries"
    rm -f "$out"
    echo "frames $a-$b rendering"
    # Run as a recorded child, so a later run can stop it if this shell is killed. $REMOTION, $CODEC and $QUALITY
    # are split into words on purpose ("npx remotion").
    $REMOTION render "$B" "$COMP" "$out" --frames="$a-$b" --scale="$SCALE" $CODEC $QUALITY \
      --concurrency="${CONC:-8}" --gl="$GL" </dev/null &
    cpid=$!
    echo "$cpid" > "$L/child"; started "$cpid" > "$L/child.start"
    wait "$cpid"; st=$?
    cpid=; rm -f "$L/child" "$L/child.start"
    [ "$st" = 0 ] || { rm -f "$out.tries"; echo "frames $a-$b failed"; exit 4; }
    rm -f "$out.tries"
    [ "$(frames "$out")" = "$((b - a + 1))" ] || { echo "frames $a-$b incomplete"; exit 4; }
    echo ok > "$out.done"; rendered=$((rendered + 1))
  fi
  # join exactly these chunks, in order (never a leftover from another run)
  echo "file '${out##*/}'" >> "$D/list.txt"
  a=$((b + 1))
done
ffmpeg -y -v error -f concat -safe 0 -i "$D/list.txt" -map 0:v -map 0:a -c:v copy -c:a aac -b:a 320k \
  -movflags +faststart "$OUT" || exit 7
[ "$(frames "$OUT")" = "$TOTAL" ] || { echo "joined file has the wrong frame count"; exit 8; }
vs=$(seconds "$OUT" v:0); as=$(seconds "$OUT" a:0)
awk -v v="${vs:-0}" -v a="${as:-0}" 'BEGIN { d = v - a; if (d < 0) d = -d; exit !(a > 0 && d <= 0.1) }' ||
  { echo "sound (${as:-none} s) and picture (${vs} s) are not the same length"; exit 8; }
echo DONE
