@echo off
rem Double-click me. Builds the native blur test, puts it on the phone plugged in by USB,
rem and opens the matching web version in the phone's Chrome. Close the windows when done.
setlocal
cd /d "%~dp0"
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
if not exist local.properties (
  set "SDKF=%SDK:\=/%"
  call echo sdk.dir=%%SDKF%%> local.properties
)

"%ADB%" -d get-state >nul 2>&1
if errorlevel 1 (
  echo.
  echo  No phone found. Plug it in by USB, turn on USB debugging,
  echo  tap Allow on the phone, then double-click this file again.
  echo.
  pause
  exit /b 1
)

echo Building the app (about a minute the first time)...
call gradlew.bat --console=plain -q :app:assembleRelease
if errorlevel 1 ( echo Build failed. & pause & exit /b 1 )

echo Installing on the phone...
"%ADB%" -d install -r app\build\outputs\apk\release\app-release.apk
if errorlevel 1 ( echo Install failed. & pause & exit /b 1 )

echo Starting the web version...
start "Blur test web server" node serve.mjs
"%ADB%" -d reverse tcp:8765 tcp:8765 >nul
"%ADB%" -d shell am start -a android.intent.action.VIEW -d http://localhost:8765/ com.android.chrome >nul
"%ADB%" -d shell am start -n dev.aven2.blurtest/.MainActivity >nul

echo.
echo  Done. On the phone: the native test is open, and Chrome has the web test.
echo  Switch between them with the recent-apps button.
echo  Keep the "Blur test web server" window open while you test.
echo.
pause
