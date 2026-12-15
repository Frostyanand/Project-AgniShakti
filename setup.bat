@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   AgniShakti - Open Source Local Setup ^& Launcher
echo ========================================================
echo.

if not exist ".env.local" (
    echo [0/4] Creating .env.local from .env.example ...
    copy ".env.example" ".env.local" >nul
    echo [INFO] Created .env.local. You can configure Firebase in .env.local or via the /setup wizard in Chrome.
)

echo [1/4] Installing Node.js dependencies ...
if not exist "node_modules" (
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed. Ensure Node.js 18+ is installed.
        pause
        exit /b 1
    )
)

echo [2/4] Setting up Python AI environment ...
if not exist "src\ai_backend\venv\Scripts\python.exe" (
    python -m venv "src\ai_backend\venv"
    if errorlevel 1 (
        echo [ERROR] Python 3.10+ venv creation failed.
        pause
        exit /b 1
    )
)
"src\ai_backend\venv\Scripts\python.exe" -m pip install --upgrade pip >nul
"src\ai_backend\venv\Scripts\python.exe" -m pip install -r "src\ai_backend\requirements.txt"
if errorlevel 1 (
    echo [ERROR] Python dependency installation failed.
    pause
    exit /b 1
)

echo [3/4] Preparing fire ^& smoke model weights ...
"src\ai_backend\venv\Scripts\python.exe" "scripts\download_models.py"
if errorlevel 1 (
    echo [ERROR] Failed to prepare model weights. Check AGNI_MODELS_GDRIVE_URL in .env.local.
    pause
    exit /b 1
)

if not exist "agnishakti.exe" (
    echo [INFO] Compiling agnishakti.exe launcher ...
    "%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize+ /target:exe /out:"agnishakti.exe" "scripts\launcher\AgniShaktiLauncher.cs"
)

echo [4/4] Starting agnishakti.exe ...
"%~dp0agnishakti.exe"
