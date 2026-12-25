@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron runtime is missing. See README.md for local setup.
  pause
  exit /b 1
)

rem Some Electron-based terminals set this, which makes electron.exe run as Node.
set "ELECTRON_RUN_AS_NODE="

if not exist "%~dp0.runtime\userdata" mkdir "%~dp0.runtime\userdata"
if not exist "%~dp0.runtime\logs" mkdir "%~dp0.runtime\logs"

start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." "--user-data-dir=%~dp0.runtime\userdata" --enable-logging=file "--log-file=%~dp0.runtime\logs\electron.log"
endlocal
