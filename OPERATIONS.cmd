@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist private mkdir private
if not exist private\staff.json copy staff.example.json private\staff.json >nul
if not exist private\setup.env (echo MIGRATION_URL=)>private\setup.env
if "%~1"=="prepare" (
 call npm ci || exit /b 1
 start "" notepad private\staff.json
 start "" notepad private\setup.env
 exit /b 0
)
findstr /i /c:"example.com" private\staff.json >nul && (echo Replace example addresses first. & exit /b 1)
if "%~1"=="validate" node --env-file=private/setup.env import.mjs dry
if "%~1"=="import" node --env-file=private/setup.env import.mjs apply
if "%~1"=="init" node --env-file=private/setup.env setup.mjs init
if "%~1"=="staff" node --env-file=private/setup.env setup.mjs staff
if "%~1"=="open" node --env-file=private/setup.env setup.mjs open "%~2"
if "%~1"=="pause" node --env-file=private/setup.env setup.mjs pause "%~2"
