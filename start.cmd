@echo off
setlocal
cd /d "%~dp0"
if defined NVM_HOME if exist "%NVM_HOME%\v22.12.0\node.exe" set "PATH=%NVM_HOME%\v22.12.0;%PATH%"
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22 || (major===22 && minor>=12) ? 0 : 1)"
if errorlevel 1 (
  echo Please select Node.js 22.12 or newer.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  echo Run npm ci in the project directory first.
  pause
  exit /b 1
)
call npm.cmd run dev -- --host 127.0.0.1 --port 5186 --open
if errorlevel 1 pause
