#!/usr/bin/env bash
# Installs the mxhooks command (Python 3 standard library only) into ~/.local/bin.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME/.local/bin" "$HOME/.mmannxdream/hooks"
cp "$HERE/mxhooks.py" "$HOME/.mmannxdream/hooks/mxhooks.py"
printf '#!/usr/bin/env bash\nexec python3 "$HOME/.mmannxdream/hooks/mxhooks.py" "$@"\n' > "$HOME/.local/bin/mxhooks"
chmod +x "$HOME/.local/bin/mxhooks" "$HOME/.mmannxdream/hooks/mxhooks.py"
echo "Installed: $HOME/.local/bin/mxhooks"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "Add ~/.local/bin to your PATH:  echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.zshrc";; esac
"$HOME/.local/bin/mxhooks" modes
