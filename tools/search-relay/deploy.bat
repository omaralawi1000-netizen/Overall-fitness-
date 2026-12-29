@echo off
rem Puts the Coach's search relay online on Omar's Cloudflare account (free). See README.md beside this file.
rem The first time, Cloudflare opens in the browser: sign in and press Allow. Nothing secret is stored here.
title Coach search relay
cd /d "%~dp0"
echo.
echo Putting the Coach search relay online. If a browser opens, sign in to Cloudflare and press Allow.
echo.
call npx --yes wrangler@4 whoami > deployed.txt 2>&1
findstr /i /c:"not authenticated" deployed.txt >nul && call npx --yes wrangler@4 login
rem the first deploy may ask a question (a workers.dev name); the second one only writes the address down for Claude
call npx --yes wrangler@4 deploy
call npx --yes wrangler@4 deploy > deployed.txt 2>&1
echo.
findstr /r "https://.*workers\.dev" deployed.txt >nul && (echo Done. Claude reads the address from deployed.txt, you can close this window.) || (echo Something went wrong. Claude can read deployed.txt in this folder.)
pause
