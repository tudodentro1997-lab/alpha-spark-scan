[CmdletBinding()]
param(
  [switch]$ReplaceExistingTunnel,
  [switch]$NoBuild,
  [string]$StateDirectory,
  [ValidateRange(10, 300)]
  [int]$HealthIntervalSeconds = 30
)

$ErrorActionPreference = 'Stop'

# The Codex shell can expose Path and PATH simultaneously. Remove only the
# duplicate process-level alias before using Start-Process.
try { Remove-Item Env:PATH -ErrorAction SilentlyContinue } catch {}

$ProjectDir = (Split-Path -Parent $PSScriptRoot)
$StateDir = if ($StateDirectory) {
  $StateDirectory
} elseif ($env:TITAN_STATE_DIR) {
  $env:TITAN_STATE_DIR
} else {
  Join-Path $env:LOCALAPPDATA 'Titan'
}
$StateFile = Join-Path $StateDir 'online-status.json'
$CurrentUrlFile = Join-Path $StateDir 'current-url.txt'
$LogDir = Join-Path $StateDir 'logs'

New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

function Resolve-Executable {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [string[]]$Fallbacks = @()
  )

  $command = Get-Command $Name -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($command -and $command.Source) { return $command.Source }

  foreach ($fallback in $Fallbacks) {
    if (Test-Path -LiteralPath $fallback) { return $fallback }
  }

  return $null
}

$NodePath = Resolve-Executable -Name 'node.exe' -Fallbacks @('C:\Program Files\nodejs\node.exe')
$VitePath = Join-Path $ProjectDir 'node_modules\vite\bin\vite.js'
$CloudflaredPath = if ($env:TITAN_CLOUDFLARED_PATH) {
  $env:TITAN_CLOUDFLARED_PATH
} else {
  Resolve-Executable -Name 'cloudflared.exe' -Fallbacks @('C:\tmp\cloudflared.exe')
}

if (-not $NodePath) { throw 'Node.js nao foi encontrado.' }
if (-not (Test-Path -LiteralPath $VitePath)) {
  throw 'Vite nao foi encontrado em node_modules. Execute npm install na pasta do frontend.'
}
if (-not $CloudflaredPath -or -not (Test-Path -LiteralPath $CloudflaredPath)) {
  throw 'cloudflared.exe nao foi encontrado. Defina TITAN_CLOUDFLARED_PATH ou instale o Cloudflare Tunnel.'
}

$script:BackendHandle = $null
$script:FrontendHandle = $null
$script:TunnelHandle = $null
$script:OwnBackend = $false
$script:OwnFrontend = $false
$script:OwnTunnel = $false
$script:CurrentUrl = $null
$script:TunnelWarmupUntil = [DateTime]::MinValue

function Write-TitanState {
  param(
    [Parameter(Mandatory = $true)][string]$Status,
    [string]$Url,
    [string]$Message
  )

  $payload = [ordered]@{
    status = $Status
    url = $Url
    message = $Message
    updatedAt = (Get-Date).ToUniversalTime().ToString('o')
    backend = 'http://127.0.0.1:3001'
    frontend = 'http://127.0.0.1:8080'
    cloudflaredPid = if ($script:TunnelHandle) { $script:TunnelHandle.Process.Id } else { $null }
  }

  ($payload | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $StateFile -Encoding UTF8
  if ($Url) { Set-Content -LiteralPath $CurrentUrlFile -Value $Url -Encoding UTF8 }
}

function Test-HttpEndpoint {
  param([Parameter(Mandatory = $true)][string]$Url)

  if ($Url.StartsWith('https://', [System.StringComparison]::OrdinalIgnoreCase)) {
    # Windows PowerShell can fail Schannel validation for the public tunnel,
    # while the Node runtime used by the app validates the same certificate.
    $probe = "const u=process.argv[1];try{const r=await fetch(u,{headers:{'Bypass-Tunnel-Reminder':'true'}});process.exit(r.status>=200&&r.status<400?0:1)}catch{process.exit(1)}"
    $null = & $NodePath '--use-system-ca' '--input-type=module' '-e' $probe $Url 2>$null
    return $LASTEXITCODE -eq 0
  }

  try {
    $request = @{
      Uri = $Url
      UseBasicParsing = $true
      TimeoutSec = 10
      ErrorAction = 'Stop'
    }
    $response = Invoke-WebRequest @request
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 400
  } catch {
    return $false
  }
}

function Wait-HttpEndpoint {
  param(
    [Parameter(Mandatory = $true)][string]$Url,
    [int]$TimeoutSeconds = 90
  )

  $attempts = [Math]::Ceiling($TimeoutSeconds / 2)
  for ($attempt = 0; $attempt -lt $attempts; $attempt++) {
    if (Test-HttpEndpoint -Url $Url) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Start-TitanProcess {
  param(
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [Parameter(Mandatory = $true)][string]$LogPrefix
  )

  $stdout = Join-Path $LogDir "$LogPrefix.out.log"
  $stderr = Join-Path $LogDir "$LogPrefix.err.log"
  Remove-Item -LiteralPath $stdout, $stderr -Force -ErrorAction SilentlyContinue

  $process = Start-Process `
    -FilePath $FilePath `
    -ArgumentList $Arguments `
    -WorkingDirectory $ProjectDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdout `
    -RedirectStandardError $stderr `
    -PassThru

  Write-Host ("[{0}] iniciado (PID {1})" -f $Label, $process.Id) -ForegroundColor DarkGray
  return [pscustomobject]@{
    Process = $process
    Stdout = $stdout
    Stderr = $stderr
  }
}

function Stop-TitanHandle {
  param($Handle)

  if (-not $Handle -or -not $Handle.Process) { return }
  try {
    if (-not $Handle.Process.HasExited) {
      Stop-Process -Id $Handle.Process.Id -Force -ErrorAction SilentlyContinue
    }
  } catch {}
}

function Ensure-Backend {
  if (Test-HttpEndpoint -Url 'http://127.0.0.1:3001/api/system/health') { return }

  Stop-TitanHandle -Handle $script:BackendHandle
  $script:BackendHandle = Start-TitanProcess `
    -Label 'Backend 3001' `
    -FilePath $NodePath `
    -Arguments @('--use-system-ca', '--max-old-space-size=4096', '--expose-gc', 'backend/server.js') `
    -LogPrefix 'backend'
  $script:OwnBackend = $true

  if (-not (Wait-HttpEndpoint -Url 'http://127.0.0.1:3001/api/system/health')) {
    throw 'Backend nao respondeu em http://127.0.0.1:3001/api/system/health.'
  }
}

function Ensure-Frontend {
  if (Test-HttpEndpoint -Url 'http://127.0.0.1:8080/') { return }

  Stop-TitanHandle -Handle $script:FrontendHandle
  $script:FrontendHandle = Start-TitanProcess `
    -Label 'Frontend 8080' `
    -FilePath $NodePath `
    -Arguments @('node_modules/vite/bin/vite.js') `
    -LogPrefix 'frontend'
  $script:OwnFrontend = $true

  if (-not (Wait-HttpEndpoint -Url 'http://127.0.0.1:8080/')) {
    throw 'Frontend nao respondeu em http://127.0.0.1:8080/.'
  }
}

function Stop-ReplacedTunnels {
  if (-not $ReplaceExistingTunnel) { return }

  Get-Process -Name ngrok -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Get-Process -Name cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Write-Host '[TUNEL] processos ngrok/cloudflared anteriores encerrados.' -ForegroundColor DarkGray
}

function Start-NewTunnel {
  $script:TunnelHandle = Start-TitanProcess `
    -Label 'Cloudflare Quick Tunnel' `
    -FilePath $CloudflaredPath `
    -Arguments @('tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8080') `
    -LogPrefix 'cloudflared'
  $script:OwnTunnel = $true

  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    if ($script:TunnelHandle.Process.HasExited) {
      $details = Get-Content -LiteralPath $script:TunnelHandle.Stderr -Tail 15 -ErrorAction SilentlyContinue
      throw ("cloudflared encerrou antes de gerar o link. {0}" -f ($details -join ' '))
    }

    $output = @(
      Get-Content -LiteralPath $script:TunnelHandle.Stdout -Raw -ErrorAction SilentlyContinue
      Get-Content -LiteralPath $script:TunnelHandle.Stderr -Raw -ErrorAction SilentlyContinue
    ) -join "`n"
    $match = [regex]::Match($output, 'https://[a-z0-9-]+\.trycloudflare\.com', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($match.Success) {
      $script:CurrentUrl = $match.Value
      $script:TunnelWarmupUntil = (Get-Date).AddSeconds(90)
      Write-TitanState -Status 'starting' -Url $script:CurrentUrl -Message 'Quick Tunnel criado; aguardando propagacao.'
      Write-Host ''
      Write-Host ('LINK DE ACESSO: {0}' -f $script:CurrentUrl) -ForegroundColor Green
      Write-Host 'A propagacao publica pode levar ate 90 segundos.' -ForegroundColor DarkGray
      Write-Host ''
      return $script:CurrentUrl
    }
    Start-Sleep -Seconds 1
  }

  throw 'cloudflared nao informou um endereco trycloudflare.com em 45 segundos.'
}

function Start-TunnelWithRetry {
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    try {
      return Start-NewTunnel
    } catch {
      Write-Host ("[TUNEL] tentativa {0} falhou: {1}" -f $attempt, $_.Exception.Message) -ForegroundColor Yellow
      Stop-TitanHandle -Handle $script:TunnelHandle
      if ($attempt -lt 3) { Start-Sleep -Seconds 5 }
    }
  }
  throw 'Nao foi possivel iniciar o Quick Tunnel.'
}

if (-not $NoBuild) {
  Write-Host '[1/4] Validando build do frontend...' -ForegroundColor Cyan
  & $NodePath $VitePath build
  if ($LASTEXITCODE -ne 0) { throw 'Build falhou; servidores nao foram iniciados.' }
}

Write-Host '[2/4] Garantindo backend e frontend locais...' -ForegroundColor Cyan
Ensure-Backend
Ensure-Frontend

Write-Host '[3/4] Substituindo ngrok pelo Cloudflare Quick Tunnel...' -ForegroundColor Cyan
Stop-ReplacedTunnels
$script:CurrentUrl = Start-TunnelWithRetry

Write-Host '[4/4] Monitoramento continuo ativo.' -ForegroundColor Cyan
Write-Host ('O link atualizado tambem fica em: {0}' -f $CurrentUrlFile) -ForegroundColor DarkGray
Write-Host 'Pressione Ctrl+C para encerrar o monitor.' -ForegroundColor DarkGray

$publicFailures = 0
try {
  while ($true) {
    try {
      Ensure-Backend
      Ensure-Frontend

      if ((Get-Date) -lt $script:TunnelWarmupUntil) {
        $remaining = [Math]::Ceiling(($script:TunnelWarmupUntil - (Get-Date)).TotalSeconds)
        Write-TitanState -Status 'starting' -Url $script:CurrentUrl -Message ("Aguardando propagacao publica ({0}s)." -f $remaining)
        Write-Host ("[{0}] aguardando propagacao do link ({1}s)." -f (Get-Date -Format 'HH:mm:ss'), $remaining) -ForegroundColor DarkGray
      } elseif (Test-HttpEndpoint -Url $script:CurrentUrl) {
        $publicFailures = 0
        Write-TitanState -Status 'online' -Url $script:CurrentUrl -Message 'Backend, frontend e tunel respondendo.'
        Write-Host ("[{0}] online: {1}" -f (Get-Date -Format 'HH:mm:ss'), $script:CurrentUrl) -ForegroundColor DarkGreen
      } else {
        $publicFailures++
        Write-TitanState -Status 'degraded' -Url $script:CurrentUrl -Message ("Falha publica {0}/2; aguardando confirmacao." -f $publicFailures)
        Write-Host ("[{0}] falha ao consultar o link ({1}/2)." -f (Get-Date -Format 'HH:mm:ss'), $publicFailures) -ForegroundColor Yellow
        if ($publicFailures -ge 2) {
          Write-Host '[TUNEL] endereco indisponivel; gerando um novo link...' -ForegroundColor Yellow
          Stop-TitanHandle -Handle $script:TunnelHandle
          $script:CurrentUrl = Start-TunnelWithRetry
          $publicFailures = 0
        }
      }
    } catch {
      Write-TitanState -Status 'degraded' -Url $script:CurrentUrl -Message $_.Exception.Message
      Write-Host ("[{0}] recuperacao pendente: {1}" -f (Get-Date -Format 'HH:mm:ss'), $_.Exception.Message) -ForegroundColor Yellow
    }
    Start-Sleep -Seconds $HealthIntervalSeconds
  }
} finally {
  Write-TitanState -Status 'stopped' -Url $script:CurrentUrl -Message 'Monitor encerrado.'
  if ($script:OwnTunnel) { Stop-TitanHandle -Handle $script:TunnelHandle }
  if ($script:OwnFrontend) { Stop-TitanHandle -Handle $script:FrontendHandle }
  if ($script:OwnBackend) { Stop-TitanHandle -Handle $script:BackendHandle }
}
