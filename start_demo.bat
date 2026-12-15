@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   AgniShakti - Local Demo Launcher
echo ============================================
echo.

if not exist "src\ai_backend\venv\Scripts\python.exe" (
    echo [ERROR] Python venv not found at src\ai_backend\venv\Scripts\python.exe
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [INFO] Installing Next.js dependencies ^(node_modules not found^)...
    call npm ci
    if errorlevel 1 (
        echo [ERROR] npm ci failed.
        pause
        exit /b 1
    )
)

echo [1/2] Starting Python AI Backend on http://localhost:8000 ...
start "AgniShakti AI Backend (Port 8000)" cmd /k "cd /d "%~dp0src\ai_backend" && venv\Scripts\python.exe -m uvicorn ai_service:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul

echo [2/2] Starting Next.js Web App on http://localhost:3000 ...
start "AgniShakti Web App (Port 3000)" cmd /k "cd /d "%~dp0" && npm run dev"

timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo [READY] Both servers launched in separate windows.
echo         AI Backend : http://localhost:8000/health
echo         Web App    : http://localhost:3000
echo.
pause
