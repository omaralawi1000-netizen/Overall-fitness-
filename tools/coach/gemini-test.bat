@echo off
rem The Gemini arm of the Coach search test, on the same 12 questions as the fair re-time (14 Dec), next to a2 (Brave as
rem built) so the two are timed in the same run. Needs the key saved first with gemini-key.bat. Spends about $0.40 at
rem most (hard stop $0.60). Results: docs\research\coach-search-deep-2026-12-13\gemini\. No key is ever printed.
title Coach search test: Gemini
cd /d "%~dp0..\.."
set ONLY=d,a2
set QUESTIONS=fact-squat-record,deep-reps,deep-deload,deep-tendon,deep-caffeine,deep-sleep,deep-cold,new-wada,injury-hamstring,supp-creatine-brain,supp-beta-alanine,sleep-nap
set OUT=docs/research/coach-search-deep-2026-12-13/gemini
set SEARCH_CAP=0.6
node tools/coach/search-deep-test.mjs
echo.
echo Done. Tell Claude "Gemini test done".
pause