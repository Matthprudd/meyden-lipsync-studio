param([switch]$Configurer)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$configPath = Join-Path $PSScriptRoot ".meyden-local.json"
if ($Configurer -or -not (Test-Path $configPath)) {
    Write-Host "MEYDEN LipSync Studio - Configuration locale"
    Write-Host "Installer MuseTalk 1.5 et ses poids, les environnements Python et FFmpeg selon README.md."
    $repo = Read-Host "Dossier MuseTalk (ex. C:\MuseTalk)"
    $muse = Read-Host "Chemin complet vers python.exe de l'environnement MuseTalk"
    $finish = Read-Host "Chemin complet vers python.exe de l'environnement meyden-finition"
    $server = Read-Host "Chemin complet vers python.exe de l'environnement meyden-studio"
    $origin = Read-Host "Origine HTTPS de votre site Vercel (facultatif; Entrée pour le mode local)"
    foreach ($item in @($repo,$muse,$finish,$server)) {
        if (-not (Test-Path -LiteralPath $item)) { throw "Chemin introuvable : $item" }
    }
    $cfg = @{ repo=$repo; muse=$muse; finish=$finish; server=$server; origin=$origin }
    $cfg | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
} else {
    $cfg = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
}
$env:MEYDEN_MUSETALK_REPO = $cfg.repo
$env:MEYDEN_MUSE_PYTHON = $cfg.muse
$env:MEYDEN_FINISH_PYTHON = $cfg.finish
$env:MEYDEN_ALLOWED_ORIGIN = $cfg.origin
Write-Host "Le studio sera accessible a http://127.0.0.1:8765. Copier le jeton affiche dans la console."
& $cfg.server (Join-Path $PSScriptRoot "engine\server.py")
if ($LASTEXITCODE -ne 0) { throw "Le moteur s'est arrete avec le code $LASTEXITCODE." }
