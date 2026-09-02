@echo off
setlocal

cd /d "%~dp0.."

echo ============================================
echo Nexus - Build + Restart Dev
echo ============================================
echo.
echo Pasta: %CD%
echo.

echo [1/3] Rodando build de producao...
call npm run build
if errorlevel 1 (
  echo.
  echo ERRO: build falhou. O dev:all nao sera iniciado.
  echo.
  pause
  exit /b 1
)

echo.
echo [2/3] Liberando portas 3001 e 8080...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ports=@(3001,8080); foreach($port in $ports){ Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { if($_ -and $_ -ne $PID){ Write-Host ('Parando processo na porta ' + $port + ': PID ' + $_); Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } }"

echo.
echo [3/3] Subindo backend + frontend...
echo Frontend esperado: http://localhost:8080
echo Backend esperado:  http://localhost:3001
echo.
call npm run dev:all

endlocal
