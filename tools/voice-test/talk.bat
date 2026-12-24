@echo off
rem Talk to the Coach (docs/coach/MODELS-AND-SEARCH.md section 11). Double-click: the page opens on this PC, and a phone that is
rem connected to it opens http://localhost:8787 in Chrome. The keys stay here; nothing of the PC is opened to the net.
title Talk to the Coach
cd /d "%~dp0..\.."
if not exist node_modules call npm ci || goto :end
call npx vite build -c tools/voice-test/vite.config.ts || goto :end
if "%ANDROID_HOME%"=="" (set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe") else (set "ADB=%ANDROID_HOME%\platform-tools\adb.exe")
set FOUND=
for /f "skip=1 tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" "%ADB%" -s %%a reverse tcp:8787 tcp:8787 >nul && set FOUND=1
if not defined FOUND echo No phone is connected. The page works on this PC until one is.
rem the OpenAI key Omar locked on this PC: only his own Windows login opens it, and only for as long as this window is open
if defined OPENAI_API_KEY goto start
for %%f in ("%APPDATA%\Aven\openai-key.locked" "%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Aven\openai-key.locked") do if exist %%f set "LOCKED=%%~f"
if not defined LOCKED goto start
for /f "delims=" %%k in ('powershell -NoProfile -Command "[Net.NetworkCredential]::new('', (ConvertTo-SecureString (Get-Content -Raw $env:LOCKED).Trim())).Password"') do set "OPENAI_API_KEY=%%k"
:start
rem Omar's old Aven backups on this PC; a newer one in Downloads is found by itself
if not defined BACKUPS set "BACKUPS=D:\aven2-build\omar-backups"
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:8787"
node tools/voice-test/server.mjs
:end
pause
