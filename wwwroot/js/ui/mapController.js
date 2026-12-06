/**
 * Contrôleur de carte interactive Leaflet.js + OpenStreetMap / CartoDB Voyager.
 * Trace les étapes numérotées, les aéroports de départ/arrivée et l'itinéraire estimé.
 */

import { escapeHtml } from '../utils/formatters.js';

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const OSRM_ROUTE_CACHE = new Map();

// Principales gares ferroviaires pour ancrer précisément les trajets en train sur les vraies gares
const KNOWN_TRAIN_STATIONS = [
  { name: 'Le Creusot TGV', city: 'Le Creusot', lat: 46.7647, lng: 4.4981 },
  { name: 'Mâcon Loché TGV', city: 'Mâcon', lat: 46.2836, lng: 4.7839 },
  { name: 'Lyon Part-Dieu', city: 'Lyon', lat: 45.7606, lng: 4.8594 },
  { name: 'Lyon Perrache', city: 'Lyon', lat: 45.7485, lng: 4.8258 },
  { name: 'Lyon Saint-Exupéry TGV', city: 'Lyon', lat: 45.7211, lng: 5.0750 },
  { name: 'Dijon-Ville', city: 'Dijon', lat: 47.3233, lng: 5.0272 },
  { name: 'Paris Gare de Lyon', city: 'Paris', lat: 48.8443, lng: 2.3744 },
  { name: 'Paris Montparnasse', city: 'Paris', lat: 48.8414, lng: 2.3204 },
  { name: 'Paris Gare du Nord', city: 'Paris', lat: 48.8809, lng: 2.3553 },
  { name: 'Paris Gare de l\'Est', city: 'Paris', lat: 48.8763, lng: 2.3584 },
  { name: 'Paris Austerlitz', city: 'Paris', lat: 48.8422, lng: 2.3649 },
  { name: 'Paris Saint-Lazare', city: 'Paris', lat: 48.8764, lng: 2.3253 },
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
  { name: 'Nice-Ville', city: 'Nice', lat: 43.7047, lng: 7.2619 },
  { name: 'Montpellier Saint-Roch', city: 'Montpellier', lat: 43.6047, lng: 3.8806 },
  { name: 'Clermont-Ferrand', city: 'Clermont-Ferrand', lat: 45.7789, lng: 3.1008 },
  { name: 'Besançon Franche-Comté TGV', city: 'Besançon', lat: 47.3072, lng: 5.9536 },
  { name: 'Bruxelles-Midi', city: 'Bruxelles', lat: 50.8357, lng: 4.3365 },
  { name: 'Londres St Pancras', city: 'Londres', lat: 51.5319, lng: -0.1263 },
  { name: 'Milan Centrale', city: 'Milan', lat: 45.4860, lng: 9.2041 },
  { name: 'Barcelone Sants', city: 'Barcelone', lat: 41.3792, lng: 2.1401 }
];

function normalizeMapText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findStationCoordsByText(text, fallbackLatLng = null) {
  const norm = normalizeMapText(text);
  if (!norm) return null;

  // 1. Correspondance directe sur le nom complet de la gare (ex: "Le Creusot TGV", "Paris Gare de Lyon")
  for (const st of KNOWN_TRAIN_STATIONS) {
    const stNorm = normalizeMapText(st.name);
    if (norm.includes(stNorm) || stNorm.includes(norm)) {
      return st;
    }
  }

  // 2. Correspondance par ville (en privilégiant la gare la plus proche de fallbackLatLng si plusieurs gares existent)
  const candidates = KNOWN_TRAIN_STATIONS.filter((st) => {
    const cityNorm = normalizeMapText(st.city);
    return cityNorm && norm.includes(cityNorm);
  });
  if (candidates.length === 0) return null;
  if (candidates.length === 1 || !fallbackLatLng) return candidates[0];

  return candidates.slice().sort(
    (a, b) => haversineKm(fallbackLatLng, [a.lat, a.lng]) - haversineKm(fallbackLatLng, [b.lat, b.lng])
  )[0];
}

function classifySegmentMode(fromDay, toDay, distKm) {
  const mode = String(toDay?.transferFromPrev?.mode || '').trim().toLowerCase();
  if (mode === 'car' || mode === 'road' || mode === 'drive' || mode === 'van') return 'road';
  if (mode === 'train' || mode === 'rail' || mode === 'tgv') return 'train';
  if (mode === 'flight' || mode === 'plane' || mode === 'air') return 'flight';
  if (mode === 'ferry' || mode === 'boat' || mode === 'cruise') return 'ferry';
  if (mode === 'bus' || mode === 'coach') return 'bus';
  if (mode === 'bike' || mode === 'cycling') return 'bike';
  if (mode === 'walk' || mode === 'foot') return 'walk';

  // N'analyse que le libellé de transfert et le temps de trajet (jamais le titre du jour pour éviter les faux positifs)
  const text = `${toDay?.transferFromPrev?.label || ''} ${toDay?.travelTime || ''}`.toLowerCase();
  if (/\b(vol|avion|aérien|aerien)\b/.test(text) || distKm > 1500) {
    return 'flight';
  }
  if (/\b(tgv|train|shinkansen|eurostar|thalys|ferroviaire|ter|intercités|intercites)\b/.test(text)) {
    return 'train';
  }
  if (/\b(ferry|bateau|traversée|traversee|croisière|croisiere|navire)\b/.test(text)) {
    return 'ferry';
  }
  if (/\b(bus|autocar|navette)\b/.test(text)) {
    return 'bus';
  }
  if (/\b(vélo|velo|vtt|cyclable|bicyclette)\b/.test(text)) {
    return 'bike';
  }
  return 'road';
}

function getSegmentModeMeta(segMode, fallbackColor = '#0284c7') {
  switch (segMode) {
    case 'flight':
      return { icon: '✈️', label: 'Vol', color: '#e86a50' };
    case 'train':
      return { icon: '🚆', label: 'Train / TGV', color: '#6d28d9' };
    case 'ferry':
      return { icon: '⛴️', label: 'Bateau', color: '#0369a1' };
    case 'bus':
      return { icon: '🚌', label: 'Bus', color: '#d97706' };
    case 'bike':
      return { icon: '🚲', label: 'Vélo', color: '#15803d' };
    case 'walk':
      return { icon: '🥾', label: 'Marche', color: '#16a34a' };
    default:
      return { icon: '🚗', label: 'Voiture / Route', color: fallbackColor || '#0284c7' };
  }
}

function buildCurvedArcCoords(from, to, steps = 28) {
  const lat1 = from[0];
  const lng1 = from[1];
  const lat2 = to[0];
  const lng2 = to[1];
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.hypot(dLat, dLng) || 1;
  // Courbure proportionnelle à la distance (perpendiculaire au segment)
  const curveOffset = Math.min(4.5, dist * 0.18);
  const nx = -dLng / dist;
  const ny = dLat / dist;
  const midLat = (lat1 + lat2) / 2 + nx * curveOffset;
  const midLng = (lng1 + lng2) / 2 + ny * curveOffset;

  const coords = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    coords.push([
      inv * inv * lat1 + 2 * inv * t * midLat + t * t * lat2,
      inv * inv * lng1 + 2 * inv * t * midLng + t * t * lng2
    ]);
  }
  return coords;
}

const DAY_ROUTE_COLORS = [
  '#0b6e99',
  '#e05a47',
  '#1f8a70',
  '#8b5cf6',
  '#d97706',
  '#0284c7',
  '#db2777',
  '#059669',
  '#dc2626',
  '#4f46e5',
  '#0d9488',
  '#ca8a04'
];

export class MapController {
  constructor(containerId) {
    this.containerId = containerId;
    this.map = null;
    this.baseLayers = null;
    this.activeProvider = 'osm';
    this.onProviderChange = null;
    this.offlineBannerEl = null;
    this.layerGroup = null;
    this.routeLayerGroup = null;
    this.detailLayerGroup = null;
    this.dayHighlightLayerGroup = null;
    this.markersByDay = new Map();
    this.currentBounds = null;
    this.currentDays = [];
    this.currentLegs = [];
    this.currentStations = [];
    this.currentClusters = [];
    this.currentDayStartFlags = [];
    this.currentRoutePolylines = [];
    this.routeSeq = 0;
    this.isFullscreen = false;
    this.scrollHintEl = null;
    this.scrollHintTimer = null;
    this.lastCtrlZoomAt = 0;
  }

  /**
   * Initialise la carte Leaflet à la demande (seulement quand visible).
   */
  ensureInitialized() {
    if (this.map) return true;
    const container = document.getElementById(this.containerId);
    if (!container) return false;

    if (typeof window.L === 'undefined') {
      container.innerHTML = `
        <div style="display:grid;place-items:center;height:100%;padding:24px;text-align:center;color:#4a5e6d;">
          <div>
            <strong>Carte interactive indisponible hors connexion</strong>
            <p style="margin-top:6px;font-size:0.85rem;">Connectez-vous à Internet pour charger les tuiles OpenStreetMap.</p>
          </div>
        </div>`;
      return false;
    }

    const L = window.L;
    this.map = L.map(container, {
      zoomControl: true,
      scrollWheelZoom: false
    }).setView([48.85, 2.35], 4);

    // Indication discrète et protection contre le zoom accidentel lors du défilement de page
    const hintEl = document.createElement('div');
    hintEl.className = 'map-scroll-hint';
    hintEl.setAttribute('aria-hidden', 'true');
    hintEl.textContent = 'Maintenez Ctrl + molette pour zoomer la carte (ou utilisez + / − / Plein écran)';
    container.appendChild(hintEl);
    this.scrollHintEl = hintEl;

    container.addEventListener(
      'wheel',
      (e) => {
        if (this.isFullscreen) return;
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          hintEl.classList.remove('is-visible');
          const now = Date.now();
          if (now - this.lastCtrlZoomAt < 110) return;
          this.lastCtrlZoomAt = now;
          if (e.deltaY < 0) {
            this.map.zoomIn();
          } else if (e.deltaY > 0) {
            this.map.zoomOut();
          }
          return;
        }
        hintEl.classList.add('is-visible');
        clearTimeout(this.scrollHintTimer);
        this.scrollHintTimer = setTimeout(() => {
          hintEl.classList.remove('is-visible');
        }, 1600);
      },
      { passive: false }
    );

    // Tuiles gratuites et conformes (OpenStreetMap, CartoDB Voyager, OpenTopoMap — sans endpoint Google non officiel)
    const osmStandard = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    });

    const osmFrance = L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap France | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19
    });

    const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://opentopomap.org">OpenTopoMap</a> (&copy; OpenStreetMap)',
      maxZoom: 17
    });

    const cartoVoyager = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO',
      maxZoom: 19
    });

    this.baseLayers = {
      osm: osmStandard,
      osmFrance,
      cartoVoyager,
      openTopo
    };

    // Bandeau discret affiché si les tuiles de carte sont inaccessibles hors ligne
    const offlineBanner = document.createElement('div');
    offlineBanner.className = 'map-offline-banner';
    offlineBanner.hidden = true;
    offlineBanner.textContent = 'Fond de carte indisponible hors ligne — le tracé de vos étapes reste visible.';
    container.appendChild(offlineBanner);
    this.offlineBannerEl = offlineBanner;

    let tileLoadOk = false;
    [osmStandard, osmFrance, openTopo, cartoVoyager].forEach((layer) => {
      layer.on('tileload', () => {
        tileLoadOk = true;
        offlineBanner.hidden = true;
      });
      layer.on('tileerror', () => {
        if (!tileLoadOk || !navigator.onLine) {
          offlineBanner.hidden = false;
        }
      });
    });

    osmStandard.addTo(this.map);

    L.control
      .layers(
        {
          'OpenStreetMap': osmStandard,
          'CartoDB Voyager': cartoVoyager,
          'OSM France (clair)': osmFrance,
          'Relief (Topo)': openTopo
        },
        null,
        { position: 'topright' }
      )
      .addTo(this.map);

    this.map.on('baselayerchange', () => {
      tileLoadOk = false;
      this.activeProvider = 'osm';
      if (typeof this.onProviderChange === 'function') {
        this.onProviderChange('osm');
      }
    });

    this.routeLayerGroup = L.layerGroup().addTo(this.map);
    this.layerGroup = L.layerGroup().addTo(this.map);
    this.detailLayerGroup = L.layerGroup().addTo(this.map);
    this.dayHighlightLayerGroup = L.layerGroup().addTo(this.map);

    this.map.on('zoomend', () => {
      this.renderZoomDetails();
    });

    return true;
  }

  /**
   * Conserve OpenStreetMap comme fond de carte (compatibilité avec d'anciens appels).
   */
  setBaseProvider(provider = 'osm') {
    const normalized = 'osm';
    this.activeProvider = normalized;
    if (!this.map || !this.baseLayers) {
      if (typeof this.onProviderChange === 'function') this.onProviderChange(normalized);
      return;
    }

    Object.values(this.baseLayers).forEach((layer) => {
      if (this.map.hasLayer(layer)) {
        this.map.removeLayer(layer);
      }
    });

    const targetLayer = this.baseLayers.osm;
    if (targetLayer) {
      targetLayer.addTo(this.map);
    }

    if (typeof this.onProviderChange === 'function') {
      this.onProviderChange(normalized);
    }
  }

  /**
   * Trace une polyligne différenciée visuellement selon le mode de transport :
   *  - Route / Voiture : trait plein bleu avec halo blanc (suit les routes OSRM)
   *  - Train / TGV : voie ferrée double couche (rail violet plein + traverses blanches)
   *  - Vol : arc courbé pointillé rond corail
   *  - Bateau / Bus / Vélo / Marche : motifs distincts
   */
  drawStyledPolyline(targetLayer, coords, segMode, options = {}) {
    const L = window.L;
    const modeMeta = getSegmentModeMeta(segMode, options.color || '#0284c7');
    const isHighlight = Boolean(options.highlight);
    const roadW = options.roadWeight || (isHighlight ? 6 : 4);

    if (segMode === 'train') {
      const w = isHighlight ? 7.5 : 6.2;
      const halo = L.polyline(coords, {
        color: '#ffffff',
        weight: w + 3.2,
        opacity: 0.85,
        lineCap: 'round'
      }).addTo(targetLayer);
      const outer = L.polyline(coords, {
        color: isHighlight ? '#5b21b6' : modeMeta.color,
        weight: w,
        opacity: 0.96,
        lineCap: 'butt'
      }).addTo(targetLayer);
      const inner = L.polyline(coords, {
        color: '#ffffff',
        weight: isHighlight ? 3.2 : 2.5,
        opacity: 0.95,
        dashArray: '7, 7',
        lineCap: 'butt',
        interactive: false
      }).addTo(targetLayer);
      if (options.tooltip) outer.bindTooltip(options.tooltip, { sticky: true });
      return { line: outer, halo, inner, isAir: false, segMode };
    }

    const color = isHighlight && segMode === 'road' ? '#e86a50' : (options.color || modeMeta.color);
    let weight = roadW;
    let dashArray = null;
    let lineCap = 'round';
    if (segMode === 'flight') {
      weight = isHighlight ? 4.2 : 3.2;
      dashArray = '2, 9';
    } else if (segMode === 'ferry') {
      weight = isHighlight ? 4.5 : 3.5;
      dashArray = '4, 8';
    } else if (segMode === 'bus') {
      weight = roadW;
      dashArray = '12, 6';
    } else if (segMode === 'bike') {
      weight = Math.max(3, roadW - 0.5);
      dashArray = '5, 5';
    } else if (segMode === 'walk') {
      weight = 2.8;
      dashArray = '2, 5';
    } else if (options.fallbackDashed) {
      dashArray = '8, 7';
    }

    const halo = L.polyline(coords, {
      color: '#ffffff',
      weight: weight + 3.2,
      opacity: 0.78
    }).addTo(targetLayer);
    const line = L.polyline(coords, {
      color,
      weight,
      opacity: 0.94,
      dashArray,
      lineCap
    }).addTo(targetLayer);
    if (options.tooltip) line.bindTooltip(options.tooltip, { sticky: true });
    return { line, halo, inner: null, isAir: segMode === 'flight', segMode };
  }

  /**
   * Construit la liste ordonnée des tronçons (legs) et des gares/drapeaux de départ du jour.
   * Respecte les tronçons multimodaux (route + train) et ancre les trains sur les gares réelles.
   */
  buildMapLegs(validDays, circuit, criteria = null) {
    const legs = [];
    const stationsMap = new Map();
    const dayStartFlags = [];
    const homeCoordsValid =
      criteria?.homeCoords &&
      Number.isFinite(Number(criteria.homeCoords.lat)) &&
      Number.isFinite(Number(criteria.homeCoords.lng)) &&
      !(Number(criteria.homeCoords.lat) === 0 && Number(criteria.homeCoords.lng) === 0);
    const homeLatLng = homeCoordsValid ? [Number(criteria.homeCoords.lat), Number(criteria.homeCoords.lng)] : null;
    const selectedPrimary = Array.isArray(criteria?.selectedPrimaryTransports) ? criteria.selectedPrimaryTransports : [];
    const hasFlight = selectedPrimary.includes('flight') || (criteria?.transportMode || 'flight') === 'flight';

    // Si adresse exacte connue et pas d'avion : relie le domicile au départ du Jour 1 (si > 1 km)
    if (homeLatLng && !hasFlight && validDays.length > 0) {
      const firstPt = validDays[0].startLocation
        ? [validDays[0].startLocation.lat, validDays[0].startLocation.lng]
        : validDays[0].latLng;
      const distHomeStart = haversineKm(homeLatLng, firstPt);
      if (distHomeStart >= 1 && distHomeStart <= 120) {
        dayStartFlags.push({
          dayNumber: 1,
          name: criteria.homeCity || 'Domicile',
          latLng: homeLatLng
        });
        legs.push({
          dayNumber: 1,
          fromDay: 1,
          toDay: 1,
          from: homeLatLng,
          to: firstPt,
          fromName: criteria.homeCity || 'Domicile',
          toName: validDays[0].startLocation?.name || validDays[0].locationName || 'Départ',
          segMode: 'road',
          travelLabel: 'Départ domicile',
          coords: [homeLatLng, firstPt]
        });
      }
    }

    const registerStation = (stationObj) => {
      if (!stationObj || !Number.isFinite(stationObj.lat) || !Number.isFinite(stationObj.lng)) return null;
      const key = `${stationObj.lat.toFixed(3)},${stationObj.lng.toFixed(3)}`;
      if (!stationsMap.has(key)) {
        stationsMap.set(key, {
          name: stationObj.name || 'Gare',
          latLng: [stationObj.lat, stationObj.lng]
        });
      }
      return [stationObj.lat, stationObj.lng];
    };

    const resolveTrainEndpoints = (fromDay, toDay) => {
      const tfp = toDay?.transferFromPrev || {};
      let fromSt = tfp.fromCoords
        ? { name: tfp.fromStation || fromDay.locationName || 'Gare départ', lat: tfp.fromCoords.lat, lng: tfp.fromCoords.lng }
        : findStationCoordsByText(tfp.fromStation || '', fromDay.latLng);
      let toSt = tfp.toCoords
        ? { name: tfp.toStation || toDay.locationName || 'Gare arrivée', lat: tfp.toCoords.lat, lng: tfp.toCoords.lng }
        : findStationCoordsByText(tfp.toStation || '', toDay.latLng);

      const hintText = `${tfp.label || ''} ${toDay.travelTime || ''}`;
      if (!fromSt) {
        const critStation = criteria?.trainDepartureStation ? findStationCoordsByText(criteria.trainDepartureStation, fromDay.latLng) : null;
        if (critStation && haversineKm(fromDay.latLng, [critStation.lat, critStation.lng]) < 80) {
          fromSt = critStation;
        } else {
          const fromLoc = findStationCoordsByText(`${fromDay.locationName || ''} ${hintText}`, fromDay.latLng);
          if (fromLoc && haversineKm(fromDay.latLng, [fromLoc.lat, fromLoc.lng]) < 80) {
            fromSt = fromLoc;
          }
        }
      }

      if (!toSt) {
        const toLoc = findStationCoordsByText(`${toDay.locationName || ''} ${hintText}`, toDay.latLng);
        if (toLoc && haversineKm(toDay.latLng, [toLoc.lat, toLoc.lng]) < 80) {
          toSt = toLoc;
        }
      }

      // Évite de réutiliser exactement la même gare en départ et en arrivée
      if (fromSt && toSt && haversineKm([fromSt.lat, fromSt.lng], [toSt.lat, toSt.lng]) < 1) {
        toSt = null;
      }
      return { fromSt, toSt };
    };

    for (let i = 0; i < validDays.length; i += 1) {
      const day = validDays[i];
      const prev = i > 0 ? validDays[i - 1] : null;

      // 1. Tronçons multimodaux explicites fournis par le plan
      if (Array.isArray(day.routeLegs) && day.routeLegs.length > 0) {
        day.routeLegs.forEach((rl) => {
          const fromLL = [rl.fromCoords.lat, rl.fromCoords.lng];
          const toLL = [rl.toCoords.lat, rl.toCoords.lng];
          const dKm = haversineKm(fromLL, toLL);
          if (dKm < 0.3) return;
          const m = classifySegmentMode(prev, { transferFromPrev: { mode: rl.mode, label: rl.label } }, dKm);
          if (m === 'train') {
            registerStation({ name: rl.fromName || 'Gare départ', lat: fromLL[0], lng: fromLL[1] });
            registerStation({ name: rl.toName || 'Gare arrivée', lat: toLL[0], lng: toLL[1] });
          }
          legs.push({
            dayNumber: day.dayNumber,
            fromDay: prev ? prev.dayNumber : day.dayNumber,
            toDay: day.dayNumber,
            from: fromLL,
            to: toLL,
            fromName: rl.fromName || prev?.locationName || day.locationName,
            toName: rl.toName || day.locationName,
            segMode: m,
            travelLabel: rl.label || day.travelTime || '',
            coords: m === 'flight' ? buildCurvedArcCoords(fromLL, toLL) : [fromLL, toLL]
          });
        });
        if (day.startLocation) {
          const sLL = [day.startLocation.lat, day.startLocation.lng];
          if (haversineKm(sLL, day.latLng) >= 1) {
            dayStartFlags.push({ dayNumber: day.dayNumber, name: day.startLocation.name || `Départ J${day.dayNumber}`, latLng: sLL });
          }
        }
        continue;
      }

      // 2. Journée avec point de départ distinct de l'arrivée (ex: Uchon le matin -> Paris le soir)
      const startLL = day.startLocation ? [day.startLocation.lat, day.startLocation.lng] : null;
      const hasDistinctStart = Boolean(startLL && haversineKm(startLL, day.latLng) >= 1);
      if (hasDistinctStart) {
        dayStartFlags.push({
          dayNumber: day.dayNumber,
          name: day.startLocation.name || `Départ J${day.dayNumber}`,
          latLng: startLL
        });
        if (prev && haversineKm(prev.latLng, startLL) >= 0.3) {
          legs.push({
            dayNumber: day.dayNumber,
            fromDay: prev.dayNumber,
            toDay: day.dayNumber,
            from: prev.latLng,
            to: startLL,
            fromName: prev.locationName || '',
            toName: day.startLocation.name || '',
            segMode: 'road',
            travelLabel: '',
            coords: [prev.latLng, startLL]
          });
        }
      }

      if (!prev && !hasDistinctStart) continue;
      const legOriginDay = hasDistinctStart ? { ...day, latLng: startLL, locationName: day.startLocation.name || day.locationName } : prev;
      const distKm = haversineKm(legOriginDay.latLng, day.latLng);
      if (distKm < 0.3) continue;

      const segMode = classifySegmentMode(legOriginDay, day, distKm);

      if (segMode === 'train') {
        const { fromSt, toSt } = resolveTrainEndpoints(legOriginDay, day);
        const trainStart = fromSt ? registerStation(fromSt) : legOriginDay.latLng;
        const trainEnd = toSt ? registerStation(toSt) : day.latLng;

        // Approche routière vers la gare de départ si distante > 1 km
        if (fromSt && haversineKm(legOriginDay.latLng, trainStart) >= 1 && haversineKm(legOriginDay.latLng, trainStart) <= 80) {
          legs.push({
            dayNumber: day.dayNumber,
            fromDay: legOriginDay.dayNumber,
            toDay: day.dayNumber,
            from: legOriginDay.latLng,
            to: trainStart,
            fromName: legOriginDay.locationName || '',
            toName: fromSt.name,
            segMode: 'road',
            travelLabel: `Accès ${fromSt.name}`,
            coords: [legOriginDay.latLng, trainStart]
          });
        }

        // Liaison ferroviaire de gare à gare
        if (haversineKm(trainStart, trainEnd) >= 0.3) {
          legs.push({
            dayNumber: day.dayNumber,
            fromDay: legOriginDay.dayNumber,
            toDay: day.dayNumber,
            from: trainStart,
            to: trainEnd,
            fromName: fromSt?.name || legOriginDay.locationName || '',
            toName: toSt?.name || day.locationName || '',
            segMode: 'train',
            travelLabel: day.travelTime && day.travelTime !== 'Sur place' ? day.travelTime : '',
            coords: [trainStart, trainEnd]
          });
        }

        // Desserte finale depuis la gare d'arrivée si distante > 1 km
        if (toSt && haversineKm(trainEnd, day.latLng) >= 1 && haversineKm(trainEnd, day.latLng) <= 80) {
          legs.push({
            dayNumber: day.dayNumber,
            fromDay: legOriginDay.dayNumber,
            toDay: day.dayNumber,
            from: trainEnd,
            to: day.latLng,
            fromName: toSt.name,
            toName: day.locationName || '',
            segMode: 'road',
            travelLabel: `Depuis ${toSt.name}`,
            coords: [trainEnd, day.latLng]
          });
        }
        continue;
      }

      legs.push({
        dayNumber: day.dayNumber,
        fromDay: legOriginDay.dayNumber,
        toDay: day.dayNumber,
        from: legOriginDay.latLng,
        to: day.latLng,
        fromName: legOriginDay.locationName || '',
        toName: day.locationName || '',
        segMode,
        travelLabel: day.travelTime && day.travelTime !== 'Sur place' ? day.travelTime : '',
        coords: segMode === 'flight' ? buildCurvedArcCoords(legOriginDay.latLng, day.latLng) : [legOriginDay.latLng, day.latLng]
      });
    }

    // Si adresse exacte connue et pas d'avion : relie la fin du dernier jour au domicile (si > 1 km et pas déjà sur place)
    if (homeLatLng && !hasFlight && validDays.length > 0 && !criteria?.arrivalCity?.trim()) {
      const lastDay = validDays[validDays.length - 1];
      const distEndHome = haversineKm(lastDay.latLng, homeLatLng);
      if (distEndHome >= 1 && distEndHome <= 120) {
        legs.push({
          dayNumber: lastDay.dayNumber,
          fromDay: lastDay.dayNumber,
          toDay: lastDay.dayNumber,
          from: lastDay.latLng,
          to: homeLatLng,
          fromName: lastDay.locationName || 'Arrivée',
          toName: criteria.homeCity || 'Domicile',
          segMode: 'road',
          travelLabel: 'Retour domicile',
          coords: [lastDay.latLng, homeLatLng]
        });
      }
    }

    return {
      legs,
      stations: Array.from(stationsMap.values()),
      dayStartFlags
    };
  }

  /**
   * Affiche l'itinéraire complet d'un circuit sur la carte Leaflet
   * et charge en arrière-plan le tracé routier réel (OSRM) + les détails au zoom.
   */
  renderCircuit(circuit, onMarkerClick = null, criteria = null) {
    if (!this.ensureInitialized()) return;
    const L = window.L;

    this.routeLayerGroup.clearLayers();
    this.layerGroup.clearLayers();
    this.detailLayerGroup.clearLayers();
    this.dayHighlightLayerGroup?.clearLayers();
    this.markersByDay.clear();
    this.currentBounds = null;
    this.currentRoutePolylines = [];
    this.currentLegs = [];
    this.currentStations = [];
    this.currentClusters = [];
    this.currentDayStartFlags = [];

    const validPoints = [];
    const validDays = [];
    const days = circuit?.days || [];

    days.forEach((day, idx) => {
      const lat = Number(day.coordinates?.lat);
      const lng = Number(day.coordinates?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return;
      }

      const latLng = [lat, lng];
      const dayColor = DAY_ROUTE_COLORS[idx % DAY_ROUTE_COLORS.length];
      validPoints.push(latLng);
      validDays.push({
        ...day,
        latLng,
        color: dayColor,
        isStart: idx === 0,
        isFinish: idx === days.length - 1,
        isEndpoint: idx === 0 || idx === days.length - 1
      });
    });

    // Regrouper TOUS les jours au même endroit (< 1.5 km), même non consécutifs (ex: départ J1 et retour J3)
    const clusters = [];
    validDays.forEach((day) => {
      const existingCluster = clusters.find((c) => haversineKm(c.latLng, day.latLng) < 1.5);
      if (existingCluster) {
        existingCluster.days.push(day);
        if (day.isEndpoint) existingCluster.isEndpoint = true;
        if (day.isStart) existingCluster.isStart = true;
        if (day.isFinish) existingCluster.isFinish = true;
      } else {
        clusters.push({
          days: [day],
          latLng: day.latLng,
          color: day.color,
          isEndpoint: day.isEndpoint,
          isStart: day.isStart,
          isFinish: day.isFinish
        });
      }
    });

    clusters.forEach((cluster) => {
      const firstDay = cluster.days[0];
      const lastDay = cluster.days[cluster.days.length - 1];
      const dayNums = cluster.days.map((d) => d.dayNumber);
      const isConsecutive =
        cluster.days.length > 1 &&
        dayNums.every((n, i) => i === 0 || n === dayNums[i - 1] + 1);
      const isMulti = cluster.days.length > 1;
      const pinText = isMulti
        ? (isConsecutive ? `${firstDay.dayNumber}–${lastDay.dayNumber}` : dayNums.join(','))
        : `${firstDay.dayNumber}`;
      const iconWidth = isMulti ? Math.max(36, 18 + pinText.length * 7) : 30;
      const flagBadge = cluster.isFinish
        ? '<span class="map-flag-badge" title="Arrivée finale">🏁</span>'
        : cluster.isStart
          ? '<span class="map-flag-badge" title="Départ du voyage">🚩</span>'
          : '';
      const icon = L.divIcon({
        className: 'custom-map-pin-wrapper',
        html: `<div class="custom-map-pin ${cluster.isEndpoint ? 'custom-map-pin--airport' : ''} ${isMulti ? 'custom-map-pin--range' : ''}" style="background:${cluster.color};border-color:#ffffff;">${pinText}</div>${flagBadge}`,
        iconSize: [iconWidth, 30],
        iconAnchor: [Math.round(iconWidth / 2), 15],
        popupAnchor: [0, -14]
      });

      const marker = L.marker(cluster.latLng, { icon });
      const popupRows = cluster.days
        .map(
          (d) => `
          <div style="padding:3px 0;border-bottom:1px solid #edf2f7;">
            <div style="font-size:11px;font-weight:700;color:${d.color};text-transform:uppercase;">Jour ${d.dayNumber} • ${escapeHtml(d.locationName)}${d.isFinish ? ' 🏁' : d.isStart ? ' 🚩' : ''}</div>
            <div style="font-weight:700;font-size:12.5px;color:#152530;">${escapeHtml(d.title)}</div>
          </div>`
        )
        .join('');
      const popupHtml = `
        <div style="min-width:215px;max-height:220px;overflow-y:auto;font-family:Inter,Segoe UI,sans-serif;">
          ${popupRows}
          <div style="font-size:11.5px;color:#4a5e6d;margin-top:4px;">Trajet : ${escapeHtml(firstDay.travelTime)}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);

      if (typeof onMarkerClick === 'function') {
        marker.on('click', () => onMarkerClick(firstDay.dayNumber));
      }

      marker.addTo(this.layerGroup);
      cluster.days.forEach((d) => {
        this.markersByDay.set(d.dayNumber, marker);
      });
    });

    const { legs, stations, dayStartFlags } = this.buildMapLegs(validDays, circuit, criteria);

    // Filtre et déduplique les drapeaux de départ de journée pour ne jamais les empiler sur un pin existant
    const uniqueStartFlags = [];
    dayStartFlags.forEach((flag) => {
      if (clusters.some((c) => haversineKm(c.latLng, flag.latLng) < 0.8)) return;
      const existing = uniqueStartFlags.find((f) => haversineKm(f.latLng, flag.latLng) < 0.8);
      if (existing) {
        if (!existing.dayNumbers.includes(flag.dayNumber)) {
          existing.dayNumbers.push(flag.dayNumber);
        }
      } else {
        uniqueStartFlags.push({ ...flag, dayNumbers: [flag.dayNumber] });
      }
    });

    this.currentDays = validDays;
    this.currentLegs = legs;
    this.currentStations = stations;
    this.currentClusters = clusters;
    this.currentDayStartFlags = uniqueStartFlags;

    // Ajoute les marqueurs de gares (🚉) légèrement décalés s'ils jouxtent un pin de jour
    stations.forEach((st) => {
      validPoints.push(st.latLng);
      const nearCluster = clusters.some((c) => haversineKm(c.latLng, st.latLng) < 0.5);
      L.marker(st.latLng, {
        icon: L.divIcon({
          className: 'custom-map-pin-wrapper',
          html: `<div class="custom-map-pin--station" title="${escapeHtml(st.name)}">🚉</div>`,
          iconSize: [24, 24],
          iconAnchor: nearCluster ? [-16, 12] : [12, 12]
        })
      })
        .bindTooltip(`🚉 ${escapeHtml(st.name)}`, { direction: 'top', offset: [0, -10] })
        .addTo(this.layerGroup);
    });

    uniqueStartFlags.forEach((flag) => {
      validPoints.push(flag.latLng);
      const label = flag.dayNumbers.map((n) => `J${n}`).join(', ');
      L.marker(flag.latLng, {
        icon: L.divIcon({
          className: 'custom-map-pin-wrapper',
          html: `<div class="custom-map-pin--flag custom-map-pin--flag-start">🚩 ${label} Départ</div>`,
          iconSize: null,
          iconAnchor: [14, 12]
        })
      })
        .bindTooltip(`🚩 Départ ${label} : ${escapeHtml(flag.name)}`, { direction: 'top' })
        .addTo(this.layerGroup);
    });

    this.renderDayLegend(validDays, legs);

    // Tracé initial immédiat différencié selon le mode (route pleine / rail double couche / arc vol / pointillés ferry)
    legs.forEach((leg) => {
      const modeMeta = getSegmentModeMeta(leg.segMode);
      const tooltip = `${modeMeta.icon} ${modeMeta.label} • J${leg.toDay} : ${leg.fromName} → ${leg.toName}`;
      const drawn = this.drawStyledPolyline(this.routeLayerGroup, leg.coords, leg.segMode, {
        tooltip,
        fallbackDashed: leg.segMode === 'road' || leg.segMode === 'bus' || leg.segMode === 'bike'
      });
      this.currentRoutePolylines.push(drawn);
    });

    if (validPoints.length > 0) {
      this.currentBounds = L.latLngBounds(validPoints);
      this.map.invalidateSize();
      this.map.fitBounds(this.currentBounds, { padding: [36, 36], maxZoom: 11 });
    }

    this.renderZoomDetails();
    this.loadDetailedRoadGeometryAsync(legs);
  }

  /**
   * Charge le tracé routier réel OSRM pour un segment [from, to] avec mise en cache.
   */
  async fetchRoadSegment(from, to) {
    const cacheKey = `${from[0].toFixed(4)},${from[1].toFixed(4)}->${to[0].toFixed(4)},${to[1].toFixed(4)}`;
    if (OSRM_ROUTE_CACHE.has(cacheKey)) {
      return OSRM_ROUTE_CACHE.get(cacheKey);
    }
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('osrm');
      const data = await resp.json();
      const rawCoords = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(rawCoords) && rawCoords.length >= 2) {
        const latLngs = rawCoords.map(([lng, lat]) => [lat, lng]);
        OSRM_ROUTE_CACHE.set(cacheKey, latLngs);
        return latLngs;
      }
    } catch {
      // Repli silencieux sur ligne droite si hors ligne
    }
    return null;
  }

  /**
   * Charge en arrière-plan le vrai tracé routier via OSRM uniquement pour les étapes routières,
   * et conserve les rails pour les trains et les arcs courbés pour les vols.
   */
  async loadDetailedRoadGeometryAsync(legs) {
    if (!this.map || !Array.isArray(legs) || legs.length === 0) return;
    const seq = ++this.routeSeq;

    const resolvedLegs = [];
    for (const leg of legs) {
      if (leg.segMode === 'road' || leg.segMode === 'bus' || leg.segMode === 'bike') {
        const roadCoords = await this.fetchRoadSegment(leg.from, leg.to);
        if (roadCoords) {
          leg.coords = roadCoords;
          resolvedLegs.push({ ...leg, coords: roadCoords, fallbackDashed: false });
          continue;
        }
        resolvedLegs.push({ ...leg, fallbackDashed: true });
        continue;
      }
      resolvedLegs.push({ ...leg, fallbackDashed: false });
    }

    if (seq !== this.routeSeq || !this.map) return;

    this.routeLayerGroup.clearLayers();
    this.currentRoutePolylines = [];
    const zoom = this.map.getZoom();
    const roadWeight = zoom >= 10 ? 5 : 4;

    resolvedLegs.forEach((leg) => {
      const modeMeta = getSegmentModeMeta(leg.segMode);
      const tooltip = `${modeMeta.icon} ${modeMeta.label} • J${leg.toDay} : ${leg.fromName} → ${leg.toName}`;
      const drawn = this.drawStyledPolyline(this.routeLayerGroup, leg.coords, leg.segMode, {
        roadWeight,
        tooltip,
        fallbackDashed: leg.fallbackDashed
      });
      this.currentRoutePolylines.push(drawn);
    });

    this.renderZoomDetails();
  }

  /**
   * Met à jour la légende dynamique des couleurs par jour et des types de tracés sous la carte.
   */
  renderDayLegend(validDays, legs = []) {
    const legendEl = document.getElementById('mapDayLegend');
    if (!legendEl) return;
    if (!Array.isArray(validDays) || validDays.length === 0) {
      legendEl.innerHTML = '';
      return;
    }

    const dayChips = validDays
      .map(
        (d, idx) =>
          `<span class="map-day-legend-chip" title="Jour ${d.dayNumber} : ${escapeHtml(d.locationName || '')}"><i style="background:${DAY_ROUTE_COLORS[idx % DAY_ROUTE_COLORS.length]};"></i>J${d.dayNumber}</span>`
      )
      .join('');

    const presentModes = Array.from(new Set((legs || []).map((l) => l.segMode)));
    const modeLegendHtml = presentModes.length
      ? `<span class="map-mode-legend">${presentModes
          .map((m) => {
            const meta = getSegmentModeMeta(m);
            return `<span class="map-mode-legend-item"><span class="map-mode-swatch map-mode-swatch--${escapeHtml(m)}"></span>${meta.icon} ${escapeHtml(meta.label)}</span>`;
          })
          .join('')}<span class="map-mode-legend-item">🚩 Départ</span><span class="map-mode-legend-item">🏁 Arrivée</span>${
          this.currentStations.length > 0 ? '<span class="map-mode-legend-item">🚉 Gare</span>' : ''
        }</span>`
      : '';

    legendEl.innerHTML = `${dayChips}${modeLegendHtml}`;
  }

  /**
   * Affiche des détails progressifs sur la carte selon le niveau de zoom :
   *  - zoom >= 7 : badges permanents des étapes (J1 • Ville) + distance/temps sur les liaisons
   *  - zoom >= 10 : épaissit le tracé routier et ajoute les 2 activités phares de l'étape
   */
  renderZoomDetails() {
    if (!this.map || !this.detailLayerGroup) return;
    const L = window.L;
    const zoom = this.map.getZoom();

    this.detailLayerGroup.clearLayers();

    // Adapte l'épaisseur du tracé routier au zoom
    this.currentRoutePolylines.forEach((item) => {
      if (!item.isAir) {
        const w = zoom >= 10 ? 5 : 3.5;
        item.line.setStyle({ weight: w });
        if (item.halo) item.halo.setStyle({ weight: w + 3 });
      }
    });

    const subEl = document.getElementById('mapSubtitle');
    if (subEl) {
      subEl.textContent =
        zoom >= 10
          ? `Zoom détaillé (${zoom}×) : tracé précis, distances et visites principales affichés`
          : zoom >= 7
            ? `Zoom intermédiaire (${zoom}×) : étapes et temps de trajet affichés — zoomez encore pour voir les visites`
            : `Vue d'ensemble (${zoom}×) — zoomez sur la carte pour détailler le trajet, les distances et les visites`;
    }

    const getLegPointAt = (leg, ratio = 0.5) => {
      if (Array.isArray(leg.coords) && leg.coords.length >= 2) {
        const idx = Math.min(leg.coords.length - 1, Math.max(0, Math.floor((leg.coords.length - 1) * ratio)));
        return leg.coords[idx];
      }
      return [
        leg.from[0] + (leg.to[0] - leg.from[0]) * ratio,
        leg.from[1] + (leg.to[1] - leg.from[1]) * ratio
      ];
    };

    // Enregistrement des boîtes écran déjà occupées pour éviter tout chevauchement de bulles
    const occupiedBoxes = [];
    const registerPointBox = (latLng, halfW, halfH) => {
      const pt = this.map.latLngToContainerPoint(latLng);
      occupiedBoxes.push({ x1: pt.x - halfW, y1: pt.y - halfH, x2: pt.x + halfW, y2: pt.y + halfH });
    };
    const boxesOverlap = (a, b, pad = 4) =>
      !(a.x2 + pad < b.x1 || a.x1 - pad > b.x2 || a.y2 + pad < b.y1 || a.y1 - pad > b.y2);

    const placeNonOverlappingLabel = (latLng, width, height, candidates) => {
      const pt = this.map.latLngToContainerPoint(latLng);
      for (const anchor of candidates) {
        const x1 = pt.x - anchor[0];
        const y1 = pt.y - anchor[1];
        const box = { x1, y1, x2: x1 + width, y2: y1 + height };
        if (!occupiedBoxes.some((b) => boxesOverlap(box, b))) {
          occupiedBoxes.push(box);
          return anchor;
        }
      }
      return null;
    };

    (this.currentClusters || []).forEach((c) => registerPointBox(c.latLng, 20, 18));
    (this.currentStations || []).forEach((st) => registerPointBox(st.latLng, 16, 16));
    (this.currentDayStartFlags || []).forEach((f) => registerPointBox(f.latLng, 44, 14));

    // En vue d'ensemble (zoom < 7), afficher au moins la petite icône du mode de transport sans empilement
    if (zoom < 7 && this.currentLegs.length > 0) {
      this.currentLegs.forEach((leg) => {
        const distKm = Math.round(haversineKm(leg.from, leg.to));
        if (distKm < 25) return;
        const modeMeta = getSegmentModeMeta(leg.segMode);
        const mid = getLegPointAt(leg, 0.5);
        const anchor = placeNonOverlappingLabel(mid, 24, 24, [[12, 12], [-16, 12], [12, -16]]);
        if (!anchor) return;
        L.marker(mid, {
          interactive: false,
          icon: L.divIcon({
            className: 'map-leg-distance-wrapper',
            html: `<div class="map-leg-mode-pill map-leg-distance--${leg.segMode}" title="${escapeHtml(modeMeta.label)}">${modeMeta.icon}</div>`,
            iconSize: null,
            iconAnchor: anchor
          })
        }).addTo(this.detailLayerGroup);
      });
      return;
    }

    if (zoom < 7 || this.currentDays.length === 0) return;

    const showActivities = zoom >= 10;

    // Badges d'étapes permanents (un par cluster, placés sans chevauchement)
    (this.currentClusters || []).forEach((cluster) => {
      const firstDay = cluster.days[0];
      const dayNums = cluster.days.map((d) => `J${d.dayNumber}`).join(', ');
      const topActs = showActivities
        ? (firstDay.activities || [])
            .slice(0, 2)
            .map((a) => escapeHtml(typeof a === 'string' ? a : a.title || ''))
            .filter(Boolean)
        : [];

      const titleText = `${dayNums} • ${firstDay.locationName || ''}`;
      const estW = Math.min(220, Math.max(105, titleText.length * 6.5 + 20));
      const estH = topActs.length > 0 ? 44 : 26;
      const anchor = placeNonOverlappingLabel(cluster.latLng, estW, estH, [
        [-22, 14],
        [-22, -22],
        [estW + 18, 14],
        [Math.round(estW / 2), 42],
        [Math.round(estW / 2), -26]
      ]);
      if (!anchor) return;

      const labelHtml = `
        <div class="map-step-label">
          <strong>${escapeHtml(dayNums)} • ${escapeHtml(firstDay.locationName)}</strong>
          ${topActs.length > 0 ? `<small>${topActs.join(' • ')}</small>` : ''}
        </div>
      `;

      L.marker(cluster.latLng, {
        interactive: false,
        icon: L.divIcon({
          className: 'map-step-label-wrapper',
          html: labelHtml,
          iconSize: null,
          iconAnchor: anchor
        })
      }).addTo(this.detailLayerGroup);
    });

    // Pastilles icône + distance / temps de trajet (teste 50 %, 35 %, 65 % du tracé pour éviter toute collision)
    this.currentLegs.forEach((leg) => {
      const distKm = Math.round(haversineKm(leg.from, leg.to));
      if (distKm < 8) return;
      const modeMeta = getSegmentModeMeta(leg.segMode);
      const legText = leg.travelLabel || `~${distKm} km`;
      const estW = Math.min(210, Math.max(76, legText.length * 6.4 + 34));
      const estH = 24;

      let chosenPt = null;
      let chosenAnchor = null;
      for (const ratio of [0.5, 0.35, 0.65]) {
        const pt = getLegPointAt(leg, ratio);
        const anchor = placeNonOverlappingLabel(pt, estW, estH, [
          [Math.round(estW / 2), 12],
          [Math.round(estW / 2), -16],
          [Math.round(estW / 2), 34],
          [-16, 12]
        ]);
        if (anchor) {
          chosenPt = pt;
          chosenAnchor = anchor;
          break;
        }
      }
      if (!chosenPt || !chosenAnchor) return;

      L.marker(chosenPt, {
        interactive: false,
        icon: L.divIcon({
          className: 'map-leg-distance-wrapper',
          html: `<div class="map-leg-distance map-leg-distance--${leg.segMode}"><span class="map-leg-icon" aria-hidden="true">${modeMeta.icon}</span><span>${escapeHtml(legText)}</span></div>`,
          iconSize: null,
          iconAnchor: chosenAnchor
        })
      }).addTo(this.detailLayerGroup);
    });
  }

  /**
   * Centre la carte sur un jour donné et ouvre son popup.
   */
  focusDay(dayNumber) {
    if (!this.map) return;
    const marker = this.markersByDay.get(dayNumber);
    if (!marker) return;

    this.map.flyTo(marker.getLatLng(), Math.max(this.map.getZoom(), 9), {
      duration: 0.6
    });
    marker.openPopup();
  }

  /**
   * Met en évidence le parcours détaillé d'une journée (J(n-1) -> Jn) sur la carte
   * avec ses tronçons différenciés (route OSRM / rail / vol) et drapeaux Départ 🚩 / Arrivée 🏁.
   */
  async focusDayRoute(dayNumber) {
    if (!this.map || !window.L) return;
    const L = window.L;
    this.dayHighlightLayerGroup?.clearLayers();

    const idx = this.currentDays.findIndex((d) => d.dayNumber === dayNumber);
    if (idx < 0) {
      this.focusDay(dayNumber);
      return;
    }

    const day = this.currentDays[idx];
    const marker = this.markersByDay.get(dayNumber);
    const dayLegs = this.currentLegs.filter((l) => l.dayNumber === dayNumber);

    if (dayLegs.length > 0) {
      const pts = [];
      const drawDayHighlight = (legsList) => {
        this.dayHighlightLayerGroup?.clearLayers();
        legsList.forEach((leg) => {
          pts.push(leg.from, leg.to);
          this.drawStyledPolyline(this.dayHighlightLayerGroup, leg.coords, leg.segMode, {
            highlight: true,
            roadWeight: 6
          });
        });
        const startPt = legsList[0].from;
        const endPt = legsList[legsList.length - 1].to;
        if (haversineKm(startPt, endPt) >= 0.3) {
          L.marker(startPt, {
            interactive: false,
            icon: L.divIcon({
              className: 'custom-map-pin-wrapper',
              html: `<div class="custom-map-pin--flag custom-map-pin--flag-start">🚩 Départ J${dayNumber}</div>`,
              iconSize: null,
              iconAnchor: [16, 26]
            })
          }).addTo(this.dayHighlightLayerGroup);

          L.marker(endPt, {
            interactive: false,
            icon: L.divIcon({
              className: 'custom-map-pin-wrapper',
              html: `<div class="custom-map-pin--flag custom-map-pin--flag-end">🏁 Arrivée J${dayNumber}</div>`,
              iconSize: null,
              iconAnchor: [16, -6]
            })
          }).addTo(this.dayHighlightLayerGroup);
        }
      };

      drawDayHighlight(dayLegs);
      this.map.fitBounds(L.latLngBounds(pts), { padding: [64, 64], maxZoom: 12 });
      if (marker) marker.openPopup();

      let updated = false;
      for (const leg of dayLegs) {
        if (leg.segMode === 'road' || leg.segMode === 'bus' || leg.segMode === 'bike') {
          const roadCoords = await this.fetchRoadSegment(leg.from, leg.to);
          if (roadCoords) {
            leg.coords = roadCoords;
            updated = true;
          }
        }
      }
      if (updated && this.dayHighlightLayerGroup) {
        drawDayHighlight(dayLegs);
      }
      return;
    }

    this.map.flyTo(day.latLng, Math.max(this.map.getZoom(), 11), { duration: 0.55 });
    if (marker) marker.openPopup();
  }

  /**
   * Recentre la vue sur l'ensemble du circuit.
   */
  recenter() {
    if (!this.map || !this.currentBounds) return;
    this.dayHighlightLayerGroup?.clearLayers();
    this.map.invalidateSize();
    this.map.fitBounds(this.currentBounds, { padding: [36, 36], maxZoom: 11 });
  }

  /**
   * Recalcule les dimensions après un changement d'onglet ou redimensionnement.
   */
  invalidateSize() {
    if (!this.map) return;
    setTimeout(() => {
      this.map.invalidateSize();
    }, 60);
  }

  /**
   * Active la molette libre en mode plein écran et la désactive en vue intégrée
   * pour ne jamais bloquer le défilement de la page.
   */
  setFullscreenMode(enabled) {
    this.isFullscreen = Boolean(enabled);
    if (this.scrollHintEl) {
      this.scrollHintEl.classList.remove('is-visible');
    }
    if (this.map?.scrollWheelZoom) {
      if (this.isFullscreen) {
        this.map.scrollWheelZoom.enable();
      } else {
        this.map.scrollWheelZoom.disable();
      }
    }
  }

  /**
   * Recalcule les dimensions après bascule plein écran (et recentre si demandé).
   */
  refreshSize(shouldFit = false) {
    if (!this.map) return;
    this.map.invalidateSize();
    if (shouldFit && this.currentBounds) {
      this.map.fitBounds(this.currentBounds, { padding: [36, 36], maxZoom: 11 });
    }
  }
}
