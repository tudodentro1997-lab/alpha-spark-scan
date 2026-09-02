[CmdletBinding()]
param(
  [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')]
  [string]$CommitAt = '03:00'
)

$ErrorActionPreference = 'Stop'
$ProjectDir = (Split-Path -Parent $PSScriptRoot)
$SyncScript = Join-Path $PSScriptRoot 'titan-daily-github-sync.ps1'
$TaskName = 'Titan Daily GitHub Commit'

if (-not (Test-Path -LiteralPath $SyncScript)) {
  throw "Script de sincronizacao nao encontrado: $SyncScript"
}

$parsedTime = [DateTime]::ParseExact($CommitAt, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$now = Get-Date
$firstRun = Get-Date -Year $now.Year -Month $now.Month -Day $now.Day -Hour $parsedTime.Hour -Minute $parsedTime.Minute -Second 0
if ($firstRun -le $now) { $firstRun = $firstRun.AddDays(1) }

$actionArgs = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $SyncScript
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $actionArgs
$trigger = New-ScheduledTaskTrigger -Daily -At $firstRun -DaysInterval 1
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$userId = if ($env:USERDOMAIN) { "$env:USERDOMAIN\$env:USERNAME" } else { $env:USERNAME }
$principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Principal $principal `
  -Description 'Cria e envia diariamente um backup seguro de codigo e documentacao do Titan para a branch backup/titan-daily.' `
  -Force | Out-Null

Write-Output ("Tarefa registrada: {0}" -f $TaskName)
Write-Output ("Primeira execucao: {0}" -f $firstRun.ToString('s'))
Write-Output 'Escopo automatico: codigo, testes, configuracao e documentacao; dados, banco, .env e artefatos locais ficam fora.'
