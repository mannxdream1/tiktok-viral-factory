#!/usr/bin/env bash
# Build dist/tiktok-video-factory.zip: the skill folder plus a copy of the app (tracked files only).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -r "$ROOT/skill/tiktok-video-factory" "$STAGE/"
mkdir -p "$STAGE/tiktok-video-factory/app"
cd "$ROOT"
git ls-files --cached --others --exclude-standard | grep -v '^skill/' | grep -v '^dist/' | grep -v '^Super-Agent-Skill/' | grep -v '^\.claude/' | grep -v '^ops/' | grep -v '^CLAUDE.md$' | grep -v '^mmannxdream-app/' | grep -v '^control-center/' | while read -r f; do
  [ -f "$f" ] || continue
  mkdir -p "$STAGE/tiktok-video-factory/app/$(dirname "$f")"
  cp "$f" "$STAGE/tiktok-video-factory/app/$f"
done
mkdir -p "$STAGE/tiktok-video-factory/app/sfx" "$STAGE/tiktok-video-factory/app/fonts"
mkdir -p "$ROOT/dist"
rm -f "$ROOT/dist/tiktok-video-factory.zip"
(cd "$STAGE" && zip -qr "$ROOT/dist/tiktok-video-factory.zip" tiktok-video-factory)
echo "$ROOT/dist/tiktok-video-factory.zip ($(du -h "$ROOT/dist/tiktok-video-factory.zip" | cut -f1))"
