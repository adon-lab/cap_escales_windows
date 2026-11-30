# Cap & Escales — Assistant de Planification de Vacances & Recherche de Vols

Application Windows autonome (.NET 8 + WebView2) hébergeant une interface web modulaire (HTML5 / CSS3 / ES6 Modules + Leaflet.js) pour planifier des circuits sur mesure et comparer les vols.

## Fonctionnalités principales

- **Critères de voyage complets** : destination avec autocomplétion, aéroport de départ (défaut `LYS`, raccourcis `CDG`, `ORY`, `MRS`, `NCE`, `GVA`), dates synchronisées (départ + durée ou plage exacte), voyageurs adultes + âges individuels des enfants, types d'hébergement multi-sélection, rythme et niveau de budget.
- **3 propositions de circuits distincts** : *Classique / Incontournable*, *Nature & Hors des sentiers battus*, *Détente & Culture*, tenant compte de la saisonnalité, de la météo et du profil du groupe.
- **Itinéraire jour par jour & Carte interactive Leaflet** : étapes numérotées, tracé d'itinéraire OpenStreetMap / CartoDB, popups synchronisés au clic sur un jour, conseils logistiques et suggestions d'hébergements chiffrées.
- **Recherche de vols intelligente** : gestion Aller-Retour et **Multi-destinations (Open-Jaw)**, génération automatique de liens directs pré-remplis vers **Google Flights**, **Skyscanner** et **Kayak** + connecteur temps réel optionnel **SerpApi (Google Flights)** et **Duffel API v2** (en remplacement d'Amadeus Self-Service, fermé en juillet 2026).
- **Récapitulatif, Sauvegarde & Exports** : ventilation budgétaire visuelle, checklist de préparation interactive persistée en `localStorage`, export **Markdown (`.md`)** et **PDF imprimable** (`@media print`).
- **Mode Démonstration immédiat** : 2 jeux de données complets pré-chargés (**Islande** Aller-Retour `KEF` et **Costa Rica** Open-Jaw `SJO → LIR`) utilisables sans clé API.

## Lancement de l'application

Double-cliquez sur l'exécutable compilé :
- `App\CapEtEscales.exe` (ou le raccourci `Cap & Escales.lnk` à la racine du dossier).

## Configuration des clés API (facultative)

Cliquez sur **Paramètres API** en haut à droite de l'application :
- **Google Gemini** (`gemini-3.8-flash` par défaut, avec bouton **Détecter les modèles** pour lister automatiquement les modèles actifs sur votre compte) : saisissez votre clé Google AI Studio pour générer dynamiquement n'importe quelle destination au monde en JSON structuré.
- **Vols temps réel (optionnel)** : choisissez **SerpApi** (tarifs Google Flights en direct, plan gratuit disponible) ou **Duffel API v2** (mode Test/Live gratuit) — les requêtes passent par le bridge HTTP natif `.NET` sans blocage CORS.

Toutes les clés et voyages sauvegardés restent stockés **uniquement localement** sur votre machine (`localStorage`).

## Compilation depuis les sources

```powershell
dotnet publish CapEtEscales.csproj -c Release -o App
```
