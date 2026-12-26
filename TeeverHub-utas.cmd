@echo off
rem Double-click to open TeeverHub with demo data, also for phones on the same Wi-Fi. Close the window to stop it.
chcp 65001 >nul
title TeeverHub
cd /d "%~dp0web"
if not exist node_modules call npm ci
node demo\start.mjs --open --phone
pause
