#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_ZIP="$ROOT_DIR/veloguard-ai-submission.zip"

rm -f "$OUT_ZIP"

cd "$ROOT_DIR"
zip -r "$OUT_ZIP" . \
  -x "node_modules/*" \
  -x "frontend/node_modules/*" \
  -x "frontend/dist/*" \
  -x "dist/*" \
  -x ".venv/*" \
  -x "venv/*" \
  -x ".git/*" \
  -x ".pytest_cache/*" \
  -x "*/__pycache__/*" \
  -x "__pycache__/*" \
  -x "*.pyc" \
  -x ".DS_Store" \
  -x "*/.DS_Store" \
  -x ".netlify/*" \
  -x "*.zip"

echo ""
echo "[VeloGuard AI] Clean submission archive created:"
ls -lh "$OUT_ZIP"
echo ""
echo "[VeloGuard AI] Archive contents preview (top 40 entries):"
unzip -l "$OUT_ZIP" | head -n 45
