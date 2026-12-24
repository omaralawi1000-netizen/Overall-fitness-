@echo off
rem Keeps Omar's OpenRouter key on this PC for the talking Coach (docs/coach/MODELS-AND-SEARCH.md section 11). It goes only into
rem the folder .aven-voice-test in his user folder, never into the repo or a chat. Asking OpenRouter if it knows the key is free.
setlocal
title OpenRouter key for the talking Coach
set "DIR=%USERPROFILE%\.aven-voice-test"
if not exist "%DIR%" mkdir "%DIR%"
:ask
cls
echo.
echo   Paste your OpenRouter key here, then press Enter.
echo   Right-click pastes. The key starts with sk-or-
echo.
set "ROUTERKEY="
set /p "ROUTERKEY=  Key: "
if not defined ROUTERKEY goto nothing
set "ROUTERKEY=%ROUTERKEY: =%"
if not "%ROUTERKEY:~0,6%"=="sk-or-" goto wrong
echo.
echo   Checking it with OpenRouter...
set "CODE="
for /f %%c in ('^(echo header "Authorization: Bearer %ROUTERKEY%"^) ^| curl -s -o nul -w "%%{http_code}" -m 20 -K - https://openrouter.ai/api/v1/key') do set "CODE=%%c"
if "%CODE%"=="401" goto unknown
>"%DIR%\openrouter.key" echo(%ROUTERKEY%
cls
echo.
if "%CODE%"=="200" (echo   SAVED, and OpenRouter knows the key.) else (echo   SAVED, but OpenRouter could not be reached to check the key.)
echo.
echo   Write "done" to Claude, then close this window.
echo.
pause
exit /b 0
:nothing
echo.
echo   Nothing was pasted. Copy the key on openrouter.ai first, then try again.
goto again
:wrong
echo.
echo   That is not an OpenRouter key: it has to start with sk-or-
goto again
:unknown
echo.
echo   OpenRouter does not know that key. Was all of it copied?
:again
echo   Nothing was saved.
echo.
pause
goto ask
