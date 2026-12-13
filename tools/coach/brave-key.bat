@echo off
rem Keeps Omar's Brave Search key on this PC for the Coach search test (exam/brains/search-brave.test.ts).
rem The key goes only into %APPDATA%\Aven\brave-search.key, never into the repo or a chat.
title Brave key for the Coach test
if not exist "%APPDATA%\Aven" mkdir "%APPDATA%\Aven"
echo.
echo Paste your Brave Search key (right-click pastes), then press Enter.
set /p BRAVEKEY=Key: 
if "%BRAVEKEY%"=="" (
  echo Nothing pasted, nothing saved.
  pause
  exit /b 1
)
> "%APPDATA%\Aven\brave-search.key" echo %BRAVEKEY%
set BRAVEKEY=
echo.
echo Saved. You can close this window.
pause
