#!/usr/bin/env bash
# Installs the mxvoice command (free offline voice-over) on Mac or Linux.
# Needs Python 3.10+. Uses uv if present, otherwise pipx, otherwise a private venv.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="${MXVOICE_DIR:-$HOME/.mmannxdream/mxvoice}"
mkdir -p "$DEST" "$HOME/.local/bin"
cp "$HERE/mxvoice.py" "$DEST/mxvoice.py"
if command -v uv >/dev/null; then uv venv -q --allow-existing "$DEST/.venv"; VIRTUAL_ENV="$DEST/.venv" uv pip install -q kokoro-onnx soundfile
else python3 -m venv "$DEST/.venv"; "$DEST/.venv/bin/pip" install -q kokoro-onnx soundfile; fi
cat > "$HOME/.local/bin/mxvoice" <<EOF
#!/usr/bin/env bash
exec "$DEST/.venv/bin/python" "$DEST/mxvoice.py" "\$@"
EOF
chmod +x "$HOME/.local/bin/mxvoice"
"$HOME/.local/bin/mxvoice" setup
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo 'Add this to your shell profile:  export PATH="$HOME/.local/bin:$PATH"';; esac
echo "Done. Start the voice server for the app with:  mxvoice serve"
