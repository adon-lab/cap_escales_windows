/**
 * Contrôleur du panneau de paramètres (Formulaire principal).
 * Gère l'autocomplétion, les modes de dates synchronisés, les âges enfants dynamiques,
 * les chips d'hébergement, le rythme et le budget.
 */

import {
  DEPARTURE_AIRPORTS,
  HOME_CITIES,
  findAirportByIata,
  findAirportsWithinRadius,
  findAirportsWithinRadiusByCoords,
  formatAirportLabel,
  geocodeHomeCityAsync,
  resolveAirportIata
} from '../data/airports.js';
import { POPULAR_DESTINATIONS } from '../data/destinations.js';
import { getTransportIconSvg } from '../services/bookingLinks.js';
import { addDaysToIso, diffDaysIso, escapeHtml, formatDateFr, getChildFlightCategory, toIsoDate } from '../utils/formatters.js';

const TRANSPORT_PRESETS = {
  flight: {
    label: 'Aéroport de départ',
    placeholder: 'Code IATA ou ville (ex : LYS, CDG)',
    defaultValue: 'LYS — Lyon-Saint Exupéry',
    chips: [
      { label: 'LYS', value: 'LYS — Lyon-Saint Exupéry', iata: 'LYS' },
      { label: 'CDG', value: 'CDG — Paris-Charles de Gaulle', iata: 'CDG' },
      { label: 'ORY', value: 'ORY — Paris-Orly', iata: 'ORY' },
      { label: 'MRS', value: 'MRS — Marseille Provence', iata: 'MRS' },
      { label: 'NCE', value: 'NCE — Nice Côte d\'Azur', iata: 'NCE' },
      { label: 'GVA', value: 'GVA — Genève-Cointrin', iata: 'GVA' }
    ]
  },
  train: {
    label: 'Ville / Gare de départ',
    placeholder: 'Ex : Lyon Part-Dieu, Paris Gare de Lyon...',
    defaultValue: 'Lyon Part-Dieu',
    chips: [
      { label: 'Lyon', value: 'Lyon Part-Dieu' },
      { label: 'Paris', value: 'Paris Gare de Lyon' },
      { label: 'Marseille', value: 'Marseille Saint-Charles' },
      { label: 'Bordeaux', value: 'Bordeaux Saint-Jean' },
      { label: 'Lille', value: 'Lille Europe' },
      { label: 'Genève', value: 'Genève Cornavin' }
    ]
  },
  car: {
    label: 'Ville de départ (route)',
    placeholder: 'Ex : Lyon, Paris, Toulouse, Nantes...',
    defaultValue: 'Lyon',
    chips: [
      { label: 'Lyon', value: 'Lyon' },
      { label: 'Paris', value: 'Paris' },
      { label: 'Marseille', value: 'Marseille' },
      { label: 'Toulouse', value: 'Toulouse' },
      { label: 'Bordeaux', value: 'Bordeaux' },
      { label: 'Nantes', value: 'Nantes' }
    ]
  },
  cruise: {
    label: 'Port ou ville d\'embarquement',
    placeholder: 'Ex : Marseille, Gênes, Barcelone, Le Havre...',
    defaultValue: 'Marseille (Port)',
    chips: [
      { label: 'Marseille', value: 'Marseille (Port)' },
      { label: 'Gênes', value: 'Gênes (Italie)' },
      { label: 'Barcelone', value: 'Barcelone (Port)' },
      { label: 'Toulon', value: 'Toulon (Port)' },
      { label: 'Venise', value: 'Venise / Trieste' },
      { label: 'Le Havre', value: 'Le Havre' }
    ]
  },
  other: {
    label: 'Moyen de transport libre',
    placeholder: 'Ex : Moto, camping-car, voilier, vélo itinérant…',
    defaultValue: '',
    chips: []
  }
};

const TRAVELER_PROFILE_META = {
  solo: {
    label: 'Seul(e)',
    hint: 'Voyage individuel confortable, étapes bien desservies et adresses accueillantes.'
  },
  couple: {
    label: 'En couple',
    hint: 'Itinéraire et hébergements pensés pour un voyage en couple (adresses de charme, rythme harmonieux).'
  },
  family: {
    label: 'En famille',
    hint: 'Activités, temps de trajet et chambres familiales adaptés précisément à l\'âge de chaque enfant.'
  },
  friends: {
    label: 'Entre amis',
    hint: 'Voyage entre amis : convivialité, activités partagées et grands gîtes ou chambres adaptées.'
  },
  small_group: {
    label: 'Petit groupe',
    hint: 'Voyage en petit groupe (4 à 12 pers.) : hébergements adaptés et logistique fluide.'
  },
  group: {
    label: 'En groupe',
    hint: 'Voyage en grand groupe : hébergements de capacité adaptée et visites organisables collectivement.'
  },
  organized: {
    label: 'Voyage organisé',
    hint: 'Privilégie les circuits structurés avec encadrement/logistique clé en main et comparatif voyagistes.'
  },
  organized_private: {
    label: 'Voyage organisé privatif',
    hint: 'Circuit sur mesure clé en main avec véhicule privé, chauffeur ou guide dédié et horaires souples rien que pour vous.'
  }
};

const BUDGET_LEVEL_HINTS = {
  Économique:
    'Recherche orientée maîtrise des coûts : vols/trains aux meilleurs tarifs, hébergements simples ou gîtes bien notés (2★), cuisine locale abordable et activités gratuites ou accessibles.',
  Moyen:
    'Recherche équilibrée qualité/prix : hôtels de charme ou 3★ bien situés, bonnes tables locales, transports directs privilégiés et excursions majeures incluses.',
  'Confort / Premium':
    'Recherche haut de gamme : hôtels 4★–5★ ou adresses d\'exception, vols/trains confortables, tables gastronomiques et expériences privatives ou exclusives.'
};

const ADVENTURE_PROFILE_META = {
  serenity: {
    label: 'Tranquillité & Sérénité',
    hint: 'Priorité au calme, à la sécurité maximale, aux hébergements reposants et aux trajets sans stress.'
  },
  balanced: {
    label: 'Équilibré & Curieux',
    hint: 'Équilibre entre découvertes authentiques, sécurité et confort de voyage.'
  },
  adventurer: {
    label: 'Aventurier & Explorateur',
    hint: 'Itinéraires immersifs hors des sentiers battus, pistes reculées et tolérance aux imprévus du terrain.'
  },
  adrenaline: {
    label: 'Adrénaline & Sensations',
    hint: 'Accepte le danger mesuré et recherche les sensations fortes (volcans, canyons, sports extrêmes encadrés).'
  }
};

const TRANSPORT_COMBO_LABELS = {
  flight: 'Avion',
  train: 'Train',
  car: 'Voiture / location',
  bus: 'Bus / autocar',
  ferry: 'Ferry / bateau',
  van: 'Van / camping-car',
  transfer: 'Transferts / taxi',
  bike: 'Vélo'
};

// Principales gares TGV / grandes lignes pour suggérer automatiquement la gare la plus proche
const FRENCH_TGV_STATIONS = [
  { name: 'Le Creusot TGV', city: 'Le Creusot', lat: 46.7647, lng: 4.4981 },
  { name: 'Mâcon Loché TGV', city: 'Mâcon', lat: 46.2836, lng: 4.7839 },
  { name: 'Lyon Part-Dieu', city: 'Lyon', lat: 45.7606, lng: 4.8594 },
  { name: 'Lyon Saint-Exupéry TGV', city: 'Lyon', lat: 45.7211, lng: 5.0750 },
  { name: 'Dijon-Ville', city: 'Dijon', lat: 47.3233, lng: 5.0272 },
  { name: 'Paris Gare de Lyon', city: 'Paris', lat: 48.8443, lng: 2.3744 },
  { name: 'Paris Montparnasse', city: 'Paris', lat: 48.8414, lng: 2.3204 },
  { name: 'Paris Gare du Nord', city: 'Paris', lat: 48.8809, lng: 2.3553 },
  { name: 'Paris Gare de l\'Est', city: 'Paris', lat: 48.8763, lng: 2.3584 },
  { name: 'Marseille Saint-Charles', city: 'Marseille', lat: 43.3027, lng: 5.3806 },
  { name: 'Aix-en-Provence TGV', city: 'Aix-en-Provence', lat: 43.4553, lng: 5.3175 },
  { name: 'Avignon TGV', city: 'Avignon', lat: 43.9219, lng: 4.7861 },
  { name: 'Valence TGV', city: 'Valence', lat: 44.9919, lng: 4.9786 },
  { name: 'Grenoble', city: 'Grenoble', lat: 45.1914, lng: 5.7144 },
  { name: 'Chambéry Challes-les-Eaux', city: 'Chambéry', lat: 45.5711, lng: 5.9194 },
  { name: 'Annecy', city: 'Annecy', lat: 45.9022, lng: 6.1219 },
  { name: 'Genève Cornavin', city: 'Genève', lat: 46.2102, lng: 6.1424 },
  { name: 'Bordeaux Saint-Jean', city: 'Bordeaux', lat: 44.8258, lng: -0.5567 },
  { name: 'Toulouse Matabiau', city: 'Toulouse', lat: 43.6111, lng: 1.4536 },
  { name: 'Nantes', city: 'Nantes', lat: 47.2172, lng: -1.5419 },
  { name: 'Rennes', city: 'Rennes', lat: 48.1036, lng: -1.6725 },
  { name: 'Lille Europe', city: 'Lille', lat: 50.6394, lng: 3.0756 },
  { name: 'Strasbourg', city: 'Strasbourg', lat: 48.5850, lng: 7.7344 },
  { name: 'Nancy-Ville', city: 'Nancy', lat: 48.6897, lng: 6.1744 },
  { name: 'Lorraine TGV', city: 'Metz / Nancy', lat: 48.9475, lng: 6.1694 },
  { name: 'Nice-Ville', city: 'Nice', lat: 43.7047, lng: 7.2619 },
  { name: 'Montpellier Saint-Roch', city: 'Montpellier', lat: 43.6047, lng: 3.8806 },
  { name: 'Clermont-Ferrand', city: 'Clermont-Ferrand', lat: 45.7789, lng: 3.1008 },
  { name: 'Saint-Pierre-des-Corps (Tours TGV)', city: 'Tours', lat: 47.3861, lng: 0.7236 },
  { name: 'Besançon Franche-Comté TGV', city: 'Besançon', lat: 47.3072, lng: 5.9536 },
  { name: 'Belfort-Montbéliard TGV', city: 'Belfort', lat: 47.5850, lng: 6.8975 },
  { name: 'Champagne-Ardenne TGV', city: 'Reims', lat: 49.2147, lng: 3.9947 }
];

function haversineKmForm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lng2 - lng1);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const HIKING_LEVEL_META = {
  none: {
    label: 'Aucune randonnée (< 2 km)',
    shortLabel: 'Sans rando',
    hint: 'Uniquement des balades plates et très courtes (< 2 km), aucune randonnée sportive.'
  },
  short: {
    label: 'Courtes balades (< 5 km)',
    shortLabel: 'Rando < 5 km',
    hint: 'Petites marches faciles de 2 à 5 km (1 à 2h max, faible dénivelé).'
  },
  moderate: {
    label: 'Randonnées modérées (5–12 km)',
    shortLabel: 'Rando 5–12 km',
    hint: 'Randonnées demi-journée accessibles (5 à 12 km, 2 à 4h de marche).'
  },
  long: {
    label: 'Longues randonnées (12–20 km)',
    shortLabel: 'Rando 12–20 km',
    hint: 'Grandes randonnées à la journée (12 à 20 km, 4 à 7h, dénivelé soutenu).'
  },
  trek: {
    label: 'Treks engagés (> 20 km)',
    shortLabel: 'Trek > 20 km',
    hint: 'Itinérances sportives ou étapes de plus de 20 km / fort dénivelé.'
  }
};

export class FormController {
  constructor(onSubmit) {
    this.onSubmit = onSubmit;
    this.prepMode = 'magic'; // 'magic' | 'boss'
    this.isResetState = false;
    this.dateMode = 'duration'; // 'duration' | 'range'
    this.transportMode = 'flight'; // 'flight' | 'train' | 'car' | 'cruise' | 'mixed'
    this.adults = 2;
    this.childrenAges = [];
    this.majorStops = [];
    this.nearbyAirports = [];
    this.homeCoords = null;
    this.geocodeDebounceTimer = null;
    this.geocodeRequestSeq = 0;

    this.els = {
      prepModeTabs: document.getElementById('prepModeTabs'),
      form: document.getElementById('tripForm'),
      destination: document.getElementById('inputDestination'),
      wishes: document.getElementById('inputTravelWishes'),
      destinationsList: document.getElementById('destinationsList'),
      quickDestinations: document.getElementById('quickDestinations'),
      transportModeControl: document.getElementById('transportModeControl'),
      homeRadiusFieldGroup: document.getElementById('homeRadiusFieldGroup'),
      homeCity: document.getElementById('inputHomeCity'),
      homeCitiesList: document.getElementById('homeCitiesList'),
      maxAirportDistance: document.getElementById('inputMaxAirportDistance'),
      quickRadiusChips: document.getElementById('quickRadiusChips'),
      nearbyAirportsMeta: document.getElementById('nearbyAirportsMeta'),
      originFieldLabel: document.getElementById('originFieldLabel'),
      originFieldIcon: document.getElementById('originFieldIcon'),
      originAirport: document.getElementById('inputOriginAirport'),
      flightReturnAirportGroup: document.getElementById('flightReturnAirportGroup'),
      returnAirportModeControl: document.getElementById('returnAirportModeControl'),
      flightReturnModeHint: document.getElementById('flightReturnModeHint'),
      flightOptionsGroup: document.getElementById('flightOptionsGroup'),
      flightStopsPrefControl: document.getElementById('flightStopsPrefControl'),
      flightCabinClassControl: document.getElementById('flightCabinClassControl'),
      carArrivalFieldGroup: document.getElementById('carArrivalFieldGroup'),
      carArrivalCity: document.getElementById('inputCarArrivalCity'),
      btnAddMajorStop: document.getElementById('btnAddMajorStop'),
      majorStopsList: document.getElementById('majorStopsList'),
      majorStopsMeta: document.getElementById('majorStopsMeta'),
      airportsList: document.getElementById('airportsList'),
      quickAirports: document.getElementById('quickAirports'),
      dateModeBtns: document.querySelectorAll('[data-date-mode]'),
      startDate: document.getElementById('inputStartDate'),
      duration: document.getElementById('inputDuration'),
      endDate: document.getElementById('inputEndDate'),
      durationWrapper: document.getElementById('durationFieldWrapper'),
      endDateWrapper: document.getElementById('endDateFieldWrapper'),
      dateSummaryMeta: document.getElementById('dateSummaryMeta'),
      adultsCount: document.getElementById('adultsCount'),
      childrenCount: document.getElementById('childrenCount'),
      btnAdultsMinus: document.getElementById('btnAdultsMinus'),
      btnAdultsPlus: document.getElementById('btnAdultsPlus'),
      btnChildrenMinus: document.getElementById('btnChildrenMinus'),
      btnChildrenPlus: document.getElementById('btnChildrenPlus'),
      childrenAgesContainer: document.getElementById('childrenAgesContainer'),
      childrenAgesGrid: document.getElementById('childrenAgesGrid'),
      travelerProfileControl: document.getElementById('travelerProfileControl'),
      travelerProfileHint: document.getElementById('travelerProfileHint'),
      adventureProfileControl: document.getElementById('adventureProfileControl'),
      adventureProfileHint: document.getElementById('adventureProfileHint'),
      transportComboCheckboxes: document.getElementById('transportComboCheckboxes'),
      transportComboHint: document.getElementById('transportComboHint'),
      transportStandardFields: document.getElementById('transportStandardFields'),
      otherTransportFieldGroup: document.getElementById('otherTransportFieldGroup'),
      otherTransportInput: document.getElementById('inputOtherTransport'),
      accommodationChips: document.getElementById('accommodationChips'),
      hotelStandingChips: document.getElementById('hotelStandingChips'),
      accommodationOptionsChips: document.getElementById('accommodationOptionsChips'),
      diningStyleChips: document.getElementById('diningStyleChips'),
      paceControl: document.getElementById('paceControl'),
      planningDetailSlider: document.getElementById('inputPlanningDetail'),
      planningDetailLabel: document.getElementById('planningDetailLabel'),
      planningDetailHint: document.getElementById('planningDetailHint'),
      localGuideControl: document.getElementById('localGuideControl'),
      localGuideHint: document.getElementById('localGuideHint'),
      hikingLevelControl: document.getElementById('hikingLevelControl'),
      hikingLevelHint: document.getElementById('hikingLevelHint'),
      chkEcoResponsible: document.getElementById('chkEcoResponsible'),
      chkMagicOpere: document.getElementById('chkMagicOpere'),
      tripExpectationsCheckboxes: document.getElementById('tripExpectationsCheckboxes'),
      tripExpectationsHint: document.getElementById('tripExpectationsHint'),
      budgetControl: document.getElementById('budgetControl'),
      budgetLevelHint: document.getElementById('budgetLevelHint'),
      budgetCap: document.getElementById('inputBudgetCap'),
      organizedTourFormatsControl: document.getElementById('organizedTourFormatsControl'),
      generationModeControl: document.getElementById('generationModeControl'),
      generationModeHint: document.getElementById('generationModeHint'),
      flightAirportPanel: document.getElementById('flightAirportPanel'),
      trainStationPanel: document.getElementById('trainStationPanel'),
      inputTrainStation: document.getElementById('inputTrainStation'),
      quickTrainStations: document.getElementById('quickTrainStations'),
      trainStationMeta: document.getElementById('trainStationMeta'),
      carRentalPanel: document.getElementById('carRentalPanel'),
      carUsageControl: document.getElementById('carUsageControl'),
      carRentalCityWrapper: document.getElementById('carRentalCityWrapper'),
      inputCarRentalCity: document.getElementById('inputCarRentalCity'),
      formCoherenceWarning: document.getElementById('formCoherenceWarning'),
      formErrorBox: document.getElementById('formErrorBox'),
      prepLiveSummary: document.getElementById('prepLiveSummary'),
      btnGenerate: document.getElementById('btnGenerate'),
      btnGenerateLabel: document.getElementById('btnGenerateLabel')
    };

    this.initDataLists();
    this.initDefaultDates();
    this.bindEvents();
    this.renderChildrenAges();
    this.renderMajorStops();
    this.refreshNearbyAirports(false);
    this.updateBudgetLevelHint();
    this.updateLiveSummary();
  }

  initDataLists() {
    if (this.els.destinationsList) {
      this.els.destinationsList.innerHTML = POPULAR_DESTINATIONS.map(
        (dest) => `<option value="${dest}"></option>`
      ).join('');
    }

    this.els.airportsList.innerHTML = DEPARTURE_AIRPORTS.map(
      (a) => `<option value="${formatAirportLabel(a)}"></option>`
    ).join('');

    if (this.els.homeCitiesList) {
      this.els.homeCitiesList.innerHTML = HOME_CITIES.map(
        (c) => `<option value="${c.name}"></option>`
      ).join('');
    }
  }

  initDefaultDates() {
    const today = new Date();
    const todayIso = toIsoDate(today);

    this.els.startDate.min = todayIso;
    this.els.startDate.value = todayIso;
    this.els.duration.value = '';
    this.els.endDate.value = '';
    this.updateDateSummary();
  }

  bindEvents() {
    // Sous-onglets : "Laisse la magie s'opérer" vs "C'est moi le patron"
    if (this.els.prepModeTabs) {
      this.els.prepModeTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-prep-mode]');
        if (!btn) return;
        this.setPrepMode(btn.dataset.prepMode);
      });
    }

    // Suggestions rapides destination
    this.els.quickDestinations.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dest]');
      if (!btn) return;
      this.els.destination.value = btn.dataset.dest;
      this.clearErrors();
    });

    // Sélecteur multi-choix des moyens de transport (Avion / Train / Voiture cumulables ; Croisière / Autre exclusifs)
    this.els.transportModeControl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-transport]');
      if (!btn) return;
      this.togglePrimaryTransportMode(btn.dataset.transport);
      this.clearErrors();
    });

    if (this.els.otherTransportInput) {
      this.els.otherTransportInput.addEventListener('input', () => {
        this.clearErrors();
        this.updateLiveSummary();
      });
    }

    // Ville d'origine : actualise les aéroports proches, les gares TGV proches et la ville de location
    if (this.els.homeCity) {
      this.els.homeCity.addEventListener('input', () => {
        this.homeCoords = null;
        this.refreshNearbyAirports(true);
        this.refreshNearbyTrainStations(true);
        if (this.els.inputCarRentalCity && !this._carCityManuallyEdited) {
          this.els.inputCarRentalCity.value = this.els.homeCity.value.trim();
        }
      });
    }
    if (this.els.inputCarRentalCity) {
      this.els.inputCarRentalCity.addEventListener('input', () => {
        this._carCityManuallyEdited = Boolean(this.els.inputCarRentalCity.value.trim());
        this.updateLiveSummary();
      });
    }
    if (this.els.carUsageControl) {
      this.els.carUsageControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-car-usage]');
        if (!btn) return;
        this.setCarUsageMode(btn.dataset.carUsage);
        this.updateLiveSummary();
      });
    }
    if (this.els.quickTrainStations) {
      this.els.quickTrainStations.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-station]');
        if (!btn || !this.els.inputTrainStation) return;
        this.els.inputTrainStation.value = btn.dataset.station;
        this.syncTrainQuickChips();
        this.updateLiveSummary();
      });
    }
    if (this.els.inputTrainStation) {
      this.els.inputTrainStation.addEventListener('input', () => this.syncTrainQuickChips());
    }
    if (this.els.maxAirportDistance) {
      this.els.maxAirportDistance.addEventListener('input', () => {
        this.syncRadiusChips();
        this.refreshNearbyAirports(false);
      });
    }
    if (this.els.quickRadiusChips) {
      this.els.quickRadiusChips.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-radius]');
        if (!btn) return;
        this.els.maxAirportDistance.value = btn.dataset.radius;
        this.syncRadiusChips();
        this.refreshNearbyAirports(false);
      });
    }

    // Raccourcis points de départ fréquents (adaptés au mode de transport)
    this.els.quickAirports.addEventListener('click', (e) => {
      const btn = e.target.closest('.mini-chip');
      if (!btn) return;
      if (btn.dataset.value) {
        this.els.originAirport.value = btn.dataset.value;
      } else if (btn.dataset.iata) {
        const airport = findAirportByIata(btn.dataset.iata);
        this.els.originAirport.value = formatAirportLabel(airport);
      }
      this.syncOriginQuickChips();
      this.clearErrors();
    });

    this.els.originAirport.addEventListener('input', () => {
      this.syncOriginQuickChips();
    });

    // Ajout dynamique d'étapes / villes majeures à inclure (illimité)
    this.els.btnAddMajorStop.addEventListener('click', () => {
      this.majorStops.push({ city: '', days: '' });
      this.renderMajorStops(true);
    });

    // Bascule mode dates (durée vs plage exacte)
    this.els.dateModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setDateMode(btn.dataset.dateMode);
      });
    });

    // Synchronisation dates (durée inclusive : 30/07 -> 14/08 = 16 jours / 15 nuits)
    this.els.startDate.addEventListener('change', () => {
      if (this.dateMode === 'duration') {
        const rawDur = Number(this.els.duration.value);
        if (Number.isFinite(rawDur) && rawDur > 0 && this.els.startDate.value) {
          this.els.endDate.value = addDaysToIso(this.els.startDate.value, Math.max(0, Math.round(rawDur) - 1));
        } else {
          this.els.endDate.value = '';
        }
      } else if (this.els.endDate.value && this.els.startDate.value && this.els.endDate.value < this.els.startDate.value) {
        this.els.endDate.value = '';
      }
      this.updateDateSummary();
    });

    this.els.duration.addEventListener('input', () => {
      const rawDur = Number(this.els.duration.value);
      if (Number.isFinite(rawDur) && rawDur > 0 && this.els.startDate.value) {
        const dur = Math.min(45, Math.max(1, Math.round(rawDur)));
        this.els.endDate.value = addDaysToIso(this.els.startDate.value, dur - 1);
      } else {
        this.els.endDate.value = '';
      }
      this.updateDateSummary();
    });

    this.els.endDate.addEventListener('change', () => {
      if (this.els.startDate.value && this.els.endDate.value) {
        const nights = diffDaysIso(this.els.startDate.value, this.els.endDate.value);
        if (nights >= 1) {
          this.els.duration.value = nights + 1;
        }
      }
      this.updateDateSummary();
    });

    // Steppers voyageurs
    this.els.btnAdultsMinus.addEventListener('click', () => {
      if (this.adults > 1) {
        this.adults -= 1;
        this.els.adultsCount.textContent = String(this.adults);
      }
    });

    this.els.btnAdultsPlus.addEventListener('click', () => {
      if (this.adults < 12) {
        this.adults += 1;
        this.els.adultsCount.textContent = String(this.adults);
      }
    });

    this.els.btnChildrenMinus.addEventListener('click', () => {
      if (this.childrenAges.length > 0) {
        this.childrenAges.pop();
        this.renderChildrenAges();
        if (this.childrenAges.length === 0 && this.getTravelerProfile() === 'family') {
          this.setTravelerProfile(this.adults >= 2 ? 'couple' : 'solo', false);
        }
      }
    });

    this.els.btnChildrenPlus.addEventListener('click', () => {
      if (this.childrenAges.length < 8) {
        this.childrenAges.push(7); // âge par défaut 7 ans
        this.renderChildrenAges();
        this.setTravelerProfile('family', false);
      }
    });

    // Type de voyage (choix multiple : Seul, En couple, En famille, Entre amis, Petit groupe, En groupe, Voyage organisé)
    if (this.els.travelerProfileControl) {
      this.els.travelerProfileControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-profile]');
        if (!btn) return;
        const activeCount = this.els.travelerProfileControl.querySelectorAll('[data-profile].active').length;
        if (btn.classList.contains('active') && activeCount <= 1) return;
        btn.classList.toggle('active');
        const profile = btn.dataset.profile;
        if (btn.classList.contains('active')) {
          if (profile === 'family' && this.childrenAges.length === 0) {
            this.childrenAges = [7];
            this.renderChildrenAges();
          } else if (profile === 'solo' && activeCount === 0) {
            this.adults = 1;
            this.els.adultsCount.textContent = '1';
          }
        }
        this.updateTravelerProfileHint();
        this.updateLiveSummary();
      });
    }

    // Tempérament & niveau d'aventure
    if (this.els.adventureProfileControl) {
      this.els.adventureProfileControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-adventure]');
        if (!btn) return;
        this.setAdventureProfile(btn.dataset.adventure);
      });
    }

    // Cumul de plusieurs moyens de transport
    if (this.els.transportComboCheckboxes) {
      this.els.transportComboCheckboxes.addEventListener('change', (e) => {
        const boxes = Array.from(this.els.transportComboCheckboxes.querySelectorAll('input[type="checkbox"]'));
        if (boxes.filter((b) => b.checked).length === 0 && e.target.type === 'checkbox') {
          e.target.checked = true;
        }
        this.updateTransportComboHint();
      });
      this.updateTransportComboHint();
    }

    // Multi-sélection hébergements
    this.els.accommodationChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.choice-chip');
      if (!chip) return;
      chip.classList.toggle('active');
      // S'assure qu'au moins un choix reste actif
      const activeCount = this.els.accommodationChips.querySelectorAll('.choice-chip.active').length;
      if (activeCount === 0) {
        chip.classList.add('active');
      }
    });

    // Multi-sélection gamme / standing d'hôtels
    if (this.els.hotelStandingChips) {
      this.els.hotelStandingChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.choice-chip');
        if (!chip) return;
        chip.classList.toggle('active');
        const activeCount = this.els.hotelStandingChips.querySelectorAll('.choice-chip.active').length;
        if (activeCount === 0) {
          chip.classList.add('active');
        }
      });
    }

    // Multi-sélection options d'hébergement (optionnel : 0 ou plusieurs)
    if (this.els.accommodationOptionsChips) {
      this.els.accommodationOptionsChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.choice-chip');
        if (!chip) return;
        chip.classList.toggle('active');
      });
    }

    // Multi-sélection type de restauration
    if (this.els.diningStyleChips) {
      this.els.diningStyleChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.choice-chip');
        if (!chip) return;
        chip.classList.toggle('active');
        const activeCount = this.els.diningStyleChips.querySelectorAll('.choice-chip.active').length;
        if (activeCount === 0) {
          chip.classList.add('active');
        }
      });
    }

    // Attentes prioritaires du parcours
    if (this.els.tripExpectationsCheckboxes) {
      this.els.tripExpectationsCheckboxes.addEventListener('change', () => {
        this.updateTripExpectationsHint();
      });
      this.updateTripExpectationsHint();
    }

    // Contrôles segmentés Rythme & Budget
    this.bindSegmentedControl(this.els.paceControl);
    this.bindSegmentedControl(this.els.budgetControl);
    if (this.els.budgetControl) {
      this.els.budgetControl.addEventListener('click', () => {
        this.updateBudgetLevelHint();
      });
    }

    if (this.els.returnAirportModeControl) {
      this.els.returnAirportModeControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-return-mode]');
        if (!btn) return;
        this.setReturnAirportMode(btn.dataset.returnMode);
      });
    }

    if (this.els.flightStopsPrefControl) {
      this.els.flightStopsPrefControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-flight-stops]');
        if (!btn) return;
        this.setFlightStopsPref(btn.dataset.flightStops);
      });
    }

    if (this.els.flightCabinClassControl) {
      this.els.flightCabinClassControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cabin-class]');
        if (!btn) return;
        this.setFlightCabinClass(btn.dataset.cabinClass);
      });
    }

    if (this.els.planningDetailSlider) {
      this.els.planningDetailSlider.addEventListener('input', () => {
        this.setPlanningDetailLevel(Number(this.els.planningDetailSlider.value));
      });
      this.setPlanningDetailLevel(Number(this.els.planningDetailSlider.value) || 3);
    }

    if (this.els.localGuideControl) {
      this.els.localGuideControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-guide-mode]');
        if (!btn) return;
        this.setLocalGuideMode(btn.dataset.guideMode);
      });
    }

    if (this.els.hikingLevelControl) {
      this.els.hikingLevelControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-hiking]');
        if (!btn) return;
        this.setHikingLevel(btn.dataset.hiking);
      });
    }

    if (this.els.organizedTourFormatsControl) {
      this.els.organizedTourFormatsControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tour-format]');
        if (!btn) return;
        const activeCount = this.els.organizedTourFormatsControl.querySelectorAll('[data-tour-format].active').length;
        if (btn.classList.contains('active') && activeCount <= 1) return;
        btn.classList.toggle('active');
        this.updateLiveSummary();
      });
    }

    if (this.els.generationModeControl) {
      this.els.generationModeControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-gen-mode]');
        if (!btn) return;
        this.setGenerationMode(btn.dataset.genMode);
      });
    }

    // Soumission du formulaire
    this.els.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.clearErrors();
      if (typeof this.onSubmit === 'function') {
        this.onSubmit(this.getCriteria());
      }
    });

    // Mise à jour continue du bandeau récapitulatif dans le launchpad
    const refreshSummary = () => {
      this.isResetState = false;
      requestAnimationFrame(() => this.updateLiveSummary());
    };
    this.els.form.addEventListener('input', refreshSummary);
    this.els.form.addEventListener('change', refreshSummary);
    this.els.form.addEventListener('click', (e) => {
      if (e.target.closest('#btnResetTripForm')) return;
      if (e.target.closest('button, label, input')) {
        refreshSummary();
      }
    });
  }

  getPrepMode() {
    return this.prepMode === 'boss' ? 'boss' : 'magic';
  }

  setPrepMode(mode = 'magic') {
    const valid = mode === 'boss' ? 'boss' : 'magic';
    this.prepMode = valid;
    this.isResetState = false;
    if (this.els.prepModeTabs) {
      this.els.prepModeTabs.querySelectorAll('[data-prep-mode]').forEach((btn) => {
        const isAct = btn.dataset.prepMode === valid;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
    }
    if (this.els.form) {
      this.els.form.classList.toggle('prep-mode--magic', valid === 'magic');
      this.els.form.classList.toggle('prep-mode--boss', valid === 'boss');
    }
    if (valid === 'magic' && this.transportMode === 'other') {
      this.setTransportMode('flight', false);
    }
    this.updateLiveSummary();
  }

  getTravelerProfiles() {
    if (!this.els.travelerProfileControl) return ['couple'];
    const list = Array.from(
      this.els.travelerProfileControl.querySelectorAll('[data-profile].active')
    ).map((btn) => btn.dataset.profile);
    return list.length > 0 ? list : ['couple'];
  }

  getTravelerProfile() {
    return this.getTravelerProfiles()[0] || 'couple';
  }

  updateTravelerProfileHint() {
    if (!this.els.travelerProfileHint) return;
    const profiles = this.getTravelerProfiles();
    if (profiles.length === 1) {
      this.els.travelerProfileHint.textContent = TRAVELER_PROFILE_META[profiles[0]]?.hint || '';
    } else {
      const labels = profiles.map((p) => TRAVELER_PROFILE_META[p]?.label || p).join(' + ');
      this.els.travelerProfileHint.textContent = `Types de voyage sélectionnés : ${labels}.`;
    }
  }

  setTravelerProfile(profile = 'couple', syncTravelers = true) {
    const list = Array.isArray(profile) ? profile : [profile];
    this.setTravelerProfiles(list, syncTravelers);
  }

  setTravelerProfiles(profiles = ['couple'], syncTravelers = true) {
    const normalizedList = (Array.isArray(profiles) ? profiles : [profiles])
      .map((p) => (p === 'backpacker_m' || p === 'backpacker_f' ? 'solo' : p))
      .filter((p) => p in TRAVELER_PROFILE_META);
    const activeList = normalizedList.length > 0 ? normalizedList : ['couple'];

    if (this.els.travelerProfileControl) {
      this.els.travelerProfileControl.querySelectorAll('[data-profile]').forEach((btn) => {
        btn.classList.toggle('active', activeList.includes(btn.dataset.profile));
      });
    }
    this.updateTravelerProfileHint();

    if (!syncTravelers) return;
    const primary = activeList[0];
    if (activeList.includes('family')) {
      if (this.adults < 2) {
        this.adults = 2;
        this.els.adultsCount.textContent = '2';
      }
      if (this.childrenAges.length === 0) {
        this.childrenAges = [7];
        this.renderChildrenAges();
      }
    } else if (primary === 'couple') {
      this.adults = 2;
      this.els.adultsCount.textContent = '2';
      this.childrenAges = [];
      this.renderChildrenAges();
    } else if (primary === 'solo') {
      this.adults = 1;
      this.els.adultsCount.textContent = '1';
      this.childrenAges = [];
      this.renderChildrenAges();
    } else if (primary === 'friends' || primary === 'small_group') {
      if (this.adults < 3) {
        this.adults = 3;
        this.els.adultsCount.textContent = '3';
      }
      this.childrenAges = [];
      this.renderChildrenAges();
    }
  }

  getAdventureProfile() {
    return this.els.adventureProfileControl?.querySelector('[data-adventure].active')?.dataset.adventure || 'balanced';
  }

  setAdventureProfile(level = 'balanced') {
    const valid = level in ADVENTURE_PROFILE_META ? level : 'balanced';
    if (this.els.adventureProfileControl) {
      this.els.adventureProfileControl.querySelectorAll('[data-adventure]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.adventure === valid);
      });
    }
    if (this.els.adventureProfileHint) {
      this.els.adventureProfileHint.textContent = ADVENTURE_PROFILE_META[valid].hint;
    }
  }

  getHikingLevel() {
    return this.els.hikingLevelControl?.querySelector('[data-hiking].active')?.dataset.hiking || 'moderate';
  }

  getOrganizedTourFormats() {
    if (!this.els.organizedTourFormatsControl) {
      return ['private', 'small_group', 'group', 'self_drive', 'adventure'];
    }
    const list = Array.from(
      this.els.organizedTourFormatsControl.querySelectorAll('[data-tour-format].active')
    ).map((b) => b.dataset.tourFormat);
    return list.length > 0 ? list : ['private', 'small_group', 'group', 'self_drive', 'adventure'];
  }

  setOrganizedTourFormats(formats = ['private', 'small_group', 'group', 'self_drive', 'adventure']) {
    if (!this.els.organizedTourFormatsControl) return;
    const target = Array.isArray(formats) && formats.length > 0
      ? formats
      : ['private', 'small_group', 'group', 'self_drive', 'adventure'];
    this.els.organizedTourFormatsControl.querySelectorAll('[data-tour-format]').forEach((btn) => {
      btn.classList.toggle('active', target.includes(btn.dataset.tourFormat));
    });
  }

  setHikingLevel(level = 'moderate') {
    const valid = level in HIKING_LEVEL_META ? level : 'moderate';
    if (this.els.hikingLevelControl) {
      this.els.hikingLevelControl.querySelectorAll('[data-hiking]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.hiking === valid);
      });
    }
    if (this.els.hikingLevelHint) {
      this.els.hikingLevelHint.textContent = HIKING_LEVEL_META[valid].hint;
    }
  }

  getGenerationMode() {
    return this.els.generationModeControl?.querySelector('[data-gen-mode].active')?.dataset.genMode || 'all_at_once';
  }

  getSelectedPrimaryTransports() {
    if (!this.els.transportModeControl) return [this.transportMode || 'flight'];
    const active = Array.from(
      this.els.transportModeControl.querySelectorAll('[data-transport].active')
    ).map((b) => b.dataset.transport);
    return active.length > 0 ? active : ['flight'];
  }

  togglePrimaryTransportMode(mode) {
    const valid = mode in TRANSPORT_PRESETS ? mode : 'flight';
    if (valid === 'other' || valid === 'cruise') {
      this.setSelectedPrimaryTransports([valid], true);
      return;
    }
    const current = this.getSelectedPrimaryTransports().filter((m) => m !== 'other' && m !== 'cruise');
    const exists = current.includes(valid);
    let next;
    if (exists) {
      if (current.length <= 1) return; // garde au moins 1 transport actif
      next = current.filter((m) => m !== valid);
    } else {
      next = [...current, valid];
    }
    this.setSelectedPrimaryTransports(next, true);
  }

  setSelectedPrimaryTransports(modes = ['flight'], syncCombo = true) {
    const clean = (Array.isArray(modes) ? modes : [modes])
      .map((m) => (m === 'mixed' ? 'other' : m))
      .filter((m) => m in TRANSPORT_PRESETS);
    const activeModes = clean.length > 0 ? clean : ['flight'];

    this.els.transportModeControl?.querySelectorAll('[data-transport]').forEach((btn) => {
      btn.classList.toggle('active', activeModes.includes(btn.dataset.transport));
    });

    if (activeModes.includes('other')) {
      this.transportMode = 'other';
    } else if (activeModes.includes('cruise')) {
      this.transportMode = 'cruise';
    } else if (activeModes.length === 1) {
      this.transportMode = activeModes[0];
    } else if (activeModes.includes('flight')) {
      this.transportMode = 'flight';
    } else {
      this.transportMode = activeModes[0];
    }

    this.syncTransportPanelsVisibility(activeModes);

    if (syncCombo && this.els.transportComboCheckboxes) {
      const boxes = Array.from(this.els.transportComboCheckboxes.querySelectorAll('input[type="checkbox"]'));
      boxes.forEach((b) => {
        if (b.value === 'flight') b.checked = activeModes.includes('flight');
        if (b.value === 'train') b.checked = activeModes.includes('train');
        if (b.value === 'car') b.checked = activeModes.includes('car');
        if (b.value === 'ferry') b.checked = activeModes.includes('cruise');
      });
      if (!boxes.some((b) => b.checked)) {
        const fallback = boxes.find((b) => b.value === 'flight');
        if (fallback) fallback.checked = true;
      }
      this.updateTransportComboHint();
    }
    this.updateLiveSummary();
  }

  getCarUsageMode() {
    return this.els.carUsageControl?.querySelector('[data-car-usage].active')?.dataset.carUsage === 'rental'
      ? 'rental'
      : 'personal';
  }

  setCarUsageMode(mode = 'personal') {
    const valid = mode === 'rental' ? 'rental' : 'personal';
    if (this.els.carUsageControl) {
      this.els.carUsageControl.querySelectorAll('[data-car-usage]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.carUsage === valid);
      });
    }
    if (this.els.carRentalCityWrapper) {
      this.els.carRentalCityWrapper.hidden = valid !== 'rental';
    }
    if (valid === 'rental' && this.els.inputCarRentalCity && !this.els.inputCarRentalCity.value.trim()) {
      this.els.inputCarRentalCity.value = this.els.homeCity?.value.trim() || '';
    }
  }

  syncTransportPanelsVisibility(activeModes = this.getSelectedPrimaryTransports()) {
    const isOther = activeModes.includes('other');
    const hasFlight = !isOther && activeModes.includes('flight');
    const hasTrain = !isOther && activeModes.includes('train');
    const hasCar = !isOther && activeModes.includes('car');

    if (this.els.transportStandardFields) {
      this.els.transportStandardFields.hidden = isOther;
    }
    if (this.els.otherTransportFieldGroup) {
      this.els.otherTransportFieldGroup.hidden = !isOther;
    }
    if (this.els.flightAirportPanel) {
      this.els.flightAirportPanel.hidden = !hasFlight;
    }
    if (this.els.originAirport) {
      this.els.originAirport.required = hasFlight;
    }
    if (this.els.trainStationPanel) {
      this.els.trainStationPanel.hidden = !hasTrain;
    }
    if (this.els.carRentalPanel) {
      this.els.carRentalPanel.hidden = !hasCar;
    }
    if (this.els.carArrivalFieldGroup) {
      this.els.carArrivalFieldGroup.hidden = !hasCar;
    }
    this.setCarUsageMode(this.getCarUsageMode());
    if (hasFlight) {
      this.refreshNearbyAirports(false);
    }
    if (hasTrain) {
      this.refreshNearbyTrainStations(!this.els.inputTrainStation?.value.trim());
    }
    if (hasCar && this.getCarUsageMode() === 'rental' && this.els.inputCarRentalCity && !this.els.inputCarRentalCity.value.trim()) {
      this.els.inputCarRentalCity.value = this.els.homeCity?.value.trim() || '';
    }
  }

  async refreshNearbyTrainStations(autoSelectClosest = false) {
    const homeCity = this.els.homeCity?.value.trim() || '';
    const knownCity = HOME_CITIES.find((c) => c.name.toLowerCase() === homeCity.toLowerCase());
    let coords = knownCity ? { lat: knownCity.lat, lng: knownCity.lng, name: knownCity.name } : null;
    if (!coords && homeCity.length >= 2) {
      coords = await geocodeHomeCityAsync(homeCity);
    }
    if (!coords) return;
    this.homeCoords = { lat: coords.lat, lng: coords.lng, label: coords.name || homeCity, city: coords.city || '' };

    const nearest = FRENCH_TGV_STATIONS
      .map((st) => ({ ...st, distanceKm: Math.round(haversineKmForm(coords.lat, coords.lng, st.lat, st.lng)) }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 4);

    if (this.els.quickTrainStations) {
      this.els.quickTrainStations.innerHTML = nearest
        .map((st) => `<button type="button" class="mini-chip" data-station="${escapeHtml(st.name)}">${escapeHtml(st.name)} (${st.distanceKm} km)</button>`)
        .join('');
    }
    if (autoSelectClosest && nearest[0] && this.els.inputTrainStation) {
      this.els.inputTrainStation.value = nearest[0].name;
    }
    if (this.els.trainStationMeta && nearest[0]) {
      this.els.trainStationMeta.textContent = `Gare TGV la plus proche détectée : ${nearest[0].name} (~${nearest[0].distanceKm} km) — incluse automatiquement dans la recherche.`;
    }
    this.syncTrainQuickChips();
  }

  syncTrainQuickChips() {
    if (!this.els.quickTrainStations || !this.els.inputTrainStation) return;
    const cur = this.els.inputTrainStation.value.trim().toLowerCase();
    this.els.quickTrainStations.querySelectorAll('[data-station]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.station.toLowerCase() === cur);
    });
  }

  setGenerationMode(mode = 'all_at_once') {
    const valid = mode === 'two_step' ? 'two_step' : 'all_at_once';
    if (this.els.generationModeControl) {
      this.els.generationModeControl.querySelectorAll('[data-gen-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.genMode === valid);
      });
    }
    if (this.els.generationModeHint) {
      this.els.generationModeHint.textContent =
        valid === 'two_step'
          ? '2 échanges plus courts et plus fiables : d\'abord l\'aperçu des 3 circuits (carte, étapes, budget), puis le détail jour par jour uniquement pour le circuit choisi.'
          : '1 seul échange avec votre IA, mais réponse plus longue (3 circuits complets générés d\'un coup).';
    }
    this.updateLiveSummary();
  }

  getSelectedTransportModes() {
    if (this.transportMode === 'other') {
      return ['other'];
    }
    if (!this.els.transportComboCheckboxes) {
      return [this.transportMode === 'cruise' ? 'ferry' : this.transportMode];
    }
    const checked = Array.from(this.els.transportComboCheckboxes.querySelectorAll('input[type="checkbox"]:checked')).map((b) => b.value);
    return checked.length > 0 ? checked : [this.transportMode === 'cruise' ? 'ferry' : this.transportMode];
  }

  updateTransportComboHint() {
    if (!this.els.transportComboHint) return;
    const selected = this.getSelectedTransportModes();
    const names = selected.map((k) => TRANSPORT_COMBO_LABELS[k] || k);
    if (selected.length <= 1) {
      this.els.transportComboHint.textContent = `1 moyen de transport sélectionné : ${names[0] || 'Avion'}. Cochez-en d'autres pour les combiner.`;
    } else {
      this.els.transportComboHint.textContent = `${selected.length} moyens de transport cumulés : ${names.join(' + ')} — tous détaillés dans l'onglet 4. Transport.`;
    }
  }

  updateLiveSummary() {
    if (!this.els.prepLiveSummary) return;
    if (this.isResetState) {
      this.els.prepLiveSummary.textContent = 'Critères réinitialisés — choisissez votre destination pour démarrer';
      return;
    }

    const c = this.getCriteria();
    const dest = c.destination || 'Destination à choisir';
    const profileLabels = (c.travelerProfiles || [c.travelerProfile])
      .map((p) => TRAVELER_PROFILE_META[p]?.label || p)
      .filter(Boolean);
    const profileLabel = profileLabels.length > 0 ? profileLabels.join(' + ') : 'En couple';
    const travelers = `${c.adults} adulte${c.adults > 1 ? 's' : ''}${c.childrenAges.length > 0 ? ` + ${c.childrenAges.length} enfant${c.childrenAges.length > 1 ? 's' : ''}` : ''}`;

    const parts = [dest, c.durationDays > 0 ? `${c.durationDays} jour${c.durationDays > 1 ? 's' : ''}` : 'Durée à définir', `${profileLabel} (${travelers})`];

    const primaryModes = this.getSelectedPrimaryTransports();
    const modeBadges = primaryModes.map((m) => (m === 'flight' ? '✈️ Avion' : m === 'train' ? '🚆 Train' : m === 'car' ? '🚗 Voiture' : m === 'cruise' ? '⛴️ Croisière' : 'Autre'));
    parts.push(modeBadges.join(' + '));

    if (primaryModes.includes('flight')) {
      const originShort = c.originIata || c.originLabel || c.homeCity;
      if (originShort) parts.push(`Aéroport ${originShort}`);
    }
    if (primaryModes.includes('train') && c.trainDepartureStation) {
      parts.push(`Gare ${c.trainDepartureStation}`);
    }
    if (primaryModes.includes('car')) {
      if (c.carUsageMode === 'rental') {
        parts.push(c.carRentalCity ? `Voiture de location (${c.carRentalCity})` : 'Voiture de location');
      } else {
        parts.push('Voiture personnelle');
      }
    }

    if (c.budgetCapEur) {
      parts.push(`Budget ${c.budgetLevel} (≤ ${Number(c.budgetCapEur).toLocaleString('fr-FR')} €)`);
    } else if (c.budgetLevel) {
      parts.push(`Budget ${c.budgetLevel}`);
    }

    if (this.prepMode === 'boss') {
      const comboNames = (c.transportModes || []).map((k) => TRANSPORT_COMBO_LABELS[k] || k);
      const modeText =
        c.transportMode === 'other'
          ? (c.otherTransportDescription ? `Autre : ${c.otherTransportDescription.slice(0, 40)}${c.otherTransportDescription.length > 40 ? '…' : ''}` : 'Autre transport')
          : (comboNames.length > 0 ? comboNames.join(' + ') : 'Avion');
      if (modeText && !modeBadges.join(' + ').includes(modeText)) {
        parts.push(modeText);
      }

      if (c.adventureProfile && c.adventureProfile !== 'balanced') {
        parts.push(ADVENTURE_PROFILE_META[c.adventureProfile]?.label || '');
      }
      if (c.hotelStandings?.[0]) {
        const accomOpts = c.accommodationOptions?.length ? ` (${c.accommodationOptions.join(', ')})` : '';
        parts.push(`${c.hotelStandings.slice(0, 2).join(', ')}${accomOpts}`);
      }
      if (c.diningStyles?.[0]) {
        parts.push(c.diningStyles[0]);
      }
      if (c.hikingLevel && c.hikingLevel !== 'moderate') {
        parts.push(HIKING_LEVEL_META[c.hikingLevel]?.shortLabel || '');
      }
      if (c.tripExpectations?.length > 0) {
        parts.push(`${c.tripExpectations.length} priorité${c.tripExpectations.length > 1 ? 's' : ''}`);
      }
      if (c.ecoResponsible) {
        parts.push('🌿 Éco');
      }
    } else {
      parts.push('✨ Magie IA');
    }

    parts.push(c.generationMode === 'two_step' ? '⚡ En 2 temps' : '📦 3 d\'un coup');
    this.els.prepLiveSummary.textContent = parts.filter(Boolean).join(' • ');

    if (this.els.formCoherenceWarning) {
      const wishesLower = String(c.customWishes || '').toLowerCase();
      const mentionsGuide = /\b(guide|chauffeur[- ]guide|accompagnateur)\b/.test(wishesLower) && !/\bsans guide\b/.test(wishesLower);
      if (c.localGuideMode === 'none' && mentionsGuide) {
        this.els.formCoherenceWarning.hidden = false;
        this.els.formCoherenceWarning.textContent =
          '⚠️ Attention : « Sans guide » est sélectionné à l\'étape 4, alors que vos envies mentionnent un guide. Pensez à ajuster l\'option « Guide sur place » si vous souhaitez un accompagnement.';
      } else {
        this.els.formCoherenceWarning.hidden = true;
        this.els.formCoherenceWarning.textContent = '';
      }
    }
  }

  updateBudgetLevelHint() {
    if (!this.els.budgetLevelHint || !this.els.budgetControl) return;
    const active = this.els.budgetControl.querySelector('.seg-btn.active')?.dataset.budget || 'Moyen';
    this.els.budgetLevelHint.textContent = BUDGET_LEVEL_HINTS[active] || BUDGET_LEVEL_HINTS.Moyen;
  }

  updateTripExpectationsHint() {
    if (!this.els.tripExpectationsHint || !this.els.tripExpectationsCheckboxes) return;
    const checkedCount = this.els.tripExpectationsCheckboxes.querySelectorAll('input[type="checkbox"]:checked').length;
    if (this.els.chkMagicOpere?.checked || checkedCount === 0) {
      this.els.tripExpectationsHint.textContent =
        'Mode carte blanche activé : l\'assistant choisira librement les plus belles expériences du pays.';
    } else {
      this.els.tripExpectationsHint.textContent =
        `${checkedCount} priorité${checkedCount > 1 ? 's' : ''} sélectionnée${checkedCount > 1 ? 's' : ''} : elles guideront en priorité la construction des 3 circuits.`;
    }
  }

  setPlanningDetailLevel(level = 3) {
    const val = Math.max(1, Math.min(5, Number(level) || 3));
    if (this.els.planningDetailSlider) {
      this.els.planningDetailSlider.value = String(val);
    }
    const meta = {
      1: { label: '1/5 • Journée libre', hint: 'Très libre : juste l\'étape du soir et 1–2 idées facultatives, sans aucun horaire.' },
      2: { label: '2/5 • Souple', hint: '2 grandes idées par jour (matin et après-midi) avec de larges plages de liberté.' },
      3: { label: '3/5 • Équilibré', hint: '2 à 3 visites clés par jour avec du temps libre pour flâner.' },
      4: { label: '4/5 • Bien rempli', hint: 'Programme structuré matin, midi, après-midi et soir avec durées indicatives.' },
      5: { label: '5/5 • Très détaillé', hint: 'Planning complet créneau par créneau (horaires, durées, adresses et enchaînements).' }
    }[val];

    if (this.els.planningDetailLabel) {
      this.els.planningDetailLabel.textContent = meta.label;
    }
    if (this.els.planningDetailHint) {
      this.els.planningDetailHint.textContent = meta.hint;
    }
  }

  setLocalGuideMode(mode = 'none') {
    const valid = mode === 'optional' || mode === 'dedicated' ? mode : 'none';
    if (this.els.localGuideControl) {
      this.els.localGuideControl.querySelectorAll('[data-guide-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.guideMode === valid);
      });
    }
    if (this.els.localGuideHint) {
      this.els.localGuideHint.textContent =
        valid === 'dedicated'
          ? 'Guide privé (ou guide-chauffeur francophone) sur le séjour avec estimation de son coût dans le budget.'
          : valid === 'optional'
            ? 'Guide local francophone ou visite guidée recommandée sur les sites majeurs (avec prestataires et tarifs).'
            : 'Découverte 100 % en autonomie (sauf sites où un guide officiel est obligatoire).';
    }
  }

  setReturnAirportMode(mode = 'auto') {
    const valid = mode === 'same' || mode === 'different' ? mode : 'auto';
    if (this.els.returnAirportModeControl) {
      this.els.returnAirportModeControl.querySelectorAll('[data-return-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.returnMode === valid);
      });
    }
    if (this.els.flightReturnModeHint) {
      this.els.flightReturnModeHint.textContent =
        valid === 'same'
          ? 'Aller-Retour obligatoire depuis le même aéroport (circuit en boucle, pas de frais d\'abandon pour la location de voiture).'
          : valid === 'different'
            ? 'Vol multi-destinations (Open-Jaw) privilégié : arrivée dans une ville, retour depuis un autre aéroport pour éviter de revenir sur vos pas.'
            : 'L\'assistant choisit librement entre un Aller-Retour classique ou un vol multi-destinations selon le circuit.';
    }
  }

  setFlightStopsPref(stops = 'any') {
    const valid = ['any', 'direct', 'one_stop', 'two_plus_stops'].includes(stops) ? stops : 'any';
    if (this.els.flightStopsPrefControl) {
      this.els.flightStopsPrefControl.querySelectorAll('[data-flight-stops]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.flightStops === valid);
      });
    }
  }

  setFlightCabinClass(cabin = 'economy') {
    const valid = ['economy', 'premium_economy', 'business', 'first'].includes(cabin) ? cabin : 'economy';
    if (this.els.flightCabinClassControl) {
      this.els.flightCabinClassControl.querySelectorAll('[data-cabin-class]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cabinClass === valid);
      });
    }
  }

  bindSegmentedControl(container) {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      container.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  }

  setTransportMode(mode, resetOriginToDefault = false) {
    const normalizedMode = mode === 'mixed' ? 'other' : mode;
    this.setSelectedPrimaryTransports([normalizedMode], true);
    if (resetOriginToDefault && this.els.originAirport) {
      const preset = TRANSPORT_PRESETS[normalizedMode] || TRANSPORT_PRESETS.flight;
      this.els.originAirport.value = preset.defaultValue;
    }
  }

  syncRadiusChips() {
    if (!this.els.quickRadiusChips) return;
    const val = String(this.els.maxAirportDistance?.value || '');
    this.els.quickRadiusChips.querySelectorAll('[data-radius]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.radius === val);
    });
  }

  /**
   * Calcule les aéroports accessibles dans le rayon autour de la ville de résidence.
   * Si la commune n'est pas dans la liste rapide locale, géocode automatiquement
   * n'importe quelle commune française (api-adresse.data.gouv.fr) ou mondiale (Open-Meteo).
   */
  refreshNearbyAirports(autoSelectClosest = false) {
    if (this.transportMode !== 'flight' && this.transportMode !== 'mixed') return;

    const homeCity = this.els.homeCity?.value.trim() || '';
    const maxKm = Number(this.els.maxAirportDistance?.value) || 500;

    if (!homeCity) {
      this.nearbyAirports = [];
      if (this.els.nearbyAirportsMeta) {
        this.els.nearbyAirportsMeta.textContent = 'Indiquez votre ville ou commune pour détecter les aéroports proches.';
      }
      return;
    }

    // 1. Vérification instantanée dans la base locale + cache
    const localMatches = findAirportsWithinRadius(homeCity, maxKm);
    if (localMatches.length > 0) {
      clearTimeout(this.geocodeDebounceTimer);
      this.applyNearbyAirportsResult(localMatches, homeCity, maxKm, autoSelectClosest);
      return;
    }

    // 2. Géocodage dynamique debouncé (communes de France + monde)
    clearTimeout(this.geocodeDebounceTimer);
    if (this.els.nearbyAirportsMeta) {
      this.els.nearbyAirportsMeta.textContent = `Localisation de "${homeCity}" en cours…`;
    }

    const reqSeq = ++this.geocodeRequestSeq;
    this.geocodeDebounceTimer = setTimeout(async () => {
      const coords = await geocodeHomeCityAsync(homeCity);
      if (reqSeq !== this.geocodeRequestSeq) return; // saisie plus récente en cours

      if (!coords) {
        this.nearbyAirports = [];
        if (this.els.nearbyAirportsMeta) {
          this.els.nearbyAirportsMeta.textContent = `Ville "${homeCity}" introuvable — vérifiez l'orthographe ou saisissez une ville voisine.`;
        }
        return;
      }

      this.homeCoords = { lat: coords.lat, lng: coords.lng, label: coords.name || homeCity, city: coords.city || '' };
      const found = findAirportsWithinRadiusByCoords(coords, maxKm);
      this.applyNearbyAirportsResult(found, coords.name || homeCity, maxKm, autoSelectClosest);
    }, 320);
  }

  applyNearbyAirportsResult(found, displayCity, maxKm, autoSelectClosest) {
    this.nearbyAirports = found;

    if (found.length > 0) {
      if (this.els.nearbyAirportsMeta) {
        this.els.nearbyAirportsMeta.textContent = `${found.length} aéroport(s) dans un rayon de ${maxKm} km autour de ${displayCity} (comparés dans l'onglet Vols).`;
      }
      this.els.quickAirports.innerHTML = found
        .slice(0, 12)
        .map(
          (a) =>
            `<button type="button" class="mini-chip" data-iata="${a.iata}" data-value="${formatAirportLabel(a)}" title="${a.name} (~${a.distanceKm} km)">${a.iata} • ${escapeHtml(a.city || a.name)} (${a.distanceKm} km)</button>`
        )
        .join('');

      if (autoSelectClosest) {
        this.els.originAirport.value = formatAirportLabel(found[0]);
      }
    } else {
      if (this.els.nearbyAirportsMeta) {
        this.els.nearbyAirportsMeta.textContent = `Aucun aéroport à moins de ${maxKm} km de ${displayCity} — augmentez le rayon (ex : 350 ou 500 km).`;
      }
      const preset = TRANSPORT_PRESETS[this.transportMode] || TRANSPORT_PRESETS.flight;
      this.els.quickAirports.innerHTML = preset.chips
        .map(
          (c) =>
            `<button type="button" class="mini-chip" data-value="${c.value}" ${c.iata ? `data-iata="${c.iata}"` : ''}>${c.label}</button>`
        )
        .join('');
    }

    this.syncOriginQuickChips();
  }

  syncOriginQuickChips() {
    const raw = this.els.originAirport.value.trim();
    const iata = resolveAirportIata(raw);
    this.els.quickAirports.querySelectorAll('.mini-chip').forEach((chip) => {
      const matchIata = chip.dataset.iata && chip.dataset.iata === iata;
      const matchVal = chip.dataset.value && chip.dataset.value.toLowerCase() === raw.toLowerCase();
      chip.classList.toggle('active', Boolean(matchIata || matchVal));
    });
  }

  setDateMode(mode) {
    this.dateMode = mode;
    this.els.dateModeBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dateMode === mode);
    });
    this.els.durationWrapper.hidden = mode !== 'duration';
    this.els.endDateWrapper.hidden = mode !== 'range';
    this.updateDateSummary();
  }

  updateDateSummary() {
    const start = this.els.startDate.value;
    const end = this.els.endDate.value;
    const hasDuration = this.dateMode === 'duration' && Number(this.els.duration.value) > 0;
    if (!start || (this.dateMode === 'duration' ? !hasDuration : !end)) {
      this.els.dateSummaryMeta.textContent = 'Indiquez la durée ou la date de retour souhaitée.';
      this.updateMajorStopsMeta();
      return;
    }

    const effectiveEnd =
      this.dateMode === 'duration'
        ? addDaysToIso(start, Math.max(0, Number(this.els.duration.value) - 1))
        : end;
    const nights = diffDaysIso(start, effectiveEnd);
    const days = nights + 1;
    if (nights < 0) {
      this.els.dateSummaryMeta.textContent = 'La date de retour doit être postérieure au départ.';
      return;
    }

    if (this.dateMode === 'duration') {
      this.els.dateSummaryMeta.textContent = `Retour estimé le ${formatDateFr(effectiveEnd, true)} (${days} jour${days > 1 ? 's' : ''} / ${nights} nuit${nights > 1 ? 's' : ''})`;
    } else {
      this.els.dateSummaryMeta.textContent = `Durée du séjour : ${days} jour${days > 1 ? 's' : ''} (${nights} nuit${nights > 1 ? 's' : ''})`;
    }
    this.updateMajorStopsMeta();
  }

  renderMajorStops(focusLast = false) {
    if (!this.els.majorStopsList) return;
    if (this.majorStops.length === 0) {
      this.els.majorStopsList.innerHTML = '';
      this.updateMajorStopsMeta();
      return;
    }

    this.els.majorStopsList.innerHTML = this.majorStops
      .map(
        (stop, idx) => `
        <div class="major-stop-row" data-stop-index="${idx}">
          <input
            type="text"
            class="js-stop-city"
            data-stop-index="${idx}"
            value="${escapeHtml(stop.city)}"
            placeholder="Étape ${idx + 1} (ex : Kyoto, Serengeti, Nice...)"
            autocomplete="off"
          />
          <div class="major-stop-days-wrap" title="Nombre de jours souhaité sur place (laisser vide = auto)">
            <input
              type="number"
              class="js-stop-days"
              data-stop-index="${idx}"
              min="1"
              max="30"
              value="${escapeHtml(stop.days)}"
              placeholder="Auto"
            />
            <span class="major-stop-days-unit">j</span>
          </div>
          <button type="button" class="major-stop-remove js-stop-remove" data-stop-index="${idx}" aria-label="Supprimer cette étape">&times;</button>
        </div>
      `
      )
      .join('');

    this.els.majorStopsList.querySelectorAll('.js-stop-city').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.stopIndex);
        this.majorStops[idx].city = e.target.value;
        this.updateMajorStopsMeta();
      });
    });

    this.els.majorStopsList.querySelectorAll('.js-stop-days').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.stopIndex);
        this.majorStops[idx].days = e.target.value;
        this.updateMajorStopsMeta();
      });
    });

    this.els.majorStopsList.querySelectorAll('.js-stop-remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.stopIndex);
        this.majorStops.splice(idx, 1);
        this.renderMajorStops();
      });
    });

    if (focusLast) {
      const inputs = this.els.majorStopsList.querySelectorAll('.js-stop-city');
      const last = inputs[inputs.length - 1];
      if (last) last.focus();
    }

    this.updateMajorStopsMeta();
  }

  updateMajorStopsMeta() {
    if (!this.els.majorStopsMeta) return;
    const filled = this.majorStops.filter((s) => s.city.trim().length > 0);
    if (this.majorStops.length === 0) {
      this.els.majorStopsMeta.classList.remove('meta-warning');
      this.els.majorStopsMeta.textContent = 'Ajoutez autant d\'étapes que souhaité avec la durée sur place (en jours).';
      return;
    }

    const totalAssignedDays = this.majorStops.reduce((acc, s) => {
      const n = Number(s.days);
      return acc + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);

    const rawDur = Number(this.els.duration.value);
    const tripDuration = this.dateMode === 'duration'
      ? (Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0)
      : (this.els.startDate.value && this.els.endDate.value ? diffDaysIso(this.els.startDate.value, this.els.endDate.value) + 1 : 0);

    if (tripDuration > 0 && totalAssignedDays > tripDuration) {
      this.els.majorStopsMeta.classList.add('meta-warning');
      this.els.majorStopsMeta.textContent = `Attention : ${totalAssignedDays} j assignés aux étapes pour un séjour de ${tripDuration} j.`;
    } else {
      this.els.majorStopsMeta.classList.remove('meta-warning');
      this.els.majorStopsMeta.textContent =
        totalAssignedDays > 0 && tripDuration > 0
          ? `${filled.length} étape(s) • ${totalAssignedDays} j assignés sur ${tripDuration} j de voyage.`
          : `${filled.length} étape(s) renseignée(s) (durée répartie automatiquement).`;
    }
  }

  renderChildrenAges() {
    this.els.childrenCount.textContent = String(this.childrenAges.length);
    this.els.childrenAgesContainer.hidden = this.childrenAges.length === 0;

    if (this.childrenAges.length === 0) {
      this.els.childrenAgesGrid.innerHTML = '';
      return;
    }

    this.els.childrenAgesGrid.innerHTML = this.childrenAges
      .map((age, idx) => {
        const options = Array.from({ length: 18 }, (_, a) => {
          const label = a === 0 ? '< 1 an' : `${a} an${a > 1 ? 's' : ''}`;
          return `<option value="${a}" ${a === age ? 'selected' : ''}>${label}</option>`;
        }).join('');

        return `
          <div class="child-age-item">
            <label for="childAge_${idx}">Enfant ${idx + 1} (${getChildFlightCategory(age).split(' ')[0]})</label>
            <select id="childAge_${idx}" data-child-index="${idx}">
              ${options}
            </select>
          </div>
        `;
      })
      .join('');

    this.els.childrenAgesGrid.querySelectorAll('select').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.childIndex);
        this.childrenAges[idx] = Number(e.target.value);
        this.renderChildrenAges();
      });
    });
  }

  /**
   * Retourne l'objet structuré des critères du formulaire.
   */
  getCriteria() {
    const startDate = this.els.startDate.value;
    let endDate = this.els.endDate.value;
    const rawDur = Number(this.els.duration.value);
    let durationDays = Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : 0;

    if (this.dateMode === 'duration') {
      endDate = startDate && durationDays > 0 ? addDaysToIso(startDate, Math.max(0, durationDays - 1)) : '';
    } else if (startDate && endDate) {
      durationDays = diffDaysIso(startDate, endDate) + 1;
    } else {
      durationDays = 0;
    }

    const accommodations = Array.from(
      this.els.accommodationChips.querySelectorAll('.choice-chip.active')
    ).map((btn) => btn.dataset.accom);

    const hotelStandings = this.els.hotelStandingChips
      ? Array.from(this.els.hotelStandingChips.querySelectorAll('.choice-chip.active')).map((btn) => btn.dataset.standing)
      : ['Confort (3★)'];

    const accommodationOptions = this.els.accommodationOptionsChips
      ? Array.from(this.els.accommodationOptionsChips.querySelectorAll('.choice-chip.active')).map((btn) => btn.dataset.accomOpt)
      : [];

    const diningStyles = this.els.diningStyleChips
      ? Array.from(this.els.diningStyleChips.querySelectorAll('.choice-chip.active')).map((btn) => btn.dataset.dining)
      : ['Cuisine familiale / Bistrot'];

    const tripExpectations = this.els.tripExpectationsCheckboxes
      ? Array.from(this.els.tripExpectationsCheckboxes.querySelectorAll('input[type="checkbox"]:checked')).map((b) => b.value)
      : [];
    const magicOpere = this.prepMode === 'magic' || tripExpectations.length === 0;

    const pace = this.els.paceControl.querySelector('.seg-btn.active')?.dataset.pace || 'Équilibré';
    const budgetLevel = this.els.budgetControl.querySelector('.seg-btn.active')?.dataset.budget || 'Moyen';
    const rawCap = this.els.budgetCap.value.trim();

    const isOtherTransport = this.transportMode === 'other';
    const selectedPrimary = this.getSelectedPrimaryTransports();
    const hasFlight = !isOtherTransport && (selectedPrimary.includes('flight') || this.transportMode === 'flight');
    const otherTransportDescription = isOtherTransport ? (this.els.otherTransportInput?.value.trim() || '') : '';
    const homeCity = this.els.homeCity?.value.trim() || '';
    const trainStation = this.els.inputTrainStation?.value.trim() || '';
    const carUsageMode = this.getCarUsageMode();
    const carRentalCity = carUsageMode === 'rental' ? (this.els.inputCarRentalCity?.value.trim() || '') : '';

    // N'associe un aéroport (ex: LYS) que lorsque l'avion est sélectionné ; sinon utilise gare/ville de départ.
    let originLabel = '';
    let resolvedIata = '';
    if (!isOtherTransport) {
      if (hasFlight) {
        originLabel = this.els.originAirport.value.trim();
        resolvedIata = resolveAirportIata(originLabel);
      } else if (selectedPrimary.includes('train')) {
        originLabel = trainStation || homeCity;
      } else if (selectedPrimary.includes('car')) {
        originLabel = carRentalCity || homeCity;
      } else {
        originLabel = homeCity || this.els.originAirport.value.trim();
      }
    }

    const arrivalCity = this.transportMode === 'car' ? (this.els.carArrivalCity?.value.trim() || '') : '';
    const majorStops = this.majorStops
      .map((s) => ({
        city: s.city.trim(),
        days: s.days !== '' && Number(s.days) > 0 ? Math.round(Number(s.days)) : null
      }))
      .filter((s) => s.city.length > 0);

    const maxAirportDistanceKm = Number(this.els.maxAirportDistance?.value) || 500;
    const nearbyAirports =
      hasFlight
        ? (this.nearbyAirports.length > 0
            ? this.nearbyAirports
            : findAirportsWithinRadius(homeCity, maxAirportDistanceKm)
          ).slice(0, 8)
        : [];

    const returnAirportMode =
      this.els.returnAirportModeControl?.querySelector('[data-return-mode].active')?.dataset.returnMode || 'auto';
    const flightStopsFilter =
      this.els.flightStopsPrefControl?.querySelector('[data-flight-stops].active')?.dataset.flightStops || 'any';
    const flightCabinClass =
      this.els.flightCabinClassControl?.querySelector('[data-cabin-class].active')?.dataset.cabinClass || 'economy';
    const planningDetailLevel = Math.max(1, Math.min(5, Number(this.els.planningDetailSlider?.value) || 3));
    const localGuideMode =
      this.els.localGuideControl?.querySelector('[data-guide-mode].active')?.dataset.guideMode || 'none';

    const transportModes = this.getSelectedTransportModes();

    return {
      destination: this.els.destination.value.trim(),
      wishes: this.els.wishes.value.trim(),
      transportMode: this.transportMode,
      otherTransportDescription,
      transportModes,
      returnAirportMode,
      flightStopsFilter,
      flightCabinClass,
      planningDetailLevel,
      localGuideMode,
      ecoResponsible: Boolean(this.els.chkEcoResponsible?.checked),
      homeCity,
      homeCoords: this.homeCoords ? { ...this.homeCoords } : null,
      maxAirportDistanceKm,
      nearbyAirports,
      originIata: hasFlight ? resolvedIata : '',
      originLabel,
      arrivalCity,
      majorStops,
      dateMode: this.dateMode,
      startDate,
      endDate,
      durationDays,
      adults: this.adults,
      childrenAges: [...this.childrenAges],
      prepMode: this.getPrepMode(),
      travelerProfiles: this.getTravelerProfiles(),
      travelerProfile: this.getTravelerProfile(),
      adventureProfile: this.getAdventureProfile(),
      accommodations,
      hotelStandings: hotelStandings.length > 0 ? hotelStandings : ['Confort (3★)'],
      accommodationOptions,
      diningStyles: diningStyles.length > 0 ? diningStyles : ['Cuisine familiale / Bistrot'],
      hikingLevel: this.getHikingLevel(),
      magicOpere,
      tripExpectations,
      pace,
      budgetLevel,
      budgetCapEur: rawCap ? Number(rawCap) : null,
      compareMultiBudgets: true,
      generationMode: this.getGenerationMode(),
      selectedPrimaryTransports: this.getSelectedPrimaryTransports(),
      trainDepartureStation: this.els.inputTrainStation?.value.trim() || '',
      carUsageMode,
      carRentalCity,
      organizedTourFormats: this.getOrganizedTourFormats(),
      organizedBudgetScales: ['eco', 'mid', 'comfort', 'luxury', 'quote']
    };
  }

  /**
   * Pré-remplit le formulaire (ex: lors du chargement d'un voyage sauvegardé ou d'un exemple Démo).
   */
  applyCriteria(criteria) {
    if (!criteria) return;
    this.isResetState = false;
    if (Array.isArray(criteria.selectedPrimaryTransports) && criteria.selectedPrimaryTransports.length > 0) {
      this.setSelectedPrimaryTransports(criteria.selectedPrimaryTransports, false);
    } else if (criteria.transportMode) {
      this.setTransportMode(criteria.transportMode, false);
    } else {
      this.setSelectedPrimaryTransports(['flight'], false);
    }
    if (this.els.inputTrainStation) {
      this.els.inputTrainStation.value = criteria.trainDepartureStation || '';
    }
    this.setCarUsageMode(criteria.carUsageMode || (criteria.carRentalCity ? 'rental' : 'personal'));
    if (this.els.inputCarRentalCity) {
      this.els.inputCarRentalCity.value = criteria.carRentalCity || '';
      this._carCityManuallyEdited = Boolean(criteria.carRentalCity);
    }
    this.setReturnAirportMode(criteria.returnAirportMode || 'auto');
    this.setFlightStopsPref(criteria.flightStopsFilter || 'any');
    this.setFlightCabinClass(criteria.flightCabinClass || 'economy');
    if (this.els.otherTransportInput) {
      this.els.otherTransportInput.value = criteria.otherTransportDescription || '';
    }
    this.els.destination.value = criteria.destination || '';
    if (this.els.wishes) this.els.wishes.value = criteria.wishes || '';
    if (this.els.homeCity) {
      this.els.homeCity.value = criteria.homeCity || '';
      this.homeCoords = criteria.homeCoords || null;
    }
    if (this.els.maxAirportDistance) {
      this.els.maxAirportDistance.value = String(criteria.maxAirportDistanceKm || 500);
      this.syncRadiusChips();
    }
    this.refreshNearbyAirports(false);
    const restoredPrimary = this.getSelectedPrimaryTransports();
    const restoredHasFlight = restoredPrimary.includes('flight') || criteria.transportMode === 'flight';
    if (restoredHasFlight) {
      if (criteria.originLabel) {
        this.els.originAirport.value = criteria.originLabel;
        this.syncOriginQuickChips();
      } else if (criteria.originIata) {
        const airport = findAirportByIata(criteria.originIata);
        this.els.originAirport.value = formatAirportLabel(airport);
        this.syncOriginQuickChips();
      } else {
        this.els.originAirport.value = '';
        this.syncOriginQuickChips();
      }
    } else {
      if (
        this.els.inputTrainStation &&
        !this.els.inputTrainStation.value.trim() &&
        criteria.originLabel &&
        !/^[A-Z]{3}\s*[—-]/i.test(criteria.originLabel.trim())
      ) {
        this.els.inputTrainStation.value = criteria.originLabel;
      }
      this.syncOriginQuickChips();
    }
    if (this.els.carArrivalCity) {
      this.els.carArrivalCity.value = criteria.arrivalCity || '';
    }
    this.majorStops = Array.isArray(criteria.majorStops)
      ? criteria.majorStops.map((s) => ({
          city: s.city || '',
          days: s.days ? String(s.days) : ''
        }))
      : [];
    this.renderMajorStops();
    this.setDateMode(criteria.dateMode === 'range' ? 'range' : 'duration');
    if (criteria.startDate) this.els.startDate.value = criteria.startDate;
    if (criteria.durationDays) this.els.duration.value = criteria.durationDays;
    if (criteria.endDate) {
      this.els.endDate.value = criteria.endDate;
    } else if (criteria.startDate && criteria.durationDays) {
      this.els.endDate.value = addDaysToIso(criteria.startDate, Math.max(1, criteria.durationDays - 1));
    }

    const restoredAdults = Number.isInteger(criteria.adults) ? criteria.adults : 2;
    this.adults = restoredAdults;
    this.els.adultsCount.textContent = String(this.adults);
    this.childrenAges = Array.isArray(criteria.childrenAges) ? [...criteria.childrenAges] : [];
    this.renderChildrenAges();

    if (Array.isArray(criteria.travelerProfiles) && criteria.travelerProfiles.length > 0) {
      this.setTravelerProfiles(criteria.travelerProfiles, false);
    } else if (criteria.travelerProfile) {
      this.setTravelerProfiles([criteria.travelerProfile], false);
    } else if (Array.isArray(criteria.childrenAges) && criteria.childrenAges.length > 0) {
      this.setTravelerProfiles(['family'], false);
    } else if (criteria.adults === 1) {
      this.setTravelerProfiles(['solo'], false);
    } else {
      this.setTravelerProfiles(['couple'], false);
    }
    this.setPrepMode(criteria.prepMode || (criteria.magicOpere === false ? 'boss' : 'magic'));

    this.setAdventureProfile(criteria.adventureProfile || 'balanced');

    if (this.els.transportComboCheckboxes) {
      const savedModes =
        Array.isArray(criteria.transportModes) && criteria.transportModes.length > 0
          ? criteria.transportModes
          : [criteria.transportMode === 'cruise' ? 'ferry' : criteria.transportMode || 'flight'];
      this.els.transportComboCheckboxes.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        box.checked = savedModes.includes(box.value);
      });
      this.updateTransportComboHint();
    }

    if (Array.isArray(criteria.accommodations) && criteria.accommodations.length > 0) {
      const normalizedAccoms = criteria.accommodations.map((a) => (a === 'Hôtel confort / charme' ? 'Hôtel' : a));
      let matchedAny = false;
      this.els.accommodationChips.querySelectorAll('.choice-chip').forEach((chip) => {
        const isOn = normalizedAccoms.includes(chip.dataset.accom);
        chip.classList.toggle('active', isOn);
        if (isOn) matchedAny = true;
      });
      if (!matchedAny) {
        const first = this.els.accommodationChips.querySelector('.choice-chip');
        if (first) first.classList.add('active');
      }
    }

    if (this.els.hotelStandingChips) {
      const standings =
        Array.isArray(criteria.hotelStandings) && criteria.hotelStandings.length > 0
          ? criteria.hotelStandings
          : ['Confort (3★)'];
      let matchedStanding = false;
      this.els.hotelStandingChips.querySelectorAll('.choice-chip').forEach((chip) => {
        const isOn = standings.includes(chip.dataset.standing);
        chip.classList.toggle('active', isOn);
        if (isOn) matchedStanding = true;
      });
      if (!matchedStanding) {
        const def = this.els.hotelStandingChips.querySelector('[data-standing="Confort (3★)"]');
        if (def) def.classList.add('active');
      }
    }

    if (this.els.accommodationOptionsChips) {
      const opts = new Set(Array.isArray(criteria.accommodationOptions) ? criteria.accommodationOptions : []);
      const legacyStandings = Array.isArray(criteria.hotelStandings) ? criteria.hotelStandings : [];
      if (legacyStandings.includes('Écologique / Labellisé')) opts.add('Écologique');
      if (legacyStandings.includes('Insolite / Nature')) opts.add('Insolite');
      if (legacyStandings.includes('Tout-inclus / Spa')) opts.add('Spa');
      this.els.accommodationOptionsChips.querySelectorAll('.choice-chip').forEach((chip) => {
        chip.classList.toggle('active', opts.has(chip.dataset.accomOpt));
      });
    }

    if (this.els.diningStyleChips) {
      const dinings =
        Array.isArray(criteria.diningStyles) && criteria.diningStyles.length > 0
          ? criteria.diningStyles
          : ['Cuisine familiale / Bistrot'];
      let matchedDining = false;
      this.els.diningStyleChips.querySelectorAll('.choice-chip').forEach((chip) => {
        const isOn = dinings.includes(chip.dataset.dining);
        chip.classList.toggle('active', isOn);
        if (isOn) matchedDining = true;
      });
      if (!matchedDining) {
        const def = this.els.diningStyleChips.querySelector('[data-dining="Cuisine familiale / Bistrot"]');
        if (def) def.classList.add('active');
      }
    }

    if (this.els.tripExpectationsCheckboxes) {
      const savedExpectations = Array.isArray(criteria.tripExpectations) ? criteria.tripExpectations : [];
      const useMagic = this.prepMode === 'magic' || (criteria.magicOpere !== false && savedExpectations.length === 0);
      this.els.tripExpectationsCheckboxes.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        box.checked = !useMagic && savedExpectations.includes(box.value);
      });
      this.updateTripExpectationsHint();
    }

    if (criteria.pace) {
      this.els.paceControl.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.pace === criteria.pace);
      });
    }

    this.setPlanningDetailLevel(criteria.planningDetailLevel || 3);
    this.setLocalGuideMode(criteria.localGuideMode || 'none');
    this.setHikingLevel(criteria.hikingLevel || 'moderate');
    if (this.els.chkEcoResponsible) {
      this.els.chkEcoResponsible.checked = Boolean(criteria.ecoResponsible);
    }

    if (criteria.budgetLevel) {
      this.els.budgetControl.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.budget === criteria.budgetLevel);
      });
    }
    this.updateBudgetLevelHint();

    this.els.budgetCap.value = criteria.budgetCapEur ? String(criteria.budgetCapEur) : '';
    this.setGenerationMode(criteria.generationMode || 'all_at_once');
    this.setOrganizedTourFormats(criteria.organizedTourFormats);
    this.updateDateSummary();
    this.updateLiveSummary();
    this.clearErrors();
  }

  /**
   * Remet tous les critères du formulaire de préparation à leurs valeurs par défaut.
   */
  resetCriteria() {
    this.setTransportMode('flight', false);
    this.setReturnAirportMode('auto');
    this.setFlightStopsPref('any');
    this.setFlightCabinClass('economy');
    if (this.els.otherTransportInput) this.els.otherTransportInput.value = '';
    this.els.destination.value = '';
    if (this.els.wishes) this.els.wishes.value = '';
    if (this.els.homeCity) this.els.homeCity.value = '';
    this.homeCoords = null;
    if (this.els.maxAirportDistance) {
      this.els.maxAirportDistance.value = '500';
      this.syncRadiusChips();
    }
    this.refreshNearbyAirports(false);
    this.els.originAirport.value = '';
    this.syncOriginQuickChips();
    if (this.els.carArrivalCity) this.els.carArrivalCity.value = '';
    this.majorStops = [];
    this.renderMajorStops();
    this.setDateMode('duration');
    this.initDefaultDates();

    this.adults = 2;
    this.els.adultsCount.textContent = '2';
    this.childrenAges = [];
    this.renderChildrenAges();
    this.setTravelerProfiles(['couple'], false);
    this.setPrepMode('magic');
    this.setAdventureProfile('balanced');

    if (this.els.transportComboCheckboxes) {
      this.els.transportComboCheckboxes.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        box.checked = box.value === 'flight';
      });
      this.updateTransportComboHint();
    }

    if (this.els.accommodationChips) {
      let matched = false;
      this.els.accommodationChips.querySelectorAll('.choice-chip').forEach((chip) => {
        const isDefault = chip.dataset.accom === 'Hôtel';
        chip.classList.toggle('active', isDefault);
        if (isDefault) matched = true;
      });
      if (!matched) {
        const first = this.els.accommodationChips.querySelector('.choice-chip');
        if (first) first.classList.add('active');
      }
    }

    if (this.els.hotelStandingChips) {
      this.els.hotelStandingChips.querySelectorAll('.choice-chip').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.standing === 'Confort (3★)');
      });
    }

    if (this.els.accommodationOptionsChips) {
      this.els.accommodationOptionsChips.querySelectorAll('.choice-chip').forEach((chip) => {
        chip.classList.remove('active');
      });
    }

    if (this.els.diningStyleChips) {
      this.els.diningStyleChips.querySelectorAll('.choice-chip').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.dining === 'Cuisine familiale / Bistrot');
      });
    }

    if (this.els.tripExpectationsCheckboxes) {
      this.els.tripExpectationsCheckboxes.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        box.checked = false;
      });
      this.updateTripExpectationsHint();
    }

    if (this.els.paceControl) {
      this.els.paceControl.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.pace === 'Équilibré');
      });
    }
    this.setPlanningDetailLevel(3);
    this.setLocalGuideMode('none');
    this.setHikingLevel('moderate');
    if (this.els.chkEcoResponsible) this.els.chkEcoResponsible.checked = false;

    if (this.els.budgetControl) {
      this.els.budgetControl.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.budget === 'Moyen');
      });
    }
    this.updateBudgetLevelHint();
    this.els.budgetCap.value = '';
    this.setSelectedPrimaryTransports(['flight'], true);
    if (this.els.inputTrainStation) this.els.inputTrainStation.value = '';
    this.setCarUsageMode('personal');
    if (this.els.inputCarRentalCity) {
      this.els.inputCarRentalCity.value = '';
      this._carCityManuallyEdited = false;
    }
    this.setGenerationMode('all_at_once');
    this.setOrganizedTourFormats(['private', 'small_group', 'group', 'self_drive', 'adventure']);
    this.updateDateSummary();
    this.isResetState = true;
    this.updateLiveSummary();
    this.clearErrors();
  }

  showErrors(errors) {
    if (!errors || errors.length === 0) {
      this.clearErrors();
      return;
    }
    // Échappement des messages d'erreur pour prévenir toute injection HTML
    this.els.formErrorBox.innerHTML = errors.map((err) => `<div>• ${escapeHtml(err)}</div>`).join('');
    this.els.formErrorBox.hidden = false;
    this.els.formErrorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  clearErrors() {
    this.els.formErrorBox.hidden = true;
    this.els.formErrorBox.innerHTML = '';
  }

  setLoading(isLoading) {
    this.els.btnGenerate.disabled = isLoading;
    this.els.btnGenerateLabel.textContent = isLoading ? 'Génération en cours...' : 'Générer mes circuits';
  }
}
