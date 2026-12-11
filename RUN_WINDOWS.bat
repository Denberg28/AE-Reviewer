@echo off
title AE Reviewer - Windows Launcher
echo ====================================================
echo   AE Reviewer (PRC AELE Desktop Edition)
echo ====================================================
if not exist node_modules (
  echo Installing dependencies first...
  call npm install
)
echo Building and launching AE Reviewer desktop app...
call npm start
