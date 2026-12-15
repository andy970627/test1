#!/usr/bin/env bash
# 用法：preview.sh <原始檔> <輸出名(不含副檔名)> [輸出資料夾]
# 圖片→webp(寬≤1600)；影片→mp4 960 寬 H.264＋faststart，另出 poster.webp；wav/音檔→mp3 128k
set -euo pipefail
src="$1"; name="$2"; out="${3:-$(dirname "$0")/../media}"
mkdir -p "$out"
case "${src,,}" in
  *.png|*.jpg|*.jpeg|*.webp)
    ffmpeg -v error -y -i "$src" -vf "scale='min(1600,iw)':-2" -c:v libwebp -quality 80 "$out/$name.webp" ;;
  *.mp4|*.mov|*.webm)
    ffmpeg -v error -y -i "$src" -vf "scale='min(960,iw)':-2,fps=30" -c:v libx264 -preset veryfast -crf ${CRF:-30} -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart "$out/$name.mp4"
    ffmpeg -v error -y -ss ${POSTER_AT:-3} -i "$src" -frames:v 1 -vf "scale=960:-2" -c:v libwebp -quality 75 "$out/$name-poster.webp" ;;
  *.wav|*.mp3|*.ogg|*.flac)
    ffmpeg -v error -y -i "$src" -c:a libmp3lame -b:a 128k "$out/$name.mp3" ;;
  *) echo "不支援：$src" >&2; exit 1 ;;
esac
ls -la "$out/$name"* | awk '{print $5, $9}'
