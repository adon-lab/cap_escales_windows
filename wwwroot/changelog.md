# Changelog — Cap & Escales

Toutes les évolutions notables de **Cap & Escales** (conçu par Arnaud Donne — © 2026 Arnaud Donne) sont documentées dans ce fichier.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte le [Versioning Sémantique (SemVer)](https://semver.org/lang/fr/) (`MAJEUR.MINEUR.CORRECTIF`).

---

## [2.12.14] — 2026-12-07
### Correctifs & Exports
- **Fiabilisation complète de l'export Microsoft Word (`.docx`)** (`exporter.js`) :
  - Correction des erreurs de structure XML (`<w:tblGrid>`, `<w:tcW>`, validation des couleurs/tailles, gestion des sauts de ligne `<w:br/>`, suppression des surrogates UTF-16 orphelins et caractères de contrôle XML interdits).
  - Validation et encodage strict des URLs dans `word/_rels/document.xml.rels` et correction de l'inversion d'arguments sur les liens d'événements et de réservations anticipées.
  - Sécurisation des champs optionnels pour éviter toute erreur JS lors de la génération.
- **Contenu exhaustif des voyages détaillés dans le document Word** (`exporter.js`) :
  - Ajout complet des sections : visites à réserver très longtemps à l'avance, événements/festivals, alertes majeures, justification des vols, itinéraire routier en mode voiture, résumé de journée et liaisons, avis/notes/liens sur chaque activité/restaurant/hébergement, et encadrés **« À éviter »** par étape + récapitulatif consolidé en fin de circuit.
- **Correction du fond de carte dans l'export HTML** (`exporter.js`) :
  - Remplacement des tuiles OpenStreetMap bloquées (`403 Access blocked` en ouverture locale `file://`) par CartoDB Voyager (Plan) et Esri World Imagery (Satellite).

---

## [2.12.13] — 2026-12-07
### Ergonomie & Correctifs
- **Bandeau voyage resserré sur 2 lignes** (`circuitsView.js`, `components.css`, `layout.css`) :
  - Suppression du calcul de hauteur minimale qui ajoutait des espaces vides au-dessus et en dessous du bandeau, et resserrage des marges internes pour n'afficher que les 2 lignes utiles.
- **Sortie du mode plein écran par `Échap`** (`app.js`) :
  - Appuyer sur la touche `Échap` quitte désormais le mode plein écran (sauf si une fenêtre modale ou la carte plein écran est ouverte).

---

## [2.12.12] — 2026-12-07
### Ergonomie & Interface
- **Bandeau de synthèse compact (1 à 2 lignes max)** (`circuitsView.js`, `components.css`) :
  - Regroupement du titre, des pastilles essentielles et du bouton *Effacer* sur la première ligne, et des infos secondaires + bascule entre circuits sur la seconde ligne.
- **Mode Plein écran pour petits écrans** (`index.html`, `MainForm.cs`, `app.js`) :
  - Ajout du bouton **« ⛶ Plein écran »** dans l'en-tête (et raccourci clavier `F11` / `Échap` pour quitter), repliant automatiquement la barre supérieure en plein écran.
- **Contraste renforcé des onglets *Magie* et *C'est moi le patron*** (`components.css`) :
  - Couleurs pleines très contrastées à l'état actif (océan profond pour *Magie*, terracotta pour *Patron*) et fond teinté lisible à l'état inactif, sans changer leur taille.

---

## [2.12.11] — 2026-12-06
### Correctifs & Ergonomie
- **Vérification de mise à jour instantanée sans rate-limit** (`MainForm.cs`, `app.js`) :
  - `HandleCheckAppUpdateAsync()` interroge en priorité `github.com/.../releases/latest` (~300 ms, sans limite HTTP 403) avec timeout de 10 s et ne consulte l'API GitHub (timeout 3 s) que lorsqu'une nouvelle version est détectée.
  - Ajout d'un lien direct vers les releases GitHub si la vérification échoue.
- **Espacement des bandeaux & déplacement de l'avertissement IA** (`index.html`, `layout.css`, `components.css`) :
  - Déplacement du bandeau d'avertissement IA vers l'onglet **1. Préparer**.
  - Espacement vertical uniforme (`16 px` entre les pavés, les bandeaux météo/risques et le détail, `10 px` entre les bandeaux d'alerte).

---

## [2.12.10] — 2026-12-06
### Correctifs & Ergonomie
- **Réparation de la navigation par onglets** (`app.js`) :
  - Sécurisation optionnelle des écouteurs sur les anciens boutons d'exemples supprimés afin de ne plus interrompre l'attachement des onglets principaux dans `bindEvents()`.
- **Menu en mode « Laisse la magie s'opérer »** (`index.html`) :
  - Déplacement de la barre à 5 étapes (`#prepStepper`) à l'intérieur de `#tripForm` pour la masquer automatiquement en mode *Magie* et la réserver au mode *C'est moi le patron*.
- **Lecture rapide des circuits** (`index.html`, `circuitsView.js`) :
  - Placement des 3 gros pavés de circuits (`#circuitsCardsGrid`) au-dessus des bandeaux d'avertissement/météo/risques.
  - Suppression du bandeau en-tête redondant `#selectedCircuitHeader` et des boutons `⚡ Générer le détail` en doublon sur les 3 pavés.

---

## [2.12.9] — 2026-12-06
### Correctifs & Améliorations
- **Correctif import JSON en mode Voiture seule** (`flightsView.js`) :
  - Correction de l'erreur `ReferenceError: vehicleTip is not defined` dans `renderDetailedCarItinerarySection()` lors de l'affichage d'un circuit en voiture seule.
- **Choix « Voiture personnelle » vs « Voiture de location »** (`index.html`, `formController.js`, `geminiApi.js`) :
  - Ajout d'un sélecteur dédié dans le panneau Voiture : en mode *Voiture personnelle*, le champ de ville de loueur est masqué et l'IA estime uniquement carburant, péages et parkings depuis l'adresse exacte ; en mode *Voiture de location*, la ville de prise en charge et la recherche de loueurs restent actives.

---

## [2.12.8] — 2026-12-06
### Nouveautés & Améliorations
- **Mise à jour : bouton d'accès aux releases GitHub** (`index.html`, `app.js`, `MainForm.cs`, `.github/workflows/release.yml`) :
  - Affichage automatique d'un bouton **« 📦 Ouvrir les releases GitHub ↗ »** dans le bandeau et les réglages si la mise à jour automatique échoue (erreur réseau, SHA-256 absent, etc.).
  - Workflow GitHub Actions rendu idempotent (`gh release upload --clobber` si la release existe déjà) pour garantir la présence systématique des fichiers `.sha256`.
- **Type de voyage « Voyage organisé privatif »** (`index.html`, `formController.js`, `geminiApi.js`) :
  - Nouvelle option multi-sélection dédiée aux circuits sur mesure clé en main avec véhicule privé, chauffeur/guide dédié et agences spécialisées.
- **Descriptions des niveaux de budget** (`index.html`, `formController.js`) :
  - Affichage dynamique d'une description claire sous **Économique / Moyen / Confort** expliquant le type de recherche effectuée.
- **Mode rapide sans tour-opérateurs par défaut & retrait des démos** (`geminiApi.js`, `circuitsView.js`, `index.html`) :
  - En recherche rapide (*En 2 temps*), les tour-opérateurs ne sont plus inclus dans la Phase 1, avec possibilité de lancer une recherche ciblée selon les dates dans l'onglet *Comparatif* (toujours inclus en recherche complète et en Phase 2).
  - Suppression des cartes et boutons d'exemples *Islande* et *Costa Rica*.

---

## [2.12.7] — 2026-12-06
### Correctifs & Nouveautés
- **Mise à jour automatique résiliente (fix 404)** (`MainForm.cs`, `.github/workflows/release.yml`) :
  - Résolution dynamique de l'exécutable portable dans `assets[]` via l'API GitHub Releases (`CapEtEscale-portable-*.exe`) pour ne plus dépendre d'un nom figé.
  - Publication dans les releases GitHub de l'alias `CapEtEscales.exe` + `.sha256` en plus de `CapEtEscale-portable-vX.Y.Z.exe` + `.sha256` pour assurer la rétrocompatibilité des versions antérieures.
- **Transports multi-choix, retour sans avion & adresse exacte** (`index.html`, `formController.js`, `airports.js`, `geminiApi.js`, `flightsView.js`, `circuitsView.js`, `modalController.js`, `validators.js`) :
  - Sélection multiple **Avion / Train / Voiture** dans les deux modes de préparation avec détection automatique des gares TGV proches et ville de location de voiture.
  - Prise en compte de l'adresse exacte (*Où habitez-vous ?*) pour le départ et le retour obligatoire sans avion, suppression des valeurs par défaut « Lyon » et durée « 10 », date du jour par défaut sans durée.
- **Carte interactive sans empilement & tracés différenciés** (`mapController.js`, `components.css`, `map.html`) :
  - Tracés distincts par mode (route continue OSRM bleue, voie ferrée double couche violet/blanc ancrée sur les gares `🚉`, arc corail avion) avec drapeaux `🚩`/`🏁`, anti-collision des bulles et suppression des liens Google Maps sur la carte.

---

## [2.12.6] — 2026-12-06
### Correctifs & Documentation
- **Barre d'onglets au redimensionnement** (`layout.css`) :
  - Correction de l'étirement anormal des onglets (et du bouton `▼ En-tête`) sur toute la largeur lors du passage à la ligne sur une fenêtre réduite (`flex: 0 1 auto`, priorité de `.tab-btn--restore-header` et ajustement compact sous `1320px`).
- **Manuel utilisateur Word mis à jour** (`Manuel_Utilisateur_Cap_et_Escales.docx`) :
  - Régénération complète du guide `.docx` avec toutes les nouveautés jusqu'à la v2.12.6 (préparation en 2 sous-onglets, mode 2 temps, carte hors-ligne & icônes de trajet, DPAPI, mises à jour SHA-256).

---

## [2.12.5] — 2026-12-06
### Sécurité, Fiabilité & Autonomie hors ligne (Audit complet)
- **Protection contre l'injection HTML** (`app.js`, `circuitsView.js`, `formController.js`, `store.js`) :
  - Construction DOM sûre (`textContent`) pour le sélecteur `#qbkDay` et le statut de mise à jour.
  - Échappement `escapeHtml(...)` sur les liens des événements/alertes et messages d'erreurs.
  - Validation structurelle stricte via `validateAndNormalizePlan` à l'importation des fichiers `.capescales`.
- **Sauvegarde fiable sans perte silencieuse** (`store.js`, `app.js`, `summaryView.js`, `MainForm.cs`) :
  - Vérification du succès d'écriture `localStorage` dans `saveCurrentTrip()` et `syncCurrentTripIfSaved()`, annulation de fermeture (`close_aborted`) en cas de quota saturé avec proposition d'export `.capescales` et alerte au-delà de ~4 Mo.
- **Délais d'expiration & pont WebView2** (`app.js`, `liveFlightsApi.js`) :
  - Timeouts configurables sur `requestHostFileAction` (15 s `check_app_update`, 10 min `install_app_update`, 120 s dialogues) et `try/catch` sur `JSON.parse` du bridge vols.
- **Mise à jour automatique sécurisée** (`MainForm.cs`, `.github/workflows/release.yml`, `app.js`) :
  - Vérification SHA-256 (`CapEtEscales.exe.sha256`), détection des dossiers en lecture seule (ouverture navigateur), et boucle de 30 tentatives dans le script de remplacement sans relance en boucle.
- **Autonomie hors ligne & vie privée** (`vendor/leaflet/`, `vendor/fonts/`, `index.html`, `map.html`, `mapController.js`, `SplashForm.cs`) :
  - Embarquement local de Leaflet 1.9.4 et des polices *Inter* & *Plus Jakarta Sans* (`woff2`) ; suppression des CDN `unpkg.com` et `fonts.googleapis.com` et des tuiles Google non officielles ; bandeau hors-ligne sur la carte.
- **Chiffrement DPAPI des clés API & nettoyage** (`MainForm.cs`, `store.js`, `CapEtEscales.csproj`, `app.js`, `modalController.js`) :
  - Chiffrement DPAPI (`CurrentUser`) des clés SerpApi / Duffel avec migration automatique des clés existantes en clair.
  - `<SatelliteResourceLanguages>fr;en</SatelliteResourceLanguages>`, désactivation de `BinaryFormatter`, suppression de `css/android.css` inutilisé, constante `DEFAULT_ORIGIN_IATA` et harmonisation de `sourceMode`.

---

## [2.12.4] — 2026-12-06
### Correctif (Barre récapitulative dynamique)
- **Barre récapitulative du bas de préparation (`#prepLiveSummary`)** (`formController.js`) :
  - S'adapte désormais dynamiquement au sous-onglet actif (*Laisse la magie s'opérer* vs *C'est moi le patron*) et reflète en direct toutes les options choisies (destination, durée, type de voyage, aéroport de départ, budget/plafond, mode de génération).
  - S'efface et affiche un message neutre lors du clic sur *Réinitialiser tous les critères* (avec remise à zéro correcte des boutons *Rythme* et *Budget*).

---

## [2.12.3] — 2026-12-06
### Nouveautés & Ajustement mineur
- **Installeur Windows (`.exe` Setup)** (`installer/CapEtEscales.iss`, `installer/build-installer.ps1`, `.github/workflows/release.yml`) :
  - Ajout d'un installeur Windows complet en français (Inno Setup 6) avec raccourcis Menu Démarrer / Bureau et désinstalleur, généré localement et automatiquement attaché aux releases GitHub.
- Suppression du texte redondant sous les deux cartes de choix du mode de génération (`index.html`).

---

## [2.12.2] — 2026-12-06
### Améliorations ergonomiques (Budget remonté & cartes de mode de génération)
- **Budget remonté au niveau des aéroports** (`index.html`) :
  - Le bloc *Niveau de budget* et *Plafond souhaité* est désormais placé directement en face de *Où habitez-vous ? / Aéroport de départ* dans les deux sous-onglets de préparation.
- **Choix du mode de génération agrandi et clarifié** (`index.html`, `components.css`) :
  - Deux grandes cartes comparatives explicites (**📦 3 circuits complets d'un coup** vs **⚡ En 2 temps — aperçu puis 1 par 1**) détaillant clairement les avantages, délais et échanges attendus avec votre assistant IA.

---

## [2.12.1] — 2026-12-06
### Correctifs & Améliorations (Bouton « ⚡ Générer le détail » par circuit & dossier complet en 2 temps)
- **Détection fiable des circuits en aperçu léger** (`validators.js`, `circuitsView.js`, `geminiApi.js`) :
  - Correction d'un bug où le libellé d'attente par défaut empêchait `isOverviewOnly` d'être détecté : les boutons **« ⚡ Générer le détail »** apparaissent désormais systématiquement sur chacune des 3 cartes comparatives et dans l'en-tête du circuit sélectionné en mode 2 temps.
- **Dossier complet en Phase 2** (`geminiApi.js`) :
  - La génération du détail pour le circuit choisi produit désormais le même niveau complet qu'une génération complète : étapes jour par jour (prestataires multiples, 3 restaurants midi/soir, 3–4 hébergements), **transports détaillés** (`flightPlan` complet, vols intérieurs, `transportBreakdown`, explication des choix) et **agences / voyagistes** français et locaux (`organizedToursComparison`).

---

## [2.12.0] — 2026-12-06
### Nouveautés & Correctifs (Préparation en 2 sous-onglets, Icônes trajets sur carte, Détail 2 temps)
- **Préparation simplifiée en 2 sous-onglets** (`index.html`, `formController.js`, `geminiApi.js`, `components.css`) :
  - **✨ Laisse la magie s'opérer** (par défaut) : uniquement l'essentiel (destination, dates, voyageurs, type de voyage à choix multiple, budget, « Où habitez-vous ? » avec aéroports dans un rayon de 500 km).
  - **🧭 C'est moi le patron** : l'ensemble des réglages détaillés (étapes, transports cumulables, hébergements, restauration, rythme, guide, attentes) sans la case redondante.
  - **Type de voyage à choix multiple** (Seul(e), En couple, En famille, Entre amis, Petit groupe, En groupe, Voyage organisé) et rayon d'aéroports par défaut à **500 km** partagés entre les deux sous-onglets.
- **Carte interactive — Pastilles de liaison corrigées & icônes de transport** (`mapController.js`, `components.css`) :
  - Correction du bug d'affichage des pastilles de durée/distance sur les trajets (pilule complète lisible au lieu d'un cercle tronqué).
  - Ajout d'une icône selon le type de trajet (`✈️` Vol, `🚆` Train, `🚗` Voiture, `⛴️` Bateau, `🚌` Bus, `🚲` Vélo) sur les pastilles et en vue d'ensemble.
- **Mode 2 temps (1 par 1) — Bouton sur l'en-tête du voyage sélectionné** (`circuitsView.js`) :
  - Ajout d'un bouton **« ⚡ Générer le détail complet pour ce voyage »** directement dans l'en-tête du circuit sélectionné (en plus du bouton sur chaque carte comparative).

---

## [2.11.2] — 2026-12-06
### Correctifs (Mode 2 temps & tolérance de lecture de la réponse IA)
- **Schéma JSON explicite pour le mode 2 temps** (`geminiApi.js`) :
  - Ajout du squelette JSON complet (avec la clé racine `"circuits"`, `flightPlan`, `budgetEstimateEur` et `days`) directement dans la demande de phase 1 afin que les assistants IA ne renomment plus `"circuits"` en un autre libellé.
- **Déballage et tolérance à l'import** (`validators.js`) :
  - Prise en charge automatique des réponses encapsulées (`plan`, `tripPlan`, `voyage`, `data`, `result`, `response`) ou utilisant des alias courants (`itineraries`, `trips`, `propositions`, `voyages`, `options`, `routes`).
  - Conservation du champ `transferFromPrev` lors de la normalisation pour préserver le tracé différencié par mode de transport sur la carte.

---

## [2.11.1] — 2026-12-06
### Correctifs (Mode 2 temps : aperçu léger & détail par circuit)
- **Détection automatique fiable du mode aperçu léger** (`validators.js`, `circuitsView.js`) :
  - Un circuit dont aucune journée ne contient encore d'activités ni d'hébergements est désormais automatiquement reconnu comme aperçu léger (`isOverviewOnly`), même lorsque l'assistant IA omet le champ dans sa réponse.
  - Conservation du champ `summary` de chaque journée lors de la normalisation pour afficher le résumé de l'étape dans les cartes de jours en mode aperçu léger.
- **Bouton « 🔍 Rechercher le détail de ce circuit » sur chaque carte de circuit** (`circuitsView.js`, `components.css`) :
  - Ajout d'un bouton dédié directement sur chacune des 3 cartes comparatives de circuits en mode 2 temps pour sélectionner le circuit et accéder immédiatement au panneau de génération du détail jour par jour.
  - Amélioration de l'affichage des journées en aperçu léger (résumé de l'étape visible et message d'invitation à charger le détail complet).

---

## [2.11.0] — 2026-12-06
### Nouveautés (Génération en 2 temps ou 3 d'un coup + Vérification HTTP automatique des liens)
- **Choix du mode de génération dans l'onglet 1 — Préparer** (`index.html`, `formController.js`, `geminiApi.js`, `validators.js`, `circuitsView.js`, `app.js`, `components.css`) :
  - **📦 3 circuits d'un coup** : comportement classique en 1 seul échange avec votre IA.
  - **⚡ En 2 temps (1 par 1)** : génère d'abord un aperçu léger des 3 circuits (carte, étapes, budget, transports, infos clés) beaucoup plus rapide et fiable, puis affiche dans l'onglet *Voyage* un panneau dédié permettant de générer le détail complet (hôtels, restaurants, activités) uniquement pour le circuit retenu.
- **Vérification HTTP automatique des liens morts** (`MainForm.cs`, `MainActivity.java`, `app.js`, `components.css`) :
  - Test asynchrone en arrière-plan des URLs externes affichées dans *Voyage*, *Voyagistes* et *Transports* (sans bloquer l'interface, avec cache de session) et signalement visuel des liens inaccessibles (`404` / domaine inexistant) par un badge **`⚠️ Lien mort`**.

---

## [2.10.0] — 2026-12-06
### Améliorations majeures (Carte intelligente, Durée inclusive, Fiabilité IA & Explication des vols)
- **Carte interactive améliorée** (`mapController.js`, `index.html`, `components.css`) :
  - **Tracé différencié par mode de transport** : le routage OSRM est utilisé uniquement pour les trajets routiers ; les **vols** sont tracés en arcs courbés en pointillés, les **trains/TGV** en ligne pointillée violette et les **ferries** en pointillés bleus.
  - **Regroupement des marqueurs superposés** : les nuits consécutives au même endroit sont regroupées en un marqueur pilule lisible (`1–4`, `11–12`) listant toutes les journées au clic.
  - **Affichage en français par défaut** : fond de carte **Google Maps (Plan FR)** activé par défaut (avec ajout de *CartoDB Voyager* dans le sélecteur) pour éviter les cartes en caractères chinois/locaux.
- **Calcul inclusif de la durée (+1 jour)** (`formController.js`, `validators.js`) :
  - Correction du calcul entre deux dates (ex. 30/07 → 14/08 = **16 jours / 15 nuits** partout dans l'app et le prompt).
- **Prompt IA plus fiable, sans contradictions & badges de vérification** (`geminiApi.js`, `circuitsView.js`, `formController.js`, `index.html`, `components.css`) :
  - Suppression de la pression à l'invention de notes/avis/URLs (autorisation explicite de laisser vide si non vérifié en ligne) et affichage d'un badge discret **`Avis non vérifié`** lorsque la note est absente.
  - Correction de la numérotation du prompt, compatibilité du mode `Autre` avec les trajets multi-transports, et détection de conflit avant génération (ex. *Sans guide* coché alors que les envies demandent un guide).
- **Explication du choix des vols** (`flightsView.js`, `geminiApi.js`, `validators.js`) :
  - Ajout de l'encadré **« ✈️ Pourquoi ce choix de vols & d'aéroports ? »** dans l'onglet *Transports*.

---

## [2.9.1] — 2026-12-06
### Nouveauté (Recherche approfondie dédiée dans l'onglet 6. Voyagistes)
- **Bouton « 🔍 Approfondir la recherche de voyagistes » dans l'onglet `6. Voyagistes`** (`circuitsView.js`, `geminiApi.js`, `validators.js`, `store.js`, `app.js`, `components.css`) :
  - Permet de lancer une recherche web **100 % dédiée aux voyagistes** sans régénérer tout le voyage, en ciblant en priorité les **agences indépendantes/spécialisées françaises** (ex. *Samsara Voyages*, *Makila*, *Sensations du Monde*…) et les **agences locales du pays choisi**, y compris sur devis et autres dates.
  - Possibilité de préciser des agences ou critères particuliers avant l'envoi, puis de fusionner automatiquement les nouveaux résultats dans la liste existante sans doublons.

---

## [2.9.0] — 2026-12-06
### Nouveautés (Recherche approfondie de voyages organisés : formules, devis, autres dates & origine)
- **Nouvelle option dans l'onglet 1 — Préparer** (`index.html`, `formController.js`, `store.js`) :
  - Ajout du sélecteur multi-choix **« Formules de voyages organisés à rechercher »** (*Privatif / Sur mesure*, *Petit groupe*, *Groupe accompagné*, *Autotour / Liberté*, *Trek / Aventure*).
- **Recherche très approfondie sans plafond artificiel** (`geminiApi.js`, `bookingLinks.js`, `validators.js`) :
  - L'assistant IA est désormais invité à tester un maximum de **voyagistes français** ET d'**agences locales du pays choisi**, à retourner autant de résultats vérifiés que possible (10 à 20+), en incluant également les offres **uniquement sur devis** et les **départs à d'autres dates**.
- **Onglet 6. Voyagistes enrichi** (`circuitsView.js`, `components.css`, `demoData.js`) :
  - Ajout de filtres par **origine** (*Tous*, *🇫🇷 Voyagistes français*, *🌍 Agences locales*), par **formule** et d'une tranche **Sur devis**.
  - Affichage clair sur chaque carte du badge **🇫🇷 Voyagiste français** ou **🌍 Agence locale (<pays>)**, de la formule, du tarif ou mention *Sur devis*, et des précisions de dates.

---

## [2.8.2] — 2026-12-06
### Amélioration UI (Bouton Mise à jour dans le bandeau supérieur)
- **Bouton « Mise à jour » directement accessible dans le bandeau supérieur** (`index.html`, `app.js`) :
  - Déplacement du bouton `#btnCheckAppUpdate` depuis *Aide → Mentions légales* vers la barre d'actions de l'en-tête principal (juste à côté de *Aide*), avec pastille d'alerte `#headerUpdateDot` lorsqu'une nouvelle version est disponible et notification toast lors de la vérification manuelle.

---

## [2.8.1] — 2026-12-06
### Correctifs (Vérification des mises à jour sans erreur 403 & Release GitHub Actions)
- **Correctif erreur `HTTP 403` lors de la vérification des mises à jour** (`MainForm.cs`, `MainActivity.java`) :
  - Remplacement de `api.github.com` (limité en requêtes anonymes par IP) par l'URL directe `https://github.com/adon-lab/cap_escales_windows/releases/latest` (`Accept: application/json`), sans limite de débit.
- **Déclenchement fiable de GitHub Actions** (`.github/workflows/release.yml`, `AGENTS.md`) :
  - Ajout de `workflow_dispatch` et `shell: pwsh` dans le workflow, et push du tag de version seul (`git push origin vX.Y.Z`) pour garantir la création automatique de la Release GitHub.

---

## [2.8.0] — 2026-12-06
### Nouveautés & Correctifs (Mise à jour automatique GitHub, CI/CD & Correctifs APK Android)
- **Vérification et installation des mises à jour dans Windows & Android** (`MainForm.cs`, `MainActivity.java`, `ShareFileProvider.java`, `AndroidManifest.xml`, `LocalAssetServer.java`, `index.html`, `app.js`, `components.css`) :
  - Vérification automatique discrète au démarrage via `api.github.com/repos/adon-lab/cap_escales_windows/releases/latest` (sans bloquer l'usage hors-ligne) et affichage d'un bandeau *Nouvelle version* si une mise à jour est disponible.
  - Ajout d'un bouton **« 🔄 Vérifier les mises à jour »** dans *Aide → Mentions légales* (Windows & Android) et dans le menu unifié Android.
  - Téléchargement et installation directe : remplacement automatique de `CapEtEscales.exe` + redémarrage sur Windows, téléchargement et ouverture de l'installeur Android sur APK.
- **Automatisation GitHub (`AGENTS.md` & `.github/workflows/release.yml`)** :
  - Ajout du push automatique vers `origin main --follow-tags` après chaque commit/tag.
  - Ajout d'un workflow GitHub Actions publiant automatiquement la Release GitHub avec `CapEtEscales.exe` à chaque tag `v*.*.*`.
- **Correctifs APK Android** (`android.css`, `LocalAssetServer.java`, `circuitsView.js`) :
  - Masquage du grand encart `#headerTripStrip` dans l'onglet *Adapter* pour ne garder que la petite barre colorée en haut.
  - Positionnement automatique de la carte du jour dépliée juste sous la barre colorée dans *Programme* (clic sur un jour, *Précédent*, *Suivant* ou pilules `J1..Jn`).

---

## [2.7.3] — 2026-12-04
### Améliorations & Correctifs (Sous-onglets Voyage en bas, Boutons Personnaliser, Retrait Export PDF & Conseil véhicule)
- **Sous-onglets de l'onglet Voyage en bas sur Windows** (`index.html`, `components.css`) :
  - Déplacement de la barre *Itinéraire & Carte / Événements, Réservations & Alertes* en bas de l'onglet avec exactement le même style et la même forme que la barre inférieure de l'onglet *Personnaliser mon voyage*.
- **Sélection des voyages fonctionnelle dans *Personnaliser mon voyage*** (`app.js`) :
  - Correction du clic sur les boutons *Voyage 1 / 2 / 3* dans l'onglet *Personnaliser mon voyage* pour rafraîchir immédiatement le voyage affiché.
- **Retrait complet de l'export PDF dans *Synthèse*** (`summaryView.js`, `components.css`) :
  - Suppression du bouton et du gestionnaire d'export PDF ; les 4 boutons restants (*Sauvegarder le voyage…*, *Ouvrir le dossier*, *Road Book Smartphone (.html)*, *Exporter en Word (.docx)*) sont répartis uniformément sur toute la largeur.
- **Conseils véhicules déplacés vers la location de voiture** (`flightsView.js`, `geminiApi.js`) :
  - Les conseils concernant le type de véhicule (4x4, SUV, citadin, pistes…) ne s'affichent plus dans *Conseil aérien* mais dans la section **Location de voiture à l'arrivée**, et l'IA est invitée à réserver `bookingTip` uniquement aux vols.

---

## [2.7.2] — 2026-12-04
### Correctifs Android (Accordéon & scroll auto Programme/Infos clés, Barre swipe voyage, Onglet Adapter & Export PDF)
- **Accordéon exclusif et positionnement automatique en haut** (`circuitsView.js`, `LocalAssetServer.java`) :
  - Sur Android, ouvrir une journée dans *Programme*, un tiroir interne (*Visites & Activités*, *À éviter*, *Restauration*, *Hébergement*) ou une catégorie dans *Infos clés* replie automatiquement les autres sections ouvertes et positionne l'élément juste sous l'en-tête pour éviter d'avoir à remonter manuellement.
- **Personnalisation Android épurée & changement de voyage par glissement** (`LocalAssetServer.java`, `android.css`) :
  - L'onglet de personnalisation est renommé **« Adapter »** sur Android pour un affichage net dans la barre d'onglets.
  - Suppression de l'en-tête détaillé et du sélecteur redondant (`.customize-intro-card`) sur Android : seule la petite barre colorée du voyage actif reste affichée en haut et permet de **glisser de droite à gauche / gauche à droite** pour passer d'un voyage à l'autre.
- **Retrait de l'export PDF sur Android** (`android.css`) :
  - Masquage complet du bouton d'export PDF (`#btnExportPdf`) sur la version Android (l'export Word `.docx` et le Road Book Smartphone `.html` restent disponibles).

---

## [2.7.1] — 2026-12-04
### Correctifs & Améliorations (Export PDF, Homogénéité visuelle, Personnaliser mon voyage & Ordre des onglets)
- **Correctif d'affichage lors de l'export PDF sur Windows** (`print.css`) :
  - Masquage strict de `#printCleanPdfContainer` à l'écran en mode normal (`@media print` uniquement sur Windows, `body.print-clean-pdf-screen` uniquement pour la capture Android), afin que l'aperçu PDF n'apparaisse plus en bas de la fenêtre pendant la boîte de dialogue d'enregistrement.
- **Nouvel ordre et libellé clarifié des onglets principaux** (`index.html`, `app.js`, `LocalAssetServer.java`) :
  - L'onglet de personnalisation est désormais nommé **« 3. Personnaliser mon voyage »** (*Mon voyage* sur Android) et placé **entre Voyage (`2. Itinéraire & Carte`) et Transports (`4. Transports`)**.
  - L'onglet **« 6. Voyagistes »** est déplacé **après Synthèse (`5. Budget & Exports`)**.
- **Sélecteur des 3 voyages dans « Personnaliser mon voyage »** (`summaryView.js`, `app.js`, `components.css`) :
  - Ajout d'un menu de sélection permettant de basculer directement entre les 3 circuits proposés depuis l'en-tête de personnalisation.
- **Homogénéisation visuelle, alignement & centrage** (`circuitsView.js`, `summaryView.js`, `components.css`, `android.css`) :
  - Raccourcissement et mise en page aérée du texte d'en-tête dans *Personnaliser mon voyage* (carte avec marges internes et liste synthétique).
  - Réorganisation des en-têtes *Infos clés* sur deux lignes propres (badge sur une seule ligne à gauche, compteur et chevron centré à droite, titre pleine largeur en dessous).
  - Uniformisation des badges, pilules, compteurs et barres de filtres, ainsi que passage en colonne unique de `.day-quick-edit-bar` sur Android.

---

## [2.7.0] — 2026-12-04
### Ajouts & Correctifs (Onglet Personnalisation, Croix de fermeture Android, Export PDF identique au Word)
- **Nouvel onglet « Personnalisation » entre Préparation et Voyage** (`index.html`, `store.js`, `summaryView.js`, `circuitsView.js`, `app.js`, `components.css`, `android.css`, `LocalAssetServer.java`, `MainActivity.java`) :
  - Ajout d'un texte explicatif clair en en-tête de l'onglet précisant l'impact de chaque personnalisation (remplacement des suggestions automatiques d'hôtels/restaurants et recalcul du budget).
  - Organisation en **2 sous-onglets** sur le modèle des autres onglets :
    1. **Mes choix** : regroupe « Mes hébergements, restaurants & sorties choisis » (déplacé depuis l'onglet Synthèse).
    2. **Remanier le planning** : regroupe `+ 1 nuit ici`, `Retirer ce jour` et `Adapter cette journée…` (déplacés depuis le détail du voyage), avec un bouton **« ↩️ Revenir en arrière »** pour annuler les modifications de planification.
- **Pop-ups Android avec croix de fermeture bien visible** (`android.css`, `LocalAssetServer.java`) :
  - Ajout / mise en valeur d'un bouton `×` circulaire à fort contraste dans l'en-tête de toutes les fenêtres pop-up sur Android.
- **Correctif export PDF vide & mise en page identique au Word** (`exporter.js`, `print.css`, `app.js`, `MainActivity.java`) :
  - Correction du rendu logiciel WebView sur Android (`LAYER_TYPE_SOFTWARE` + fond blanc + mode écran dédié) pour éliminer les PDF vides.
  - Refonte du contenu et du style de l'export PDF afin qu'il soit identique au document Word `.docx` (Fiche du voyage, Météo, Risques pays détaillés, Événements/Alertes, Transport & Liaisons avec vols intérieurs, parkings et location de voiture, Itinéraire jour par jour, Budget, Comparatif voyagistes, Notes personnelles et Checklist).

---

## [2.6.0] — 2026-12-04
### Ajouts & Améliorations (Préparation simplifiée, Infos clés dépliables, Synthèse & Budget détaillé, Exports datés, Partage & IA Android)
- **Onglet 1 — Préparation simplifiée et plus cohérente** (`index.html`, `formController.js`, `geminiApi.js`, `exporter.js`, `circuitsView.js`, `app.js`) :
  - **Profil des voyageurs simplifié** : 4 choix clairs (*En couple*, *En famille*, *Solo*, *Entre amis*).
  - **Transports principal ↔ secondaire synchronisés** : changer de transport principal (ex. de *Croisière* vers *Voiture*) décoche automatiquement l'ancien mode dans les transports secondaires.
  - **Hébergements & Gamme clarifiés** : suppression de *Lodge*, *Auberge* et *Mixte* avec ajout de *Mobil-home* ; la gamme garde uniquement les étoiles (*1–2★* à *5★*) et les options (*Insolite*, *Écologique*, *Piscine*, *Spa*) sont regroupées dans un menu dédié.
  - **Champ « Vos envies » allégé** : suppression du badge *Prioritaire*, du texte explicatif et de l'exemple dans le champ ; le comparatif tour-opérateurs est désormais calculé automatiquement par défaut.
- **Noms des exports et sauvegardes avec destination & date du voyage** (`exporter.js`, `summaryView.js`, `app.js`, `MainActivity.java`) :
  - Tous les exports (`.html`, `.docx`, `.pdf`) et sauvegardes (`.capescales`) incluent désormais le nom de la destination/du voyage et la date de départ après le préfixe `Cap et Escales - `.
- **Onglet Infos clés : catégories dépliables à fort contraste** (`circuitsView.js`, `components.css`, `android.css`) :
  - Chaque catégorie (*Météo*, *Risques pays*, *Événements*, *Réservations anticipées*, *Alertes majeures*) est présentée sous forme de tiroir dépliable replié par défaut avec des couleurs contrastées distinctes.
- **Onglet Synthèse : barre de navigation inférieure & Budget détaillé** (`summaryView.js`, `store.js`, `components.css`, `android.css`, `MainActivity.java`) :
  - Ajout d'une barre de navigation en bas (*Exports*, *Budget*, *Checklist*, *Notes*) et enrichissement du Budget avec indicateurs clés, ventilation par poste (transports, nuitées, activités payantes, restauration) et comparatif des solutions.
- **Retour automatique en haut de page** (`app.js`, `flightsView.js`, `LocalAssetServer.java`) :
  - Retour en haut de page automatique à la fin de la génération d'un voyage et lors de la navigation entre les onglets.
- **Android — Lancement IA & partage épuré** (`MainActivity.java`, `LocalAssetServer.java`) :
  - Envoi direct de la demande vers l'application IA installée (`ACTION_SEND`) pour pré-remplir la zone de saisie (avec repli presse-papiers + onglet intégré), et boîte de dialogue *Ouvrir / Partager* sans icône générique « Système ».

---

## [2.5.0] — 2026-12-03
### Ajouts & Améliorations (Ouverture auto Road Book HTML, Événements avec billetterie en priorité & Visites à réserver très longtemps à l'avance)
- **Ouverture automatique du Road Book Smartphone (`.html`) dans le navigateur web** (`MainForm.cs`) :
  - Après enregistrement local d'un fichier `.html`, celui-ci s'ouvre désormais automatiquement dans votre navigateur web par défaut (comme les exports Word et PDF).
- **Sous-onglet « 🎉 Événements, Réservations & Alertes » enrichi et réordonné** (`index.html`, `circuitsView.js`, `components.css`, `app.js`, `exporter.js`) :
  - **1. Événements, spectacles & fêtes en premier** : affichage prioritaire des suggestions détaillées (tarif indicatif, dates, lieu, description, astuce) avec bouton direct **🎟️ Réserver / Billetterie** (site officiel ou recherche billets).
  - **2. Visites & sites à réserver très longtemps à l'avance (`advanceBookingAlerts`)** (`geminiApi.js`, `validators.js`, `demoData.js`, `circuitsView.js`, `exporter.js`) : nouvelle section dédiée signalant les musées, attractions, spectacles et sites naturels à quotas stricts (avec délai recommandé, justification, conseil et lien officiel de réservation).
  - **3. Avertissements événements majeurs ensuite** : placés après les propositions d'événements et les réservations anticipées.

---

## [2.4.0] — 2026-12-03
### Ajouts & Correctifs (Événements & Alertes majeures, Réinitialisation critères, Ouverture auto Word/PDF, Correctif Road Book HTML)
- **Sous-onglet « 🎉 Événements & Alertes majeures » dans l'onglet 2** (`index.html`, `geminiApi.js`, `validators.js`, `demoData.js`, `circuitsView.js`, `exporter.js`, `app.js`, `components.css`) :
  - Propose les carnavals, concerts, spectacles, festivals récurrents et fêtes locales prévus sur la période et les étapes du voyage, avec liens d'information/vérification.
  - Affiche en priorité des **alertes événements majeurs** en cas de grand événement perturbateur sur la période (Jeux Olympiques, Coupe du monde, grand sommet…) susceptible d'entraîner une forte affluence ou de compliquer les réservations.
  - Inclus également dans les exports Word, PDF et Road Book Smartphone.
- **Réinitialisation complète des critères de préparation** (`index.html`, `formController.js`, `modalController.js`, `app.js`) :
  - Ajout du bouton **« 🔄 Réinitialiser tous les critères »** dans l'onglet 1 (*Préparer*).
  - Lors d'un clic sur **« Effacer cette recherche »**, une boîte de confirmation demande si vous souhaitez également réinitialiser tous vos critères de préparation.
- **Correctif export Road Book Smartphone (`.html`)** (`exporter.js`) :
  - Correction de l'erreur `(mLinks || []).map is not a function` qui bloquait la génération du Road Book HTML.
- **Ouverture automatique des exports Word (`.docx`) et PDF (`.pdf`) + marges PDF harmonisées** (`MainForm.cs`, `exporter.js`, `print.css`) :
  - Les fichiers `.docx` et `.pdf` enregistrés s'ouvrent désormais automatiquement dans leur lecteur par défaut après sauvegarde.
  - Mise en page PDF modernisée sur fond blanc pur (zéro bord bleu) avec marges harmonisées (~20 mm / `0.78 in`) identiques à celles du document Word.
- **Bouton « 📂 Ouvrir le dossier » sur l'onglet 5 & Sauvegarde Prompt+JSON** (`MainForm.cs`, `store.js`, `summaryView.js`, `index.html`, `modalController.js`, `app.js`) :
  - Ouvre directement dans l'Explorateur Windows le dossier par défaut défini dans *Réglages*.
  - Option dans l'onglet 5 et dans *Réglages* pour enregistrer simultanément le prompt `.txt` et la réponse brute `.json` à côté de chaque fichier `.capescales`.
- **Clarification de « Coller une réponse IA » & repères Google Gemini actualisés** (`index.html`, `store.js`, `MainForm.cs`, `modalController.js`) :
  - Suppression de l'alerte/copie automatique du presse-papiers qui ne fonctionnait pas de façon fiable, et mise à jour des repères visuels de fin de génération (bouton Arrêter `■` puis barre `👍 / 👎 / Copier 📋`).

---

## [2.3.0] — 2026-12-02
### Correctifs & Ergonomie (Manuel .docx réparé, Exports Word/PDF directs fiables, En-tête masquable, Transports stables & Onglet Export équilibré)
- **Réparation OpenXML du Manuel Utilisateur `.docx` + auto-réparation au lancement** (`generate_manual_docx.ps1`, `MainForm.cs`) :
  - Correction des types MIME/relations OpenXML (`openxmlformats-package.*` + grille de tableau stricte) afin que Microsoft Word ouvre `Manuel_Utilisateur_Cap_et_Escales.docx` sans aucun avertissement de contenu illisible.
  - `EnsureUserManualDocxNextToExecutable()` vérifie désormais le contenu exact du manuel à côté de l'exécutable et remplace automatiquement toute ancienne copie endommagée au démarrage.
- **Exports Word (`.docx`) et PDF (`.pdf`) directs fiabilisés** (`summaryView.js`, `app.js`) :
  - Correction d'un oubli dans `rerender()` de l'onglet 5 qui faisait retomber les exports Word/PDF sur le mode navigateur après une modification de checklist/note/ajout personnel.
  - Dans l'application Windows, Word et PDF ouvrent systématiquement la boîte de dialogue Windows *Enregistrer sous* et génèrent directement le fichier sans ouvrir l'assistant d'impression.
- **Masquage manuel & automatique de la barre supérieure** (`index.html`, `store.js`, `app.js`, `modalController.js`, `layout.css`) :
  - Boutons **▲ Masquer** (avec ré-affichage par **▼ En-tête**) et **⇅ Auto** (masquage automatique au défilement vers le bas et réapparition en remontant ou en haut d'écran), également réglables dans *Réglages*.
- **Onglets Transports stables et opaques + harmonisation des boîtes de dialogues** (`layout.css`, `components.css`, `app.js`, `circuitsView.js`) :
  - Suppression de l'espace et du tremblement lors du scroll sur `.transport-subtabs-bar` (hauteur exacte de `--sticky-header-height`, fond 100 % opaque, zéro passage du contenu en dessous).
  - Hauteur harmonisée pour `#selectedCircuitHeader`, les cartes de circuits, la barre d'export et les modales afin d'éviter tout mouvement d'interface entre les solutions.
- **Refonte équilibrée de l'onglet 5 (Budget & Exports)** (`summaryView.js`, `components.css`) :
  - Les **Notes personnelles** s'affichent désormais directement sous le **Budget global** (colonne gauche) face à la **Checklist** (colonne droite), supprimant le vide déséquilibré, tandis que les **Ajouts personnels** occupent la pleine largeur dessous.

---

## [2.2.0] — 2026-12-02
### Évolution majeure (Édition/Suppression directe, Photos & Plans, Horaires intercalés, Dossier par défaut & Manuel auto)
- **Édition & suppression directe sur tous les ajouts personnels + rétablissement des suggestions** (`circuitsView.js`, `summaryView.js`, `app.js`, `store.js`) :
  - Chaque ajout personnel (hébergement, restaurant, idée de visite, sortie ou point à éviter) affiche désormais les boutons `✏️` et `🗑️` directement dans les cartes journalières de l'onglet 2 (sans quitter la page) ainsi que dans l'onglet 5.
  - La suppression d'un hébergement ou d'un restaurant personnel rétablit immédiatement les suggestions d'origine et recalcule le budget.
- **Photos & plans joints + visionneuse intégrée** (`formatters.js`, `store.js`, `index.html`, `modalController.js`, `circuitsView.js`, `summaryView.js`, `exporter.js`) :
  - Ajoutez jusqu'à 4 photos ou plans compressés automatiquement sur n'importe quel ajout personnel (onglet 2 ou onglet 5).
  - Cliquez sur une miniature pour l'agrandir dans la visionneuse dédiée ; les images sont aussi embarquées dans le **Road Book Smartphone (.html)** avec visionneuse tactile.
- **Horaires (début/fin ou heure d'arrivée hôtel) & intercalation chronologique** (`store.js`, `index.html`, `app.js`, `circuitsView.js`, `summaryView.js`, `exporter.js`) :
  - Heure d'arrivée (*check-in*) uniquement pour les hébergements ; heure de début et/ou heure de fin pour les restaurants, idées de visite et sorties.
  - Lorsque la journée détaillée propose des horaires, les ajouts personnels horodatés sont automatiquement intercalés au bon moment dans le planning de la journée (y compris repères d'arrivée hôtel et repas), ainsi que dans les exports Word et Road Book.
- **Dossier de base par défaut au premier lancement & dans Réglages** (`MainForm.cs`, `store.js`, `index.html`, `modalController.js`, `app.js`) :
  - Une fenêtre dédiée au premier lancement (et une section dans *Réglages*) permet de choisir le dossier de base utilisé par défaut pour toutes les sauvegardes (`.capescales`) et exports (`.html`, `.docx`, `.pdf`).
- **Manuel utilisateur `.docx` généré automatiquement à côté de l'exécutable + lien dans Aide** (`CapEtEscales.csproj`, `MainForm.cs`, `index.html`, `app.js`, `modalController.js`) :
  - `Manuel_Utilisateur_Cap_et_Escales.docx` (embarqué dans l'exécutable) est extrait automatiquement à côté de `CapEtEscales.exe` dès le premier lancement et s'ouvre directement depuis la fenêtre *Aide*.

---

## [2.1.0] — 2026-12-02
### Ajouts & Ergonomie (Sous-onglets Transport collants, Grande carte, Ajouts « À éviter » & « Idée de visite », Clic droit Google)
- **Sous-onglets Transport toujours visibles** (`components.css`, `app.js`) : la barre de choix du mode de transport dans l'onglet 4 reste désormais fixée sous l'en-tête lors du défilement.
- **Carte interactive agrandie en hauteur** (`layout.css`) : la carte de l'onglet 2 passe à `clamp(560px, 68vh, 760px)` pour une bien meilleure lisibilité.
- **Ajout direct sur une journée sans quitter l'onglet 2** (`index.html`, `modalController.js`, `app.js`) : le bouton `+ Ajouter sur ce jour` ouvre désormais une fenêtre directe sur l'onglet 2 sans basculer vers l'onglet 5.
- **Nouveaux ajouts personnels : « 💡 Idée de visite » & « ⚠️ À éviter » + jusqu'à 4 suggestions IA à éviter** (`store.js`, `circuitsView.js`, `summaryView.js`, `exporter.js`, `geminiApi.js`) :
  - Ajoutez vos idées de visite personnelles et vos propres points à éviter (sans supprimer les suggestions existantes).
  - Les demandes IA demandent désormais jusqu'à 4 choses à éviter par journée (au lieu de 2–3).
- **Menu contextuel clic droit « 🔍 Rechercher avec Google »** (`MainForm.cs`, `app.js`) : au clic droit sur une sélection, un lien ou le titre d'une visite/lieu, propose directement *Rechercher avec Google* et *Voir sur Google Maps*.

---

## [2.0.0] — 2026-12-02
### Évolution majeure (Refonte interface grand public & Mode Sombre + Export direct PDF & choix dossier Word/PDF)
- **Refonte de l'interface globale pour les non-initiés & correction complète du Mode Sombre** (`tokens.css`, `layout.css`, `components.css`, `index.html`) :
  - Correction de toutes les variables CSS manquantes (`--ocean-500`, `--ocean-400`, `--ocean-200`, `--radius-xs`, `--radius-full`) qui affectaient notamment le contraste des sélecteurs actifs en mode sombre (*Voyage sélectionné*, *OpenStreetMap / Google Maps*, toggles et boutons secondaires).
  - En-tête allégé et plus lisible (*Ouvrir*, *Mes voyages*, *Historique*, *Coller une réponse IA*, *Aide*, *Réglages*), onglets simplifiés (`1. Préparer`, `2. Itinéraire & Carte`, `3. Voyagistes`, `4. Transports`, `5. Budget & Exports`), parcours visuel en 3 étapes simples sur l'accueil, et suppression du jargon technique (*Open-Jaw*, *Mode Démo*).
  - Typographie agrandie (`15px`) et contrastes renforcés sur les cartes, badges d'avis, encarts et modales en modes Clair et Sombre.
- **Export Word (`.docx`) avec choix du dossier d'enregistrement** (`MainForm.cs`, `app.js`, `summaryView.js`, `exporter.js`) :
  - Ouvre la fenêtre Windows *Enregistrer sous* pré-remplie avec `Cap et Escales - <voyage>.docx` dans le dernier dossier utilisé.
- **Génération directe du PDF (`.pdf`) sans boîte d'impression** (`MainForm.cs`, `app.js`, `summaryView.js`, `exporter.js`) :
  - Le bouton **Exporter en PDF (.pdf)** génère directement le fichier `.pdf` A4 (avec liens cliquables et nom `Cap et Escales - <voyage>.pdf`, pour 1 ou 3 solutions) dans le dossier de votre choix via WebView2 `PrintToPdfAsync`.

---

## [1.27.1] — 2026-12-02
### Correctif (Modale d'export Road Book Smartphone : Gmail web & Google Drive web)
- **3 actions distinctes sans fenêtre « Enregistrer sous » inutile** (`MainForm.cs`, `app.js`, `index.html`) :
  - **💾 Enregistrer sur cet ordinateur** : ouvre la fenêtre de choix du dossier pour enregistrer le fichier `.html`.
  - **✉️ Exporter vers Gmail (navigateur)** : enregistre automatiquement le fichier dans vos *Téléchargements* (dossier ouvert sur le fichier) et ouvre **Gmail** directement dans votre navigateur avec le message pré-rempli.
  - **☁️ Exporter vers Google Drive (version web)** : enregistre automatiquement le fichier dans vos *Téléchargements* (dossier ouvert sur le fichier) et ouvre **Google Drive** directement dans votre navigateur.
- **Fond opaque & lisibilité de la modale** (`index.html`, `components.css`) : correction des classes de dialogue (`modal-dialog`, `icon-close`).

---

## [1.27.0] — 2026-12-02
### Correctifs & Nouvelles fonctionnalités (Road Book Smartphone, Choix personnels Hébergements/Repas & Manuel Utilisateur complet)
- **Correctif critique du Road Book Smartphone (`.html`)** (`exporter.js`) :
  - Correction d'une erreur de syntaxe JavaScript dans le script embarqué (retours à la ligne non échappés lors de la copie des notes) qui empêchait la carte Google Maps de s'afficher et figeait les onglets.
  - Ajout d'un repli CDN automatique pour Leaflet, rafraîchissement différé `invalidateSize()`, et protection indépendante des écouteurs de navigation et des notes.
- **Remplacement ciblé des suggestions & option « Repas pris avec l'hébergement »** (`store.js`, `summaryView.js`, `circuitsView.js`, `exporter.js`, `components.css`) :
  - Lorsqu'un hébergement personnel est ajouté sur une ou plusieurs nuits, les suggestions automatiques sont entièrement remplacées par votre propre hébergement sur ces nuits (et restaurées automatiquement si vous le supprimez).
  - Lorsqu'un restaurant personnel est ajouté sur un créneau (**Midi** ou **Soir**), seul ce créneau est remplacé, sans modifier l'autre repas de la journée.
  - Ajout de la case à cocher **« 🛏️ Repas pris avec l'hébergement »** (demi-pension, dîner sur place, cuisine du gîte…) avec nom et budget optionnels (`0 €` si inclus).
- **Manuel utilisateur complet** (`Manuel_Utilisateur_Cap_et_Escales.docx`, `index.html`, `README.md`) :
  - Création du manuel utilisateur complet au format Word (`Manuel_Utilisateur_Cap_et_Escales.docx`), refonte de la fenêtre d'aide intégrée et mise à jour du `README.md`.

---

## [1.26.1] — 2026-12-02
### Correctif (Boutons « Sauvegarder un voyage » et « Charger un voyage »)
- **Correction des boîtes de dialogue natives Windows WebView2** (`MainForm.cs`) :
  - Passage d'`Invoke(...)` à `BeginInvoke(...)` pour `save_trip_file`, `load_trip_file`, `save_html_file` et `open_file_action` afin d'éviter tout blocage de ré-entrance COM lors de l'ouverture des fenêtres *Enregistrer* / *Ouvrir* depuis WebView2, avec assainissement automatique des noms de fichiers Windows.
- **Détection automatique des capacités hôte & repli garanti** (`app.js`, `MainForm.cs`) :
  - Ajout du handshake `host_ping` / `host_capabilities` pour vérifier la disponibilité des boîtes de dialogue natives et basculer immédiatement vers le sélecteur / téléchargement navigateur en cas d'hôte non compatible.
- **Mise à jour des exécutables `App\CapEtEscales.exe` et `Portable\CapEtEscales.exe` en version `1.26.1.0`** :
  - Recompilation de l'application cible du raccourci `Cap & Escales.lnk` (`App\CapEtEscales.exe`, qui était restée en `1.0.0.0`) ainsi que de la version portable autonome (`Portable\CapEtEscales.exe`).

---

## [1.26.0] — 2026-12-02
### Améliorations majeures (Road Book Smartphone autonome Google Maps, onglet Notes & Export Local / E-mail / Google Drive)
- **Bouton unique « Road Book Smartphone (.html) »** (`summaryView.js`, `exporter.js`) :
  - Consolidation de l'export mobile autour d'un seul bouton **Road Book Smartphone (.html)** (fonctionne pour 1 voyage ou pour les 3 solutions).
- **Carte Google Maps uniquement & lancement direct de l'application Google Maps** (`exporter.js`) :
  - Suppression complète d'OpenStreetMap dans le Road Book Smartphone : la carte interactive utilise exclusivement **Google Maps** (vue Plan et vue Satellite).
  - Ajout d'un bouton principal **📍 Ouvrir l'itinéraire dans l'appli Google Maps ↗** (et des liens d'itinéraire étape par étape `J(n-1) → Jn` dans les popups et fiches jour) ouvrant directement l'application Google Maps sur smartphone avec le trajet pré-rempli.
- **Onglet dédié « 📝 Notes » utilisable en autonomie** (`exporter.js`) :
  - Suppression de l'onglet Voyagistes / Tour-opérateurs et de la checklist dans le Road Book Smartphone.
  - Ajout d'un 6e onglet **📝 Notes** regroupant toutes vos notes personnelles filtrables par catégorie, avec la possibilité d'ajouter, supprimer et copier des notes directement sur votre téléphone (mémorisées hors connexion sur le smartphone).
- **Enregistrement local, envoi par e-mail ou sauvegarde Google Drive** (`MainForm.cs`, `index.html`, `app.js`, `components.css`) :
  - Au clic sur *Road Book Smartphone (.html)*, une fenêtre claire propose : **Enregistrer sur cet ordinateur**, **Envoyer par e-mail** (client mail par défaut ou Gmail web, avec ouverture du dossier sur le fichier prêt à joindre) et **Enregistrer dans Google Drive** (enregistrement local + ouverture du dossier et de Google Drive).

---

## [1.25.1] — 2026-12-02
### Correctif visuel (Formulaire d'ajout d'hébergement, restaurant ou sortie)
- **Mise en page équilibrée & case à cocher corrigée** (`summaryView.js`, `components.css`) :
  - Réorganisation des champs en 3 lignes proportionnées occupant toute la largeur (sans zones vides).
  - Correction de la case à cocher *Remplacer l'estimation prévue* qui s'étirait sur toute la largeur à cause du style générique `input`, et alignement avec le bouton d'ajout dans un pied de formulaire propre.

---

## [1.25.0] — 2026-12-02
### Ajouts (Export complet interactif pour téléphone avec carte & Titre générique dans « Mes voyages »)
- **Export complet interactif pour téléphone (Carte + Tout)** (`exporter.js`, `summaryView.js`) :
  - Ajout d'un bouton **Export complet téléphone (Carte + Tout)** générant un fichier `.html` autonome (`Cap et Escales - ... - Voyage Complet Telephone.html`) consultable sur smartphone avec **6 onglets interactifs** :
    - **🗺️ Carte** : carte Leaflet interactive avec switch **OpenStreetMap ↔ Google Maps**, couleur distincte par jour, tracé routier et marqueurs cliquables.
    - **📅 Étapes** : recherche en direct, accès rapide par jour, accordéon dépliable, liens de réservation/avis et tiroirs *À éviter*, *Restaurants* et *Hébergements*.
    - **🏨 Séjour**, **✈️ Transport**, **🧳 Voyages (Comparatifs)** et **📋 Synthèse** (budget, météo/risques, checklist persistante, notes filtrables par catégorie et choix personnels), avec bascule entre les 3 solutions si l'option multi-solutions est sélectionnée.
- **Titre générique dans « Mes voyages »** (`store.js`, `modalController.js`, `app.js`) :
  - Les voyages affichés dans *Mes voyages* utilisent désormais systématiquement le titre générique global (ex. `Islande (10 j • 3 voyages)`) au lieu du titre d'un circuit isolé.

---

## [1.24.0] — 2026-12-02
### Ajouts (Bouton « Modifier le voyage » sur l'onglet 1 & Insertion de vos hébergements, restaurants et sorties)
- **Bouton « Modifier le voyage » sur l'onglet 1** (`index.html`, `app.js`, `modalController.js`, `components.css`) :
  - Lorsqu'un voyage est chargé, un bouton **Modifier le voyage** apparaît à côté de *Créer mon voyage* : il applique immédiatement les changements locaux (voyageurs, ville de départ) ou pré-remplit la demande d'adaptation avec les critères modifiés.
- **Insertion de vos propres hébergements, restaurants & sorties** (`store.js`, `summaryView.js`, `circuitsView.js`, `app.js`, `components.css`) :
  - Ajout dans l'onglet *Synthèse & Export* d'une section **✨ Mes hébergements, restaurants & sorties choisis** (également accessible en 1 clic depuis chaque journée via `+ Mon hôtel / resto / sortie`).
  - Vos ajouts (avec leurs tarifs réels et le choix *Remplacer l'estimation* ou *Ajouter en plus*) sont injectés dans les journées concernées avec le badge **✓ Votre choix**, recalculent immédiatement la synthèse budgétaire, sont sauvegardés dans *Mes voyages* et les fichiers `.capescales`, et peuvent être utilisés en 1 clic pour **🤖 Adapter le voyage à mes choix** via l'assistant IA.

---

## [1.23.0] — 2026-12-02
### Améliorations (Préfixe « Cap et Escales » sur les exports, nom global de sauvegarde & restauration complète des paramètres initiaux)
- **Préfixe « Cap et Escales - » sur tous les exports** (`exporter.js`) :
  - Tous les fichiers exportés (Word `.docx`, Road Book Smartphone `.html`, titre d'impression PDF et fichiers de sauvegarde `.capescales`) commencent désormais par **`Cap et Escales - `**.
- **Nom global du voyage pour la sauvegarde des 3 solutions** (`exporter.js`, `store.js`, `app.js`) :
  - L'enregistrement d'un voyage (fichier `.capescales` et entrée dans *Mes voyages*) utilise désormais le nom global du voyage (`Cap et Escales - <Destination> (<Durée> - 3 voyages).capescales`) plutôt que le titre d'un seul circuit sélectionné.
- **Restauration complète de tous les paramètres initiaux** (`formController.js`, `app.js`, `index.html`, `modalController.js`, `components.css`) :
  - Chargement d'un voyage (depuis un fichier, *Mes voyages* ou l'historique) et modification d'un voyage restaurent fidèlement l'ensemble des critères initiaux du formulaire (mode de dates, ville d'arrivée, étapes imposées, rayon d'aéroport, options comparateur, hébergements, restauration, rythme, budget, envies…).
  - Ajout d'un récapitulatif escamotable **📋 Paramètres initiaux du voyage** et d'un bouton **✏️ Modifier tous les paramètres (Onglet 1)** dans la fenêtre *Modifier ce voyage*.

---

## [1.22.0] — 2026-12-02
### Ajouts (Choix de l'emplacement de sauvegarde & Bouton « Charger un voyage »)
- **Choix de l'emplacement de sauvegarde sur l'ordinateur** (`MainForm.cs`, `store.js`, `app.js`, `summaryView.js`) :
  - Le bouton **Sauvegarder le voyage…** ouvre désormais une fenêtre Windows native permettant de choisir le dossier et le nom du fichier (`.capescales`, pré-rempli avec le nom du voyage sélectionné et mémorisant le dernier dossier utilisé), tout en conservant l'enregistrement dans *Mes voyages*.
- **Bouton « Charger un voyage »** (`index.html`, `MainForm.cs`, `store.js`, `app.js`, `components.css`) :
  - Ajout d'un bouton **Charger un voyage** dans l'en-tête principal (ainsi que dans la fenêtre *Mes voyages*) pour ouvrir un fichier `.capescales` enregistré sur l'ordinateur et recharger immédiatement ses circuits, sa checklist et ses notes personnelles.

---

## [1.21.0] — 2026-12-02
### Ajouts & Améliorations (Export des 3 solutions, liens hypertexte Word/PDF, noms de fichiers du voyage, effacement de recherche & alerte de fermeture)
- **Export des 3 solutions proposées** (`store.js`, `summaryView.js`, `exporter.js`, `components.css`, `print.css`) :
  - Ajout d'un sélecteur **Voyage sélectionné | Les 3 solutions** dans l'onglet *Synthèse & Export* permettant d'exporter au choix le circuit actif ou l'ensemble des 3 propositions (tableau comparatif + détail complet de chaque solution) en **Word (`.docx`)**, **Road Book Smartphone (`.html`)** et **Impression / PDF**.
- **Liens hypertexte cliquables dans Word (`.docx`) et PDF** (`exporter.js`, `print.css`) :
  - Remplacement des URL textuelles brutes dans les documents Word générés par de véritables liens hypertexte OpenXML cliquables (`<w:hyperlink>` + relations externes) sur les prestataires, restaurants, hébergements, compagnies aériennes, parkings, loueurs, voyagistes et France Diplomatie.
  - Mise en valeur des liens hypertexte cliquables (soulignés bleus) dans les exports PDF.
- **Noms de fichiers basés sur le voyage sélectionné** (`exporter.js`) :
  - Les fichiers Word, Road Book HTML et impressions PDF utilisent désormais directement le nom lisible du voyage sélectionné (ou `<Destination> - 3 solutions`).
- **Option pour effacer une recherche et retirer le bandeau** (`store.js`, `circuitsView.js`, `app.js`, `components.css`) :
  - Ajout du bouton **✕ Effacer cette recherche** dans le bandeau permanent du voyage actif pour réinitialiser l'espace de travail et masquer le bandeau avant de démarrer un nouveau projet.
- **Avertissement de sauvegarde à la fermeture de l'application** (`MainForm.cs`, `app.js`) :
  - Lorsqu'un voyage est ouvert, la fermeture de la fenêtre affiche une boîte de dialogue proposant **Oui (Sauvegarder et fermer)**, **Non (Fermer sans sauvegarder)** ou **Annuler**.

---

## [1.20.0] — 2026-12-02
### Ajouts (Repères visuels de génération par IA & Catégorisation / Filtrage des notes personnelles)
- **Repères visuels de génération en cours selon l'IA choisie** (`store.js`, `index.html`, `modalController.js`, `components.css`) :
  - Ajout d'un encadré dynamique dans l'assistant de création et l'assistant de modification indiquant, pour l'IA sélectionnée (Gemini, ChatGPT, Claude, Le Chat Mistral, Perplexity ou Copilot), comment reconnaître visuellement que la réponse est **En cours** et quand elle est **Terminée**.
- **Catégorisation et filtrage des notes personnelles** (`store.js`, `summaryView.js`, `exporter.js`, `components.css`) :
  - Ajout de 8 catégories (*Réservation & Billets*, *Hébergement & Accès*, *Vols & Transports*, *Restauration & Sorties*, *Visites & Activités*, *Contacts & Urgences*, *Budget & Paiements*, *Mémo / Autre*) lors de l'ajout et de l'édition des notes.
  - Ajout d'une barre de filtres avec compteurs par catégorie dans l'onglet *Synthèse & Export*, et affichage de la catégorie dans les exports Word (`.docx`) et Road Book (`.html`).

---

## [1.19.0] — 2026-12-02
### Améliorations (Switch OpenStreetMap ↔ Google Maps intégré & Couleurs distinctes par jour)
- **Switch intégré OpenStreetMap ↔ Google Maps sur la carte globale** (`index.html`, `mapController.js`, `app.js`, `map.html`, `components.css`) :
  - Ajout d'un bouton segmenté **🗺️ OpenStreetMap | 📍 Google Maps** dans l'en-tête de la carte principale et de la fenêtre séparée (`map.html`), permettant de basculer le fond de carte directement sans quitter l'application ni perdre les marqueurs et tracés.
  - Ajout des fonds **Google Maps (Plan)** et **Google Maps (Satellite)** dans le sélecteur de couches Leaflet avec synchronisation bidirectionnelle.
- **Une couleur de trajet distincte par jour** (`mapController.js`, `map.html`, `index.html`, `components.css`) :
  - Attribution d'une couleur dédiée par journée sur les marqueurs numérotés, les segments du tracé routier (OSRM / initial) avec halo blanc de contraste, infobulle `Jx → Jy` et légende dynamique par pastilles (`#mapDayLegend`).
- **Suppression des boutons de carte par journée** (`circuitsView.js`, `app.js`, `components.css`) :
  - Retrait de la barre `.day-map-actions-bar` dans chaque fiche journée tout en conservant la barre de navigation des jours sous la carte (`#stepNavigatorBar`), la vue détaillée escamotable et le bouton global **📍 Voir sur Google Maps ↗**.

---

## [1.18.0] — 2026-12-02
### Améliorations (Barre des jours sous la carte, Vue détaillée unique & Parcours détaillé du jour sur carte/Google Maps)
- **Barre de navigation des jours sous la carte** (`index.html`) :
  - Déplacement de la barre `#stepNavigatorBar` juste en dessous de la carte interactive.
- **Vue détaillée unique avec tiroirs escamotables** (`circuitsView.js`) :
  - Conservation exclusive de la vue détaillée actuelle (avec les 3 tiroirs escamotables *Points à éviter*, *Restauration* et *Hébergements* par journée).
- **Boutons « Parcours détaillé » par jour & « Voir sur Google Maps » global** (`bookingLinks.js`, `mapController.js`, `map.html`, `circuitsView.js`, `app.js`, `index.html`, `components.css`) :
  - Ajout d'un bouton **📍 Voir sur Google Maps ↗** sur la carte complète du circuit.
  - Ajout sur chaque journée des boutons **🗺️ Voir l'étape du jour sur la carte** (surlignage du trajet détaillé `J(n-1) → Jn`), **↗ Fenêtre séparée (Jn)** et **📍 Google Maps (parcours Jn) ↗**.

---

## [1.17.0] — 2026-12-02
### Améliorations (Aération globale, Affichage Simplifié/Détaillé escamotable & 2 sous-onglets Transport)
- **Interface globalement plus aérée et lisible** (`layout.css`, `components.css`) :
  - Espacements élargis entre les sections (`24px`), cartes de circuits et fiches journées plus respirantes (`padding` et `gap` renforcés).
- **Deux affichages pour les trajets (Onglet 2)** (`store.js`, `circuitsView.js`, `components.css`, `print.css`) :
  - **Affichage simplifié (par défaut)** : affiche uniquement les étapes et visites du jour (titre, accès libre / tarif indicatif, photos) pour une lecture rapide et épurée.
  - **Affichage détaillé** : affiche les prestataires et avis complets ainsi que **3 tiroirs escamotables** séparés par journée (**Points à éviter & pièges**, **Restauration Midi & Soir** et **Hébergements suggérés**).
- **Séparation des résultats par type de transport en 2 sous-onglets (Onglet 4)** (`store.js`, `flightsView.js`, `components.css`, `print.css`) :
  - **Sous-onglet 1** : trajet principal (**Vols & Aéroports** ou **Trajet principal** selon le mode choisi).
  - **Sous-onglet 2** : déplacements sur place, parkings aéroport, location de voiture, itinéraire routier détaillé et transports combinés.

---

## [1.16.2] — 2026-12-01
### Améliorations (Voyagistes diversifiés & Avis Google Recherche pour restos/visites)
- **Plusieurs organismes de voyages différents** (`demoData.js`, `geminiApi.js`) :
  - Diversification du comparatif de circuits organisés avec 3 grands voyagistes distincts en mode Démo (**Nomade Aventure**, **Terres d'Aventure**, **Voyageurs du Monde** — 6 fiches vérifiées HTTP 200 pour l'Islande et 6 pour le Costa Rica) et consigne explicite de diversité multi-organismes pour l'IA.
- **Avis restaurants & visites via Google Recherche** (`bookingLinks.js`, `circuitsView.js`, `exporter.js`, `geminiApi.js`) :
  - Suppression de *TheFork* et remplacement par **Google Recherche (`Avis Google`)** + **TripAdvisor** pour les restaurants et les visites/activités (toujours sans Google Maps pour les avis).

---

## [1.16.1] — 2026-12-01
### Correctif (Bandeau voyage toujours visible et immobile au défilement)
- **En-tête sticky permanent pour le choix du voyage** (`index.html`, `layout.css`, `components.css`, `print.css`, `app.js`) :
  - Intégration de `#tripOverviewBanner` dans l'en-tête fixe (`#headerTripStrip`) avec présentation compacte : le titre du voyage et les boutons de bascule entre les 3 circuits restent désormais **100 % fixes et visibles en permanence pendant tout le défilement**, sur tous les onglets (1 à 5).

---

## [1.16.0] — 2026-12-01
### Améliorations (Transport « Autre » libre, Bandeau voyage fixe & Rendu visuel des notes)
- **Moyen de transport « Autre » avec champ libre unique** (`index.html`, `formController.js`, `validators.js`, `bookingLinks.js`, `geminiApi.js`, `circuitsView.js`, `flightsView.js`, `summaryView.js`, `exporter.js`, `app.js`) :
  - Remplacement du mode *Mixte* par **Autre**, qui masque les champs standards de transport et n'affiche qu'un champ de texte libre pour décrire librement le moyen de transport utilisé.
- **Bandeau du choix du voyage strictement immobile** (`index.html`, `layout.css`, `components.css`, `app.js`, `circuitsView.js`) :
  - Positionnement fixe en haut de l'espace principal sur tous les onglets (1 à 5) dès qu'un voyage est actif, avec largeur stabilisée (`scrollbar-gutter: stable`) et hauteur constante sans décalage lors des changements d'onglet.
- **Rendu visuel amélioré des notes personnelles** (`summaryView.js`, `components.css`) :
  - Ajout d'un espacement harmonisé (`22px 24px`), d'un état vide soigné, d'une grille de cartes avec barre d'accent gauche et d'un bloc dédié structuré pour créer de nouvelles notes en mode Clair comme en mode Sombre.

---

## [1.15.0] — 2026-12-01
### Améliorations (Voyages organisés stricts, Avis > 50 voyageurs, Molette carte & Notes personnelles)
- **Voyages organisés 100 % vérifiés** (`bookingLinks.js`, `validators.js`, `circuitsView.js`, `geminiApi.js`, `demoData.js`, `exporter.js`, `app.js`) :
  - Chaque circuit affiché dans l'onglet **3. Comparatifs** renvoie désormais directement vers la fiche exacte sur le site du voyagiste et correspond exactement au descriptif (titre, durée, tarif, inclusions) ; les circuits sans fiche directe vérifiée sont automatiquement exclus.
- **Avis de voyageurs validés (> 50 réponses, zéro Google Maps)** (`bookingLinks.js`, `circuitsView.js`, `exporter.js`, `geminiApi.js`, `demoData.js`) :
  - Remplacement de tous les liens d'avis Google Maps par des plateformes d'avis voyageurs vérifiés (**TripAdvisor**, **Trustpilot**, **GetYourGuide**, **Booking**, **TheFork** selon la catégorie) et exigence stricte d'un volume supérieur à 50 avis (positifs comme négatifs).
- **Protection du défilement sur la carte** (`mapController.js`, `app.js`, `index.html`, `components.css`) :
  - Dans l'onglet **2. Voyage & Itinéraire**, la molette de la souris fait désormais défiler la page normalement sans dézoomer la carte par erreur ; utilisez **Ctrl + molette** (avec rappel visuel discret), les boutons `+` / `−`, ou passez en **Plein écran** (molette libre).
- **Checklist modifiable & Notes personnelles multiples** (`store.js`, `summaryView.js`, `exporter.js`, `app.js`, `components.css`) :
  - Dans l'onglet **5. Synthèse & Export**, possibilité de modifier et supprimer chaque élément ajouté manuellement à la checklist.
  - Ajout d'une section **Mes notes personnelles** permettant d'enregistrer plusieurs notes distinctes (nom + détail), de les modifier/supprimer et de les retrouver dans les sauvegardes locales ainsi que dans les exports Word (`.docx`) et Road Book Smartphone (`.html`).

---

## [1.14.0] — 2026-12-01
### Améliorations (Aide & Mentions légales + Changelog complet, Bandeau supérieur fixe & Disclaimer onglet 2)
- **Regroupement Aide, Mentions légales & Changelog complet** (`index.html`, `modalController.js`, `app.js`, `components.css`, `AGENTS.md`) :
  - Fusion des boutons d'en-tête en **Aide & Infos** regroupant le guide d'utilisation, la rubrique **6. Mentions légales** et la rubrique **7. Nouveautés & Changelog** (affichant tout l'historique des versions depuis la `v1.0.0` via `changelog.md`).
- **Bandeau supérieur à hauteur constante, sélecteur toujours en bas & espacement aéré** (`circuitsView.js`, `components.css`, `layout.css`) :
  - Le sélecteur pour passer d'un voyage à l'autre est désormais toujours ancré en bas du bandeau supérieur, et la hauteur du bandeau s'aligne automatiquement sur le circuit le plus grand pour ne plus varier d'un voyage à l'autre.
  - Espacement vertical renforcé (`20px`) entre le bandeau supérieur, l'avertissement IA et les alertes météo/risques.
- **Disclaimer IA uniquement sur l'onglet 2** (`index.html`) :
  - Déplacement du bandeau d'avertissement IA à l'intérieur de l'onglet **2. Voyage & Itinéraire**.
- **Fiabilisation à 100 % des liens** (`bookingLinks.js`, `circuitsView.js`, `flightsView.js`, `demoData.js`) :
  - **Circuits tour-opérateurs** : recherche ciblée directe sur le domaine du voyagiste avec mots-clés pertinents + destination (fini les 404 ou pages d'accueil génériques).
  - **Compagnies aériennes, activités, restaurants, hôtels & transports combinés** : liens compagnies pré-remplis sur le trajet exact, nettoyage des noms de villes/codes IATA pour Trainline / Omio / Rome2Rio, fiches Google Maps et Booking/Google Hotels fiabilisées.

---

## [1.13.0] — 2026-12-01
### Améliorations (Bouton unique Coller un voyage IA, Onglet Transport adaptatif, Escales & Classe de vol, Météo onglet 2 & Thèmes pastel par voyage)
- **Un seul bouton « Coller un voyage IA »** (`index.html`, `app.js`) :
  - Suppression du bouton doublon dans l'onglet 1 ; le bouton **Coller un voyage IA** reste unique et toujours accessible dans la barre du haut.
- **Onglet Transport adaptatif** (`index.html`, `app.js`, `bookingLinks.js`) :
  - Renommage de l'onglet 4 pour qu'il s'adapte dynamiquement aux moyens de transport choisis (ex. *4. Transport & Trajets*, *4. Avion + Voiture*, *4. Train & Gares*, *4. Route & Voiture*…).
- **Options complètes de vol (escales & classe)** (`index.html`, `formController.js`, `store.js`, `geminiApi.js`, `flightLinks.js`, `liveFlightsApi.js`, `flightsView.js`) :
  - Ajout du choix d'escales (**Indifférent**, **Vols directs**, **1 escale**, **Plus d'1 escale**) et de la **classe de vol** (**Économique**, **Éco Premium**, **Affaires**, **Première**) dès la préparation et dans la *Recherche approfondie*, appliqués aux comparateurs (Google Flights, Skyscanner, Kayak) et aux tarifs en direct (SerpApi / Duffel).
- **Météo & risques uniquement sur l'onglet 2** (`index.html`, `circuitsView.js`) :
  - Déplacement du bloc météo, saisonnalité, affluence et risques pays exclusivement dans l'onglet **2. Voyage & Itinéraire**.
- **Dominante pastel distincte par voyage & bandeau permanent du voyage actif** (`tokens.css`, `components.css`, `circuitsView.js`, `app.js`) :
  - Changement automatique de l'ambiance pastel de l'interface selon le circuit sélectionné (Bleu Glacier, Vert Sauge, Pêche, Lavande) avec cartes différenciées et bandeau permanent mettant en valeur le **type**, le **titre** et un sélecteur rapide du voyage actif.

---

## [1.12.1] — 2026-12-01
### Ajout (Disclaimer IA — Aide à la préparation sans garantie)
- **Avertissement visible sur les contenus générés par IA** (`index.html`, `components.css`, `exporter.js`) :
  - Ajout d'un bandeau dédié dans la zone de résultats, d'un rappel dans l'étape de préparation, d'une mention explicite dans les *Mentions légales* et d'un avertissement dans les exports Word (`.docx`) et Road Book Smartphone HTML indiquant que les résultats générés par IA sont fournis **sans garantie**, peuvent contenir des **erreurs ou anomalies**, et ne doivent être considérés que comme une **aide à la préparation**.

---

## [1.12.0] — 2026-12-01
### Améliorations (Barre de navigation unifiée, Import voyage IA très visible, Escales SerpApi & Liens de vols pré-remplis)
- **Menus Préparation & Résultats intégrés dans la barre du haut** (`index.html`, `layout.css`) :
  - Fusion des 5 onglets (*Préparer & Générer*, *Voyage & Itinéraire*, *Comparatifs*, *Vols & Voiture*, *Synthèse & Export*) directement dans l'en-tête fixe sur un bandeau bleu océan très contrasté, supprimant la barre flottante intermédiaire.
- **Accès clair pour recoller un voyage déjà préparé dans une IA** (`index.html`, `app.js`, `modalController.js`, `components.css`) :
  - Ajout du bouton permanent **Coller un voyage IA** dans la barre du haut, rappel explicite dans le bandeau d'accueil et guide en 3 étapes sans jargon technique dans la modale d'import.
- **Détails des escales SerpApi & liens de réservation pré-remplis** (`liveFlightsApi.js`, `flightLinks.js`, `flightsView.js`, `components.css`) :
  - Affichage détaillé de chaque tronçon (numéro de vol, compagnie, appareil, horaires) et de chaque escale (aéroport + durée + mention nuit) sur les résultats en direct SerpApi et Duffel.
  - Les liens vers les compagnies ouvrent désormais le trajet pré-rempli (aéroports, dates, voyageurs et filtre compagnie) et un bouton **🎫 Réserver ce vol exact** permet de récupérer les tarifs/bagages et le lien direct Google Flights verrouillé sur l'itinéraire choisi.

---

## [1.11.0] — 2026-12-01
### Ajouts & Améliorations majeures (Carte plein écran & onglet séparé, Photos touristiques compactes, Multi-prestataires, À éviter & Équilibrage section 01)
- **Équilibrage de l'étape 01 & mise en valeur du champ libre** (`index.html`, `components.css`, `geminiApi.js`) :
  - Déplacement du bloc *Villes / Étapes majeures à inclure* dans la colonne gauche sous *Dates & durée* pour équilibrer visuellement les deux colonnes.
  - Mise en avant en pleine largeur du champ de texte libre (*Vos envies, coups de cœur & ce que vous NE voulez PAS faire*) avec badges clairs précisant qu'il sert autant à indiquer vos envies qu'à exclure ce que vous ne voulez pas faire.
- **Carte interactive en plein écran & onglet séparé** (`index.html`, `map.html`, `mapController.js`, `app.js`, `layout.css`) :
  - Ajout des boutons **⛶ Plein écran** (avec sortie par `Échap`) et **↗ Onglet séparé** (ouvrant la carte autonome [map.html](wwwroot/map.html) avec accès rapide par jour `J1..Jn`, tracé OSRM, détails au zoom et Google Maps).
- **Photos touristiques compactes sans Wikipédia** (`bookingLinks.js`, `circuitsView.js`, `components.css`) :
  - Suppression complète des appels Wikipédia / Wikimedia Commons au profit de vraies photos touristiques de la zone (Openverse / Flickr + flux public Flickr) filtrées contre les cartes/logos/blasons.
  - Affichage en vignettes beaucoup plus compactes (`152 × 86 px`) avec lien direct `+ de photos`.
- **Multi-prestataires (≥ 2 les mieux notés) & Visites / prestataires à éviter** (`geminiApi.js`, `validators.js`, `demoData.js`, `circuitsView.js`, `exporter.js`, `components.css`) :
  - Lorsque plusieurs opérateurs existent dans une zone pour une activité, proposition d'**au moins 2 prestataires différents parmi les mieux notés** (note, volume d'avis, tarif, point fort, liens réservation & avis).
  - Ajout d'une section **⚠️ À éviter sur cette étape** par journée indiquant les visites déconseillées, pièges à touristes et activités ou prestataires mal notés, avec alternative recommandée (visible dans l'application, l'export Word et le Road Book Smartphone HTML).

---

## [1.10.1] — 2026-12-01
### Amélioration (Onglet Transport — Vols en direct au niveau de la recherche approfondie)
- **Remontée du module « Vols en direct (temps réel) »** (`flightsView.js`) :
  - Déplacement de la section *Vols en direct (temps réel)* juste sous la *Recherche approfondie* (avant les comparaisons multi-aéroports, parkings, locations de voiture, itinéraires routiers et liaisons complémentaires), pour qu'elle reste immédiatement accessible même lorsqu'un voyage combine plusieurs moyens de transport.
  - Prise en charge renforcée des combinaisons multi-transports incluant l'avion (`criteria.transportModes`).
- **Comparatif clair des avantages** (`flightsView.js`, `components.css`) :
  - Ajout d'un encadré comparatif en langage clair entre le **rapport des vols de base** (estimations indicatives et ouverture manuelle d'onglets externes) et les **vols en direct (temps réel)** (vrais tarifs et horaires actualisés directement dans l'application, tous les vols du voyage en 1 clic, calcul automatique du total cumulé pour le groupe et par voyageur, gratuit et sans carte bancaire).

---

## [1.10.0] — 2026-12-01
### Correctif & Ajout (Export HTML Smartphone & Longueur des randonnées à pied)
- **Correction définitive de l'export Road Book Smartphone (`.html`)** (`exporter.js`) :
  - Correction du crash `Cannot read properties of undefined (reading 'map')` sur les circuits voiture/van (`carPlan.googleMapsSegments` remplacé par `carPlan.fullGoogleMapsUrl`, `carPlan.googleMapsChunks` et `carPlan.legs` avec liens directs Google Maps étape par étape + ViaMichelin).
  - Sécurisation de toutes les listes itérées dans `buildMobileRoadbookHtml()`.
- **Critère « Longueur des randonnées à pied »** (`index.html`, `formController.js`, `geminiApi.js`, `circuitsView.js`, `exporter.js`) :
  - Ajout de 5 niveaux dans la carte *04 Visites, rythme & attentes du parcours* : **🚫 Aucune (< 2 km)**, **🚶 Courtes (< 5 km)**, **🥾 Modérées (5–12 km)**, **⛰️ Longues (12–20 km)** et **🏔️ Treks (> 20 km)**.
  - Pris en compte dans les consignes IA (distances, durées, dénivelés et matériel), le récapitulatif en direct, le bandeau du voyage, l'export Word et le Road Book Smartphone.

---

## [1.9.0] — 2026-12-01
### Correctifs & Améliorations majeures (Export HTML, Carte pleine largeur & Zoom, Accordéon, Photos, Avis, Restauration & Splash Screen)
- **Correction de l'export Road Book Smartphone (`.html`)** (`exporter.js`, `summaryView.js`) :
  - Correction du bug `owLinks[0].url` lors de l'export d'un circuit comportant des vols intérieurs (`generateOneWayFlightLinks` retourne `{ googleFlights, skyscanner, kayak }` et attend `fromIata`, `toIata`, `date`), et ajout de garde-fous `try/catch` avec notification utilisateur.
- **Itinéraire pleine largeur sous la carte & Carte détaillée au zoom** (`layout.css`, `mapController.js`, `components.css`) :
  - La carte interactive s'affiche désormais en pleine largeur au-dessus du descriptif journalier (qui exploite toute la largeur de la page).
  - Tracé routier réel chargé en arrière-plan via OSRM pour les trajets routiers (`< 1 800 km`), et détails progressifs au zoom (`zoom >= 7` : badges d'étapes + temps/distances sur les liaisons ; `zoom >= 10` : tracé épaissi + visites principales).
- **Accordéon journée corrigé (flèche réduire / agrandir)** (`store.js`, `circuitsView.js`) :
  - Cliquer sur une journée ou sur sa flèche à droite permet désormais de **réduire** ou d'**agrandir** individuellement n'importe quelle journée (y compris lorsqu'elle est déjà ouverte ou en mode *Tout déplier*).
- **Types de restauration & Plus de choix d'hôtels / restaurants** (`index.html`, `formController.js`, `geminiApi.js`) :
  - Ajout du sélecteur **Type de restauration recherché** (*Street food / Local*, *Fast-food / Rapide*, *Cuisine familiale / Bistrot*, *Gastronomique*, *Végétarien / Healthy*, *Marchés & spécialités*, *Varié / Mixte*).
  - Augmentation du nombre de suggestions demandées à l'IA : **3 à 4 hôtels/gîtes** par nuitée (affichés en 2 colonnes) et **3 restaurants le midi + 3 le soir**.
- **Photos réelles & Avis vérifiés** (`bookingLinks.js`, `circuitsView.js`, `validators.js`, `exporter.js`) :
  - Galerie photo automatique des principaux points de visite de chaque journée (via Wikipédia FR/EN & Wikimedia Commons, avec cache mémoire).
  - Notes vérifiées (`★`), extraits d'avis et liens directs **Avis Google** & **TripAdvisor** sur les activités, restaurants et hébergements.
- **Splash Screen agrandi & DPI-safe + Copyright « Arnaud Donne »** (`SplashForm.cs`, `MainForm.cs`, `index.html`, `exporter.js`, `AGENTS.md`, `CHANGELOG.md`) :
  - Passage à `760 × 450` logiques avec mise à l'échelle HiDPI (`g.ScaleTransform`, polices `GraphicsUnit.Pixel` dans des `using` sans fuite GDI) et mise à jour du copyright vers **Arnaud Donne (`© 2026 Arnaud Donne`)**.

---

## [1.8.0] — 2026-12-01
### Ajouts majeurs (Road Book Smartphone HTML, Profils voyageurs/aventure, Transports cumulables & Délai IA)
- **Export Road Book Smartphone HTML (`.html`) autonome hors-ligne (`exporter.js`, `summaryView.js`)** :
  - Nouveau bouton **« 📱 Road Book Smartphone (.html) »** dans l'onglet *5. Synthèse & Export*.
  - Fichier HTML autonome optimisé pour téléphone (barre de navigation fixe en bas, thème clair/sombre commutable) séparant strictement :
    1. **`🗺️ Visites`** : sélecteur rapide `J1..Jn`, programme de visite pur très détaillé (activités libres/payantes/frais importants, tarifs, prestataires, logistique, bouton Google Maps GPS).
    2. **`🛏️ Logements`** : nuits avec dates check-in/check-out, établissements, tarifs et boutons tactiles Booking / Google Hotels / Airbnb / Maps.
    3. **`🍽️ Restos`** : adresses séparées **Midi** et **Soir** avec liens directs.
    4. **`✈️ Transports`** : fiches détaillées par moyen de transport cumulé, vols, parkings, voiture et itinéraire routier.
    5. **`📋 Infos`** : profil, météo, risques pays (France Diplomatie), budget et **checklist interactive** mémorisée sur le smartphone.
- **Profil des voyageurs & Tempérament d'aventure (`index.html`, `formController.js`, `geminiApi.js`, `circuitsView.js`, `exporter.js`)** :
  - Choix du profil : **Couple**, **Couple avec enfants** (adaptation fine selon chaque âge saisi), **Backpacker (Homme)**, **Backpacker (Femme)** (hébergements sûrs et conseils sécurité adaptés), **Solo classique** et **Entre amis**.
  - Choix du tempérament : **🕊️ Tranquillité & Sérénité**, **🌿 Équilibré & Curieux**, **🧭 Aventurier & Explorateur** et **⚡ Adrénaline & Sensations** (accepte le danger mesuré avec prestataires certifiés).
- **Moyens de transport cumulables & fiches dédiées (`index.html`, `formController.js`, `bookingLinks.js`, `flightsView.js`, `validators.js`)** :
  - Cases à cocher cumulables (*Avion*, *Train*, *Voiture / location*, *Bus / autocar*, *Ferry / bateau*, *Van / camping-car*, *Transferts / taxi*, *Vélo*) avec message explicatif clair.
  - Fiche détaillée par moyen de transport choisi dans l'onglet **4. Transport** (rôle dans le voyage, trajets dédiés, budget, conseils et liens pratiques) + plan routier si Voiture/Van est cumulé.
- **Villes / Étapes majeures déplacées au niveau de la Destination** (carte *01 Destination, étapes, dates & voyageurs*) pour un enchaînement plus logique.
- **Indication claire du délai IA** : avertissement visible dans la modale de génération, la modale d'ajustement, l'aide et les toasts précisant que la réponse de l'IA peut prendre plusieurs minutes.

---

## [1.7.0] — 2026-11-30
### Refonte complète de la page d'accueil & Navigation unifiée en 5 onglets
- **Fin de la colonne latérale étroite** : passage à un **studio pleine largeur** guidé par une **barre principale de 5 onglets logiques** (`index.html`, `layout.css`, `components.css`, `app.js`, `bookingLinks.js`) :
  1. **1. Préparer & Générer** — dédié à la préparation du projet et à la génération du voyage.
  2. **2. Voyage & Itinéraire** — les 3 circuits obtenus, météo, risques pays, carte interactive et programme jour par jour.
  3. **3. Comparatifs** — comparatif avec 6+ circuits organisés voyagistes et liens directs.
  4. **4. Transport** (*Vols & Voiture*, *Train & Liaisons*, *Route & Trajet*, *Croisière & Mer* ou *Transport & Liaisons*).
  5. **5. Synthèse & Export** — budget détaillé, checklist interactive, sauvegarde, Word (`.docx`) et PDF.
- **Suite logique de préparation en 5 cartes distinctes** dans l'onglet 1 (avec bandeau héro, fil d'Ariane cliquable et grille 2 colonnes aérée) :
  - **01 — Destination, dates & voyageurs** (+ envies libres).
  - **02 — Trajet, transport & étapes majeures** (modes de transport sur toute la largeur + ville d'origine / rayon aéroports + étapes imposées).
  - **03 — Hébergement & gamme d'hôtels** (types de logements + standings Basique, Confort, Charme/4★, Luxe, Écologique, Boutique, Insolite, Tout-inclus).
  - **04 — Visites, rythme & attentes du parcours** (rythme, slider planning, guide sur place + « ✨ Laisse la magie opérer » et 12 attentes prioritaires).
  - **05 — Budget, comparatifs & options** (budget, comparatif multi-budgets et option « 🌿 Voyage éco-responsable »).
- **Bandeau de lancement mis en valeur (`.generate-launchpad`)** : barre flottante en bas d'écran avec **récapitulatif dynamique en direct** de vos choix (`formController.js`) et bouton principal **« Créer mon voyage »** très visible.
- **Aide intégrée & impression PDF (`print.css`)** mises à jour pour la nouvelle architecture 5 onglets + regénération de l'exécutable portable autonome `v1.7.0`.

---

## [1.6.0] — 2026-11-30
### Ajouts & Correctifs (Liens directs voyagistes, Gammes d'hôtels & Attentes parcours)
- **Correction des liens vers les circuits organisés (`bookingLinks.js`, `circuitsView.js`, `geminiApi.js`)** :
  - Ajout de la détection `isHomepageOnlyUrl()` pour empêcher qu'un lien de circuit organisé ne renvoie vers la page d'accueil générique du voyagiste (ex. `https://www.evaneos.fr/` ou `https://www.tui.fr/`).
  - Lorsque l'IA fournit une vraie URL profonde vers la fiche du circuit, le bouton ouvre directement la fiche (*« Voir la fiche du circuit »*) avec un lien de secours *« Page déplacée ? Chercher ce circuit sur … »*.
  - Lorsque l'URL est absente ou générique (y compris sur les voyages déjà importés et les exemples), l'application ouvre automatiquement une recherche ciblée `site:<domaine-voyagiste> <titre du circuit> <destination>` pour accéder immédiatement à la bonne fiche voyage.
  - Renforcement des consignes IA : interdiction de renvoyer une simple page d'accueil dans `organizedToursComparison[].url`.
- **Gammes & standings d'hôtels multi-choix (`index.html`, `formController.js`, `geminiApi.js`, `exporter.js`)** :
  - Ajout de 8 gammes d'hôtels cumulables : **Basique (1–2★)**, **Confort (3★)**, **Charme / 4★**, **Luxe (5★)**, **🌿 Écologique / Labellisé**, **Boutique / Design**, **Insolite** et **Tout-inclus / Spa**.
  - Enrichissement des types d'hébergement (**Hôtel**, **Gîte / Appart**, **Chambre d'hôtes**, **Lodge / Écolodge**, **Camping / Van**, **Auberge**, **Resort / Club**, **Mixte**) avec rétrocompatibilité pour les voyages sauvegardés.
- **Attentes prioritaires avant génération & option « ✨ Laisse la magie opérer » (`index.html`, `components.css`, `formController.js`, `geminiApi.js`, `circuitsView.js`, `exporter.js`)** :
  - Nouvelle section optionnelle juste avant *Créer mon voyage* permettant de cocher jusqu'à 12 attentes prioritaires (*Culture & patrimoine*, *Nature & paysages*, *Randonnée*, *Plages & farniente*, *Gastronomie & marchés*, *Hors sentiers battus*, *Faune sauvage*, *Bien-être & spa*, *Activités famille*, *Panoramas & photo*, *Vie locale & shopping*, *Aventure & sport*).
  - Option **`✨ Laisse la magie opérer`** activée par défaut pour donner carte blanche à l'IA (se décoche automatiquement dès qu'une attente précise est cochée, et se réactive si toutes les cases sont décochées).
- **Maintenance, Portable & Règles projet** : mise à jour de `AGENTS.md` pour systématiser après chaque modification la regénération de l'exécutable portable autonome (`Portable\CapEtEscales.exe`, `FileVersion 1.6.0.0`), la mise à jour de `CHANGELOG.md`, la synchronisation `App\wwwroot\` et le suivi Git (commits + tags SemVer).

---

## [1.5.0] — 2026-11-30
### Ajouts majeurs (Portable, Export Word, Éco-responsable, Aide & Documentation)
- **Splash screen natif design (`SplashForm.cs`)** pour le lancement de la version portable : fenêtre flottante sans bordure à coins arrondis (`640 × 372`), rendu GDI+ vectoriel haute netteté (dégradé océan → lagon, halos corail/lagon, arcs cartographiques, boussole vectorielle, barre de progression animée à reflet et fondu d'entrée/sortie).
- **Exécutable portable 100 % autonome (`CapEtEscales.exe` fichier unique win-x64)** : runtime `.NET 8`, `WebView2Loader.dll`, icône et les 24 ressources `wwwroot/` embarqués et compressés dans un seul `.exe`, stockage portable `CapEtEscales_Data\` à côté de l'exécutable + script `build-portable.ps1`.
- **Export Microsoft Word natif (`.docx`)** remplaçant l'export Markdown dans l'onglet *4. Budget & Export* : générateur OpenXML + ZIP pur JavaScript 100 % hors-ligne sans dépendance externe (mise en page complète, tableaux budget & voyagistes, météo colorée, itinéraire jour par jour et checklist cochée).
- **Option « 🌿 Voyage éco-responsable »** : privilégie mobilités bas-carbone, hébergements engagés / labellisés, activités durables hors surtourisme, restauration locavore et checklist éco-voyageur (affichée dans le bandeau résultats et l'export Word).
- **Curseur « Détail du planning quotidien » (1/5 à 5/5)** : de *Journée libre* à *Très détaillé (heure par heure)* + sélecteur **« Guide sur place »** (*Sans guide*, *Visites clés*, *Guide dédié*).
- **Choix « Aéroport du vol retour »** (*Au mieux*, *Même aéroport*, *Aéroport différent*) dans le formulaire et bandeau explicite dans l'onglet Vols (*Aller-Retour boucle sans frais d'abandon* vs *Multi-destinations / Open-Jaw*).
- **Aide détaillée intégrée (`Aide` dans l'en-tête)** : guide complet en 5 rubriques accessibles à tout public (*Démarrer*, *Les 4 onglets*, *Modifier un voyage*, *Vols & Route*, *Sauvegarde & Astuces*).
- **Documentation complète de reconstruction IA (`Documentation_Cap_et_Escales.docx`)** : cahier des charges, architecture, schémas JSON, algorithmes clés et Prompt Maître prêt à copier.
- **Versioning & Git local** : ajout de `.gitignore`, `CHANGELOG.md` et `init-git.ps1`.

---

## [1.4.0] — 2026-11-30
### Multi-IA universel, simplification grand public & modification ciblée
- **Sélecteur multi-IA web gratuit** avec mémorisation de l'assistant par défaut : **Google Gemini, ChatGPT (OpenAI), Claude (Anthropic), Le Chat (Mistral AI), Perplexity et Microsoft Copilot**.
- **Suppression de l'API Google Gemini intégrée** pour une expérience zéro configuration, zéro erreur 404/503 et 100 % grand public (bouton principal neutre **« Créer mon voyage »**).
- **Guide pas-à-pas (4 étapes)** dans *Réglages IA & Vols* expliquant simplement à quoi servent les tarifs vols temps réel (SerpApi / Duffel) et comment obtenir une clé gratuite en 2 minutes.
- **Modale « Modifier ce voyage » (sans tout regénérer)** :
  - *Onglet 1 (Dates, durée ou étapes)* : impose la mise à jour ciblée sur le circuit actif afin d'actualiser ensemble météo, visites ouvertes, hôtels saisonniers et budget.
  - *Onglet 2 (Voyageurs ou départ)* : recalcul local instantané de tous les liens et budgets.
  - Boutons directs sur chaque journée : **`+ 1 nuit ici`**, **`Retirer ce jour`** et **`Adapter cette journée…`**.
- **Correction météo lors d'un changement de dates** : alignement des clés `weatherVerdict` / `weatherAlertTitle` / `weatherAlertDetail`, remplacement intégral de `seasonSummary` à la fusion, et synchronisation dynamique de `weatherBadge` (y compris en mode exemples).

---

## [1.3.0] — 2026-11-30
### Tarifs aériens temps réel multi-vols, Road-trip détaillé & Lisibilité
- **Tarifs aériens temps réel sur TOUS les vols du voyage** (SerpApi Google Flights & Duffel API v2 via bridge HTTP natif `.NET` sans CORS) :
  - Vol international A/R ou Open-Jaw + bouton **« Voir les vols retour correspondants »** (`departure_token` SerpApi).
  - Chaque **vol intérieur** du circuit (`type=2` aller simple SerpApi / slice unique Duffel) avec raccourci direct sur sa ligne.
  - Vol retour seul (référence), bouton global **« Rechercher tous les vols »** et **bandeau cumulatif des meilleurs tarifs** (groupe & par personne).
- **Plan routier détaillé (Voiture / Road-trip)** : frise de toutes les grandes étapes journalières, ouverture du circuit complet pré-rempli dans **Google Maps** (avec découpage automatique en tronçons *Partie 1 / Partie 2…* au-delà de 9 étapes intermédiaires), liens jour par jour, bouton **ViaMichelin** (`https://www.viamichelin.fr/`) avec copie des étapes en 1 clic.
- **Corrections & Lisibilité** :
  - Refonte de la carte **Liaison aérienne** (connecteur central fixe `136px` + encarts durées/escales en dessous découpés en puces) pour éviter tout écrasement sur les trajets longs.
  - Correction de la 404 ViaMichelin (`/web/Itineraires` supprimé → `https://www.viamichelin.fr/`) et dédoublonnage sans accents des villes voiture (ex. `Évreux` au lieu de `Évreux, evreux`).

---

## [1.2.0] — 2026-11-30
### Historique, Mode Sombre, Loueurs voiture, Navigation étapes & Google Flights Protobuf
- **Encodeur Protobuf binaire `tfs=` Base64URL pour Google Flights** (`flightLinks.js`) : prise en compte exacte des aéroports, dates, passagers (adultes / enfants / bébés) et filtre d'escales.
- **Historique des recherches (30 entrées)** conservant critères, demandes et résultats + **Import direct** sans repasser par une demande.
- **Thème Clair / Sombre / Système** (`tokens.css`) avec suivi en temps réel du thème Windows et persistance `localStorage`.
- **Loueurs de voiture à l'aéroport d'arrivée** (comparateurs DiscoverCars, Rentalcars, Kayak Cars + loueurs locaux très bien notés + agences internationales, avec prise en charge aller simple Open-Jaw).
- **Navigation clarifiée par étapes** : passage à 4 onglets distincts, barre rapide `J1..Jn` (*Précédent / Suivant / Tout déplier*) et accordéon à 1 journée ouverte par défaut.
- **Mentions légales** dédiées (© 2026 Arnaud), accessibles depuis l'en-tête (écran de démarrage désactivé sur la version dossier).

---

## [1.1.0] — 2026-11-30
### Multi-modalité, Multi-aéroports géocodés, Parkings, Vols intérieurs & Voyagistes
- **5 modes de transport avec icônes SVG adaptatives** : Avion, Train, Voiture / Road-trip (ville d'arrivée optionnelle), Croisière / Ferry et Mixte.
- **Étapes / Villes majeures à inclure** avec nombre de jours sur place (ajout dynamique illimité, tous modes).
- **Détection multi-aéroports dans un rayon autour du domicile** : géocodage temps réel des 35 000+ communes françaises (`api-adresse.data.gouv.fr`) + fallback mondial (`geocoding-api.open-meteo.com`) + calcul Haversine + filtre d'escales (Direct / Max 1 escale / Tous).
- **Vols intérieurs inclus** dans l'onglet Vols avec compagnies locales et liens aller simple.
- **Parkings à l'aéroport de départ** : parkings officiels (tarifs estimés sur la durée du voyage) et parkings privés/voituriers notés `> 4,5/5`.
- **Alertes météo (période déconseillée / mitigée / favorable)**, **Risques inhérents au pays** (+ lien France Diplomatie) et **Comparatif avec 6+ circuits organisés** filtrables par tranches de budget.

---

## [1.0.0] — 2026-11-30
### Version initiale
- **Application bureau Windows `.NET 8 + Microsoft.Web.WebView2`** hébergeant une interface web modulaire zéro-build (`https://cap-escales.local/`).
- **Génération de 3 propositions de circuits distincts** (Classique, Nature & Hors des sentiers battus, Détente & Culture) avec carte interactive **Leaflet + OpenStreetMap** (Standard, OSM France, OpenTopoMap).
- **Détail jour par jour** : activités payantes avec prestataires officiels, restaurants Midi & Soir, suggestions réelles d'hôtels/gîtes avec liens pré-remplis Booking.com, Google Hotels et Airbnb.
- **Exemples hors-ligne complets** (Islande 10j Aller-Retour & Costa Rica 12j Open-Jaw), budget détaillé, checklist interactive, sauvegarde locale (`localStorage`) et impression / export PDF A4 propre (`print.css`).
