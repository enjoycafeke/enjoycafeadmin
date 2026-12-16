@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "TARGET=https://github.com/enjoycafeke/enjoycafeadmin.git"
if not exist "netlify\functions\cafe.mjs" goto fail
if not exist ".git" git init -b main
if not exist ".git" goto fail
git branch --show-current | findstr /x "main" >nul || goto fail
git remote get-url origin >nul 2>&1
if errorlevel 1 git remote add origin "%TARGET%"
git remote get-url --push origin | findstr /l /x /c:"%TARGET%" >nul || goto fail
git diff --cached --quiet || goto fail
call npm ci --no-audit --no-fund || goto fail
call npm test || goto fail
git add -- .gitignore README.md PUBLISH-ADMIN.cmd package.json package-lock.json netlify.toml public lib netlify/functions/cafe.mjs tests/flow.mjs || goto fail
git diff --cached --quiet
if errorlevel 1 git commit -m "Deploy Enjoy Cafe operations with passwordless staff access" 
git diff --cached --quiet || goto fail
git push -u origin main || goto fail
echo Admin push complete.
pause
exit /b 0
:fail
echo Stopped. Check the output above. Do not force push.
pause
exit /b 1
