# ╔══════════════════════════════════════════════════════════╗
# ║  Alpha Spark Scan — Script de Build Android              ║
# ║  Execute este script sempre que fizer alterações no app  ║
# ╚══════════════════════════════════════════════════════════╝

param(
    [switch]$OpenStudio = $false,
    [switch]$Release = $false
)

$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectDir

Write-Host ""
Write-Host "╔══════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║  Alpha Spark Scan — Build Android Pipeline   ║" -ForegroundColor Cyan
Write-Host "╚══════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# ─── Step 1: Build Web ────────────────────────────────────
Write-Host "▶ [1/3] Compilando projeto web (Vite)..." -ForegroundColor Yellow
$buildResult = npm run build 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ ERRO no build web!" -ForegroundColor Red
    Write-Host $buildResult
    exit 1
}
Write-Host "✓ Build web concluído!" -ForegroundColor Green

# ─── Step 2: Sync Capacitor ───────────────────────────────
Write-Host ""
Write-Host "▶ [2/3] Sincronizando com Capacitor Android..." -ForegroundColor Yellow
$syncResult = npx cap sync android 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ ERRO no sync Capacitor!" -ForegroundColor Red
    Write-Host $syncResult
    exit 1
}
Write-Host "✓ Sync Capacitor concluído!" -ForegroundColor Green

# ─── Step 3: Build APK (opcional via Gradle) ──────────────
if ($Release) {
    Write-Host ""
    Write-Host "▶ [3/3] Compilando APK Release via Gradle..." -ForegroundColor Yellow
    $gradleCmd = ".\android\gradlew.bat"
    if (Test-Path $gradleCmd) {
        & $gradleCmd -p android assembleRelease
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "✓ APK Release gerado!" -ForegroundColor Green
            Write-Host "  Localização: android\app\build\outputs\apk\release\" -ForegroundColor Cyan
        }
    } else {
        Write-Host "! gradlew.bat não encontrado. Use o Android Studio para compilar." -ForegroundColor Yellow
    }
} else {
    Write-Host ""
    Write-Host "▶ [3/3] Build APK Debug via Gradle..." -ForegroundColor Yellow
    $gradleCmd = ".\android\gradlew.bat"
    if (Test-Path $gradleCmd) {
        & $gradleCmd -p android assembleDebug
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "✓ APK Debug gerado!" -ForegroundColor Green
            Write-Host "  Localização: android\app\build\outputs\apk\debug\" -ForegroundColor Cyan
        }
    } else {
        Write-Host "! gradlew.bat não encontrado. Abrindo Android Studio..." -ForegroundColor Yellow
        $OpenStudio = $true
    }
}

# ─── Abrir Android Studio ─────────────────────────────────
if ($OpenStudio) {
    Write-Host ""
    Write-Host "▶ Abrindo Android Studio..." -ForegroundColor Yellow
    npx cap open android
}

Write-Host ""
Write-Host "╔══════════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║  ✓ Pipeline concluído com sucesso!           ║" -ForegroundColor Green
Write-Host "╚══════════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
Write-Host "Próximos passos:" -ForegroundColor Cyan
Write-Host "  1. Abra Android Studio: File → Open → android/" -ForegroundColor White
Write-Host "  2. Aguarde o Gradle sync (1ª vez pode demorar)" -ForegroundColor White
Write-Host "  3. Build → Build Bundle(s)/APK(s) → Build APK(s)" -ForegroundColor White
Write-Host "  4. APK em: android/app/build/outputs/apk/debug/" -ForegroundColor White
Write-Host ""
