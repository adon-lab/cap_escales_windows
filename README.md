# Cap & Escales — Assistant de Planification de Vacances & Transports (v2.5.0)

Application Windows autonome (.NET 8 + WebView2) hébergeant une interface web zéro-build (HTML5 / CSS3 / ES6 Modules + Leaflet.js) pour concevoir vos voyages sur mesure avec l'assistant IA gratuit de votre choix, comparer les transports et exporter votre carnet complet vers Word, PDF ou smartphone.

> 📘 **Manuel utilisateur complet** : ouvrez [Manuel_Utilisateur_Cap_et_Escales.docx](Manuel_Utilisateur_Cap_et_Escales.docx) pour le guide détaillé de toutes les fonctionnalités.

---

## Fonctionnalités principales

- **Préparation guidée en 5 étapes (Onglet 1)** : destination & étapes imposées, dates synchronisées, ville/commune de départ (toutes les communes de France reconnues), rayon d'aéroports, Aller-Retour ou Multi-destinations (Open-Jaw), modes de transport cumulables (Avion, Train, Voiture, Bus, Ferry, Van, Transferts, Vélo), hébergements, budget, bouton **Modifier le voyage** et **Réinitialiser tous les critères**.
- **Multi-IA web gratuit (sans clé IA obligatoire)** : compatibilité directe avec **ChatGPT, Google Gemini, Claude, Le Chat Mistral, Perplexity et Microsoft Copilot**, mémorisation de l'IA par défaut, et **Historique** des 30 dernières recherches.
- **Mode Démonstration hors-ligne** : **Islande** (boucle Aller-Retour) et **Costa Rica** (Open-Jaw) utilisables immédiatement sans compte IA.
- **Voyage & Carte interactive (Onglet 2)** : 3 propositions de circuits, alertes météo & risques pays (lien France Diplomatie), sous-onglet **Événements, Réservations & Alertes** (suggestions détaillées d'événements/spectacles avec billetterie, visites à réserver très longtemps à l'avance et alertes événements majeurs), bascule **OpenStreetMap ↔ Google Maps**, tracé coloré par jour, plein écran, onglet séparé, fiches jour par jour avec avis vérifiés et ajustements en 1 clic.
- **Comparatifs Voyagistes (Onglet 3)** & **Transports / Logistique (Onglet 4)** : offres de voyagistes vérifiés, comparateurs de vols, tarifs temps réel optionnels (**SerpApi** / **Duffel API v2** via bridge HTTP .NET restreint), parkings notés > 4,5/5, loueurs et itinéraires routiers Google Maps / ViaMichelin.
- **Synthèse, Choix personnels, Notes, Sauvegarde & Exports (Onglet 5)** :
  - **Hébergements, restaurants, idées de visite, sorties & points à éviter personnels** : édition et suppression directe depuis l'onglet 2 ou l'onglet 5 (rétablissement automatique des suggestions), option **Repas pris avec l'hébergement** (budget optionnel), **horaires** (heure d'arrivée hôtel, début/fin resto/visites) avec **intercalation chronologique automatique** dans les journées horodatées, et jusqu'à **4 photos ou plans joints** avec visionneuse.
  - **Dossier de base par défaut & Manuel auto** : choix du dossier de sauvegarde/export par défaut dès le 1er lancement et dans *Réglages*, et extraction automatique de `Manuel_Utilisateur_Cap_et_Escales.docx` à côté de l'exécutable (accessible depuis *Aide*).
  - **Notes personnelles en 8 catégories** & **Checklist interactive**.
  - **Sauvegarde & Chargement `.capescales`** (emplacement choisi sur PC + *Mes voyages* avec titre global) et alerte de sauvegarde à la fermeture.
  - **Road Book Smartphone (.html)** autonome : carte **Google Maps uniquement** avec bouton d'ouverture d'itinéraire dans l'application Google Maps smartphone, étapes, séjour, transports, **onglet dédié Notes personnelles** utilisable hors connexion sur téléphone, partage **Enregistrer localement / E-mail (client mail ou Gmail web) / Google Drive**, et ouverture automatique dans le navigateur web après enregistrement local.
  - **Exports Word (`.docx`)** (avec liens hypertextes cliquables) et **PDF (`.pdf`) direct** (généré sans boîte d'impression, marges harmonisées ~20 mm sur fond blanc pur, avec choix du dossier d'enregistrement, nommage automatique `Cap et Escales - ...`, pour 1 ou 3 solutions, et ouverture automatique après enregistrement).

---

## Lancement de l'application

- **Raccourci / Version installée** : double-cliquez sur `Cap & Escales.lnk` (ou `App\CapEtEscales.exe`).
- **Version portable autonome (fichier unique)** : lancez `Portable\CapEtEscales.exe` depuis n'importe quel PC Windows 10/11 ou clé USB (données enregistrées dans `CapEtEscales_Data` à côté de l'exécutable).

---

## Compilation depuis les sources

```powershell
# Version dossier App\
dotnet build CapEtEscales.csproj -c Release --no-restore -o App

# Version portable autonome fichier unique (win-x64)
dotnet publish CapEtEscales.csproj -c Release -r win-x64 --self-contained true --no-restore -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -p:DebugSymbols=false -p:CopyWwwrootToOutput=false -o Portable
```

© 2026 Arnaud Donne — Tous droits réservés.
