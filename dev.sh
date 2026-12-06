#!/usr/bin/env bash
# One command, no keys: Python API (FastAPI) + React app (Vite). Ctrl-C stops both.
#   ./dev.sh                 normal mode (the first account you create is the admin)
#   DEMO_MODE=1 ./dev.sh     public-demo mode (24 h reset, caps, read-only admin)
set -euo pipefail
cd "$(dirname "$0")"
export BACKEND_PORT="${BACKEND_PORT:-8310}"
export FRONTEND_PORT="${FRONTEND_PORT:-5310}"
export APP_URL="${APP_URL:-http://localhost:$FRONTEND_PORT}"

PY="$(command -v python3.12 || command -v python3)"
if [ ! -x backend/.venv/bin/python ]; then
  "$PY" -m venv backend/.venv
  backend/.venv/bin/python -m pip install --quiet --disable-pip-version-check -r backend/requirements.txt
fi
[ -d frontend/node_modules ] || npm --prefix frontend install --no-audit --no-fund

(cd backend && exec .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port "$BACKEND_PORT" --reload) &
API_PID=$!
(cd frontend && exec node node_modules/vite/bin/vite.js) &
WEB_PID=$!
trap 'kill $API_PID $WEB_PID 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
echo "Tapewise: http://localhost:$FRONTEND_PORT  (API on http://127.0.0.1:$BACKEND_PORT)"
wait
