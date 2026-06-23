@echo off
setlocal

cd /d "%~dp0.."

echo ============================================
echo Nexus - Dev local + ngrok
echo ============================================
echo.
echo Pasta: %CD%
echo Frontend esperado: http://localhost:8080
echo Backend esperado:  http://localhost:3001
echo Ngrok apontara para a porta 8080.
echo.

start "Nexus Build + Dev All" cmd /k "cd /d ""%CD%"" && npm run build && npm run dev:all"

timeout /t 8 /nobreak >nul

start "Nexus Ngrok 8080" cmd /k "cd /d ""%CD%"" && ngrok http 8080"

echo.
echo Janelas abertas. Se o ngrok mostrar um link https, use esse link no celular.
echo.
pause
