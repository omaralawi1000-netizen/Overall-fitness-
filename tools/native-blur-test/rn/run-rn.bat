@echo off
rem Double-click me. Builds the React Native (Expo) blur test and puts it on the phone
rem (USB or paired Wi-Fi debugging). The first run downloads about 2 GB and takes several minutes.
rem The heavy build files go to D:\aven2-build (C: is nearly full); only the source lives here.
setlocal
cd /d "%~dp0"
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
set "BUILD=D:\aven2-build\rn"
set "GRADLE_USER_HOME=D:\aven2-build\gradle-home"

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

echo Copying the source to %BUILD%...
robocopy . "%BUILD%" App.tsx app.json index.ts package.json package-lock.json tsconfig.json >nul
robocopy plugins "%BUILD%\plugins" /e >nul
cd /d "%BUILD%"

if not exist node_modules (
  echo Getting the packages...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo Package install failed. & pause & exit /b 1 )
)
echo Making the Android project...
call npx expo prebuild -p android --no-install
if errorlevel 1 ( echo Prebuild failed. & pause & exit /b 1 )
set "SDKF=%SDK:\=/%"
call echo sdk.dir=%%SDKF%%> android\local.properties
rem React Native needs CMake 3.31+ (its ninja handles long paths) and Windows long paths turned on.
if exist "%SDK%\cmake\3.31.6" call echo cmake.dir=%%SDKF%%/cmake/3.31.6>> android\local.properties

echo Building the app...
pushd android
call gradlew.bat --console=plain -q :app:assembleRelease
if errorlevel 1 ( popd & echo Build failed. & pause & exit /b 1 )
popd

echo Installing on the phone...
"%ADB%" -s %PHONE% install -r android\app\build\outputs\apk\release\app-release.apk
if errorlevel 1 ( echo Install failed. & pause & exit /b 1 )
"%ADB%" -s %PHONE% shell am start -n dev.aven2.blurtest.rn/.MainActivity >nul

echo.
echo  Done. The React Native test is open on the phone ("Blur test (RN)").
echo.
pause
