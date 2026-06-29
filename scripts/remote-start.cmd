@echo off
chcp 65001 >nul
setlocal

set "PROJECT_DIR=%~dp0.."
cd /d "%PROJECT_DIR%"

echo [1/4] Conferindo build do frontend...
if "%~1"=="--build" (
  call npm.cmd run build
  if errorlevel 1 (
    echo [ERRO] Build falhou. Servidores nao serao iniciados.
    exit /b 1
  )
) else (
  if not exist "dist\index.html" (
    echo [INFO] dist nao encontrado. Rodando build antes de iniciar...
    call npm.cmd run build
    if errorlevel 1 (
      echo [ERRO] Build falhou. Servidores nao serao iniciados.
      exit /b 1
    )
  ) else (
    echo [OK] dist existente encontrado. Pulando build para religar remoto mais rapido.
  )
)

echo [2/4] Liberando portas 3001, 8080 e ngrok antigo...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports=@(3001,8080); foreach($port in $ports){ Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { if($_ -and $_ -ne $PID){ Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } }; Stop-Process -Name ngrok -Force -ErrorAction SilentlyContinue"

echo [3/4] Subindo backend e frontend estatico/proxy...
start "Nexus Backend 3001" /min cmd /c "cd /d ""%PROJECT_DIR%"" && npm.cmd run server"
timeout /t 8 /nobreak >nul
start "Nexus Frontend 8080" /min cmd /c "cd /d ""%PROJECT_DIR%"" && node scripts\remote-static-proxy.cjs"

echo [4/4] Subindo ngrok para porta 8080...
timeout /t 4 /nobreak >nul
start "Nexus Ngrok 8080" /min cmd /c "cd /d ""%PROJECT_DIR%"" && ngrok http 8080"

echo Nexus remoto iniciado.
echo Frontend local: http://localhost:8080
echo Backend local:  http://localhost:3001
echo Ngrok local UI: http://localhost:4040

endlocal
