---
name: android-playstore-release
description: >-
  Guides signing the Cap & Escales Android app with a permanent private release
  keystore and preparing a Google Play Store (.aab) release. Use when the user
  asks to sign the APK/AAB with a permanent key, update build_apk.ps1 for
  release signing, or publish the Android app to Google Play Store.
---

# Android Play Store Release & Permanent Signing — Cap & Escales

## Contexte du projet
- Actuellement, `android/build_apk.ps1` signe les builds de test avec un keystore local (`android/capetescales-debug.keystore`) et un mot de passe en dur (`capetescales`), ce qui convient uniquement aux tests locaux.
- Outils disponibles sur cette machine :
  - `C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe`
  - `%LOCALAPPDATA%\Android\Sdk\build-tools\36.0.0\apksigner.bat`
  - `%LOCALAPPDATA%\Android\Sdk\build-tools\36.0.0\zipalign.exe`

## Règles de sécurité impératives
1. **Ne jamais stocker** le keystore de production (`.jks` / `.keystore`) ni son mot de passe dans le dépôt Git (`d:\Applications IA\vacances`) ni en dur dans `android/build_apk.ps1`.
2. Toujours placer le keystore de production **hors du dépôt**, par exemple dans `C:\Users\Arnaud\Keys\capetescales-upload.jks`.
3. Pour le mot de passe lors du build, utiliser une saisie interactive (`apksigner` sans `--ks-pass`) ou une variable d'environnement de session (`$env:CAP_KS_PASS`).

## Procédure

### 1. Générer la clé privée définitive (une seule fois)
```powershell
New-Item -ItemType Directory -Path "C:\Users\Arnaud\Keys" -Force

& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v `
  -keystore "C:\Users\Arnaud\Keys\capetescales-upload.jks" `
  -storetype PKCS12 `
  -alias capetescales-release `
  -keyalg RSA -keysize 2048 `
  -validity 10000 `
  -dname "CN=Arnaud Donne, O=Cap et Escales, C=FR"
```
Rappeler à l'utilisateur de sauvegarder `capetescales-upload.jks`, l'alias (`capetescales-release`) et le mot de passe dans un endroit sûr (gestionnaire de mots de passe + sauvegarde externe chiffrée).

### 2. Signer un APK de distribution directe avec cette clé
1. Aligner l'APK avec `zipalign -f -p 4`.
2. Signer avec `apksigner sign` en pointant vers `C:\Users\Arnaud\Keys\capetescales-upload.jks` et `--ks-key-alias capetescales-release` (sans mot de passe en dur).
3. Vérifier la signature :
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --print-certs "<chemin_apk>"
   ```

### 3. Exigences Google Play Store
- **Format `.aab` obligatoire** : Google Play exige un **Android App Bundle (`.aab`)** pour toute nouvelle application (via `bundletool` / Gradle `bundleRelease`, signé avec `jarsigner` ou la configuration de signature Gradle).
- **Play App Signing** : lors de la première publication dans la Google Play Console, activer/conserver **Play App Signing**. `capetescales-upload.jks` sert alors de **clé d'importation (*upload key*)** pour toutes les mises à jour futures.
- **Contrôles avant chaque envoi** :
  - Incrémenter `android:versionCode` et mettre à jour `android:versionName` dans `android/app/src/main/AndroidManifest.xml` (ex. `20701` → `20702`).
  - Vérifier que `android:debuggable="true"` n'est **pas** présent dans le manifeste.
  - Vérifier que le `package` reste identique (`fr.arnauddonne.capetescales`).
