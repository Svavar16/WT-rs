#!/usr/bin/env sh
# Regenerates the PWA icons and favicon from src/assets-src/icon.svg (`make pwa_assets` also does the iOS launch screens). Needs ImageMagick 7 (`magick`).
set -eu
cd "$(dirname "$0")/.."
src=src/assets-src/icon.svg
for size in 72 96 128 144 152 192 384 512; do
  magick -background none -density 384 "$src" -resize "${size}x${size}" "public/icons/icon-${size}x${size}.png"
done
magick -background none -density 384 "$src" -resize 180x180 public/icons/apple-touch-icon.png
magick -background none -density 384 "$src" -define icon:auto-resize=48,32,16 public/favicon.ico
