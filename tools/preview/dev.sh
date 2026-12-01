#!/bin/sh
# Build the preview and copy what it serves to a folder outside ~/Documents
# (macOS won't let the preview server read Documents).
set -e
cd "$(dirname "$0")"
export PATH="$HOME/.local/node/bin:$PATH"
SERVE="${SUNDAY_SERVE:-/private/tmp/claude-501/-Users-maysmacmini-Library-Application-Support-Claude-scratch-workspaces-80f0a2ba-27f7-4814-bdfc-ba4a1a69928a-dd8a24ab-19ab-4938-8eed-7376536a6033-scratch-2026-11-30-9c2c5f/b287eb8e-5ef6-4017-b60b-1e648487c3b5/scratchpad/serve}"
npm run build --silent
mkdir -p "$SERVE/tools/preview"
rsync -a --delete ../../genesis/ "$SERVE/genesis/"
rsync -a --delete dist index.html "$SERVE/tools/preview/"
# bust the browser cache on every build
sed -i '' "s|dist/app.js[^\"]*|dist/app.js?v=$(date +%s)|" "$SERVE/tools/preview/index.html"
echo "served from $SERVE"
