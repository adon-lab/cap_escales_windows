/**
 * Contrôleur de carte interactive Leaflet.js + OpenStreetMap / CartoDB Voyager.
 * Trace les étapes numérotées, les aéroports de départ/arrivée et l'itinéraire estimé.
 */

import { escapeHtml } from '../utils/formatters.js';

export class MapController {
  constructor(containerId) {
    this.containerId = containerId;
    this.map = null;
    this.layerGroup = null;
    this.markersByDay = new Map();
    this.currentBounds = null;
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
      scrollWheelZoom: true
    }).setView([48.85, 2.35], 4);

    // Tuiles 100 % gratuites et sans clé API (OpenStreetMap + variantes)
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

    osmStandard.addTo(this.map);

    L.control
      .layers(
        {
          'OpenStreetMap': osmStandard,
          'OSM France (clair)': osmFrance,
          'Relief (Topo)': openTopo
        },
        null,
        { position: 'topright' }
      )
      .addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);
    return true;
  }

  /**
   * Affiche l'itinéraire complet d'un circuit sur la carte Leaflet.
   */
  renderCircuit(circuit, onMarkerClick = null) {
    if (!this.ensureInitialized()) return;
    const L = window.L;

    this.layerGroup.clearLayers();
    this.markersByDay.clear();
    this.currentBounds = null;

    const validPoints = [];
    const days = circuit?.days || [];

    days.forEach((day, idx) => {
      const lat = Number(day.coordinates?.lat);
      const lng = Number(day.coordinates?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return;
      }

      const latLng = [lat, lng];
      validPoints.push(latLng);

      const isEndpoint = idx === 0 || idx === days.length - 1;
      const icon = L.divIcon({
        className: 'custom-map-pin-wrapper',
        html: `<div class="custom-map-pin ${isEndpoint ? 'custom-map-pin--airport' : ''}">${day.dayNumber}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -14]
      });

      const marker = L.marker(latLng, { icon });
      const popupHtml = `
        <div style="min-width:190px;font-family:Inter,Segoe UI,sans-serif;">
          <div style="font-size:11px;font-weight:700;color:#0b6e99;text-transform:uppercase;">Jour ${day.dayNumber} • ${escapeHtml(day.locationName)}</div>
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

    // Trace la ligne d'itinéraire entre toutes les étapes valides
    if (validPoints.length >= 2) {
      L.polyline(validPoints, {
        color: '#0b6e99',
        weight: 3.5,
        opacity: 0.85,
        dashArray: '8, 7'
      }).addTo(this.layerGroup);
    }

    if (validPoints.length > 0) {
      this.currentBounds = L.latLngBounds(validPoints);
      this.map.invalidateSize();
      this.map.fitBounds(this.currentBounds, { padding: [36, 36], maxZoom: 11 });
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
   * Recentre la vue sur l'ensemble du circuit.
   */
  recenter() {
    if (!this.map || !this.currentBounds) return;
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
}
