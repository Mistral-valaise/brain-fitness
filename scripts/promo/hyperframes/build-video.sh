#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
OUT_MP4="${1:-$REPO_ROOT/docs/media/brain-fitness-promo.mp4}"

mkdir -p "$SCRIPT_DIR/assets" "$SCRIPT_DIR/dist" "$(dirname "$OUT_MP4")"

# Stage real app screenshots & hero banner
cp "$REPO_ROOT/docs/"{home.png,room.png,orbit.png,breathe.png,desktop.jpg} "$SCRIPT_DIR/assets/"
cp "$REPO_ROOT/docs/media/hero-banner.jpg" "$SCRIPT_DIR/assets/hero-banner.jpg"

cd "$SCRIPT_DIR"

# 1. Generate 100% original license-free soundtrack
node generate-audio.mjs assets/soundtrack.wav

# 2. Validate & render 1080p video via HyperFrames (Apache 2.0)
npx --yes hyperframes@0.9.104 check
npx --yes hyperframes@0.9.104 render --output dist/video-silent.mp4 --quality standard

# 3. Mux mastered AAC audio (-16 LUFS) + compact web-friendly H.264 faststart
ffmpeg -y -v error \
  -i dist/video-silent.mp4 \
  -i assets/soundtrack.wav \
  -map 0:v:0 -map 1:a:0 \
  -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p -movflags +faststart \
  -af "highpass=f=30,loudnorm=I=-16:TP=-1.5:LRA=11" \
  -c:a aac -b:a 160k -ar 48000 -ac 2 \
  -shortest "$OUT_MP4"

echo "Built: $OUT_MP4"
ls -lh "$OUT_MP4"
