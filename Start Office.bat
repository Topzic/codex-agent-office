@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>nul && goto start
if defined OFFICE_FNM goto missing
where fnm >nul 2>nul || goto missing
set "OFFICE_FNM=1"
fnm exec --using=24 cmd.exe /d /c call "Start Office.bat"
exit /b %errorlevel%
:start
if not exist node_modules\vite\bin\vite.js (
  call npm.cmd ci || goto error
)
if not exist dist\index.html (
  call npm.cmd run build || goto error
)
node server\main.ts --open
if errorlevel 1 goto error
exit /b 0
:missing
echo Studio Office needs Node.js 24 or newer.
:error
echo The office could not start. Review the message above.
pause
exit /b 1
