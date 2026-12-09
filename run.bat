@echo off
title Siteform
cd /d "%~dp0"
echo Starting Siteform... (close this window to stop it)
where py >nul 2>nul
if %ERRORLEVEL%==0 (
  py -3 server.py --open %*
) else (
  python server.py --open %*
)
if not %ERRORLEVEL%==0 (
  echo.
  echo Siteform could not start. Python 3.10 or newer is needed: https://www.python.org/downloads/
  pause
)
