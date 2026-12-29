@echo off
rem Keeps Omar's Gemini API key on this PC for the Coach search test (tools/coach/search-deep-test.mjs).
rem The key goes only into %APPDATA%\Aven\gemini.key, never into the repo or a chat.
title Gemini key for the Coach test
if not exist "%APPDATA%\Aven" mkdir "%APPDATA%\Aven"
echo.
echo Paste your Gemini API key (right-click pastes), then press Enter.
set /p GEMKEY=Key: 
if "%GEMKEY%"=="" (
  echo Nothing pasted, nothing saved.
  pause
  exit /b 1
)
> "%APPDATA%\Aven\gemini.key" echo %GEMKEY%
set GEMKEY=
echo.
echo Saved. You can close this window.
pause
