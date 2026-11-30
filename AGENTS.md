# Règles du projet — Cap & Escales

## 1. Git & Changelog systématiques après chaque modification
Après chaque modification de code, ajout de fonctionnalité ou correction de bug sur ce projet :
1. **Mettre à jour `CHANGELOG.md`** selon le format *Keep a Changelog* + *SemVer* :
   - Correctif / ajustement mineur → incrémenter le numéro `CORRECTIF` (`1.5.1`, `1.5.2`…).
   - Nouvelle fonctionnalité notable → incrémenter le numéro `MINEUR` (`1.6.0`…).
   - Harmoniser `<Version>`, `<FileVersion>`, `<AssemblyVersion>` dans `CapEtEscales.csproj`, ainsi que les mentions de version dans `SplashForm.cs` et `wwwroot/index.html` lors d'un changement de version.
2. **Synchroniser & vérifier** : copier `wwwroot\*` vers `App\wwwroot\` et vérifier les 18 modules ES6 (imports/exports et IDs DOM).
3. **Commiter dans le dépôt Git local** (`git add .` puis `git commit -m "<type>: <description claire>"`) et poser un tag annoté `vX.Y.Z` lors d'un changement de version (`git tag -a vX.Y.Z -m "..."`).
   - Sur ce PC Windows, si `git` n'est pas encore dans le PATH de la session, utiliser `%LOCALAPPDATA%\Microsoft\WinGet\Links\git.exe`.

## 2. Conventions produit & techniques
- **Public cible** : langage clair et grand public en français (éviter le jargon technique comme *JSON*, *prompt*, *patch*, *API* dans les boutons et textes principaux).
- **Architecture** : hôte `.NET 8 + Microsoft.Web.WebView2`, frontend zéro-build (HTML5/CSS3/ES6 Modules), multi-IA web gratuit (pas d'API Google Gemini intégrée), bridge HTTP natif restreint à `serpapi.com` et `api.duffel.com`.
- **Application ouverte** : ne jamais fermer de force un `CapEtEscales.exe` en cours d'exécution ; pour la version portable, compiler dans un dossier dédié si `Portable\CapEtEscales.exe` est verrouillé.
- **Auteur** : Arnaud (`© 2026 Arnaud`).
