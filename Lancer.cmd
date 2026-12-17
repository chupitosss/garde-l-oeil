@echo off
cd /d "%~dp0"
set "PATH=%~dp0.tools\node;%PATH%"
if not exist node_modules call npm install
call npm run dev -- --open
pause
