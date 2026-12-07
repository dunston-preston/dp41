@echo off
rem Rebuilds the 3D model from the newest CASE and BAND zip files in Downloads\DP-39MM Files.
rem To use a different folder, drag that folder onto this file.
cd /d "%~dp0"
if not exist "tools\node_modules" ( echo First run: installing the converter... & pushd tools & call npm install & popd )
if "%~1"=="" ( node --max-old-space-size=12000 tools\build.mjs ) else ( node --max-old-space-size=12000 tools\build.mjs --src "%~1" )
if errorlevel 1 ( echo. & echo Something went wrong. Copy the text above and send it to Claude. ) else ( echo. & echo Model updated. Run PREVIEW.bat to see it. )
pause
