@echo off
rem Double-click me: builds the Aven 2 app (React Native) and puts it on the phone
rem (USB, or paired Wi-Fi debugging). The first run downloads about 2 GB and takes several minutes.
rem The heavy build files go to D:\aven2-build\app (C: is nearly full); only the source lives in the repo.
rem "run.bat build" only builds, without a phone.
setlocal
cd /d "%~dp0..\.."
set "REPO=%CD%"
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
set "BUILD=D:\aven2-build\app"
set "GRADLE_USER_HOME=D:\aven2-build\gradle-home"

set "PHONE="
if /i "%~1"=="build" goto copy
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" (echo %%a| findstr /b "emulator-" >nul || set "PHONE=%%a")
if defined PHONE goto copy
echo.
echo  No phone found. Plug it in by USB with USB debugging on, or turn on
echo  Wireless debugging (paired once with this PC), then double-click this file again.
echo.
pause
exit /b 1

:copy
echo Copying the source to %BUILD%...
rem The app and the plain TypeScript it shares with the rest of the repo, in the same folder layout.
robocopy "%REPO%\src\native" "%BUILD%\src\native" /mir /xd node_modules android .expo >nul
robocopy "%REPO%\src\motion" "%BUILD%\src\motion" /mir >nul
robocopy "%REPO%\src\engine" "%BUILD%\src\engine" /mir >nul
robocopy "%REPO%\src\coach" "%BUILD%\src\coach" /mir >nul
robocopy "%REPO%\src\food" "%BUILD%\src\food" /mir >nul
robocopy "%REPO%\src\home" "%BUILD%\src\home" /mir >nul
cd /d "%BUILD%\src\native"

echo Getting the packages...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 ( echo Package install failed. & pause & exit /b 1 )
call npx tsc --noEmit
if errorlevel 1 ( echo Type check failed. & pause & exit /b 1 )

echo Making the Android project...
call npx expo prebuild -p android --no-install
if errorlevel 1 ( echo Prebuild failed. & pause & exit /b 1 )
set "SDKF=%SDK:\=/%"
call echo sdk.dir=%%SDKF%%> android\local.properties
rem React Native needs CMake 3.31+ (its ninja handles long paths) and Windows long paths turned on.
if exist "%SDK%\cmake\3.31.6" call echo cmake.dir=%%SDKF%%/cmake/3.31.6>> android\local.properties

echo Building the app...
pushd android
call "%CD%\gradlew.bat" --console=plain -q :app:assembleRelease
if errorlevel 1 ( popd & echo Build failed. & pause & exit /b 1 )
popd
if not defined PHONE (
  echo Built: %BUILD%\src\native\android\app\build\outputs\apk\release\app-release.apk
  exit /b 0
)

echo Installing on the phone...
"%ADB%" -s %PHONE% install -r android\app\build\outputs\apk\release\app-release.apk
if errorlevel 1 ( echo Install failed. Do NOT uninstall Aven 2 to get past this: that deletes your data. Ask Claude. & pause & exit /b 1 )
"%ADB%" -s %PHONE% shell am start -n dev.aven2.app/.MainActivity >nul

echo.
echo  Done. "Aven 2" is open on the phone.
echo.
pause
