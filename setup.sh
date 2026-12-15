#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "========================================================"
echo "  AgniShakti - Open Source Local Setup & Launcher"
echo "========================================================"

if [ ! -f ".env.local" ]; then
  cp .env.example .env.local
  echo "[ACTION REQUIRED] Fill Firebase keys in .env.local and re-run ./setup.sh"
  exit 0
fi

[ -d "node_modules" ] || npm install

if [ ! -x "src/ai_backend/venv/bin/python" ]; then
  python3 -m venv src/ai_backend/venv
fi

src/ai_backend/venv/bin/python -m pip install --upgrade pip
src/ai_backend/venv/bin/python -m pip install -r src/ai_backend/requirements.txt
src/ai_backend/venv/bin/python scripts/download_models.py

(cd src/ai_backend && venv/bin/python -m uvicorn ai_service:app --host 127.0.0.1 --port 8000) &
AI_PID=$!

cleanup() {
  kill "$AI_PID" 2>/dev/null || true
}
trap cleanup EXIT

npm run dev &
WEB_PID=$!
sleep 4

if command -v google-chrome >/dev/null 2>&1; then
  google-chrome "http://localhost:3000/setup" >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:3000/setup" >/dev/null 2>&1 &
elif command -v open >/dev/null 2>&1; then
  open "http://localhost:3000/setup"
fi

wait "$WEB_PID"
