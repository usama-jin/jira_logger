@echo off
title Jira Logger (Full-Stack Dev Server)
echo ========================================================
echo   Starting Jira Logger: Backend (3001) + Frontend (Vite)
echo ========================================================
echo.

IF NOT EXIST "node_modules\" (
  echo [1/3] Installing root workspace dependencies...
  call npm install
)

IF NOT EXIST "backend\node_modules\" (
  echo [2/3] Installing backend dependencies...
  cd backend && call npm install && cd ..
)

IF NOT EXIST "frontend\node_modules\" (
  echo [3/3] Installing frontend dependencies...
  cd frontend && call npm install && cd ..
)

echo Starting Backend and Frontend concurrently...
echo Press Ctrl+C at any time to stop both servers.
echo.
npm run dev
