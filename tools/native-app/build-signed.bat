@echo off
rem Double-click me: the one repeatable, signed Aven 2 build (docs/native-app.md, "Signed builds").
rem It builds the committed code exactly (never unsaved edits), checks every package against Expo's supported list,
rem signs it, checks the signature and writes a record next to the app in D:\aven2-build\signed\out.
rem It never installs on the phone. Options (for Claude): build-signed.bat --profile sample, or --install emulator-NNNN
setlocal
cd /d "%~dp0..\.."
node tools\native-app\build-signed.mjs %*
set "CODE=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %CODE%
