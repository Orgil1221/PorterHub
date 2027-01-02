@echo off
rem Shows the driver app live on a phone with TeeverHub Dev installed, over the same Wi-Fi.
cd /d "%~dp0driver"
rem Every time, because an update may bring a new package. Without internet the packages already here will do.
call npm install --no-audit --no-fund
if not exist node_modules (pause & exit /b 1)
if not exist .env.local set EXPO_PUBLIC_DEMO=1
call npx expo start --dev-client
pause
