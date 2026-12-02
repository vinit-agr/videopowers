#!/bin/sh
# Resumable chunked 4K render for a Remotion composition. Plain POSIX shell; needs npx (Node), ffmpeg and ffprobe.
# Run from the Remotion project folder, as a background command with a log, for example:
#   nohup sh render_4k_chunks.sh BUNDLE COMP TOTAL_FRAMES PREVIEW.mp4 OUT.mp4 [STEP] > render-4k.log 2>&1 &
#   tail -n 20 render-4k.log        # check on it
# (In Claude Code, start it with the Bash tool's background option instead; it reports when the command exits.)
# - Renders muted video chunks of STEP frames (default 3500); a finished chunk is kept, so re-running after a
#   crash only redoes the chunk that was in progress.
# - The soundtrack is taken from PREVIEW.mp4: an approved lower-res render of the SAME composition (same frame
#   count). Remotion's audio-only pass (--codec=wav) still renders every frame, so don't use it.
# - Joins everything without re-encoding.
# - Env: GL=the Chrome GL backend; default by platform: angle on macOS, angle-egl on Linux with a GPU, swangle on
#   Linux with no GPU, angle elsewhere (references/platforms.md); set GL to override. CONC=browser tabs (default 8),
#   SCALE=render scale (default 1.5: a 2560x1440 composition to 3840x2160),
#   REMOTION=the command that runs the Remotion CLI (default "npx remotion").
B=$1; COMP=$2; TOTAL=$3; PREVIEW=$4; OUT=$5; STEP=${6:-3500}
[ -n "$OUT" ] || { echo "usage: BUNDLE COMP TOTAL_FRAMES PREVIEW.mp4 OUT.mp4 [STEP]"; exit 2; }
REMOTION=${REMOTION:-npx remotion}
if [ -z "$GL" ]; then
  case "$(uname -s)" in
    Darwin) GL=angle ;;
    Linux) if [ -e /dev/dri/renderD128 ] || [ -e /dev/nvidiactl ]; then GL=angle-egl; else GL=swangle; fi ;;
    *) GL=angle ;;
  esac
fi
echo "gl: $GL"
D="$(dirname "$OUT")/chunks-4k"
mkdir -p "$D"
frames() { ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 "$1" 2>/dev/null; }
i=0; a=0
while [ "$a" -lt "$TOTAL" ]; do
  b=$((a + STEP - 1)); [ "$b" -ge "$TOTAL" ] && b=$((TOTAL - 1))
  out="$D/chunk$i.mp4"
  if [ ! -s "$out.done" ] && [ -s "$out" ] && [ "$(frames "$out")" = "$((b - a + 1))" ]; then echo ok > "$out.done"; fi
  if [ ! -s "$out.done" ]; then
    rm -f "$out"
    echo "chunk$i ($a-$b) rendering"
    # $REMOTION is split into words on purpose ("npx remotion").
    $REMOTION render "$B" "$COMP" "$out" --frames="$a-$b" --scale="${SCALE:-1.5}" --codec=h264 --muted \
      --concurrency="${CONC:-8}" --gl="$GL" || { echo "chunk$i failed"; exit 4; }
    [ "$(frames "$out")" = "$((b - a + 1))" ] || { echo "chunk$i incomplete"; exit 4; }
    echo ok > "$out.done"
  fi
  i=$((i + 1)); a=$((b + 1))
done
n=0; : > "$D/list.txt"
while [ -s "$D/chunk$n.mp4.done" ]; do echo "file 'chunk$n.mp4'" >> "$D/list.txt"; n=$((n + 1)); done
ffmpeg -y -v error -f concat -safe 0 -i "$D/list.txt" -i "$PREVIEW" -map 0:v -map 1:a -c copy -movflags +faststart "$OUT" || exit 7
[ "$(frames "$OUT")" = "$TOTAL" ] || { echo "joined file has the wrong frame count"; exit 8; }
echo DONE
