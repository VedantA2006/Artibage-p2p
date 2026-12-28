@echo off
title Elvaris Arbitrage Terminal - Stop
echo Stopping Elvaris Terminal processes...
taskkill /FI "WINDOWTITLE eq Elvaris Backend (FastAPI)*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq Elvaris Frontend (Next.js)*" /T /F >nul 2>nul
echo [OK] Stopped.
pause
