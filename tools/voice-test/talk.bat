@echo off
rem Talk to the Coach on the phone (docs/coach/MODELS-AND-SEARCH.md section 11). Double-click, then open http://localhost:8787
rem in Chrome on a phone that is connected to this PC. The key stays here; nothing of the PC is opened to the net.
title Talk to the Coach
cd /d "%~dp0..\.."
if not exist node_modules call npm ci || goto :end
call npx vite build -c tools/voice-test/vite.config.ts || goto :end
if "%ANDROID_HOME%"=="" (set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe") else (set "ADB=%ANDROID_HOME%\platform-tools\adb.exe")
set FOUND=
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" "%ADB%" -s %%a reverse tcp:8787 tcp:8787 >nul && set FOUND=1
if not defined FOUND echo No phone is connected. The page works on this PC until one is.
node tools/voice-test/server.mjs
:end
pause
