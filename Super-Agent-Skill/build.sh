#!/usr/bin/env bash
# Maintainer script: (re)assemble Super-Agent-Skill/skills/ and tech-team/ from their sources.
# Third-party skills are fetched at the reviewed commits in registry/SKILLS.md. Run from anywhere.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; REPO="$(cd "$HERE/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
OUT="$HERE/skills"
# animation skills vendored from iart-ai at the commits pinned in registry/SKILLS.md: kept as reviewed, not re-fetched
VENDORED="javascript-animation soundtrack threejs-animation shader-glsl particle-system caption-animation short-form-video lower-thirds countdown-video kinetic-typography"
mkdir -p "$TMP/keep"; for v in $VENDORED; do [ -d "$OUT/$v" ] && cp -R "$OUT/$v" "$TMP/keep/"; done
rm -rf "$OUT"; mkdir -p "$OUT"
for v in $VENDORED; do [ -d "$TMP/keep/$v" ] && cp -R "$TMP/keep/$v" "$OUT/" && echo "  ✓ $v (vendored)"; done
fetch() { git init -q "$TMP/$3"; git -C "$TMP/$3" fetch -q --depth 1 "https://github.com/$1" "$2"; git -C "$TMP/$3" checkout -q FETCH_HEAD; }
put() { cp -R "$1" "$OUT/$2"; rm -rf "$OUT/$2/.git" "$OUT/$2/.github"; echo "  ✓ $2"; }

echo "Assembling skills"
fetch Hao0321/claude-skill-social-post a4832ae06ed82e59d40e8859a086c21ec23512f9 social
put "$TMP/social/social-post" social-post; cp "$TMP/social/LICENSE" "$OUT/social-post/LICENSE"
fetch aaaronmiller/create-viral-content aba6705d6257bab6042dde9a914b63a38227afe4 viral
put "$TMP/viral" create-viral-content
fetch zarazhangrui/frontend-slides 9906a34d640d2111f724544cbc50f7f130569ae1 slides
mkdir -p "$TMP/fs/scripts"
cp "$TMP/slides/"{SKILL.md,STYLE_PRESETS.md,viewport-base.css,html-template.md,animation-patterns.md,LICENSE} "$TMP/fs/"
cp -R "$TMP/slides/bold-template-pack" "$TMP/fs/"
cp "$TMP/slides/scripts/"{extract-pptx.py,deploy.sh,export-pdf.sh} "$TMP/fs/scripts/"
put "$TMP/fs" frontend-slides
fetch wheresryan22/anatomy 1482e8469b0a9e0d8cc18ea2740a01423d29ae80 anatomy
put "$TMP/anatomy" anatomy
bash "$REPO/skill/build_skill.sh" >/dev/null
unzip -q "$REPO/dist/tiktok-video-factory.zip" -d "$OUT" && echo "  ✓ tiktok-video-factory (built from this repo)"

for s in "$HERE"/own-skills/*/; do put "$s" "$(basename "$s")"; done   # our own skills (viral-hooks, ...)

echo "Copying the tech team"
rm -rf "$HERE/tech-team"; mkdir -p "$HERE/tech-team/agents"
cp "$REPO"/.claude/agents/*.md "$HERE/tech-team/agents/"
cp "$REPO/ops/OPS.md" "$REPO/ops/LEARNINGS.md" "$HERE/tech-team/"
echo "Done. wtf and better-codex have no license, so install.sh fetches them from their author instead of bundling."
