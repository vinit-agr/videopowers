#!/bin/sh
# Resumable chunked render for a Remotion composition (the 4K master, or a preview). Plain POSIX shell; needs npx
# (Node), ffmpeg and ffprobe. Run from the Remotion project folder, as a background command with a log, for example:
#   nohup sh render_4k_chunks.sh BUNDLE COMP TOTAL_FRAMES PREVIEW.mp4 OUT.mp4 [STEP] > render-4k.log 2>&1 &
#   tail -n 20 render-4k.log        # check on it
# (In Claude Code, start it with the Bash tool's background option instead; it reports when the command exits.)
# - Renders chunks of STEP frames (default 3500) into a folder next to OUT (chunks-4k-<OUT's name>), each named by its
#   frame range; a finished chunk is kept, so re-running after a crash only redoes the chunk that was in progress,
#   and a run with a different STEP keeps the finished chunks and splits only the frames still to render.
# - Finished chunks are reused only for the same inputs: the folder keeps a fingerprint of the bundle's files
#   (symlinks followed), remotion.config, the Remotion and browser versions and the render settings (composition,
#   frame count, scale, GL, sound, the Remotion command). Any change (a revised cut, even one of the same
#   length) clears the folder and renders everything again. FRESH=1 always starts clean.
# - Sound: PREVIEW.mp4 is an approved lower-res render of the SAME composition; it must have sound and exactly
#   TOTAL_FRAMES frames. Chunks then render muted and the join takes its soundtrack (Remotion's audio-only pass,
#   --codec=wav, still renders every frame, so don't use it). With no such render yet (a preview itself), pass "-":
#   each chunk renders with its sound (uncompressed, so the chunks join without gaps) and the join encodes it once.
# - Joins everything without re-encoding the picture, then checks the frame count and that sound and picture are
#   the same length.
# - Time limits (an agent's shell cutting a command off): MAX_CHUNKS=N renders at most N new chunks, then stops with
#   "MORE" (exit 3): run the same command again to continue. Size STEP so one chunk finishes well inside the limit.
#   A chunk started twice without finishing stops the run (exit 5) instead of looping: run again with a smaller
#   STEP (finished chunks are kept), or delete that chunk's .tries file to try it again.
# - Env: GL=the Chrome GL backend; default by platform: angle on macOS, angle-egl on Linux with a GPU, swangle on
#   Linux with no GPU, angle elsewhere (references/platforms.md); set GL to override. CONC=browser tabs (default 8),
#   SCALE=render scale (default 1.5: a 2560x1440 composition to 3840x2160; 0.25 for a 360p preview),
#   REMOTION=the command that runs the Remotion CLI (default "npx remotion").
B=$1; COMP=$2; TOTAL=$3; PREVIEW=$4; OUT=$5; STEP=${6:-3500}
[ -n "$OUT" ] || { echo "usage: BUNDLE COMP TOTAL_FRAMES PREVIEW.mp4 OUT.mp4 [STEP]"; exit 2; }
[ -d "$B" ] || { echo "BUNDLE must be a bundle folder (npx remotion bundle ... --out-dir build-vN): $B"; exit 2; }
REMOTION=${REMOTION:-npx remotion}
if [ -z "$GL" ]; then
  case "$(uname -s)" in
    Darwin) GL=angle ;;
    Linux) if [ -e /dev/dri/renderD128 ] || [ -e /dev/nvidiactl ]; then GL=angle-egl; else GL=swangle; fi ;;
    *) GL=angle ;;
  esac
fi
echo "gl: $GL"
if [ "$PREVIEW" = - ]; then SOUND=1; EXT=mkv; else SOUND=0; EXT=mp4; fi
frames() { ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 "$1" 2>/dev/null; }
seconds() { ffprobe -v error -select_streams "$2" -show_entries stream=duration -of csv=p=0 "$1" 2>/dev/null | head -n 1; }
if [ "$SOUND" = 0 ]; then
  [ -s "$PREVIEW" ] || { echo "PREVIEW not found: $PREVIEW (pass - to render the sound with the chunks)"; exit 2; }
  [ -n "$(seconds "$PREVIEW" a:0)" ] || { echo "PREVIEW has no sound: $PREVIEW (pass - to render the sound with the chunks)"; exit 2; }
  pf=$(frames "$PREVIEW")
  [ "$pf" = "$TOTAL" ] || { echo "PREVIEW has ${pf:-no} frames, not $TOTAL: it is not a render of this composition"; exit 2; }
fi
name=$(basename "$OUT"); D="$(dirname "$OUT")/chunks-4k-${name%.*}"
mkdir -p "$D"
# What the chunks were rendered from: every file of the bundle by its full content, symlinks followed (about 2 s per
# GB, so a re-bundle of the same project still matches and any change to the media is seen), remotion.config, the
# Remotion and browser versions, and the settings that change the picture. Plain POSIX tools only.
fingerprint() {
  {
    echo "comp=$COMP total=$TOTAL scale=${SCALE:-1.5} gl=$GL sound=$SOUND remotion=$REMOTION"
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
if [ "$SOUND" = 1 ]; then CODEC="--codec=h264-mkv --audio-codec=pcm-16"; else CODEC="--codec=h264 --muted"; fi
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
    # $REMOTION and $CODEC are split into words on purpose ("npx remotion").
    $REMOTION render "$B" "$COMP" "$out" --frames="$a-$b" --scale="${SCALE:-1.5}" $CODEC \
      --concurrency="${CONC:-8}" --gl="$GL" || { rm -f "$out.tries"; echo "frames $a-$b failed"; exit 4; }
    rm -f "$out.tries"
    [ "$(frames "$out")" = "$((b - a + 1))" ] || { echo "frames $a-$b incomplete"; exit 4; }
    echo ok > "$out.done"; rendered=$((rendered + 1))
  fi
  # join exactly these chunks, in order (never a leftover from another run)
  echo "file '${out##*/}'" >> "$D/list.txt"
  a=$((b + 1))
done
if [ "$SOUND" = 1 ]; then
  ffmpeg -y -v error -f concat -safe 0 -i "$D/list.txt" -map 0:v -map 0:a -c:v copy -c:a aac -b:a 320k \
    -movflags +faststart "$OUT" || exit 7
else
  ffmpeg -y -v error -f concat -safe 0 -i "$D/list.txt" -i "$PREVIEW" -map 0:v -map 1:a -c copy -movflags +faststart "$OUT" || exit 7
fi
[ "$(frames "$OUT")" = "$TOTAL" ] || { echo "joined file has the wrong frame count"; exit 8; }
vs=$(seconds "$OUT" v:0); as=$(seconds "$OUT" a:0)
awk -v v="${vs:-0}" -v a="${as:-0}" 'BEGIN { d = v - a; if (d < 0) d = -d; exit !(a > 0 && d <= 0.1) }' ||
  { echo "sound (${as:-none} s) and picture (${vs} s) are not the same length"; exit 8; }
echo DONE
