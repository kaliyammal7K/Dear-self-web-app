@echo off
setlocal
cd /d "%~dp0"

set "URL=http://127.0.0.1:5173/"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required to run Dear Self. Please install Node.js and try again.
  pause
  exit /b 1
)

node "scripts\daemon.js" start
if errorlevel 1 (
  echo Failed to start Dear Self background server. Check .serve.log for details.
  pause
  exit /b 1
)

start "" "%URL%"
exit /b 0
