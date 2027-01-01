@echo off
rem Double-click me: builds the Aven 2 app (React Native) and puts it on the phone
rem (USB, or paired Wi-Fi debugging). The first run downloads about 2 GB and takes several minutes.
rem The heavy build files go to D:\aven2-build\app (C: is nearly full); only the source lives in the repo.
rem "run.bat build" only builds, without a phone.
rem "run.bat emu <name> [emulator-NNNN]" builds for an emulator in D:\aven2-build\emu-<name> and installs it on the running
rem emulator: the way every part thread checks its work. Only the assembler thread installs on Omar's phone
rem (docs/native-app.md, "How the app is put together").
setlocal
cd /d "%~dp0..\.."
set "REPO=%CD%"
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
set "BUILD=D:\aven2-build\app"
set "GRADLE_USER_HOME=D:\aven2-build\gradle-home"

set "PHONE="
set "ARCH="
if /i "%~1"=="emu" goto emu
if /i "%~1"=="build" goto copy
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" (echo %%a| findstr /b "emulator-" >nul || set "PHONE=%%a")
if defined PHONE goto copy
echo.
echo  No phone found. Plug it in by USB with USB debugging on, or turn on
echo  Wireless debugging (paired once with this PC), then double-click this file again.
echo.
pause
exit /b 1

:emu
if "%~2"=="" ( echo Give the build a name: run.bat emu workout & exit /b 1 )
set "BUILD=D:\aven2-build\emu-%~2"
set "ARCH=-PreactNativeArchitectures=x86_64"
rem Each thread has its own emulator; name it: "run.bat emu workout emulator-5580". Without a name it is used only
rem when exactly one emulator runs, so a build never lands on another thread's emulator.
if not "%~3"=="" (
  "%ADB%" -s %~3 get-state 2>nul | findstr /x "device" >nul || ( echo Emulator %~3 is not running. & exit /b 1 )
  set "PHONE=%~3"
  goto copy
)
set "COUNT=0"
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" (echo %%a| findstr /b "emulator-" >nul && ( set "PHONE=%%a" & set /a COUNT+=1 >nul ))
if not defined PHONE ( echo No emulator running. Start one first, e.g. emulator -avd KeepThisLine_API35 & exit /b 1 )
if not "%COUNT%"=="1" ( echo %COUNT% emulators are running. Say which: run.bat emu %~2 emulator-5554 & exit /b 1 )

:copy
echo Copying the source to %BUILD%...
rem The app and the plain TypeScript it shares with the rest of the repo, in the same folder layout.
robocopy "%REPO%\src\native" "%BUILD%\src\native" /mir /xd node_modules "%BUILD%\src\native\android" "%BUILD%\src\native\.expo" >nul
robocopy "%REPO%\src\motion" "%BUILD%\src\motion" /mir >nul
robocopy "%REPO%\src\engine" "%BUILD%\src\engine" /mir >nul
robocopy "%REPO%\src\coach" "%BUILD%\src\coach" /mir >nul
robocopy "%REPO%\src\food" "%BUILD%\src\food" /mir >nul
robocopy "%REPO%\src\home" "%BUILD%\src\home" /mir >nul
robocopy "%REPO%\src\progress" "%BUILD%\src\progress" /mir >nul
robocopy "%REPO%\src\health" "%BUILD%\src\health" /mir >nul
robocopy "%REPO%\src\contracts" "%BUILD%\src\contracts" /mir >nul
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
call "%CD%\gradlew.bat" --console=plain -q %ARCH% :app:assembleRelease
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
