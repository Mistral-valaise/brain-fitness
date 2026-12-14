#!/usr/bin/env bash
set -euo pipefail
# Assemble captured Brain Fitness multiplayer clip into an optimized web MP4 + poster (WEB-02, WEB-05).
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${PROMO_OUT:-$ROOT/scripts/promo/out}"
DEST="${1:-$OUT/brain-fitness-promo.mp4}"
POSTER="${2:-$OUT/brain-fitness-poster.jpg}"
CAPTIONS="$OUT/captions.srt"

if [ ! -f "$OUT/capture.webm" ]; then
  echo "Run python3 scripts/promo/capture.py first." >&2
  exit 1
fi

cat > "$CAPTIONS" <<'EOF'
1
00:00:00,500 --> 00:00:04,500
Brain Fitness — 12 cognitive drills and synchronized live multiplayer rooms

2
00:00:04,600 --> 00:00:09,500
Zero sign-in: build an avatar, share a 6-character code or local SVG QR

3
00:00:09,600 --> 00:00:18,000
Real-time SSE rounds stay synchronized across devices with 90s reconnect resilience

4
00:00:18,100 --> 00:00:26,000
Single-replica drain safety, OpenTelemetry metrics, and signed multi-arch containers
EOF

ffmpeg -y -i "$OUT/capture.webm" \
  -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#0b1020" \
  -c:v libx264 -preset medium -crf 24 -pix_fmt yuv420p -movflags +faststart \
  -an "$DEST"

ffmpeg -y -i "$OUT/poster-podium.png" -q:v 3 "$POSTER"
echo "Rendered $DEST and $POSTER (captions: $CAPTIONS)"
