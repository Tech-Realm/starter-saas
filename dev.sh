#!/usr/bin/env bash
# One command: install if needed, then API (Express) + web (Vite) together. Ctrl-C stops both.
# No keys needed: every provider whose key is empty runs on the built-in local mock.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --no-audit --no-fund
export API_PORT="${API_PORT:-8787}"
export PORT="${PORT:-5173}"
node server/index.js --dev &
API_PID=$!
node node_modules/vite/bin/vite.js &
WEB_PID=$!
trap 'kill $API_PID $WEB_PID 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
echo "App: http://localhost:$PORT  (API on 127.0.0.1:$API_PORT)"
wait
