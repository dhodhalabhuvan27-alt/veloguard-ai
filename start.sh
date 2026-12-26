#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

# Pick venv python if present
if [[ -x "$ROOT_DIR/.venv/bin/python" ]]; then
  PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
else
  PYTHON_BIN="python3"
fi

if ! "$PYTHON_BIN" -c "import fastapi, uvicorn" >/dev/null 2>&1; then
  echo "[VeloGuard AI] Backend dependencies missing. Installing into .venv..."
  if command -v uv >/dev/null 2>&1; then
    uv venv "$ROOT_DIR/.venv"
    uv pip install --python "$ROOT_DIR/.venv/bin/python" -r "$ROOT_DIR/backend/requirements.txt"
    PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
  else
    python3 -m venv "$ROOT_DIR/.venv"
    "$ROOT_DIR/.venv/bin/pip" install -r "$ROOT_DIR/backend/requirements.txt"
    PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
  fi
fi

if [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
  echo "[VeloGuard AI] Installing frontend dependencies..."
  (cd "$ROOT_DIR/frontend" && npm install)
fi

cleanup() {
  echo ""
  echo "[VeloGuard AI] Shutting down servers..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[VeloGuard AI] Starting FastAPI backend on http://127.0.0.1:8000 ..."
(cd "$ROOT_DIR/backend" && "$PYTHON_BIN" -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload) &
BACKEND_PID=$!

echo "[VeloGuard AI] Starting Vite mission-control UI on http://127.0.0.1:5173 ..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "=========================================================="
echo "  VeloGuard AI is running!"
echo "  UI:  http://127.0.0.1:5173"
echo "  API: http://127.0.0.1:8000/docs"
echo "  Press Ctrl+C to stop both servers."
echo "=========================================================="
wait
