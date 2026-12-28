@echo off
title Elvaris Arbitrage Terminal - Backup
set TS=%date:~10,4%%date:~4,2%%date:~7,2%_%time:~0,2%%time:~3,2%%time:~6,2%
set TS=%TS: =0%
if not exist data\backups mkdir data\backups
if exist data\elvaris.db (
  copy data\elvaris.db "data\backups\elvaris_%TS%.db" >nul
  echo [OK] Database backed up to data\backups\elvaris_%TS%.db
) else (
  echo [WARN] data\elvaris.db not found yet.
)
pause
