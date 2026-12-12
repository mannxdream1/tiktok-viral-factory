#!/usr/bin/env bash
# Install the Super Agent and every skill it uses into ~/.claude/skills (or $SKILLS_DIR).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${SKILLS_DIR:-$HOME/.claude/skills}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir -p "$DEST"
put() { rm -rf "${DEST:?}/$2"; cp -R "$1" "$DEST/$2"; echo "  ✓ $2"; }

echo "Installing into $DEST"
# The super agent itself: SKILL.md + studio + tech team + registry
mkdir -p "$TMP/super-agent"
cp "$HERE/SKILL.md" "$HERE/README.md" "$TMP/super-agent/"
cp -R "$HERE/studio" "$HERE/tech-team" "$HERE/registry" "$HERE/memory" "$TMP/super-agent/"
[ -d "$HERE/knowledge" ] && cp -R "$HERE/knowledge" "$TMP/super-agent/"
put "$TMP/super-agent" super-agent

# Bundled skills (MIT licensed or our own)
for s in "$HERE"/skills/*/; do put "$s" "$(basename "$s")"; done
[ -f "$DEST/viral-hooks/scripts/install_cli.sh" ] && bash "$DEST/viral-hooks/scripts/install_cli.sh" >/dev/null && echo "  ✓ mxhooks command (viral hooks CLI) in ~/.local/bin"
[ -f "$DEST/social-post/style_profile.md" ] || cp "$DEST/social-post/style_profile.example.md" "$DEST/social-post/style_profile.md"
[ -f "$DEST/social-post/content_plan.md" ] || cp "$DEST/social-post/content_plan.example.md" "$DEST/social-post/content_plan.md"

# Unlicensed upstream skills: fetched from their author at the reviewed commit, never bundled
if git init -q "$TMP/noob" && git -C "$TMP/noob" fetch -q --depth 1 https://github.com/noobnooc/agent 1f594b5dd4db0371bba49e8ca131d69b17218137 \
   && git -C "$TMP/noob" checkout -q FETCH_HEAD; then
  put "$TMP/noob/skills/wtf" wtf; put "$TMP/noob/skills/better-codex" better-codex
else
  echo "  ! wtf / better-codex: could not reach GitHub; skipped"
fi
echo
echo "Done. Restart Claude Code. One-time setup for videos: bash $DEST/tiktok-video-factory/scripts/setup.sh"
