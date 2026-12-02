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
    this.layerGroup = null;
    this.routeLayerGroup = null;
    this.detailLayerGroup = null;
    this.dayHighlightLayerGroup = null;
    this.markersByDay = new Map();
    this.currentBounds = null;
    this.currentDays = [];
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

    // Tuiles 100 % gratuites et sans clé API (OpenStreetMap + variantes + Google Maps)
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

    const googlePlan = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=fr&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      attribution: '&copy; Google Maps',
      maxZoom: 20
    });

    const googleSat = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&hl=fr&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      attribution: '&copy; Google Maps',
      maxZoom: 20
    });

    this.baseLayers = {
      osm: osmStandard,
      osmFrance,
      openTopo,
      google: googlePlan,
      googleSat
    };

    if (this.activeProvider === 'google') {
      googlePlan.addTo(this.map);
    } else {
      osmStandard.addTo(this.map);
    }

    L.control
      .layers(
        {
          'OpenStreetMap': osmStandard,
          'OSM France (clair)': osmFrance,
          'Relief (Topo)': openTopo,
          'Google Maps (Plan)': googlePlan,
          'Google Maps (Satellite)': googleSat
        },
        null,
        { position: 'topright' }
      )
      .addTo(this.map);

    this.map.on('baselayerchange', (e) => {
      const nextProvider = e.layer === googlePlan || e.layer === googleSat ? 'google' : 'osm';
      this.activeProvider = nextProvider;
      if (typeof this.onProviderChange === 'function') {
        this.onProviderChange(nextProvider);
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
   * Bascule le fond de carte entre OpenStreetMap ('osm') et Google Maps ('google').
   */
  setBaseProvider(provider = 'osm') {
    const normalized = provider === 'google' ? 'google' : 'osm';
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

    const targetLayer = normalized === 'google' ? this.baseLayers.google : this.baseLayers.osm;
    if (targetLayer) {
      targetLayer.addTo(this.map);
    }

    if (typeof this.onProviderChange === 'function') {
      this.onProviderChange(normalized);
    }
  }

  /**
   * Affiche l'itinéraire complet d'un circuit sur la carte Leaflet
   * et charge en arrière-plan le tracé routier réel (OSRM) + les détails au zoom.
   */
  renderCircuit(circuit, onMarkerClick = null) {
    if (!this.ensureInitialized()) return;
    const L = window.L;

    this.routeLayerGroup.clearLayers();
    this.layerGroup.clearLayers();
    this.detailLayerGroup.clearLayers();
    this.dayHighlightLayerGroup?.clearLayers();
    this.markersByDay.clear();
    this.currentBounds = null;
    this.currentRoutePolylines = [];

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
      validDays.push({ ...day, latLng, color: dayColor });

      const isEndpoint = idx === 0 || idx === days.length - 1;
      const icon = L.divIcon({
        className: 'custom-map-pin-wrapper',
        html: `<div class="custom-map-pin ${isEndpoint ? 'custom-map-pin--airport' : ''}" style="background:${dayColor};border-color:#ffffff;">${day.dayNumber}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -14]
      });

      const marker = L.marker(latLng, { icon });
      const popupHtml = `
        <div style="min-width:210px;font-family:Inter,Segoe UI,sans-serif;">
          <div style="font-size:11px;font-weight:700;color:${dayColor};text-transform:uppercase;">Jour ${day.dayNumber} • ${escapeHtml(day.locationName)}</div>
          <div style="font-weight:700;font-size:13px;margin:3px 0;color:#152530;">${escapeHtml(day.title)}</div>
          <div style="font-size:12px;color:#4a5e6d;">Trajet : ${escapeHtml(day.travelTime)}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);

      if (typeof onMarkerClick === 'function') {
        marker.on('click', () => onMarkerClick(day.dayNumber));
      }

      marker.addTo(this.layerGroup);
      this.markersByDay.set(day.dayNumber, marker);
    });

    this.currentDays = validDays;
    this.renderDayLegend(validDays);

    // Tracé initial immédiat (0 latence) avec une couleur distincte par jour
    if (validDays.length >= 2) {
      for (let i = 0; i < validDays.length - 1; i += 1) {
        const a = validDays[i];
        const b = validDays[i + 1];
        const color = DAY_ROUTE_COLORS[i % DAY_ROUTE_COLORS.length];
        const halo = L.polyline([a.latLng, b.latLng], {
          color: '#ffffff',
          weight: 6.5,
          opacity: 0.72
        }).addTo(this.routeLayerGroup);
        const fallbackLine = L.polyline([a.latLng, b.latLng], {
          color,
          weight: 3.5,
          opacity: 0.88,
          dashArray: '8, 7'
        }).addTo(this.routeLayerGroup);
        fallbackLine.bindTooltip(`J${a.dayNumber} → J${b.dayNumber} : ${a.locationName} → ${b.locationName}`, {
          sticky: true
        });
        this.currentRoutePolylines.push({ line: fallbackLine, halo, isAir: false });
      }
    }

    if (validPoints.length > 0) {
      this.currentBounds = L.latLngBounds(validPoints);
      this.map.invalidateSize();
      this.map.fitBounds(this.currentBounds, { padding: [36, 36], maxZoom: 11 });
    }

    this.renderZoomDetails();
    this.loadDetailedRoadGeometryAsync(validDays);
  }

  /**
   * Charge en arrière-plan le vrai tracé routier via OSRM pour chaque bloc routier (< 1800 km),
   * tout en conservant un tracé aérien en pointillés corail pour les grands sauts.
   */
  async loadDetailedRoadGeometryAsync(validDays) {
    if (!this.map || !Array.isArray(validDays) || validDays.length < 2) return;
    const L = window.L;
    const seq = ++this.routeSeq;

    // Découpe les points en segments routiers vs sauts aériens (> 1800 km)
    const segments = [];
    for (let i = 0; i < validDays.length - 1; i += 1) {
      const fromDay = validDays[i];
      const toDay = validDays[i + 1];
      const from = fromDay.latLng;
      const to = toDay.latLng;
      const distKm = haversineKm(from, to);
      if (distKm < 0.3) continue; // même ville
      segments.push({
        from,
        to,
        isAir: distKm > 1800,
        color: DAY_ROUTE_COLORS[i % DAY_ROUTE_COLORS.length],
        fromDay: fromDay.dayNumber,
        toDay: toDay.dayNumber,
        fromName: fromDay.locationName || '',
        toName: toDay.locationName || ''
      });
    }
    if (segments.length === 0) return;

    const resolvedPolylines = [];
    for (const seg of segments) {
      if (seg.isAir) {
        resolvedPolylines.push({ ...seg, coords: [seg.from, seg.to], isAir: true });
        continue;
      }
      const cacheKey = `${seg.from[0].toFixed(4)},${seg.from[1].toFixed(4)}->${seg.to[0].toFixed(4)},${seg.to[1].toFixed(4)}`;
      if (OSRM_ROUTE_CACHE.has(cacheKey)) {
        resolvedPolylines.push({ ...seg, coords: OSRM_ROUTE_CACHE.get(cacheKey), isAir: false });
        continue;
      }
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${seg.from[1]},${seg.from[0]};${seg.to[1]},${seg.to[0]}?overview=full&geometries=geojson`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('osrm');
        const data = await resp.json();
        const rawCoords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(rawCoords) && rawCoords.length >= 2) {
          const latLngs = rawCoords.map(([lng, lat]) => [lat, lng]);
          OSRM_ROUTE_CACHE.set(cacheKey, latLngs);
          resolvedPolylines.push({ ...seg, coords: latLngs, isAir: false });
          continue;
        }
      } catch {
        // Repli silencieux sur ligne droite si hors ligne ou île sans route
      }
      resolvedPolylines.push({ ...seg, coords: [seg.from, seg.to], isAir: false, dashed: true });
    }

    if (seq !== this.routeSeq || !this.map) return;

    this.routeLayerGroup.clearLayers();
    this.currentRoutePolylines = [];
    const zoom = this.map.getZoom();
    const roadWeight = zoom >= 10 ? 5 : 3.5;

    resolvedPolylines.forEach((seg) => {
      const baseWeight = seg.isAir ? 3 : roadWeight;
      const halo = L.polyline(seg.coords, {
        color: '#ffffff',
        weight: baseWeight + 3,
        opacity: 0.78
      }).addTo(this.routeLayerGroup);
      const line = L.polyline(seg.coords, {
        color: seg.color || (seg.isAir ? '#e86a50' : '#0b6e99'),
        weight: baseWeight,
        opacity: 0.92,
        dashArray: seg.isAir ? '6, 8' : seg.dashed ? '8, 7' : null
      }).addTo(this.routeLayerGroup);
      line.bindTooltip(`J${seg.fromDay} → J${seg.toDay} : ${seg.fromName} → ${seg.toName}`, {
        sticky: true
      });
      this.currentRoutePolylines.push({ line, halo, isAir: seg.isAir });
    });
  }

  /**
   * Met à jour la légende dynamique des couleurs par jour sous la carte.
   */
  renderDayLegend(validDays) {
    const legendEl = document.getElementById('mapDayLegend');
    if (!legendEl) return;
    if (!Array.isArray(validDays) || validDays.length === 0) {
      legendEl.innerHTML = '';
      return;
    }
    legendEl.innerHTML = validDays
      .map(
        (d, idx) =>
          `<span class="map-day-legend-chip" title="Jour ${d.dayNumber} : ${escapeHtml(d.locationName || '')}"><i style="background:${DAY_ROUTE_COLORS[idx % DAY_ROUTE_COLORS.length]};"></i>J${d.dayNumber}</span>`
      )
      .join('');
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

    if (zoom < 7 || this.currentDays.length === 0) return;

    const showActivities = zoom >= 10;
    const labeledCoords = new Set();

    // Badges d'étapes permanents (sans empiler plusieurs badges exactement au même point GPS)
    this.currentDays.forEach((day) => {
      const coordKey = `${day.latLng[0].toFixed(3)},${day.latLng[1].toFixed(3)}`;
      if (labeledCoords.has(coordKey) && !showActivities) return;
      labeledCoords.add(coordKey);

      const topActs = showActivities
        ? (day.activities || [])
            .slice(0, 2)
            .map((a) => escapeHtml(typeof a === 'string' ? a : a.title || ''))
            .filter(Boolean)
        : [];

      const labelHtml = `
        <div class="map-step-label">
          <strong>J${day.dayNumber} • ${escapeHtml(day.locationName)}</strong>
          ${topActs.length > 0 ? `<small>${topActs.join(' • ')}</small>` : ''}
        </div>
      `;

      const tipMarker = L.marker(day.latLng, {
        interactive: false,
        icon: L.divIcon({
          className: 'map-step-label-wrapper',
          html: labelHtml,
          iconSize: [0, 0],
          iconAnchor: [-16, 12]
        })
      });
      tipMarker.addTo(this.detailLayerGroup);
    });

    // Pastilles distance / temps de trajet au milieu de chaque liaison distincte
    for (let i = 0; i < this.currentDays.length - 1; i += 1) {
      const a = this.currentDays[i];
      const b = this.currentDays[i + 1];
      const distKm = Math.round(haversineKm(a.latLng, b.latLng));
      if (distKm < 8) continue;
      const mid = [(a.latLng[0] + b.latLng[0]) / 2, (a.latLng[1] + b.latLng[1]) / 2];
      const legText = b.travelTime && b.travelTime !== 'Sur place' ? b.travelTime : `~${distKm} km`;

      L.marker(mid, {
        interactive: false,
        icon: L.divIcon({
          className: 'map-leg-distance-wrapper',
          html: `<div class="map-leg-distance">${escapeHtml(legText)}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        })
      }).addTo(this.detailLayerGroup);
    }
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
   * avec tracé routier réel OSRM et zoom détaillé.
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
    const prev = idx > 0 ? this.currentDays[idx - 1] : null;
    const marker = this.markersByDay.get(dayNumber);

    if (prev && haversineKm(prev.latLng, day.latLng) >= 0.3) {
      const distKm = haversineKm(prev.latLng, day.latLng);
      const isAir = distKm > 1800;
      const fallbackLine = L.polyline([prev.latLng, day.latLng], {
        color: '#e86a50',
        weight: 6,
        opacity: 0.92,
        dashArray: isAir ? '8, 8' : null
      }).addTo(this.dayHighlightLayerGroup);

      const segBounds = L.latLngBounds([prev.latLng, day.latLng]);
      this.map.fitBounds(segBounds, { padding: [60, 60], maxZoom: 12 });
      if (marker) marker.openPopup();

      if (!isAir) {
        try {
          const roadCoords = await this.fetchRoadSegment(prev.latLng, day.latLng);
          if (roadCoords && this.dayHighlightLayerGroup) {
            this.dayHighlightLayerGroup.clearLayers();
            L.polyline(roadCoords, {
              color: '#e86a50',
              weight: 6,
              opacity: 0.95
            }).addTo(this.dayHighlightLayerGroup);
          }
        } catch {
          // conserve fallbackLine
          void fallbackLine;
        }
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
