#!/bin/bash
# Start both backend and frontend

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "🚀 Starting Manufacturing Project Intelligence Platform"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Check .env
if [ ! -f "$ROOT_DIR/backend/.env" ]; then
  echo "❌ backend/.env not found. Create it with GEMINI_API_KEY=your_key"
  exit 1
fi

if grep -q "your_gemini_api_key_here" "$ROOT_DIR/backend/.env"; then
  echo "⚠️  Set your Gemini API key in backend/.env before running!"
  echo "   Edit backend/.env and replace 'your_gemini_api_key_here' with your key."
  exit 1
fi

# Start backend
echo "▶ Starting FastAPI backend on http://localhost:8000"
(cd "$ROOT_DIR/backend" && uvicorn main:app --reload --port 8000) &
BACKEND_PID=$!

sleep 2

# Start frontend
echo "▶ Starting React frontend on http://localhost:5173"
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "✅ Both services started"
echo "   Frontend: http://localhost:5173"
echo "   Backend:  http://localhost:8000"
echo "   API Docs: http://localhost:8000/docs"
echo ""
echo "Press Ctrl+C to stop both"

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo 'Stopped.'" INT TERM
wait
