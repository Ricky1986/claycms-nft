@echo off
title NFT Market Launcher

REM This file is intentionally ASCII-only. The console codepage on a zh-CN Windows
REM is GBK, so non-ASCII text here can come out as mojibake or even break parsing.

REM Warn if a previous nft-go2 is still holding the port. Without this the new
REM backend window opens and immediately dies with a bind error that is easy to miss.
netstat -ano | findstr ":8787" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo [WARN] Port 8787 is already in use - a previous nft-go2 is probably still running.
  echo        Close that window first, or the new backend will fail to start.
  echo.
)

echo ============================================
echo   Starting backend nft-go ...
echo ============================================
REM No "go mod tidy" here on purpose: nft-go is standard-library only, so tidy is
REM a no-op, and this machine cannot reach the default module proxy anyway.
start "NFT Backend" cmd /k "cd /d %~dp0nft-go && go run ."

echo ============================================
echo   Starting frontend nft-react ...
echo ============================================
start "NFT Frontend" cmd /k "cd /d %~dp0nft-react && npm start"

echo.
echo Backend and frontend started in separate windows.
echo   backend   http://127.0.0.1:8787/index.json
echo   ipfs      http://127.0.0.1:8787/ipfs/CID   (cached under nft-go2\ipfs_data)
echo   frontend  http://localhost:3000
echo.
echo Close each window to stop the corresponding service.
pause
