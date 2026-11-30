@echo off
chcp 65001 >nul
title RelayDesk 本地 AI 矩阵工作台启动器
echo ===================================================
echo   正在启动 RelayDesk 本地隐私 AI 矩阵指挥工作台...
echo ===================================================
cd /d "%~dp0"

start "" cmd /c "timeout /t 2 >nul & start msedge --app=http://localhost:5173 || start http://localhost:5173"
npm run dev:desktop
