@echo off
setlocal
cd /d "%~dp0.."

title TITAN - Online Monitor
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-online-titan.ps1" -ReplaceExistingTunnel

echo.
echo Monitor do Titan encerrado. Pressione qualquer tecla para fechar.
pause >nul
endlocal
