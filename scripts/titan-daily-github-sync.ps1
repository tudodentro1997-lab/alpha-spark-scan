[CmdletBinding()]
param(
  [string]$StateDirectory,
  [switch]$DryRun,
  [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._/-]*$')]
  [string]$BackupBranch = 'backup/titan-daily'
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
[long]$MaxBackupFileBytes = 95MB
$AllowedRoots = @(
  'src/',
  'backend/src/',
  'backend/scripts/',
  'server/',
  'android/',
  'public/',
  'scripts/',
  'docs/'
)
$AllowedFiles = @(
  '.gitignore',
  '.env.example',
  '.npmrc',
  'AGENTS.md',
  'README.md',
  'package.json',
  'package-lock.json',
  'components.json',
  'capacitor.config.ts',
  'eslint.config.js',
  'index.html',
  'playwright.config.ts',
  'postcss.config.js',
  'tailwind.config.ts',
  'tsconfig.app.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
  'vitest.config.ts'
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

function Test-BackupPath {
  param([string]$Path)

  $normalized = $Path -replace '\\', '/'
  if (-not $normalized) { return $false }

  # Never publish credentials, runtime state, generated market data or local tooling output.
  if ($normalized -match '(^|/)\.env(?:\..*)?$' -and $normalized -ne '.env.example') { return $false }
  if ($normalized -match '(^|/)(?:node_modules|dist|dist-ssr|logs|\.data|\.titan-runtime|backend/data|data|backtest_cache|scratch|archive|\.codex-remote-attachments)/') { return $false }
  if ($normalized -match '(?i)(?:^|/).*(?:\.(?:pem|key|p12|pfx|crt)|service[-_ ]account|google-services.*\.json)$') { return $false }

  $fullPath = Join-Path $ProjectDir $normalized
  if ((Test-Path -LiteralPath $fullPath -PathType Leaf) -and (Get-Item -LiteralPath $fullPath).Length -gt $MaxBackupFileBytes) { return $false }

  if ($AllowedFiles -contains $normalized) { return $true }
  return @($AllowedRoots | Where-Object { $normalized.StartsWith($_, [System.StringComparison]::Ordinal) }).Count -gt 0
}

function Get-BackupCandidates {
  $available = @(
    Invoke-Git -Arguments @('ls-files')
    Invoke-Git -Arguments @('ls-files', '--others', '--exclude-standard')
  ) | ForEach-Object { $_.Trim() } |
    Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $ProjectDir $_)) } |
    Sort-Object -Unique

  $approved = @($available | Where-Object { Test-BackupPath $_ })
  $excluded = @($available | Where-Object { -not (Test-BackupPath $_) })
  return [pscustomobject]@{ Approved = $approved; Excluded = $excluded }
}

function Get-RemoteHead {
  param([string]$Branch)

  return @(Invoke-Git -Arguments @('ls-remote', '--heads', 'origin', $Branch)) |
    Where-Object { $_ -match "refs/heads/$([regex]::Escape($Branch))$" } |
    Select-Object -First 1
}

function New-BackupSnapshotTree {
  param([string[]]$Paths)

  $temporaryIndex = Join-Path $StateDir ("git-backup-index-{0}.tmp" -f [Guid]::NewGuid().ToString('N'))
  $temporaryPathspec = Join-Path $StateDir ("git-backup-pathspec-{0}.txt" -f [Guid]::NewGuid().ToString('N'))
  $previousIndex = $env:GIT_INDEX_FILE
  try {
    $env:GIT_INDEX_FILE = $temporaryIndex
    Invoke-Git -Arguments @('read-tree', '--empty') | Out-Null
    [System.IO.File]::WriteAllText($temporaryPathspec, (($Paths -join [char]0) + [char]0), [System.Text.UTF8Encoding]::new($false))
    Invoke-Git -Arguments @('add', "--pathspec-from-file=$temporaryPathspec", '--pathspec-file-nul') | Out-Null

    # The temporary index has no base tree, so use ls-files rather than a diff
    # against HEAD, which would also report every intentionally omitted path.
    $staged = @(Invoke-Git -Arguments @('ls-files'))
    $secretFiles = @($staged | Where-Object {
      ($_ -match '(^|/)\.env(?:\..*)?$' -and $_ -ne '.env.example') -or
        $_ -match '(^|/).*\.(?:pem|key|p12|pfx|crt)$'
    })
    if ($secretFiles.Count -gt 0) {
      throw ("Possivel arquivo sensivel bloqueado: {0}" -f ($secretFiles -join ', '))
    }

    return (Invoke-Git -Arguments @('write-tree')).Trim()
  } finally {
    if ($null -eq $previousIndex) {
      Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
    } else {
      $env:GIT_INDEX_FILE = $previousIndex
    }
    Remove-Item -LiteralPath $temporaryIndex -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $temporaryPathspec -Force -ErrorAction SilentlyContinue
  }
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

  # The backup branch contains self-contained safe snapshots, never the active branch history.
  $remoteHead = Get-RemoteHead -Branch $BackupBranch
  $remoteSha = if ($remoteHead) { ($remoteHead -split '\s+')[0] } else { $null }

  $candidates = Get-BackupCandidates
  Write-SyncLog ("Backup aprovado para {0} arquivo(s) de codigo, configuracao publica e documentacao." -f $candidates.Approved.Count)
  if ($candidates.Excluded.Count -gt 0) {
    Write-SyncLog ("Backup excluiu {0} arquivo(s) protegido(s), gerados ou acima de 95 MB." -f $candidates.Excluded.Count)
  }
  if ($candidates.Approved.Count -eq 0) {
    Write-SyncLog 'Nenhum arquivo aprovado esta disponivel para o snapshot; nenhum commit criado.'
    exit 0
  }
  if ($DryRun) {
    Write-SyncLog 'DRY_RUN: nenhum arquivo foi staged, commitado ou enviado.'
    exit 0
  }

  $snapshotTree = New-BackupSnapshotTree -Paths $candidates.Approved
  if ($remoteSha) {
    & git -C $ProjectDir diff --quiet $remoteSha $snapshotTree --
    if ($LASTEXITCODE -eq 0) {
      Write-SyncLog 'Snapshot remoto ja corresponde aos arquivos aprovados; nenhum commit criado.'
      exit 0
    }
    if ($LASTEXITCODE -ne 1) { throw 'Nao foi possivel comparar o snapshot com o backup remoto.' }
  }

  $commitArguments = @('commit-tree', $snapshotTree, '-m', ('backup: secure Titan snapshot {0}' -f (Get-Date -Format 'yyyy-MM-dd')))
  if ($remoteSha) { $commitArguments += @('-p', $remoteSha) }
  $snapshotCommit = (Invoke-Git -Arguments $commitArguments).Trim()
  $pushRef = '{0}:refs/heads/{1}' -f $snapshotCommit, $BackupBranch
  Invoke-Git -Arguments @('push', 'origin', $pushRef) | ForEach-Object { Write-SyncLog $_ }
  Write-SyncLog ("Backup enviado para origin/{0}, a partir de {1}." -f $BackupBranch, $branch)
} catch {
  Write-SyncLog ("SYNC_ERROR: {0}" -f $_.Exception.Message)
  exit 1
}
