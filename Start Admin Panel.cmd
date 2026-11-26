@echo off
rem Opens the InterviewWin admin panel. It runs only on this computer and is never deployed.
cd /d "%~dp0admin"
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo.
  echo   First-time setup: paste your Supabase service_role key into admin\.env
  echo   ^(after SUPABASE_SERVICE_ROLE_KEY=^), save the file, then run this again.
  echo   Get the key here: https://supabase.com/dashboard/project/vcpvpzxytleafevindjb/settings/api-keys
  echo.
  start "" notepad ".env"
  pause
  exit /b 1
)
node server.mjs --open
pause
