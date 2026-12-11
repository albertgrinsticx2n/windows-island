@echo off
setlocal EnableExtensions

rem Strip trailing backslash from %~dp0 to avoid Windows CRT \" quote escaping
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

cd /d "%APP_DIR%"

rem Check if Electron needs installing or upgrading from buggy 35.x to 45.x (fixes Win11 white bar)
set "NEED_INSTALL=0"
if not exist "%APP_DIR%\node_modules\electron\dist\electron.exe" set "NEED_INSTALL=1"
findstr /C:"\"version\": \"35." "%APP_DIR%\node_modules\electron\package.json" >nul 2>&1
if %errorlevel%==0 set "NEED_INSTALL=1"

if "%NEED_INSTALL%"=="1" (
  echo [Liquid Island] Upgrading Electron to 45.6.1 ^(fixes Windows 11 white title bar^)...
  call npm install
  if errorlevel 1 (
    echo.
    echo [Liquid Island] File locked! Please right-click the Liquid Island tray icon and click "Quit" first, then run again.
    pause
    exit /b 1
  )
  if not exist "%APP_DIR%\node_modules\electron\dist\electron.exe" (
    node "%APP_DIR%\node_modules\electron\install.js"
  )
)

if not exist "%APP_DIR%\dist\index.html" (
  echo [Liquid Island] Building production bundle...
  call npm run build
  if errorlevel 1 (
    echo [Liquid Island] Build failed.
    pause
    exit /b 1
  )
)

start "" /D "%APP_DIR%" "%APP_DIR%\node_modules\electron\dist\electron.exe" "%APP_DIR%"
endlocal
