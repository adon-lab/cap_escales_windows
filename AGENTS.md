# Règles du projet — Cap & Escales

## 1. Version portable, Git & Changelog systématiques après chaque modification
Après chaque modification de code, ajout de fonctionnalité ou correction de bug sur ce projet :
1. **Mettre à jour `CHANGELOG.md`** selon le format *Keep a Changelog* + *SemVer* :
   - Correctif / ajustement mineur → incrémenter le numéro `CORRECTIF` (`1.6.1`, `1.6.2`…).
   - Nouvelle fonctionnalité notable → incrémenter le numéro `MINEUR` (`1.7.0`…).
   - Harmoniser `<Version>`, `<FileVersion>`, `<AssemblyVersion>` dans `CapEtEscales.csproj`, ainsi que les mentions de version dans `SplashForm.cs` et `wwwroot/index.html` lors d'un changement de version.
2. **Synchroniser & vérifier** : copier `CHANGELOG.md` vers `wwwroot\changelog.md`, puis copier `wwwroot\*` vers `App\wwwroot\` et vérifier les 18 modules ES6 (imports/exports et IDs DOM).
3. **Regénérer systématiquement la version portable autonome (`CapEtEscales.exe`)** :
   - Vérifier si `Portable\CapEtEscales.exe` est libre (sans jamais fermer de force une instance en cours d'exécution).
   - Compiler le fichier unique `win-x64` (`dotnet publish CapEtEscales.csproj -c Release -r win-x64 --self-contained true --no-restore -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -p:DebugSymbols=false -p:CopyWwwrootToOutput=false -o <dossier>`) dans `Portable\` s'il n'est pas verrouillé, sinon dans `Portable_vX.Y.Z\`, puis supprimer `*.xml` et vérifier `FileVersion`.
4. **Commiter et pousser sur GitHub** (`git add .` puis `git commit -m "<type>: <description claire>"`), poser un tag annoté `vX.Y.Z` lors d'un changement de version (`git tag -a vX.Y.Z -m "..."`), puis pousser automatiquement vers GitHub en 2 commandes (`git push origin main` puis `git push origin vX.Y.Z`) afin de déclencher GitHub Actions.
   - Sur ce PC Windows, si `git` n'est pas encore dans le PATH de la session, utiliser `%LOCALAPPDATA%\Microsoft\WinGet\Links\git.exe` (et exécuter les commandes d'écriture/push Git avec `BypassSandbox: true`).

## 2. Conventions produit & techniques
- **Public cible** : langage clair et grand public en français (éviter le jargon technique comme *JSON*, *prompt*, *patch*, *API* dans les boutons et textes principaux).
- **Architecture** : hôte `.NET 8 + Microsoft.Web.WebView2`, frontend zéro-build (HTML5/CSS3/ES6 Modules), multi-IA web gratuit (pas d'API Google Gemini intégrée), bridge HTTP natif restreint à `serpapi.com` et `api.duffel.com`.
- **Application ouverte** : ne jamais fermer de force un `CapEtEscales.exe` en cours d'exécution ; pour la version portable, compiler dans un dossier dédié si `Portable\CapEtEscales.exe` est verrouillé.
- **Auteur** : Arnaud Donne (`© 2026 Arnaud Donne`).
