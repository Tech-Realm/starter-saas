#!/bin/sh
# npm test: backend tests (pytest, no network) and a production build of the frontend.
set -eu
cd "$(dirname "$0")/.."
PY="$(command -v python3.12 || command -v python3)"
if [ ! -x backend/.venv/bin/python ]; then
  "$PY" -m venv backend/.venv
fi
if ! backend/.venv/bin/python -c "import pytest, httpx, fastapi" 2>/dev/null; then
  backend/.venv/bin/python -m pip install --quiet --disable-pip-version-check -r backend/requirements-dev.txt
fi
(cd backend && .venv/bin/python -m pytest -q)
[ -d frontend/node_modules ] || npm --prefix frontend install --no-audit --no-fund
npm --prefix frontend run build
test -f frontend/dist/index.html && test -f frontend/dist/_headers
grep -q "Content-Security-Policy" frontend/dist/index.html
echo "OK: backend tests passed, frontend built with CSP."
