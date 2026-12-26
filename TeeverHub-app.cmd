@echo off
rem Shows the driver app live on a phone with TeeverHub Dev installed, over the same Wi-Fi.
cd /d "%~dp0driver"
if not exist node_modules call npm install || (pause & exit /b 1)
if not exist .env.local set EXPO_PUBLIC_DEMO=1
call npx expo start --dev-client
pause
