@echo off
title Elvaris Arbitrage Terminal - Launcher
echo ============================================================
echo   ELVARIS ARBITRAGE TERMINAL - STARTING...
echo ============================================================

start "Elvaris Backend (FastAPI)" cmd /k "cd /d %~dp0backend && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
timeout /t 4 /nobreak >nul

start "Elvaris Frontend (Next.js)" cmd /k "cd /d %~dp0frontend && npm run start"
timeout /t 4 /nobreak >nul

start http://localhost:3000
echo.
echo Frontend: http://localhost:3000
echo Backend:  http://127.0.0.1:8000
echo API Docs: http://127.0.0.1:8000/docs
echo Keep this computer awake for continuous monitoring.
