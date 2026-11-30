@echo off
setlocal
cd /d "%~dp0.."

echo === Build nexus-browser (Chromium + KasmVNC) ===
docker build -t nexus-browser:latest .\browser
if errorlevel 1 exit /b 1

echo === Build nexus-server ===
docker build -t nexus-server:latest .\server
if errorlevel 1 exit /b 1

echo === Build complete. Run: docker compose up -d server ===
endlocal
