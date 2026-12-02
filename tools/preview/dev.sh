#!/bin/sh
# Build the preview and copy what it serves to a folder outside ~/Documents
# (macOS won't let the preview server read Documents).
set -e
cd "$(dirname "$0")"
export PATH="$HOME/.local/node/bin:$PATH"
SERVE="${SUNDAY_SERVE:-/private/tmp/claude-501/-Users-maysmacmini-Documents-sunday-school/b287eb8e-5ef6-4017-b60b-1e648487c3b5/scratchpad/serve}"
npm run build --silent
mkdir -p "$SERVE/tools/preview"
rsync -a --delete ../../genesis/ "$SERVE/genesis/"
rsync -a --delete --exclude AUDIT.md ../../field-trip/ "$SERVE/field-trip/"
rsync -a --delete dist index.html "$SERVE/tools/preview/"
# bust the browser cache on every build
sed -i '' "s|dist/app.js[^\"]*|dist/app.js?v=$(date +%s)|" "$SERVE/tools/preview/index.html"
echo "served from $SERVE"
