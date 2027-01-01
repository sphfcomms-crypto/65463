@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if not errorlevel 1 (
  node.exe scripts\play.cjs --open
) else if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" (
  "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" scripts\play.cjs --open
) else (
  echo Node.js is required. Install Node.js, then open this file again.
)
if errorlevel 1 pause
endlocal
