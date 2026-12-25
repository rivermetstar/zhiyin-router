@echo off
setlocal
pushd "%~dp0" || exit /b 1
if exist "runtime\node.exe" (
  "runtime\node.exe" scripts\serve.mjs --open
) else (
  where node >nul 2>nul || (
    echo Use the Windows x64 package or install Node.js 24 LTS from https://nodejs.org/
    pause
    popd
    exit /b 1
  )
  node scripts\serve.mjs --open
)
if errorlevel 1 pause
popd
endlocal
