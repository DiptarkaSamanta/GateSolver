@echo off
title GATE CS Study Sanctuary
cd /d "%~dp0"

echo ============================================
echo   GATE CS Study Sanctuary
echo   Opening http://localhost:8765
echo   Keep this window open while studying.
echo ============================================
echo.

start "" "http://localhost:8765"
python -m http.server 8765

if errorlevel 1 (
    echo.
    echo Could not start Python server on port 8765.
    echo Opening index.html directly instead...
    start "" "%~dp0index.html"
    pause
)
