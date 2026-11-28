#!/usr/bin/env bash
# Contact sheet of a rendered video (6 frames side by side) for a quick visual check.
# Usage: preview.sh video.mp4   ->  writes video.preview.png next to it
set -euo pipefail
V="$1"
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$V")
OUT="${V%.*}.preview.png"
FPS=$(python3 -c "print(6/max(float('$D'),0.1))" 2>/dev/null || echo "0.3")
ffmpeg -v error -y -i "$V" -vf "fps=$FPS,scale=270:-1,tile=6x1:padding=6:color=white" -frames:v 1 "$OUT"
echo "$OUT"
