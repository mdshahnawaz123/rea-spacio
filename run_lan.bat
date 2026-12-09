@echo off
title Siteform (LAN Protection)
cd /d "%~dp0"
echo ==============================================================================
echo SECURITY NOTICE: Unauthenticated LAN deployment is blocked by default.
echo REA Spacio does not have backend user authentication, TLS, or project
echo access control. Exposing the server on a LAN allows anyone on the local
echo network to read, modify, or delete project designs without credentials.
echo.
echo For security, ordinary startup stays on local loopback 127.0.0.1.
echo To start safely on loopback, run run.bat instead.
echo ==============================================================================

set "LAN_OPT_IN=0"
if "%SPACIO_ALLOW_INSECURE_LAN%"=="1" set "LAN_OPT_IN=1"
for %%a in (%*) do (
  if "%%a"=="--insecure-lan" set "LAN_OPT_IN=1"
)

if "%LAN_OPT_IN%"=="0" (
  echo.
  echo [BLOCKED] Insecure LAN mode was requested without explicit opt-in.
  echo If you deliberately require insecure LAN testing in an isolated lab:
  echo   1. Set the environment variable: set SPACIO_ALLOW_INSECURE_LAN=1
  echo   2. Or run with explicit flag:    run_lan.bat --insecure-lan
  echo.
  echo Defaulting to safe local loopback 127.0.0.1...
  echo.
  where py >nul 2>nul
  if errorlevel 1 (
    python server.py --open %*
  ) else (
    py -3 server.py --open %*
  )
) else (
  echo.
  echo [WARNING] Explicit opt-in detected. Running in INSECURE LAN mode.
  echo Anyone on your local network can access and edit all project files.
  echo.
  where py >nul 2>nul
  if errorlevel 1 (
    python server.py --lan --insecure-lan --open %*
  ) else (
    py -3 server.py --lan --insecure-lan --open %*
  )
)
pause
