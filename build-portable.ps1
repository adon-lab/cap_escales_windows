# Script de compilation de l'exécutable portable autonome Cap & Escales (Windows 64 bits)
# Produit un fichier unique Portable\CapEtEscales.exe sans installation .NET requise.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "Restauration des paquets win-x64..." -ForegroundColor Cyan
dotnet restore CapEtEscales.csproj -r win-x64 --source https://api.nuget.org/v3/index.json

Write-Host "Compilation de l'exécutable portable autonome (fichier unique)..." -ForegroundColor Cyan
dotnet publish CapEtEscales.csproj `
  -c Release `
  -r win-x64 `
  --self-contained true `
  --no-restore `
  -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:EnableCompressionInSingleFile=true `
  -p:DebugType=none `
  -p:DebugSymbols=false `
  -p:CopyWwwrootToOutput=false `
  -o Portable

Remove-Item -Path "Portable\*.xml" -Force -ErrorAction SilentlyContinue
$exe = Get-Item "Portable\CapEtEscales.exe"
Write-Host ("Termine ! Executable portable pret : {0} ({1:N2} Mo)" -f $exe.FullName, ($exe.Length / 1MB)) -ForegroundColor Green
