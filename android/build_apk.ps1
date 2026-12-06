param(
    [string]$ApkName = 'CapEtEscales-v2.11.2-Standard.apk'
)

$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$AndroidDir = $PSScriptRoot
$SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$BuildTools = Join-Path $SdkRoot 'build-tools\36.0.0'
$AndroidJar = Join-Path $SdkRoot 'platforms\android-37.0\android.jar'
$JbrRoot = 'C:\Program Files\Android\Android Studio\jbr'
$JbrBin = Join-Path $JbrRoot 'bin'

$env:JAVA_HOME = $JbrRoot
$env:Path = "$JbrBin;$env:Path"

foreach ($req in @($BuildTools, $AndroidJar, $JbrBin)) {
    if (-not (Test-Path $req)) {
        throw "Outil requis introuvable : $req"
    }
}

$Aapt2 = Join-Path $BuildTools 'aapt2.exe'
$D8 = Join-Path $BuildTools 'd8.bat'
$ZipAlign = Join-Path $BuildTools 'zipalign.exe'
$ApkSigner = Join-Path $BuildTools 'apksigner.bat'
$Javac = Join-Path $JbrBin 'javac.exe'
$Keytool = Join-Path $JbrBin 'keytool.exe'

$ResDir = Join-Path $AndroidDir 'app\src\main\res'
$JavaSrcDir = Join-Path $AndroidDir 'app\src\main\java'
$ManifestPath = Join-Path $AndroidDir 'app\src\main\AndroidManifest.xml'

$BuildDir = Join-Path $AndroidDir 'build'
if (Test-Path $BuildDir) {
    Remove-Item $BuildDir -Recurse -Force
}
$AssetsDir = Join-Path $BuildDir 'assets'
$WwwAssetsDir = Join-Path $AssetsDir 'wwwroot'
$GenJavaDir = Join-Path $BuildDir 'gen'
$ClassesDir = Join-Path $BuildDir 'classes'
$DexDir = Join-Path $BuildDir 'dex'
$ResFlatZip = Join-Path $BuildDir 'compiled_res.zip'
$BaseApk = Join-Path $BuildDir 'base.apk'
$AlignedApk = Join-Path $BuildDir 'aligned.apk'
$OutDir = Join-Path $RootDir 'Android_APK'
$FinalApk = Join-Path $OutDir $ApkName
$KeystorePath = Join-Path $AndroidDir 'capetescales-debug.keystore'

New-Item -ItemType Directory -Path $AssetsDir, $WwwAssetsDir, $GenJavaDir, $ClassesDir, $DexDir, $OutDir -Force | Out-Null

# 1. Extraction de l'icone app.ico en PNG 144x144 (mipmap-xxhdpi)
$MipmapDir = Join-Path $ResDir 'mipmap-xxhdpi'
New-Item -ItemType Directory -Path $MipmapDir -Force | Out-Null
$IconPngPath = Join-Path $MipmapDir 'ic_launcher.png'
$AppIcoPath = Join-Path $RootDir 'assets\app.ico'
if ((Test-Path $AppIcoPath) -and -not (Test-Path $IconPngPath)) {
    Add-Type -AssemblyName System.Drawing
    $icoBytes = [System.IO.File]::ReadAllBytes($AppIcoPath)
    $count = [BitConverter]::ToUInt16($icoBytes, 4)
    $bestOffset = 0
    $bestSize = 0
    for ($i = 0; $i -lt $count; $i++) {
        $entryOffset = 6 + ($i * 16)
        $size = [BitConverter]::ToInt32($icoBytes, $entryOffset + 8)
        $offset = [BitConverter]::ToInt32($icoBytes, $entryOffset + 12)
        if ($offset + $size -le $icoBytes.Length -and $icoBytes[$offset] -eq 0x89 -and $icoBytes[$offset + 1] -eq 0x50) {
            if ($size -gt $bestSize) {
                $bestSize = $size
                $bestOffset = $offset
            }
        }
    }
    if ($bestSize -gt 0) {
        $ms = New-Object System.IO.MemoryStream($icoBytes, $bestOffset, $bestSize)
        $srcImg = [System.Drawing.Image]::FromStream($ms)
        $bmp = New-Object System.Drawing.Bitmap(144, 144)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.DrawImage($srcImg, 0, 0, 144, 144)
        $g.Dispose()
        $srcImg.Dispose()
        $ms.Dispose()
        $bmp.Save($IconPngPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
    } else {
        $bmp = New-Object System.Drawing.Bitmap(144, 144)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.Clear([System.Drawing.Color]::FromArgb(6, 78, 112))
        $g.Dispose()
        $bmp.Save($IconPngPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
    }
}

# 2. Copie des assets web et du manuel utilisateur
robocopy (Join-Path $RootDir 'wwwroot') $WwwAssetsDir /MIR /NJH /NJS /NDL /NC /NS | Out-Null
if ($LASTEXITCODE -gt 7) { throw "Echec robocopy wwwroot ($LASTEXITCODE)" }
$ManualPath = Join-Path $RootDir 'Manuel_Utilisateur_Cap_et_Escales.docx'
if (Test-Path $ManualPath) {
    Copy-Item $ManualPath (Join-Path $AssetsDir 'Manuel_Utilisateur_Cap_et_Escales.docx') -Force
}

# 3. Compilation et liaison des ressources Android avec aapt2
& $Aapt2 compile --dir $ResDir -o $ResFlatZip
if ($LASTEXITCODE -ne 0) { throw "Echec aapt2 compile" }

& $Aapt2 link -o $BaseApk -I $AndroidJar --manifest $ManifestPath -A $AssetsDir --java $GenJavaDir --min-sdk-version 26 --target-sdk-version 35 --auto-add-overlay $ResFlatZip
if ($LASTEXITCODE -ne 0) { throw "Echec aapt2 link" }

# 4. Compilation Java (--release 11)
$JavaFiles = @(Get-ChildItem -Path $GenJavaDir, $JavaSrcDir -Filter '*.java' -Recurse | ForEach-Object { $_.FullName })
& $Javac --release 11 -encoding UTF-8 -classpath $AndroidJar -d $ClassesDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "Echec javac" }

# 5. Conversion en Dalvik bytecode (classes.dex) avec d8
$ClassFiles = @(Get-ChildItem -Path $ClassesDir -Filter '*.class' -Recurse | ForEach-Object { $_.FullName })
& $D8 --min-api 26 --lib $AndroidJar --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "Echec d8" }

# 6. Injection de classes.dex, normalisation '\' -> '/' et conservation de resources.arsc en STORED (requis Android 11+)
$DexPath = Join-Path $DexDir 'classes.dex'
$NormalizedApk = Join-Path $BuildDir 'normalized.apk'
$PackerJava = Join-Path $BuildDir 'ApkPacker.java'
$PackerCode = @'
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

public class ApkPacker {
    public static void main(String[] args) throws Exception {
        Path baseApk = Paths.get(args[0]);
        Path dexPath = Paths.get(args[1]);
        Path outApk = Paths.get(args[2]);
        try (ZipFile src = new ZipFile(baseApk.toFile());
             ZipOutputStream dst = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(outApk)))) {
            Enumeration<? extends ZipEntry> en = src.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                if (e.isDirectory()) continue;
                String name = e.getName().replace('\\', '/');
                byte[] data;
                try (InputStream in = src.getInputStream(e)) {
                    data = in.readAllBytes();
                }
                ZipEntry ne = new ZipEntry(name);
                if ("resources.arsc".equals(name) || e.getMethod() == ZipEntry.STORED) {
                    CRC32 crc = new CRC32();
                    crc.update(data);
                    ne.setMethod(ZipEntry.STORED);
                    ne.setSize(data.length);
                    ne.setCompressedSize(data.length);
                    ne.setCrc(crc.getValue());
                } else {
                    ne.setMethod(ZipEntry.DEFLATED);
                }
                dst.putNextEntry(ne);
                dst.write(data);
                dst.closeEntry();
            }
            byte[] dexBytes = Files.readAllBytes(dexPath);
            ZipEntry dexEntry = new ZipEntry("classes.dex");
            dexEntry.setMethod(ZipEntry.DEFLATED);
            dst.putNextEntry(dexEntry);
            dst.write(dexBytes);
            dst.closeEntry();
        }
    }
}
'@
[System.IO.File]::WriteAllText($PackerJava, $PackerCode, (New-Object System.Text.UTF8Encoding($false)))
& (Join-Path $JbrBin 'java.exe') $PackerJava $BaseApk $DexPath $NormalizedApk
if ($LASTEXITCODE -ne 0) { throw "Echec ApkPacker" }

# 7. Alignement zipalign
& $ZipAlign -f -p 4 $NormalizedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "Echec zipalign" }

# 8. Creation du keystore local si absent et signature avec apksigner
if (-not (Test-Path $KeystorePath)) {
    & $Keytool -genkeypair -v -keystore $KeystorePath -storepass capetescales -keypass capetescales -alias capetescales -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Arnaud Donne, O=Cap et Escales, C=FR"
    if ($LASTEXITCODE -ne 0) { throw "Echec keytool" }
}

& $ApkSigner sign --ks $KeystorePath --ks-pass pass:capetescales --key-pass pass:capetescales --ks-key-alias capetescales --out $FinalApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "Echec apksigner sign" }

& $ApkSigner verify --print-certs $FinalApk
if ($LASTEXITCODE -ne 0) { throw "Echec apksigner verify" }

$apkInfo = Get-Item $FinalApk
Write-Output ("APK_BUILT=" + $apkInfo.FullName + " SIZE_MB=" + [math]::Round($apkInfo.Length / 1MB, 2))
