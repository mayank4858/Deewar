@echo off
cd /d "%~dp0"
if not exist node_modules (echo Installing... & call npm install)
set /p ADMIN_PASSWORD=Choose admin password (min 8 chars): 
set PORT=3000
node server/server.js
pause
