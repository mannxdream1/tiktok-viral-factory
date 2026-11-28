#!/usr/bin/env bash
# One-time setup for the TikTok Video Factory skill (macOS / Linux).
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="$SKILL_DIR/app"
[ -d "$APP" ] || { echo "ERROR: $APP not found. Re-download the full skill zip."; exit 1; }

PY=""
for c in python3.13 python3.12 python3.11 python3.10 python3; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)'; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "MISSING: Python 3.10+. Install it: macOS 'brew install python@3.12', Ubuntu 'sudo apt install python3 python3-venv'."
  exit 1
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "MISSING: FFmpeg. Install it: macOS 'brew install ffmpeg', Ubuntu 'sudo apt install ffmpeg'."
  exit 1
fi

echo "Using $($PY --version) and $(ffmpeg -version | head -1 | cut -d' ' -f1-3)"
"$PY" -m venv "$APP/.venv"
"$APP/.venv/bin/python" -m pip install -q --upgrade pip
echo "Installing Python packages (a few minutes)..."
"$APP/.venv/bin/python" -m pip install -q -r "$APP/requirements.txt"
[ -f "$APP/.env" ] || cp "$APP/.env.example" "$APP/.env"
chmod +x "$SKILL_DIR/scripts/tvf" "$SKILL_DIR/scripts/preview.sh" 2>/dev/null || true
echo
"$SKILL_DIR/scripts/tvf" doctor || true
echo
echo "Setup done. Optional API keys go in: $APP/.env"
