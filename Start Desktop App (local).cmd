@echo off
rem Opens the InterviewWin desktop app against your LOCAL website (http://127.0.0.1:3001).
rem Start the local website first with "Start InterviewWin.cmd".
rem Once the website is deployed, open InterviewWin normally from the Start menu instead.
cd /d "%~dp0"
set "IW_APP_URL=http://127.0.0.1:3001"
set "ELECTRON_RUN_AS_NODE="
rem Run this checkout's desktop code and leave any existing session alone.
if not exist "%~dp0desktop\node_modules\electron\dist\electron.exe" (
  echo Install the desktop dependencies with npm ci in the desktop folder first.
  pause
  exit /b 1
)
start "InterviewWin local" /d "%~dp0desktop" "%~dp0desktop\node_modules\electron\dist\electron.exe" .
