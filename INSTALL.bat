@echo off
title Elvaris Arbitrage Terminal - Installer
echo ============================================================
echo   ELVARIS ARBITRAGE TERMINAL - INSTALLER (Elvaris Capital)
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3.11+ is not installed or not in PATH.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is not installed or not in PATH.
  pause
  exit /b 1
)

if not exist data mkdir data
if not exist logs mkdir logs
if not exist data\backups mkdir data\backups

if not exist .env (
  copy .env.example .env >nul
  echo [OK] Created .env from .env.example
)

echo [1/3] Setting up Python virtual environment...
if not exist backend\.venv python -m venv backend\.venv
call backend\.venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install -r backend\requirements.txt
if errorlevel 1 (
  echo [ERROR] Backend dependency installation failed.
  pause
  exit /b 1
)

echo [2/3] Installing frontend dependencies...
pushd frontend
call npm install
if errorlevel 1 (
  popd
  echo [ERROR] Frontend dependency installation failed.
  pause
  exit /b 1
)
echo [3/3] Building frontend...
call npm run build
popd

echo.
echo [SUCCESS] Installation complete! Run START.bat to launch Elvaris Terminal.
pause
