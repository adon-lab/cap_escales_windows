param(
    [string]$Version = '',
    [string]$SourceExe = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

if (-not $Version) {
    $csproj = Get-Content (Join-Path $root 'CapEtEscales.csproj') -Raw
    if ($csproj -match '<Version>([^<]+)</Version>') {
        $Version = $Matches[1].Trim()
    } else {
        $Version = '2.12.3'
    }
}

if (-not $SourceExe) {
    $preferred = Join-Path $root "Portable\CapEtEscale-portable-v$Version.exe"
    $fallback = Join-Path $root 'Portable\CapEtEscales.exe'
    $SourceExe = if (Test-Path $preferred) { $preferred } else { $fallback }
}
if (-not (Test-Path $SourceExe)) {
    throw "Executable introuvable : $SourceExe"
}

function Find-Iscc {
    $cmd = Get-Command iscc -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
        'C:\Program Files\Inno Setup 6\ISCC.exe',
        (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    return $null
}

$iscc = Find-Iscc
if (-not $iscc) {
    Write-Host "Inno Setup 6 non détecté. Installation silencieuse via winget..."
    winget install --id JRSoftware.InnoSetup -e --accept-package-agreements --accept-source-agreements --silent
    $iscc = Find-Iscc
}

if (-not $iscc) {
    throw "ISCC.exe (Inno Setup 6) introuvable après installation."
}

$outDir = Join-Path $root 'Installer_Output'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$issPath = Join-Path $PSScriptRoot 'CapEtEscales.iss'
& $iscc "/DAppVersion=$Version" "/DSourceExe=$SourceExe" "/DOutputDir=$outDir" $issPath
if ($LASTEXITCODE -ne 0) {
    throw "Échec de compilation Inno Setup (code $LASTEXITCODE)."
}

$setupFile = Join-Path $outDir "CapEtEscales-Setup-v$Version.exe"
$sizeMb = [math]::Round((Get-Item $setupFile).Length / 1MB, 2)
Write-Host "INSTALLER_BUILT=$setupFile SIZE_MB=$sizeMb"
