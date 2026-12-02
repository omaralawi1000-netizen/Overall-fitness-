@echo off
rem Double-click me. Builds the native blur test, puts it on the phone (USB or paired Wi-Fi debugging),
rem and opens the matching web version in the phone's Chrome. Close the windows when done.
setlocal
cd /d "%~dp0"
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
if not exist local.properties (
  set "SDKF=%SDK:\=/%"
  call echo sdk.dir=%%SDKF%%> local.properties
)

rem The phone is the first connected device that is not the PC's emulator.
set "PHONE="
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" (echo %%a| findstr /b "emulator-" >nul || set "PHONE=%%a")
if not defined PHONE (
  echo.
  echo  No phone found. Plug it in by USB with USB debugging on, or turn on
  echo  Wireless debugging (paired once with this PC), then double-click this file again.
  echo.
  pause
  exit /b 1
)

echo Building the app (about a minute the first time)...
call gradlew.bat --console=plain -q :app:assembleRelease
if errorlevel 1 ( echo Build failed. & pause & exit /b 1 )

echo Installing on the phone...
"%ADB%" -s %PHONE% install -r app\build\outputs\apk\release\app-release.apk
if errorlevel 1 ( echo Install failed. & pause & exit /b 1 )

echo Starting the web version...
start "Blur test web server" node serve.mjs
"%ADB%" -s %PHONE% reverse tcp:8765 tcp:8765 >nul
"%ADB%" -s %PHONE% shell am start -a android.intent.action.VIEW -d http://localhost:8765/ com.android.chrome >nul
"%ADB%" -s %PHONE% shell am start -n dev.aven2.blurtest/.MainActivity >nul

echo.
echo  Done. On the phone: the native test is open, and Chrome has the web test.
echo  Switch between them with the recent-apps button.
echo  Keep the "Blur test web server" window open while you test.
echo.
pause
