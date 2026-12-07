@echo off
rem Opens the viewer on this computer.
cd /d "%~dp0"
start "" http://localhost:5180/
node tools\serve.mjs 5180
