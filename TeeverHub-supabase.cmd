@echo off
rem Double-click to open TeeverHub with the real Supabase database (web\.env.local). Close the window to stop it.
chcp 65001 >nul
title TeeverHub Supabase
cd /d "%~dp0web"
if not exist node_modules call npm ci
node demo\real.mjs
pause
