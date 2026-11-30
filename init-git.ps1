# Initialise le dépôt Git local pour Cap & Escales et crée le commit & tag v1.5.0
# Si Git n'est pas installé sur Windows, propose de l'installer automatiquement via winget.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitCmd) {
  Write-Host "Git n'est pas encore installe sur cet ordinateur." -ForegroundColor Yellow
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if ($winget) {
    Write-Host "Installation de Git via winget..." -ForegroundColor Cyan
    winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  }
}

if (-not $gitCmd) {
  Write-Host "Installez Git depuis https://git-scm.com/download/win puis relancez ce script." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path ".git")) {
  git init -b main
  git config user.name "Arnaud"
  git config user.email "arnaud@cap-escales.local"
}

git add .
git commit -m "release: Cap & Escales v1.5.0 (portable autonome, splash design, multi-IA, Word docx, eco-responsable)"
git tag -a v1.5.0 -m "Cap & Escales v1.5.0 — Voir CHANGELOG.md"

Write-Host "Depot Git local initialise et tagge v1.5.0 avec succes !" -ForegroundColor Green
git status -s
git log -n 3 --oneline --decorate
