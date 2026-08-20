[CmdletBinding()]
param(
  [string]$StateDirectory
)

$ErrorActionPreference = 'Stop'

$ProjectDir = (Split-Path -Parent $PSScriptRoot)
$StateDir = if ($StateDirectory) {
  $StateDirectory
} elseif ($env:TITAN_STATE_DIR) {
  $env:TITAN_STATE_DIR
} else {
  Join-Path $env:LOCALAPPDATA 'Titan'
}
$LogFile = Join-Path $StateDir 'git-sync.log'
$AllowedPaths = @(
  '.gitignore',
  'scripts/start-online-titan.ps1',
  'scripts/start-online-titan.cmd',
  'scripts/titan-daily-github-sync.ps1',
  'scripts/install-titan-automation.ps1',
  'docs/brain/04_infra_dados/deploy_ngrok_render.md'
)

New-Item -ItemType Directory -Path $StateDir -Force | Out-Null

function Write-SyncLog {
  param([string]$Message)
  $line = "{0} {1}" -f (Get-Date -Format 's'), $Message
  Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
  Write-Output $line
}

function Invoke-Git {
  param([string[]]$Arguments)
  $result = & git -C $ProjectDir @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw ("git {0} falhou: {1}" -f ($Arguments -join ' '), ($result -join ' '))
  }
  return $result
}

try {
  $branch = (Invoke-Git -Arguments @('branch', '--show-current')).Trim()
  if (-not $branch) { throw 'Nao foi possivel identificar a branch atual.' }
  if ($branch -in @('main', 'master')) {
    throw ("Commit automatico bloqueado na branch protegida: {0}." -f $branch)
  }

  $preStaged = @(Invoke-Git -Arguments @('diff', '--cached', '--name-only'))
  if ($preStaged.Count -gt 0) {
    throw ("Existem arquivos staged antes da sincronizacao; commit automatico bloqueado: {0}" -f ($preStaged -join ', '))
  }

  $changes = @(Invoke-Git -Arguments (@('status', '--porcelain', '--') + $AllowedPaths))
  if ($changes.Count -eq 0) {
    Write-SyncLog 'Sem alteracoes nos caminhos seguros; nenhum commit criado.'
    exit 0
  }

  Write-SyncLog ("Alteracoes nos caminhos seguros: {0}" -f ($changes -join ', '))
  Invoke-Git -Arguments (@('add', '--') + $AllowedPaths) | Out-Null
  $staged = @(Invoke-Git -Arguments @('diff', '--cached', '--name-only'))
  $unexpected = @($staged | Where-Object {
    $_ -notin $AllowedPaths
  })
  if ($unexpected.Count -gt 0) {
    throw ("Staging inesperado bloqueado: {0}" -f ($unexpected -join ', '))
  }

  $secretFiles = @($staged | Where-Object {
    $_ -match '(^|/)\.env(?:\..*)?$' -or
      $_ -match '(^|/).*\.(?:pem|key|p12|pfx|crt)$'
  })
  if ($secretFiles.Count -gt 0) {
    throw ("Possivel arquivo sensivel bloqueado: {0}" -f ($secretFiles -join ', '))
  }

  $check = & git -C $ProjectDir diff --cached --check 2>&1
  if ($LASTEXITCODE -ne 0) { throw ("git diff --check falhou: {0}" -f ($check -join ' ')) }

  Invoke-Git -Arguments @('commit', '-m', 'chore: sync Titan safe launcher files') | ForEach-Object { Write-SyncLog $_ }

  # The local worktree can carry older feature commits that are not ancestors
  # of the remote launcher branch. Keep the daily push isolated from main and
  # replace only the exact remote tip observed immediately before the push.
  $remoteHead = @(Invoke-Git -Arguments @('ls-remote', '--heads', 'origin', $branch)) |
    Where-Object { $_ -match "refs/heads/$([regex]::Escape($branch))$" } |
    Select-Object -First 1

  if ($remoteHead) {
    $remoteSha = ($remoteHead -split '\s+')[0]
    Invoke-Git -Arguments @('push', "--force-with-lease=refs/heads/$branch`:$remoteSha", 'origin', "HEAD:$branch") |
      ForEach-Object { Write-SyncLog $_ }
  } else {
    Invoke-Git -Arguments @('push', 'origin', "HEAD:$branch") | ForEach-Object { Write-SyncLog $_ }
  }
  Write-SyncLog ("Commit enviado para origin/{0}." -f $branch)
} catch {
  Write-SyncLog ("SYNC_ERROR: {0}" -f $_.Exception.Message)
  exit 1
}
