#!/usr/bin/env bash
# Install every skill in SKILLS.md at its reviewed commit into ~/.claude/skills (or $SKILLS_DIR).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${SKILLS_DIR:-$HOME/.claude/skills}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir -p "$DEST"

fetch() { # repo sha dir
  git init -q "$TMP/$3"
  git -C "$TMP/$3" fetch -q --depth 1 "https://github.com/$1" "$2"
  git -C "$TMP/$3" checkout -q FETCH_HEAD
}
put() { rm -rf "${DEST:?}/$2"; cp -R "$1" "$DEST/$2"; rm -rf "$DEST/$2/.git"; echo "  ✓ $2"; }

echo "Installing skills into $DEST"
fetch Hao0321/claude-skill-social-post a4832ae06ed82e59d40e8859a086c21ec23512f9 social
put "$TMP/social/social-post" social-post
[ -f "$DEST/social-post/style_profile.md" ] || cp "$DEST/social-post/style_profile.example.md" "$DEST/social-post/style_profile.md"
[ -f "$DEST/social-post/content_plan.md" ] || cp "$DEST/social-post/content_plan.example.md" "$DEST/social-post/content_plan.md"

fetch aaaronmiller/create-viral-content aba6705d6257bab6042dde9a914b63a38227afe4 viral
put "$TMP/viral" create-viral-content

fetch noobnooc/agent 1f594b5dd4db0371bba49e8ca131d69b17218137 noob
put "$TMP/noob/skills/wtf" wtf
put "$TMP/noob/skills/better-codex" better-codex

fetch zarazhangrui/frontend-slides 9906a34d640d2111f724544cbc50f7f130569ae1 slides
mkdir -p "$TMP/fs/scripts"
cp "$TMP/slides/"{SKILL.md,STYLE_PRESETS.md,viewport-base.css,html-template.md,animation-patterns.md} "$TMP/fs/"
cp -R "$TMP/slides/bold-template-pack" "$TMP/fs/"
cp "$TMP/slides/scripts/"{extract-pptx.py,deploy.sh,export-pdf.sh} "$TMP/fs/scripts/"
put "$TMP/fs" frontend-slides

fetch wheresryan22/anatomy 1482e8469b0a9e0d8cc18ea2740a01423d29ae80 anatomy
put "$TMP/anatomy" anatomy

# Our own skill, built from this repo
if bash "$ROOT/skill/build_skill.sh" >/dev/null 2>&1 && command -v unzip >/dev/null; then
  rm -rf "$DEST/tiktok-video-factory"
  unzip -q "$ROOT/dist/tiktok-video-factory.zip" -d "$DEST" && echo "  ✓ tiktok-video-factory (run its setup once: bash $DEST/tiktok-video-factory/scripts/setup.sh)"
else
  echo "  ! tiktok-video-factory: build failed or unzip missing; unzip dist/tiktok-video-factory.zip into $DEST manually"
fi
echo "Done. Restart Claude Code to load the skills."
