/**
 * Rendu de l'Onglet 2 : Transport & Liaisons (multi-modal & recherche approfondie)
 * Prend en charge :
 *  - Avion :
 *      • Comparaison multi-aéroports dans le rayon autour de la ville de résidence
 *      • Filtre d'escales (Tous / Direct sans escale / Max 1 escale)
 *      • Compagnies aériennes variées (liens sites officiels)
 *      • Vols intérieurs inclus dans le circuit (compagnie locale + liens aller simple)
 *      • Parkings aéroport officiels (tarifs séjour) + Parkings proches notés > 4,5/5
 *      • Comparateurs pré-remplis (Google Flights, Skyscanner, Kayak) + SerpApi / Duffel
 *  - Train, Voiture (départ + arrivée + étapes waypoints), Croisière, Mixte
 */

import {
  buildGoogleFlightsUrl,
  buildKayakUrl,
  buildSkyscannerUrl,
  generateAllFlightLinks,
  generateOneWayFlightLinks
} from '../services/flightLinks.js';
import {
  COMBINABLE_TRANSPORT_META,
  buildArrivalCarRentalInfo,
  buildCarRouteLinks,
  buildCruiseSearchLinks,
  buildDetailedCarItinerary,
  buildLinksForTransportMode,
  buildTrainSearchLinks,
  getTransportIconSvg,
  getTransportModeMeta,
  resolveAirlineIataCode,
  resolveAirlineUrl
} from '../services/bookingLinks.js';
import {
  fetchLiveFlightBookingOptions,
  getActiveLiveFlightProvider,
  searchLiveFlightOffers
} from '../services/liveFlightsApi.js';
import { findAirportByIata, findAirportsWithinRadius, getAirportParkingInfo } from '../data/airports.js';
import { store } from '../state/store.js';
import { addDaysToIso, escapeHtml, formatDateFr, formatEur, formatTravelersSummary } from '../utils/formatters.js';

const EXT_ICON = `<svg class="icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

function hasValidIata(code) {
  return /^[A-Z]{3}$/.test(String(code || '').toUpperCase());
}

function normalizeCompareName(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(gare|tgv|ville|station|centre|aeroport|airport)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Résout le point de départ pertinent hors avion (gare, ville loueur ou ville de résidence),
 * en ignorant tout libellé d'aéroport IATA résiduel (ex: "LYS — Lyon-Saint Exupéry").
 */
function resolveNonFlightOrigin(criteria, mode) {
  const rawLabel = String(criteria?.originLabel || '').trim();
  const isIataLabel = /^[A-Z]{3}\s*[—-]/i.test(rawLabel) || /^[A-Z]{3}$/.test(rawLabel);
  const nonIataOrigin = isIataLabel ? '' : rawLabel;
  const homeCity = String(criteria?.homeCity || '').trim();
  const trainStation = String(criteria?.trainDepartureStation || '').trim();
  const carCity = String(criteria?.carRentalCity || '').trim();

  if (mode === 'train') {
    return trainStation || nonIataOrigin || homeCity || 'Départ';
  }
  if (mode === 'car') {
    return carCity || homeCity || nonIataOrigin || 'Départ';
  }
  return trainStation || homeCity || nonIataOrigin || carCity || 'Départ';
}

/**
 * Formate une durée ou un détail d'escales potentiellement long (séparé par « ; »)
 * en liste lisible ou paragraphe aéré.
 */
function formatRouteDetailHtml(text) {
  const raw = String(text || '').trim();
  if (!raw) return '<span style="color:var(--text-muted);">Non précisé</span>';

  const parts = raw
    .split(/\s*;\s*/)
    .map((p) => p.replace(/\.\s*$/, '').trim())
    .filter(Boolean);

  if (parts.length > 1) {
    return `<ul class="route-detail-list">${parts.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>`;
  }
  return `<p class="route-detail-text">${escapeHtml(raw)}</p>`;
}

export function renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast }) {
  const mode = criteria.transportMode || 'flight';
  const modeMeta = getTransportModeMeta(mode);
  const fp = circuit.flightPlan;
  const totalTravelers = criteria.adults + criteria.childrenAges.length;

  const airlineEntries = (fp.airlineDetails?.length
    ? fp.airlineDetails
    : (fp.airlines || []).map((name) => ({ name, url: '' }))
  ).map((a) => ({
    name: a.name,
    ...resolveAirlineUrl(a.name, a.url)
  }));

  const activeOriginIata = (store.activeDepartureIata || criteria.originIata || '').toUpperCase();
  const selectedComboModes = Array.isArray(criteria.transportModes) ? criteria.transportModes : [];
  const selectedPrimaryTransports = Array.isArray(criteria.selectedPrimaryTransports) ? criteria.selectedPrimaryTransports : [];
  const explicitlyExcludesFlight =
    selectedPrimaryTransports.length > 0 && !selectedPrimaryTransports.includes('flight') && mode !== 'flight';
  const isAirCapable =
    !explicitlyExcludesFlight &&
    (mode === 'flight' ||
      (mode !== 'other' &&
        (mode === 'mixed' || selectedComboModes.includes('flight')) &&
        hasValidIata(activeOriginIata) &&
        hasValidIata(fp.arrivalAirport.iata)));

  if (!isAirCapable) {
    renderNonFlightTransport(container, { criteria, circuit, mode, modeMeta, fp, airlineEntries, totalTravelers, onToast });
    return;
  }

  const originAirport = findAirportByIata(activeOriginIata);
  const forceRoundTrip = Boolean(store.forceRoundTripPreview);
  const stopsFilter = store.flightStopsFilter || 'any';
  const cabinClass = store.flightCabinClass || 'economy';

  const linksBundle = generateAllFlightLinks({
    originIata: activeOriginIata,
    arrivalIata: fp.arrivalAirport.iata,
    departureIata: fp.departureAirport.iata,
    startDate: criteria.startDate,
    endDate: criteria.endDate,
    adults: criteria.adults,
    childrenAges: criteria.childrenAges,
    forceRoundTrip,
    stopsFilter,
    cabinClass
  });

  // Aéroports dans le rayon autour de la ville d'origine pour comparaison multi-aéroports
  const nearbyList =
    Array.isArray(criteria.nearbyAirports) && criteria.nearbyAirports.length > 0
      ? criteria.nearbyAirports
      : findAirportsWithinRadius(criteria.homeCity || originAirport.city || 'Lyon', criteria.maxAirportDistanceKm || 200);

  // S'assure que l'aéroport actif figure dans la liste comparée
  const comparedAirports = [...nearbyList];
  if (!comparedAirports.some((a) => a.iata === activeOriginIata)) {
    comparedAirports.unshift({ ...originAirport, distanceKm: null });
  }

  // Parkings officiels + parkings proches > 4,5/5 pour l'aéroport actif
  const parkingInfo = getAirportParkingInfo(
    activeOriginIata,
    criteria.durationDays,
    criteria.startDate,
    criteria.endDate
  );

  const liveProvider = getActiveLiveFlightProvider(store.settings);
  const returnAirportDisplay = forceRoundTrip ? fp.arrivalAirport : fp.departureAirport;

  // Construit la liste de TOUS les vols du voyage (Vol international + Retour comparatif + Chaque vol intérieur)
  const tripFlightSegments = [
    {
      key: `intl:${circuit.id}:${activeOriginIata}:${fp.arrivalAirport.iata}:${returnAirportDisplay.iata}:${criteria.startDate}:${criteria.endDate}:${stopsFilter}:${cabinClass}:${liveProvider?.id || 'none'}`,
      kind: 'international',
      title: linksBundle.isOpenJaw
        ? `International (Open-Jaw) : ${activeOriginIata} → ${fp.arrivalAirport.iata} / ${returnAirportDisplay.iata} → ${activeOriginIata}`
        : `International (A/R) : ${activeOriginIata} ⇄ ${fp.arrivalAirport.iata}`,
      shortLabel: `Vol principal (${activeOriginIata} → ${fp.arrivalAirport.iata})`,
      dateLabel: `${formatDateFr(criteria.startDate, true)} → ${formatDateFr(criteria.endDate, true)}`,
      params: {
        originIata: activeOriginIata,
        arrivalIata: fp.arrivalAirport.iata,
        departureIata: returnAirportDisplay.iata,
        startDate: criteria.startDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenAges: criteria.childrenAges,
        forceRoundTrip,
        oneWay: false,
        stopsFilter,
        cabinClass
      }
    },
    ...(fp.domesticFlights || [])
      .map((df, origIdx) => ({ df, origIdx }))
      .filter(({ df }) => hasValidIata(df.fromIata) && hasValidIata(df.toIata))
      .map(({ df, origIdx }) => {
        const legDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '';
        return {
          key: `dom:${circuit.id}:${origIdx}:${df.fromIata}:${df.toIata}:${legDate}:${cabinClass}:${liveProvider?.id || 'none'}`,
          kind: 'domestic',
          domesticIndex: origIdx,
          dayNumber: df.dayNumber,
          title: `Vol intérieur (Jour ${df.dayNumber}) : ${df.fromCity} (${df.fromIata}) → ${df.toCity} (${df.toIata})`,
          shortLabel: `J${df.dayNumber} : ${df.fromIata} → ${df.toIata}`,
          dateLabel: legDate ? formatDateFr(legDate, true) : `Jour ${df.dayNumber}`,
          params: {
            originIata: df.fromIata,
            arrivalIata: df.toIata,
            departureIata: df.toIata,
            startDate: legDate,
            endDate: legDate,
            adults: criteria.adults,
            childrenAges: criteria.childrenAges,
            forceRoundTrip: false,
            oneWay: true,
            stopsFilter: 'any',
            cabinClass
          }
        };
      }),
    {
      key: `ret:${circuit.id}:${returnAirportDisplay.iata}:${activeOriginIata}:${criteria.endDate}:${stopsFilter}:${cabinClass}:${liveProvider?.id || 'none'}`,
      kind: 'return_only',
      title: `Vol retour seul (référence) : ${returnAirportDisplay.iata} → ${activeOriginIata}`,
      shortLabel: `Retour seul (${returnAirportDisplay.iata} → ${activeOriginIata})`,
      dateLabel: formatDateFr(criteria.endDate, true),
      params: {
        originIata: returnAirportDisplay.iata,
        arrivalIata: activeOriginIata,
        departureIata: activeOriginIata,
        startDate: criteria.endDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenAges: criteria.childrenAges,
        forceRoundTrip: false,
        oneWay: true,
        stopsFilter,
        cabinClass
      }
    }
  ];

  const openJawToggleHtml = fp.isOpenJaw
    ? `
      <div class="date-mode-toggle" aria-label="Type de billet">
        <button type="button" class="toggle-btn ${!forceRoundTrip ? 'active' : ''}" data-flight-mode="openjaw">
          Multi-destinations (${escapeHtml(fp.arrivalAirport.iata)} / ${escapeHtml(fp.departureAirport.iata)})
        </button>
        <button type="button" class="toggle-btn ${forceRoundTrip ? 'active' : ''}" data-flight-mode="roundtrip">
          Aller-Retour simple (${escapeHtml(fp.arrivalAirport.iata)})
        </button>
      </div>
    `
    : '';

  const domesticFlightsHtml = renderDomesticFlightsSection(
    fp.domesticFlights,
    criteria,
    totalTravelers,
    tripFlightSegments,
    liveProvider
  );
  const multiAirportHtml = renderMultiAirportComparison({
    comparedAirports: comparedAirports.slice(0, 6),
    activeOriginIata,
    criteria,
    fp,
    forceRoundTrip
  });
  const parkingHtml = renderAirportParkingSection(parkingInfo);
  const rawFlightTip = String(fp?.bookingTip || '').trim();
  const isVehicleTip = /\b(véhicule|voiture|4x4|suv|2wd|4wd|pistes?\s*f|gravillons|location\s+de\s+voiture|citadin|campervan|camping-car|berline|break|monospace|minibus)\b/i.test(rawFlightTip);
  const airBookingTip = isVehicleTip ? '' : rawFlightTip;
  const vehicleBookingTip = isVehicleTip ? rawFlightTip : '';
  const arrivalCarRentalHtml = renderArrivalCarRentalSection(
    buildArrivalCarRentalInfo({
      arrivalIata: fp.arrivalAirport.iata,
      arrivalCity: fp.arrivalAirport.city || fp.arrivalAirport.name,
      departureIata: forceRoundTrip ? fp.arrivalAirport.iata : fp.departureAirport.iata,
      departureCity: forceRoundTrip ? (fp.arrivalAirport.city || fp.arrivalAirport.name) : (fp.departureAirport.city || fp.departureAirport.name),
      destination: criteria.destination,
      startDate: criteria.startDate,
      endDate: criteria.endDate,
      adults: criteria.adults,
      childrenCount: criteria.childrenAges?.length || 0
    }),
    vehicleBookingTip
  );
  const mixedExtrasHtml = mode === 'mixed' ? renderMixedComplementaryLinks(criteria, circuit) : '';
  const combinedTransportHtml = renderCombinedTransportDetailsSection({ criteria, circuit, fp });
  const hasCarCombo = selectedComboModes.includes('car') || selectedComboModes.includes('van');
  const carComboPlan = hasCarCombo
    ? buildDetailedCarItinerary({
        origin: fp.arrivalAirport?.city || criteria.originLabel || criteria.originIata,
        destination: criteria.destination,
        arrivalCity: criteria.arrivalCity || '',
        majorStops: criteria.majorStops || [],
        days: circuit.days || [],
        startDate: criteria.startDate || '',
        firstStopName: circuit.days?.[0]?.locationName || criteria.destination
      })
    : null;
  const carComboHtml = carComboPlan ? renderDetailedCarItinerarySection(carComboPlan, vehicleBookingTip) : '';

  const activeSubTab = store.activeTransportSubTab === 'secondary' ? 'secondary' : 'primary';
  const extraModesCount = selectedComboModes.filter((m) => m !== 'flight').length;
  const secondaryTitle =
    extraModesCount > 0 || hasCarCombo
      ? '🚗 Voiture, Parkings & Autres transports'
      : '🚗 Voiture sur place & Parkings aéroport';
  const secondarySubtitle = `Parkings ${activeOriginIata} • Location ${fp.arrivalAirport.iata}${hasCarCombo ? ' • Itinéraire routier' : ''}`;
  const primarySubtitle = `${linksBundle.routeLabel}${(fp.domesticFlights || []).length > 0 ? ` + ${fp.domesticFlights.length} vol(s) intérieur(s)` : ''}`;

  container.innerHTML = `
    <div class="flights-layout">
      <div class="transport-subtabs-bar no-print" role="tablist" aria-label="Sous-onglets Transport">
        <button type="button" class="transport-subtab-btn ${activeSubTab === 'primary' ? 'active' : ''}" data-transport-subtab="primary" role="tab" aria-selected="${activeSubTab === 'primary'}">
          <strong>✈️ Vols &amp; Aéroports</strong>
          <small>${escapeHtml(primarySubtitle)}</small>
        </button>
        <button type="button" class="transport-subtab-btn ${activeSubTab === 'secondary' ? 'active' : ''}" data-transport-subtab="secondary" role="tab" aria-selected="${activeSubTab === 'secondary'}">
          <strong>${escapeHtml(secondaryTitle)}</strong>
          <small>${escapeHtml(secondarySubtitle)}</small>
        </button>
      </div>

      <div class="transport-subtab-panel" data-transport-panel="primary" ${activeSubTab !== 'primary' ? 'hidden' : ''}>
        <!-- 1. Synthèse de la liaison aérienne internationale -->
      <section class="card flight-route-card">
        <div class="route-header">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="tag ${linksBundle.isOpenJaw ? 'tag-coral' : 'tag-ocean'}">
                ${modeMeta.icon} ${linksBundle.isOpenJaw ? 'Vol Multi-destinations (Open-Jaw)' : 'Vol Aller-Retour'}
              </span>
              <span class="pill-muted">Circuit : ${escapeHtml(circuit.title)}</span>
            </div>
            <h3>Liaison aérienne internationale — Départ ${escapeHtml(activeOriginIata)}</h3>
          </div>
          ${openJawToggleHtml}
        </div>

        <div class="return-airport-callout ${linksBundle.isOpenJaw ? 'return-airport-callout--diff' : 'return-airport-callout--same'}">
          ${
            linksBundle.isOpenJaw
              ? `<strong>⇄ Vol retour depuis un aéroport différent :</strong> arrivée à <strong>${escapeHtml(fp.arrivalAirport.city)} (${escapeHtml(fp.arrivalAirport.iata)})</strong> → retour depuis <strong>${escapeHtml(returnAirportDisplay.city)} (${escapeHtml(returnAirportDisplay.iata)})</strong> <span>(Multi-destinations / Open-Jaw)</span>.`
              : `<strong>✓ Vol retour depuis le même aéroport :</strong> arrivée et retour à <strong>${escapeHtml(fp.arrivalAirport.city)} (${escapeHtml(fp.arrivalAirport.iata)})</strong> <span>(Aller-Retour classique — pas de frais d'abandon si vous louez une voiture)</span>.`
          }
        </div>

        <div class="route-visual">
          <div class="route-endpoints">
            <div class="airport-node">
              <span class="route-node-kicker">Départ</span>
              <span class="iata-code">${escapeHtml(activeOriginIata)}</span>
              <span class="airport-name">${escapeHtml(originAirport.name)}</span>
              <span class="route-date-pill">Aller : ${escapeHtml(formatDateFr(criteria.startDate, true))}</span>
            </div>

            <div class="route-connector" aria-hidden="true">
              <span class="route-connector-badge">${modeMeta.icon}</span>
              <div class="route-line"></div>
              <span class="route-connector-label">${linksBundle.isOpenJaw ? 'Multi-destinations' : 'Aller-Retour'}</span>
            </div>

            <div class="airport-node airport-node--right">
              <span class="route-node-kicker">${linksBundle.isOpenJaw ? 'Arrivée &amp; Retour' : 'Destination'}</span>
              <span class="iata-code">
                ${escapeHtml(fp.arrivalAirport.iata)}${linksBundle.isOpenJaw ? ` <span class="iata-sep">/</span> ${escapeHtml(returnAirportDisplay.iata)}` : ''}
              </span>
              <div class="airport-name">
                ${
                  linksBundle.isOpenJaw
                    ? `<div><strong>Arrivée :</strong> ${escapeHtml(fp.arrivalAirport.name)} (${escapeHtml(fp.arrivalAirport.city)})</div>
                       <div><strong>Retour :</strong> ${escapeHtml(returnAirportDisplay.name)} (${escapeHtml(returnAirportDisplay.city)})</div>`
                    : `${escapeHtml(fp.arrivalAirport.name)} (${escapeHtml(fp.arrivalAirport.city)})`
                }
              </div>
              <span class="route-date-pill">Retour : ${escapeHtml(formatDateFr(criteria.endDate, true))}</span>
            </div>
          </div>

          <div class="route-details-grid">
            <div class="route-detail-box">
              <span class="route-detail-label">Durée de vol estimée</span>
              ${formatRouteDetailHtml(fp.avgFlightDuration)}
            </div>
            <div class="route-detail-box">
              <span class="route-detail-label">Escales &amp; acheminement</span>
              ${formatRouteDetailHtml(fp.typicalStops)}
            </div>
          </div>
        </div>

        <div class="flight-info-grid">
          <div class="info-tile">
            <small>Compagnies sur la ligne</small>
            <strong>${airlineEntries.length} compagnie${airlineEntries.length > 1 ? 's' : ''}</strong>
          </div>
          <div class="info-tile">
            <small>Fourchette estimée / pers.</small>
            <strong>${formatEur(fp.estimatedPricePerPersonEur.min)} – ${formatEur(fp.estimatedPricePerPersonEur.max)}</strong>
          </div>
          <div class="info-tile">
            <small>Estimation groupe (${totalTravelers} pers.)</small>
            <strong>~${formatEur(circuit.budgetEstimateEur.flightsTotal)}</strong>
          </div>
          <div class="info-tile">
            <small>Passagers injectés</small>
            <strong>${escapeHtml(formatTravelersSummary(criteria.adults, criteria.childrenAges))}</strong>
          </div>
        </div>

        ${renderOperatorsBlock(airlineEntries, modeMeta.operatorTitle, {
          originIata: activeOriginIata,
          arrivalIata: fp.arrivalAirport.iata,
          departureIata: fp.departureAirport.iata,
          startDate: criteria.startDate,
          endDate: criteria.endDate,
          adults: criteria.adults,
          childrenAges: criteria.childrenAges,
          forceRoundTrip,
          stopsFilter,
          cabinClass
        })}

        <div class="day-tip" style="margin-bottom:${airBookingTip ? '8px' : '0'};background:var(--ocean-50);border-left-color:var(--ocean-700);">
          <strong>✈️ Pourquoi ce choix de vols &amp; d'aéroports ?</strong>
          ${escapeHtml(
            fp.flightChoiceRationale ||
              `${
                isOpenJaw
                  ? `Itinéraire multi-destinations (arrivée à ${fp.arrivalAirport.city || fp.arrivalAirport.iata} et retour depuis ${fp.departureAirport.city || fp.departureAirport.iata}) pour éviter un long trajet retour inutile.`
                  : `Aller-retour sur ${fp.arrivalAirport.city || fp.arrivalAirport.iata} (${fp.arrivalAirport.iata}), généralement le plus simple et le plus économique pour ce circuit.`
              } Escales habituelles : ${fp.typicalStops || 'direct ou 1 escale'} (${fp.avgFlightDuration || 'durée variable'}).${
                Array.isArray(fp.domesticFlights) && fp.domesticFlights.length > 0
                  ? ` Complété par ${fp.domesticFlights.length} vol${fp.domesticFlights.length > 1 ? 's' : ''} intérieur${fp.domesticFlights.length > 1 ? 's' : ''} pour optimiser les temps de trajet.`
                  : ''
              }`
          )}
        </div>

        ${airBookingTip ? `<div class="day-tip" style="margin-bottom:0;"><strong>Conseil aérien :</strong> ${escapeHtml(airBookingTip)}</div>` : ''}
      </section>

      <!-- 2. Vols intérieurs inclus dans le circuit (si présents) -->
      ${domesticFlightsHtml}

      <!-- 3. Recherche approfondie : Comparateurs pré-remplis avec filtre d'escales -->
      <section class="no-print">
        <div class="section-heading-row" style="flex-wrap:wrap;gap:10px;">
          <div>
            <h3>Recherche approfondie (${escapeHtml(linksBundle.routeLabel)})</h3>
            <span class="field-meta">Filtrez les escales et la classe de vol — s'applique aux comparateurs et aux tarifs en direct</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <div class="date-mode-toggle" role="group" aria-label="Filtre d'escales">
              <button type="button" class="toggle-btn ${stopsFilter === 'any' ? 'active' : ''}" data-stops-filter="any">Tous</button>
              <button type="button" class="toggle-btn ${stopsFilter === 'direct' ? 'active' : ''}" data-stops-filter="direct">Vols directs</button>
              <button type="button" class="toggle-btn ${stopsFilter === 'one_stop' ? 'active' : ''}" data-stops-filter="one_stop">1 escale</button>
              <button type="button" class="toggle-btn ${stopsFilter === 'two_plus_stops' ? 'active' : ''}" data-stops-filter="two_plus_stops">+ d'1 escale</button>
            </div>
            <div class="date-mode-toggle" role="group" aria-label="Classe de vol">
              <button type="button" class="toggle-btn ${cabinClass === 'economy' ? 'active' : ''}" data-cabin-class="economy">Éco</button>
              <button type="button" class="toggle-btn ${cabinClass === 'premium_economy' ? 'active' : ''}" data-cabin-class="premium_economy">Éco+</button>
              <button type="button" class="toggle-btn ${cabinClass === 'business' ? 'active' : ''}" data-cabin-class="business">Affaires</button>
              <button type="button" class="toggle-btn ${cabinClass === 'first' ? 'active' : ''}" data-cabin-class="first">Première</button>
            </div>
          </div>
        </div>

        <div class="booking-grid">
          ${linksBundle.providers
            .map(
              (provider, idx) => `
              <article class="card provider-card">
                <h4>
                  <span>${escapeHtml(provider.name)}</span>
                  <span class="tag ${idx === 0 ? 'tag-ocean' : idx === 1 ? 'tag-lagoon' : 'tag-coral'}">${escapeHtml(provider.badge)}</span>
                </h4>
                <p>${escapeHtml(provider.description)}</p>
                <div class="provider-meta">
                  <strong>Filtres :</strong> ${escapeHtml(linksBundle.routeLabel)}${escapeHtml(linksBundle.stopsLabel)} • ${escapeHtml(linksBundle.cabinLabel)} • ${escapeHtml(criteria.startDate)} → ${escapeHtml(criteria.endDate)}
                </div>
                <a
                  href="${escapeHtml(provider.url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn ${idx === 0 ? 'btn-primary' : idx === 2 ? 'btn-coral' : 'btn-secondary'} btn-full"
                >
                  <span>Rechercher sur ${escapeHtml(provider.name)}</span>
                  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              </article>
            `
            )
            .join('')}
        </div>
      </section>

      <!-- 3b. Vols en direct (temps réel) : juste au niveau de la recherche approfondie -->
      <section class="card amadeus-card">
        <div class="amadeus-header">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;flex-wrap:wrap;">
              <h4>Vols en direct (temps réel) — Tous les vols du voyage</h4>
              <span class="tag ${liveProvider ? 'tag-lagoon' : 'tag-sand'}">
                ${liveProvider ? `Connecté : ${escapeHtml(liveProvider.label)}` : 'Optionnel • Recommandé'}
              </span>
            </div>
            <p style="font-size:0.83rem;color:var(--text-secondary);">
              ${
                liveProvider
                  ? `Interrogez ${escapeHtml(liveProvider.label)} pour le vol international (Aller + Retour apparié) ET chacun des vols intérieurs du circuit.`
                  : 'Optionnel et gratuit (2 min à activer, sans carte bancaire) : affiche directement ici les vrais tarifs et horaires Google Flights de tous les vols du voyage (aller, retour et vols intérieurs) avec le total du groupe.'
              }
            </p>
          </div>

          ${
            liveProvider
              ? `<button type="button" id="btnFetchAllTripFlights" class="btn btn-primary btn-sm">Rechercher tous les vols (${tripFlightSegments.filter((s) => s.kind !== 'return_only').length})</button>`
              : `<button type="button" id="btnConfigureLiveFlights" class="btn btn-primary btn-sm">Comment activer ? (Guide 2 min)</button>`
          }
        </div>

        <div class="live-advantage-box">
          <div class="live-advantage-grid">
            <div class="live-advantage-col live-advantage-col--base">
              <div class="live-advantage-title">
                <span>📋 Rapport des vols de base</span>
              </div>
              <ul class="live-advantage-list">
                <li><strong>Estimations indicatives</strong> calculées lors de la création du circuit (non vérifiées en temps réel).</li>
                <li><strong>Ouverture manuelle</strong> de plusieurs onglets externes (aller-retour puis chaque vol intérieur séparément), avec total à additionner à la main.</li>
              </ul>
            </div>
            <div class="live-advantage-col live-advantage-col--highlight">
              <div class="live-advantage-title">
                <span>⚡ Avantage des vols en direct (temps réel)</span>
              </div>
              <ul class="live-advantage-list">
                <li><strong>Vrais tarifs et horaires du moment</strong> affichés directement ici, sans jongler entre plusieurs onglets.</li>
                <li><strong>Tous les vols du voyage en 1 clic</strong> : vol international (aller + vols retour correspondants) et chaque vol intérieur réunis au même endroit.</li>
                <li><strong>Budget aérien cumulé calculé automatiquement</strong> pour tout le groupe et par voyageur — idéal quand vous combinez plusieurs moyens de transport.</li>
                <li><strong>Gratuit et sans carte bancaire</strong> (activation guidée en 2 minutes).</li>
              </ul>
            </div>
          </div>
        </div>

        ${renderLiveTripTotalsBanner(tripFlightSegments, totalTravelers)}

        ${
          liveProvider
            ? `
            <div class="live-segments-stack">
              ${tripFlightSegments
                .map((seg) => {
                  const offers = store.liveFlightsCache[seg.key] || null;
                  const prices = offers ? offers.map((o) => Number(o.totalEur) || 0).filter((n) => n > 0) : [];
                  const bestPrice = prices.length > 0 ? Math.min(...prices) : 0;
                  return `
                    <div class="live-segment-box" data-seg-key="${escapeHtml(seg.key)}">
                      <div class="live-segment-header">
                        <div>
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span class="tag ${seg.kind === 'international' ? 'tag-ocean' : seg.kind === 'domestic' ? 'tag-coral' : 'tag-sand'}">
                              ${seg.kind === 'international' ? 'International' : seg.kind === 'domestic' ? `Vol intérieur J${seg.dayNumber}` : 'Retour seul'}
                            </span>
                            <strong>${escapeHtml(seg.title)}</strong>
                          </div>
                          <small style="color:var(--text-muted);">${escapeHtml(seg.dateLabel)}${bestPrice > 0 ? ` • Meilleur tarif trouvé : ${formatEur(bestPrice)}` : ''}</small>
                        </div>
                        <button type="button" class="btn btn-secondary btn-xs js-fetch-segment" data-seg-key="${escapeHtml(seg.key)}">
                          ${offers ? 'Actualiser' : 'Voir tarifs en direct'}
                        </button>
                      </div>
                      <div class="js-segment-results" data-seg-key="${escapeHtml(seg.key)}">
                        ${renderLiveOffersHtml(offers, totalTravelers, seg)}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
            : ''
        }
      </section>

      <!-- 4. Comparaison multi-aéroports dans le rayon autour de la ville de résidence -->
      ${multiAirportHtml}
      </div>

      <div class="transport-subtab-panel" data-transport-panel="secondary" ${activeSubTab !== 'secondary' ? 'hidden' : ''}>
        <!-- Détail par moyen de transport cumulé -->
        ${combinedTransportHtml}

        <!-- 5. Parkings aéroport officiels & parkings proches notés > 4,5/5 -->
        ${parkingHtml}

        <!-- 6. Location de voiture à l'aéroport d'arrivée (comparateurs + loueurs locaux & internationaux) -->
        ${arrivalCarRentalHtml}

        <!-- 7. Itinéraire routier détaillé & liaisons complémentaires (si transport combiné) -->
        ${carComboHtml}

        ${mixedExtrasHtml}
      </div>
    </div>
  `;

  bindTransportSubTabs(container);

  // Bascule Open-Jaw / Aller-Retour simple
  container.querySelectorAll('[data-flight-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.forceRoundTripPreview = btn.dataset.flightMode === 'roundtrip';
      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
    });
  });

  // Filtre d'escales (Tous / Direct / 1 escale / + d'1 escale)
  container.querySelectorAll('[data-stops-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.flightStopsFilter = btn.dataset.stopsFilter;
      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
    });
  });

  // Classe de vol (Éco / Éco+ / Affaires / Première)
  container.querySelectorAll('[data-cabin-class]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.flightCabinClass = btn.dataset.cabinClass;
      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
    });
  });

  // Changement d'aéroport de départ depuis le comparateur multi-aéroports
  container.querySelectorAll('.js-select-origin-airport').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.activeDepartureIata = btn.dataset.iata;
      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
      onToast(`Aéroport de départ basculé sur ${btn.dataset.iata} (vols et parkings mis à jour).`, 'success');
    });
  });

  const btnConfig = container.querySelector('#btnConfigureLiveFlights');
  if (btnConfig) {
    btnConfig.addEventListener('click', () => onOpenSettings(true));
  }

  // Recherche individuelle d'un segment (international, vol intérieur ou retour seul)
  const fetchSegmentByKey = async (segKey, silent = false) => {
    const seg = tripFlightSegments.find((s) => s.key === segKey);
    if (!seg) return;

    const btn = container.querySelector(`.js-fetch-segment[data-seg-key="${CSS.escape(segKey)}"]`);
    const zone = container.querySelector(`.js-segment-results[data-seg-key="${CSS.escape(segKey)}"]`);
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Recherche...';
    }
    if (zone) {
      zone.innerHTML = `<div style="display:flex;align-items:center;gap:10px;padding:10px 0;"><div class="spinner" style="width:20px;height:20px;border-width:2.5px;"></div><span style="font-size:0.82rem;">Interrogation de ${escapeHtml(liveProvider.label)} (${escapeHtml(seg.shortLabel)})...</span></div>`;
    }

    try {
      const offers = await searchLiveFlightOffers(seg.params, store.settings);
      store.liveFlightsCache[segKey] = offers;
      if (!silent) {
        onToast(`${offers.length} offre(s) trouvée(s) pour ${seg.shortLabel}.`, 'success');
      }
      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
    } catch (err) {
      if (zone) {
        zone.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      }
      if (!silent) onToast(`Erreur sur ${seg.shortLabel}.`, 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Réessayer';
      }
    }
  };

  container.querySelectorAll('.js-fetch-segment').forEach((btn) => {
    btn.addEventListener('click', () => {
      const segKey = btn.dataset.segKey;
      if (btn.dataset.scrollToLive === 'true') {
        const box = container.querySelector(`.live-segment-box[data-seg-key="${CSS.escape(segKey)}"]`);
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      fetchSegmentByKey(segKey, false);
    });
  });

  // Bouton global : rechercher le vol international + tous les vols intérieurs du circuit
  const btnFetchAll = container.querySelector('#btnFetchAllTripFlights');
  if (btnFetchAll) {
    btnFetchAll.addEventListener('click', async () => {
      const targetSegs = tripFlightSegments.filter((s) => s.kind !== 'return_only');
      btnFetchAll.disabled = true;
      btnFetchAll.textContent = `Recherche (0/${targetSegs.length})...`;

      let done = 0;
      for (const seg of targetSegs) {
        btnFetchAll.textContent = `Recherche (${done + 1}/${targetSegs.length})...`;
        try {
          const offers = await searchLiveFlightOffers(seg.params, store.settings);
          store.liveFlightsCache[seg.key] = offers;
        } catch (err) {
          onToast(`Erreur sur ${seg.shortLabel} : ${err.message}`, 'error');
        }
        done += 1;
      }

      renderFlightsTab(container, { criteria, circuit, onOpenSettings, onToast });
      onToast(`Tarifs temps réel actualisés pour ${done} vol(s) du voyage !`, 'success');
    });
  }

  // Bouton « Voir les vols retour correspondants » (SerpApi departure_token)
  container.querySelectorAll('.js-fetch-return-options').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const segKey = btn.dataset.segKey;
      const token = btn.dataset.departureToken;
      const offerIdx = btn.dataset.offerIdx;
      const seg = tripFlightSegments.find((s) => s.key === segKey);
      const retZone = container.querySelector(`.js-return-offers-zone[data-ret-id="${CSS.escape(`${segKey}:${offerIdx}`)}"]`);
      if (!seg || !token || !retZone) return;

      btn.disabled = true;
      btn.textContent = 'Chargement retour...';
      retZone.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;font-size:0.8rem;"><div class="spinner" style="width:16px;height:16px;border-width:2px;"></div><span>Recherche des vols retour appariés...</span></div>`;

      try {
        const retOffers = await searchLiveFlightOffers(
          { ...seg.params, departureToken: token },
          store.settings
        );
        store.liveFlightsCache[`retToken:${segKey}:${offerIdx}`] = retOffers;
        retZone.innerHTML = renderMatchedReturnOffersHtml(retOffers, totalTravelers, seg);
        btn.textContent = 'Vols retour affichés';
      } catch (err) {
        retZone.innerHTML = `<div class="alert alert-error" style="margin-top:6px;">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Réessayer retour';
      }
    });
  });

  // Délégation pour les boutons « Réserver ce vol exact (compagnie) » (SerpApi booking_token)
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('.js-fetch-booking-options');
    if (!btn) return;

    const segKey = btn.dataset.segKey;
    const bookingToken = btn.dataset.bookingToken;
    const cacheKey = btn.dataset.bookCacheKey;
    const seg = tripFlightSegments.find((s) => s.key === segKey);
    const zone = container.querySelector(`.js-booking-options-zone[data-book-zone="${CSS.escape(cacheKey)}"]`);
    if (!seg || !bookingToken || !zone) return;

    btn.disabled = true;
    btn.textContent = 'Chargement des liens...';
    zone.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;font-size:0.8rem;"><div class="spinner" style="width:16px;height:16px;border-width:2px;"></div><span>Récupération des liens directs de réservation compagnie...</span></div>`;

    try {
      const result = await fetchLiveFlightBookingOptions(bookingToken, seg.params, store.settings);
      store.liveFlightsCache[cacheKey] = result;
      zone.innerHTML = renderBookingOptionsHtml(result, seg);
      btn.textContent = 'Liens de réservation affichés';
    } catch (err) {
      zone.innerHTML = `<div class="alert alert-error" style="margin-top:6px;">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = 'Réessayer réservation';
    }
  });

  if (carComboPlan) {
    bindCarCopyButtons(container, carComboPlan, onToast);
  }
}

/**
 * Affiche la liste des vols intérieurs inclus ou recommandés dans le circuit.
 */
function renderDomesticFlightsSection(
  domesticFlights,
  criteria,
  totalTravelers,
  tripFlightSegments = [],
  liveProvider = null
) {
  if (!Array.isArray(domesticFlights) || domesticFlights.length === 0) return '';

  return `
    <section class="card flight-route-card">
      <div class="route-header">
        <div>
          <span class="tag tag-coral">Vols intérieurs du circuit (${domesticFlights.length})</span>
          <h3 style="margin-top:4px;">Vols intérieurs inclus / recommandés</h3>
        </div>
      </div>

      <div class="domestic-flights-list">
        ${domesticFlights
          .map((df, idx) => {
            const flightDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '';
            const airlineLink = resolveAirlineUrl(df.airlineName, df.airlineUrl);
            const hasCodes = hasValidIata(df.fromIata) && hasValidIata(df.toIata);
            const oneWayLinks =
              hasCodes && flightDate
                ? generateOneWayFlightLinks({
                    fromIata: df.fromIata,
                    toIata: df.toIata,
                    date: flightDate,
                    adults: criteria.adults,
                    childrenAges: criteria.childrenAges,
                    cabinClass: store.flightCabinClass || 'economy'
                  })
                : null;
            const groupEst = df.estimatedPricePerPersonEur * totalTravelers;
            const matchingSeg = tripFlightSegments.find(
              (s) => s.kind === 'domestic' && s.domesticIndex === idx
            );
            const cachedDom = matchingSeg ? store.liveFlightsCache[matchingSeg.key] : null;
            const domPrices = cachedDom ? cachedDom.map((o) => Number(o.totalEur) || 0).filter((n) => n > 0) : [];
            const liveDomBest = domPrices.length > 0 ? Math.min(...domPrices) : 0;

            return `
              <div class="domestic-flight-row">
                <div class="domestic-flight-main">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="tag tag-ocean">Jour ${df.dayNumber}${flightDate ? ` • ${escapeHtml(formatDateFr(flightDate, true))}` : ''}</span>
                    <strong>${escapeHtml(df.fromCity)} (${escapeHtml(df.fromIata)}) → ${escapeHtml(df.toCity)} (${escapeHtml(df.toIata)})</strong>
                    <span class="pill-muted">${escapeHtml(df.duration)}</span>
                    ${liveDomBest > 0 ? `<span class="tag tag-lagoon">En direct : ${formatEur(liveDomBest)}</span>` : ''}
                  </div>
                  <div style="font-size:0.81rem;color:var(--text-secondary);margin-top:4px;">
                    Compagnie : <a href="${escapeHtml(airlineLink.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link"><strong>${escapeHtml(df.airlineName)}</strong> ${EXT_ICON}</a>
                    ${df.reason ? ` • ${escapeHtml(df.reason)}` : ''}
                  </div>
                  ${
                    oneWayLinks || (liveProvider && matchingSeg)
                      ? `
                      <div class="domestic-links-row no-print">
                        ${
                          oneWayLinks
                            ? `
                            <a href="${escapeHtml(oneWayLinks.googleFlights)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google">Google Flights ${EXT_ICON}</a>
                            <a href="${escapeHtml(oneWayLinks.skyscanner)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--booking">Skyscanner ${EXT_ICON}</a>
                            <a href="${escapeHtml(oneWayLinks.kayak)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--airbnb">Kayak ${EXT_ICON}</a>
                          `
                            : ''
                        }
                        ${
                          liveProvider && matchingSeg
                            ? `<button type="button" class="btn btn-outline btn-xs js-fetch-segment" data-seg-key="${escapeHtml(matchingSeg.key)}" data-scroll-to-live="true">${cachedDom ? 'Actualiser tarif en direct' : 'Tarif temps réel'}</button>`
                            : ''
                        }
                      </div>
                    `
                      : ''
                  }
                </div>
                <div style="text-align:right;flex-shrink:0;">
                  <div class="offer-price" style="font-size:1.02rem;">~${formatEur(df.estimatedPricePerPersonEur)} / pers.</div>
                  <small style="color:var(--text-muted);">~${formatEur(groupEst)} groupe</small>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

/**
 * Tableau comparatif multi-aéroports dans le rayon autour de la ville de résidence.
 */
function renderMultiAirportComparison({ comparedAirports, activeOriginIata, criteria, fp, forceRoundTrip }) {
  if (!comparedAirports || comparedAirports.length === 0) return '';

  const homeLabel = criteria.homeCity || 'votre ville';
  const radiusLabel = criteria.maxAirportDistanceKm || 200;

  return `
    <section class="card flight-route-card no-print">
      <div class="route-header">
        <div>
          <span class="tag tag-ocean">Comparateur multi-aéroports (rayon ${radiusLabel} km autour de ${escapeHtml(homeLabel)})</span>
          <h3 style="margin-top:4px;">Comparer les départs depuis plusieurs aéroports accessibles</h3>
          <p class="field-meta">Testez les vols directs ou avec escales depuis chaque aéroport de votre rayon, ou cliquez sur « Choisir » pour afficher ses parkings.</p>
        </div>
      </div>

      <div class="multi-airport-list">
        ${comparedAirports
          .map((airport) => {
            const isActive = airport.iata === activeOriginIata;
            const baseParams = {
              originIata: airport.iata,
              arrivalIata: fp.arrivalAirport.iata,
              departureIata: fp.departureAirport.iata,
              startDate: criteria.startDate,
              endDate: criteria.endDate,
              adults: criteria.adults,
              childrenAges: criteria.childrenAges,
              forceRoundTrip
            };
            const directGf = buildGoogleFlightsUrl({ ...baseParams, stopsFilter: 'direct' });
            const anyGf = buildGoogleFlightsUrl({ ...baseParams, stopsFilter: 'any' });
            const anySky = buildSkyscannerUrl({ ...baseParams, stopsFilter: 'any' });
            const anyKayak = buildKayakUrl({ ...baseParams, stopsFilter: 'any' });

            return `
              <div class="multi-airport-row ${isActive ? 'multi-airport-row--active' : ''}">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong style="font-family:var(--font-display);color:var(--ocean-900);">${escapeHtml(airport.iata)} — ${escapeHtml(airport.name)}</strong>
                    ${airport.distanceKm !== null && airport.distanceKm !== undefined ? `<span class="pill-muted">~${airport.distanceKm} km</span>` : ''}
                    ${isActive ? '<span class="tag tag-lagoon">Aéroport actif</span>' : ''}
                  </div>
                </div>
                <div class="multi-airport-actions">
                  <a href="${escapeHtml(directGf)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google" title="Vols directs uniquement">Direct (GF) ${EXT_ICON}</a>
                  <a href="${escapeHtml(anyGf)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google" title="Avec ou sans escales">Avec escales (GF) ${EXT_ICON}</a>
                  <a href="${escapeHtml(anySky)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--booking">Skyscanner ${EXT_ICON}</a>
                  <a href="${escapeHtml(anyKayak)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--airbnb">Kayak ${EXT_ICON}</a>
                  ${
                    !isActive
                      ? `<button type="button" class="btn btn-secondary btn-xs js-select-origin-airport" data-iata="${escapeHtml(airport.iata)}">Choisir</button>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

/**
 * Bloc Parkings à l'aéroport de départ :
 *  - Parkings officiels de l'aéroport (tarifs estimés pour la durée du voyage)
 *  - Parkings proches privés avec réputation > 4,5 / 5
 */
function renderAirportParkingSection(parkingInfo) {
  return `
    <section class="card flight-route-card">
      <div class="route-header">
        <div>
          <span class="tag tag-lagoon">Stationnement • ${escapeHtml(parkingInfo.iata)} (${parkingInfo.durationDays} jours)</span>
          <h3 style="margin-top:4px;">Parkings à ${escapeHtml(parkingInfo.airportName)}</h3>
          <p class="field-meta">
            Tarifs indicatifs estimés pour <strong>${parkingInfo.durationDays} jours</strong>
            ${parkingInfo.startDate && parkingInfo.endDate ? `(${escapeHtml(formatDateFr(parkingInfo.startDate, true))} → ${escapeHtml(formatDateFr(parkingInfo.endDate, true))})` : ''}
            — réservation en ligne conseillée pour obtenir le meilleur tarif.
          </p>
        </div>
        <a href="${escapeHtml(parkingInfo.officialPortalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm no-print">
          <span>Portail parkings officiels</span>
          ${EXT_ICON}
        </a>
      </div>

      <div class="parking-grid">
        <!-- Colonne 1 : Parkings officiels -->
        <div class="parking-column">
          <div class="subblock-heading">Parkings officiels de l'aéroport</div>
          ${parkingInfo.official
            .map(
              (p) => `
              <div class="parking-item">
                <div>
                  <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">
                    <strong>${escapeHtml(p.name)}</strong> ${EXT_ICON}
                  </a>
                  <small>${escapeHtml(p.type)}</small>
                </div>
                <span class="parking-price">~${formatEur(p.estimatedTotalEur)}</span>
              </div>
            `
            )
            .join('')}
        </div>

        <!-- Colonne 2 : Parkings proches réputés > 4,5/5 -->
        <div class="parking-column">
          <div class="subblock-heading" style="color:var(--lagoon-700);">Parkings proches &amp; voituriers (note &gt; 4,5 / 5)</div>
          ${parkingInfo.nearbyTopRated
            .map(
              (p) => `
              <div class="parking-item parking-item--nearby">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">
                      <strong>${escapeHtml(p.name)}</strong> ${EXT_ICON}
                    </a>
                    <span class="rating-pill">★ ${Number(p.rating).toFixed(1)}/5</span>
                  </div>
                  <small>${escapeHtml(p.access)} • ${escapeHtml(p.reviewCount)}</small>
                </div>
                <span class="parking-price">~${formatEur(p.estimatedTotalEur)}</span>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="airlines-links-grid no-print">
        <span class="field-meta" style="align-self:center;font-weight:600;">Comparer d'autres parkings proches :</span>
        ${parkingInfo.comparators
          .map(
            (c) =>
              `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill" style="padding:4px 10px;font-size:0.76rem;">${escapeHtml(c.name)} ${EXT_ICON}</a>`
          )
          .join('')}
      </div>
    </section>
  `;
}

/**
 * Bloc Location de voiture à l'aéroport d'arrivée (et restitution open-jaw si différente).
 */
function renderArrivalCarRentalSection(rentalInfo, vehicleTip = '') {
  if (!rentalInfo || !rentalInfo.arrivalIata) return '';

  const pickupText = rentalInfo.isOneWay
    ? `Prise en charge : ${rentalInfo.arrivalIata} (${rentalInfo.arrivalCity}) → Restitution : ${rentalInfo.departureIata} (${rentalInfo.departureCity}) • Aller simple`
    : `Prise en charge & restitution : ${rentalInfo.arrivalIata} (${rentalInfo.arrivalCity})`;

  return `
    <section class="card flight-route-card">
      <div class="route-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="tag ${rentalInfo.isOneWay ? 'tag-coral' : 'tag-ocean'}">
              ${getTransportIconSvg('car')} Location de voiture à l'arrivée (${escapeHtml(rentalInfo.arrivalIata)}${rentalInfo.isOneWay ? ` → ${escapeHtml(rentalInfo.departureIata)}` : ''})
            </span>
          </div>
          <h3>Loueurs de voiture à l'aéroport d'arrivée</h3>
          <p class="field-meta">${escapeHtml(pickupText)} • Catégorie conseillée : <strong>${escapeHtml(rentalInfo.recommendedCategory)}</strong></p>
        </div>
      </div>

      <!-- Comparateurs de location pré-remplis -->
      <div class="rental-comparators-grid no-print">
        ${rentalInfo.comparators
          .map(
            (comp, idx) => `
            <div class="rental-comp-card">
              <h5>
                <span>${escapeHtml(comp.name)}</span>
                <span class="tag ${idx === 0 ? 'tag-ocean' : 'tag-sand'}">${escapeHtml(comp.badge)}</span>
              </h5>
              <p>${escapeHtml(comp.description)}</p>
              <a href="${escapeHtml(comp.url)}" target="_blank" rel="noopener noreferrer" class="btn ${idx === 0 ? 'btn-primary' : 'btn-outline'} btn-xs">
                <span>Comparer sur ${escapeHtml(comp.name)}</span>
                ${EXT_ICON}
              </a>
            </div>
          `
          )
          .join('')}
      </div>

      <!-- Loueurs locaux réputés de la destination (si connus) -->
      ${
        rentalInfo.localRentals.length > 0
          ? `
          <div class="airlines-direct-block">
            <div class="subblock-heading" style="color:var(--lagoon-700);">Loueurs locaux très bien notés à ${escapeHtml(rentalInfo.arrivalIata)}</div>
            <div class="parking-column">
              ${rentalInfo.localRentals
                .map(
                  (loc) => `
                  <div class="parking-item parking-item--nearby">
                    <div>
                      <a href="${escapeHtml(loc.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">
                        <strong>${escapeHtml(loc.name)}</strong> ${EXT_ICON}
                      </a>
                      <small>${escapeHtml(loc.note)}</small>
                    </div>
                    <span class="tag tag-lagoon">Recommandé</span>
                  </div>
                `
                )
                .join('')}
            </div>
          </div>
        `
          : ''
      }

      <!-- Grands loueurs internationaux en aéroport -->
      <div class="airlines-direct-block">
        <div class="subblock-heading">Agences internationales présentes en aéroport (sites officiels)</div>
        <div class="airlines-links-grid">
          ${rentalInfo.internationalRentals
            .map(
              (r) =>
                `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">${escapeHtml(r.name)} ${EXT_ICON}</a>`
            )
            .join('')}
        </div>
      </div>

      ${vehicleTip ? `<div class="day-tip" style="margin-bottom:8px;"><strong>Conseil véhicule pour cet itinéraire :</strong> ${escapeHtml(vehicleTip)}</div>` : ''}

      <div class="day-tip" style="margin-bottom:0;">
        <strong>Conseil location aéroport :</strong> vérifiez que votre carte bancaire porte bien la mention <strong>CRÉDIT</strong> (pour la caution loueur)${rentalInfo.isOneWay ? ' et comparez les frais d\'abandon (« one-way fee ») entre les agences.' : '.'}
      </div>
    </section>
  `;
}

/**
 * Copie un texte dans le presse-papiers avec fallback compatible WebView2.
 */
async function copyTextSafe(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback ci-dessous
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    return true;
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}

/**
 * Affiche le plan routier détaillé avec toutes les grandes étapes journalières,
 * les liens Google Maps pré-remplis (tracé global + tronçons + jour par jour)
 * et les raccourcis ViaMichelin (ouverture + copie des étapes).
 */
function renderDetailedCarItinerarySection(plan, vehicleTip = '') {
  if (!plan || !Array.isArray(plan.stages) || plan.stages.length < 2) return '';

  const stageCount = plan.stages.length;
  const legByToStage = new Map(plan.legs.map((leg) => [leg.to, leg]));

  return `
    <section class="card flight-route-card">
      <div class="route-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="tag tag-ocean">${getTransportIconSvg('car')} Plan routier détaillé • ${stageCount} grandes étapes</span>
            ${plan.isCondensed ? '<span class="tag tag-coral">Circuit long : découpage multi-tronçons Google Maps disponible</span>' : ''}
          </div>
          <h3>Grandes étapes journalières — Google Maps &amp; ViaMichelin</h3>
          <p class="field-meta">Ouvrez le tracé complet avec toutes les étapes journalières dans Google Maps, chaque trajet du jour individuellement, ou copiez vos étapes en 1 clic pour calculer péages &amp; carburant sur ViaMichelin.</p>
        </div>
      </div>

      <div class="car-plan-actions no-print">
        <a href="${escapeHtml(plan.fullGoogleMapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
          <span>Ouvrir le circuit complet dans Google Maps</span>
          ${EXT_ICON}
        </a>
        <a href="${escapeHtml(plan.viaMichelinUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
          <span>Ouvrir ViaMichelin (Péages &amp; carburant)</span>
          ${EXT_ICON}
        </a>
        <button type="button" class="btn btn-outline btn-sm js-copy-car-all">
          Copier toutes les étapes (ViaMichelin)
        </button>
      </div>

      ${
        plan.googleMapsChunks.length > 0
          ? `
          <div class="car-chunks-bar no-print">
            <span class="field-meta" style="font-weight:600;color:var(--text-primary);">Tracé 100 % complet par tronçons (Google Maps limite à 9 étapes intermédiaires par lien) :</span>
            <div class="airlines-links-grid" style="margin-top:6px;">
              ${plan.googleMapsChunks
                .map(
                  (chunk) => `
                  <a href="${escapeHtml(chunk.url)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google">
                    Partie ${chunk.part} : ${escapeHtml(chunk.fromLabel)} → ${escapeHtml(chunk.toLabel)} (${escapeHtml(chunk.dayRange)}) ${EXT_ICON}
                  </a>
                `
                )
                .join('')}
            </div>
          </div>
        `
          : ''
      }

      <div class="car-plan-list">
        ${plan.stages
          .map((stage, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === stageCount - 1;
            const leg = legByToStage.get(stage);
            const markerText = isFirst ? 'A' : isLast ? 'B' : String(idx);
            const markerClass = isFirst
              ? 'car-stage-marker--start'
              : isLast
                ? 'car-stage-marker--end'
                : '';

            return `
              <div class="car-stage-row">
                <div class="car-stage-marker ${markerClass}">${escapeHtml(markerText)}</div>
                <div class="car-stage-body">
                  <div class="car-stage-top">
                    <span class="tag ${isFirst ? 'tag-ocean' : isLast ? 'tag-coral' : 'tag-sand'}">${escapeHtml(stage.dayLabel)}</span>
                    ${stage.dateIso ? `<span class="pill-muted">${escapeHtml(formatDateFr(stage.dateIso, true))}</span>` : ''}
                    <strong>${escapeHtml(stage.label)}</strong>
                    ${stage.travelTime ? `<span class="car-stage-drive">${escapeHtml(stage.travelTime)}</span>` : ''}
                  </div>
                  ${
                    stage.title && !isFirst
                      ? `<div class="car-stage-desc">${escapeHtml(stage.title)}${stage.extraTitles?.length ? ` • ${escapeHtml(stage.extraTitles.join(' • '))}` : ''}</div>`
                      : ''
                  }
                  ${
                    leg
                      ? `<div class="car-stage-leg-note">Trajet : <strong>${escapeHtml(leg.from.label)} → ${escapeHtml(leg.to.label)}</strong></div>`
                      : ''
                  }
                </div>
                <div class="car-stage-actions no-print">
                  ${
                    leg
                      ? `<a href="${escapeHtml(leg.googleMapsUrl)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google" title="Ouvrir l'étape ${escapeHtml(leg.from.label)} → ${escapeHtml(leg.to.label)} dans Google Maps">Google Maps ${EXT_ICON}</a>`
                      : ''
                  }
                  <button
                    type="button"
                    class="btn btn-outline btn-xs js-copy-car-stage"
                    data-stage-text="${escapeHtml(stage.label)}"
                    title="Copier « ${escapeHtml(stage.label)} » pour le coller dans ViaMichelin"
                  >
                    Copier
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      ${vehicleTip ? `<div class="day-tip" style="margin-bottom:8px;"><strong>Conseil véhicule pour cet itinéraire :</strong> ${escapeHtml(vehicleTip)}</div>` : ''}

      <div class="day-tip" style="margin-bottom:0;">
        <strong>Astuce ViaMichelin :</strong> ViaMichelin ne permet plus le pré-remplissage automatique via lien URL (jusqu'à 15 étapes possibles sur le site). Cliquez sur <strong>« Ouvrir ViaMichelin »</strong> puis utilisez les boutons <strong>« Copier »</strong> sur chaque étape ci-dessus pour calculer vos péages et votre carburant en quelques secondes.
      </div>
    </section>
  `;
}

/**
 * Rendu dédié pour les modes Train, Voiture / Road-trip, Croisière / Ferry et Mixte sans avion.
 */
function renderNonFlightTransport(container, { criteria, circuit, mode, modeMeta, fp, airlineEntries, totalTravelers, onToast }) {
  const originName = resolveNonFlightOrigin(criteria, mode);
  const normOrigin = normalizeCompareName(originName);
  const normHome = normalizeCompareName(criteria.homeCity || '');
  const isSameAsOrigin = (candidate) => {
    const n = normalizeCompareName(candidate);
    if (!n) return true;
    return (normOrigin && (n === normOrigin || n.includes(normOrigin) || normOrigin.includes(n))) ||
      (normHome && (n === normHome || n.includes(normHome) || normHome.includes(n)));
  };

  let arrivalCity =
    mode === 'car' && criteria.arrivalCity?.trim()
      ? criteria.arrivalCity.trim()
      : fp.arrivalAirport?.city || criteria.destination;

  // Si l'IA a inversé arrivalAirport avec la ville de départ (ex: Le Creusot), retrouver la vraie destination
  if (!(mode === 'car' && criteria.arrivalCity?.trim()) && isSameAsOrigin(arrivalCity)) {
    const distinctDay = (circuit.days || []).find((d) => d?.locationName && !isSameAsOrigin(d.locationName));
    arrivalCity = distinctDay?.locationName || criteria.destination || arrivalCity;
  }

  let arrivalHub =
    mode === 'car' && criteria.arrivalCity?.trim()
      ? 'Ville d\'arrivée finale (route)'
      : fp.arrivalAirport?.name || fp.arrivalAirport?.city || circuit.days?.[0]?.locationName || criteria.destination;

  if (
    !(mode === 'car' && criteria.arrivalCity?.trim()) &&
    (isSameAsOrigin(arrivalHub) || (/lyon/i.test(arrivalHub) && !/lyon/i.test(arrivalCity)))
  ) {
    arrivalHub = mode === 'train' ? `Gare / étape principale : ${arrivalCity}` : arrivalCity;
  }
  const firstStop = circuit.days?.[0]?.locationName || criteria.destination;

  const carPlan =
    mode === 'car' || mode === 'mixed'
      ? buildDetailedCarItinerary({
          origin: originName,
          destination: criteria.destination,
          arrivalCity: criteria.arrivalCity || '',
          majorStops: criteria.majorStops || [],
          days: circuit.days || [],
          startDate: criteria.startDate || '',
          firstStopName: firstStop
        })
      : null;

  let providers = [];
  let defaultOperators = [];

  if (mode === 'train') {
    providers = buildTrainSearchLinks({
      origin: originName,
      destination: arrivalCity,
      startDate: criteria.startDate,
      endDate: criteria.endDate
    });
    defaultOperators = ['SNCF Connect', 'Trainline', 'Eurostar', 'Trenitalia', 'Deutsche Bahn', 'SBB'];
  } else if (mode === 'car') {
    providers = buildCarRouteLinks({
      origin: originName,
      destination: criteria.destination,
      arrivalCity: criteria.arrivalCity || '',
      majorStops: criteria.majorStops || [],
      firstStopName: firstStop,
      days: circuit.days || [],
      startDate: criteria.startDate || ''
    });
    defaultOperators = ['ViaMichelin', 'Sixt', 'Europcar', 'Yescapa', 'Roadsurfer'];
  } else if (mode === 'cruise') {
    providers = buildCruiseSearchLinks({
      originPort: originName,
      destination: criteria.destination
    });
    defaultOperators = ['MSC Croisières', 'Costa Croisières', 'Ponant', 'Hurtigruten', 'Corsica Ferries', 'Direct Ferries'];
  } else if (mode === 'other') {
    const customStart = criteria.otherTransportDescription || originName;
    providers = [
      buildCarRouteLinks({
        origin: customStart,
        destination: criteria.destination,
        arrivalCity: '',
        majorStops: criteria.majorStops || [],
        firstStopName: firstStop,
        days: circuit.days || [],
        startDate: criteria.startDate || ''
      })[0],
      buildTrainSearchLinks({ origin: originName, destination: arrivalCity, startDate: criteria.startDate, endDate: criteria.endDate })[1]
    ].filter(Boolean);
    defaultOperators = ['Rome2Rio', 'Google Maps', 'ViaMichelin'];
  } else {
    providers = [
      buildTrainSearchLinks({ origin: originName, destination: arrivalCity, startDate: criteria.startDate, endDate: criteria.endDate })[0],
      buildCarRouteLinks({
        origin: originName,
        destination: criteria.destination,
        arrivalCity: criteria.arrivalCity || '',
        majorStops: criteria.majorStops || [],
        firstStopName: firstStop,
        days: circuit.days || [],
        startDate: criteria.startDate || ''
      })[0],
      buildCruiseSearchLinks({ originPort: originName, destination: criteria.destination })[1]
    ];
    defaultOperators = ['SNCF Connect', 'Trainline', 'Direct Ferries', 'Sixt'];
  }

  const operatorsToShow =
    airlineEntries.length > 0
      ? airlineEntries
      : defaultOperators.map((name) => ({ name, ...resolveAirlineUrl(name) }));

  const costLabel =
    mode === 'car'
      ? 'Carburant & péages (estim.)'
      : mode === 'cruise'
        ? 'Estimation croisière / ferry'
        : mode === 'train'
          ? 'Estimation billets train'
          : 'Estimation transport principal';

  const domesticFlightsHtml = renderDomesticFlightsSection(fp.domesticFlights, criteria, totalTravelers);
  const rawCarTip = String(fp?.bookingTip || '').trim();
  const detailedCarPlanHtml = carPlan ? renderDetailedCarItinerarySection(carPlan, rawCarTip) : '';
  const combinedTransportHtml = renderCombinedTransportDetailsSection({ criteria, circuit, fp });
  const activeSubTab = store.activeTransportSubTab === 'secondary' ? 'secondary' : 'primary';

  const secondaryBodyHtml =
    combinedTransportHtml || detailedCarPlanHtml || domesticFlightsHtml
      ? `${combinedTransportHtml}${detailedCarPlanHtml}${domesticFlightsHtml}`
      : `
        <section class="card flight-route-card">
          <h3>🧭 Déplacements sur place &amp; transports complémentaires</h3>
          <p class="field-meta" style="margin-top:6px;">
            Votre trajet principal est configuré en <strong>${escapeHtml(modeMeta.label)}</strong>. Retrouvez ci-dessous les liens directs pour planifier vos déplacements locaux sur place.
          </p>
          <div class="airlines-links-grid" style="margin-top:12px;">
            <a href="https://www.rome2rio.com/fr/" target="_blank" rel="noopener noreferrer" class="airline-link-pill">Rome2Rio (Trains, Bus, Ferries) ${EXT_ICON}</a>
            <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(criteria.destination || '')}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">Google Maps (${escapeHtml(criteria.destination || 'Destination')}) ${EXT_ICON}</a>
          </div>
        </section>
      `;

  container.innerHTML = `
    <div class="flights-layout">
      <div class="transport-subtabs-bar no-print" role="tablist" aria-label="Sous-onglets Transport">
        <button type="button" class="transport-subtab-btn ${activeSubTab === 'primary' ? 'active' : ''}" data-transport-subtab="primary" role="tab" aria-selected="${activeSubTab === 'primary'}">
          <strong>${modeMeta.icon} Trajet principal (${escapeHtml(modeMeta.label)})</strong>
          <small>${escapeHtml(originName)} ⇄ ${escapeHtml(arrivalCity)}</small>
        </button>
        <button type="button" class="transport-subtab-btn ${activeSubTab === 'secondary' ? 'active' : ''}" data-transport-subtab="secondary" role="tab" aria-selected="${activeSubTab === 'secondary'}">
          <strong>🧭 Sur place &amp; Transports combinés</strong>
          <small>${carPlan ? 'Itinéraire routier détaillé &amp; étapes' : 'Détails par mode &amp; liaisons locales'}</small>
        </button>
      </div>

      <div class="transport-subtab-panel" data-transport-panel="primary" ${activeSubTab !== 'primary' ? 'hidden' : ''}>
        <section class="card flight-route-card">
        <div class="route-header">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="tag tag-ocean">${modeMeta.icon} ${escapeHtml(modeMeta.label)}</span>
              <span class="pill-muted">Circuit : ${escapeHtml(circuit.title)}</span>
            </div>
            <h3>Organisation du trajet — ${escapeHtml(modeMeta.label)}</h3>
          </div>
        </div>

        <div class="route-visual">
          <div class="route-endpoints">
            <div class="airport-node">
              <span class="route-node-kicker">Départ</span>
              <span class="iata-code" style="font-size:1.25rem;">${escapeHtml(originName)}</span>
              <span class="airport-name">Point de départ</span>
              <span class="route-date-pill">Départ : ${escapeHtml(formatDateFr(criteria.startDate, true))}</span>
            </div>

            <div class="route-connector" aria-hidden="true">
              <span class="route-connector-badge">${modeMeta.icon}</span>
              <div class="route-line"></div>
              <span class="route-connector-label">${escapeHtml(modeMeta.label)}</span>
            </div>

            <div class="airport-node airport-node--right">
              <span class="route-node-kicker">Destination</span>
              <span class="iata-code" style="font-size:1.25rem;">${escapeHtml(arrivalCity)}</span>
              <span class="airport-name">${escapeHtml(arrivalHub)}</span>
              <span class="route-date-pill">Retour : ${escapeHtml(formatDateFr(criteria.endDate, true))}</span>
            </div>
          </div>

          <div class="route-details-grid">
            <div class="route-detail-box">
              <span class="route-detail-label">Durée / distance estimée</span>
              ${formatRouteDetailHtml(fp.avgFlightDuration || `${circuit.totalDistanceKm} km`)}
            </div>
            <div class="route-detail-box">
              <span class="route-detail-label">Correspondances &amp; étapes</span>
              ${formatRouteDetailHtml(fp.typicalStops || modeMeta.label)}
            </div>
          </div>
        </div>

        <div class="flight-info-grid">
          <div class="info-tile">
            <small>Mode principal</small>
            <strong>${modeMeta.icon} ${escapeHtml(modeMeta.label)}</strong>
          </div>
          <div class="info-tile">
            <small>Distance circuit</small>
            <strong>${circuit.totalDistanceKm} km estimés</strong>
          </div>
          <div class="info-tile">
            <small>${escapeHtml(costLabel)} (${totalTravelers} pers.)</small>
            <strong>~${formatEur(circuit.budgetEstimateEur.flightsTotal)}</strong>
          </div>
          <div class="info-tile">
            <small>Voyageurs</small>
            <strong>${escapeHtml(formatTravelersSummary(criteria.adults, criteria.childrenAges))}</strong>
          </div>
        </div>

        ${renderOperatorsBlock(operatorsToShow, modeMeta.operatorTitle)}

        ${fp.bookingTip ? `<div class="day-tip" style="margin-bottom:0;"><strong>Conseil transport :</strong> ${escapeHtml(fp.bookingTip)}</div>` : ''}
      </section>

      ${detailedCarPlanHtml}

      ${domesticFlightsHtml}

      <section class="no-print">
        <div class="section-heading-row">
          <h3>Rechercher, calculer &amp; réserver (${escapeHtml(modeMeta.label)})</h3>
          <span class="pill-muted">${escapeHtml(originName)} ⇄ ${escapeHtml(arrivalCity)}</span>
        </div>

        <div class="booking-grid">
          ${providers
            .map(
              (provider, idx) => `
              <article class="card provider-card">
                <h4>
                  <span>${escapeHtml(provider.name)}</span>
                  <span class="tag ${idx === 0 ? 'tag-ocean' : idx === 1 ? 'tag-lagoon' : 'tag-coral'}">${escapeHtml(provider.badge)}</span>
                </h4>
                <p>${escapeHtml(provider.description)}</p>
                <div class="provider-meta">
                  <strong>Trajet :</strong> ${escapeHtml(provider.meta)}
                </div>
                <a
                  href="${escapeHtml(provider.url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn ${idx === 0 ? 'btn-primary' : idx === 2 ? 'btn-coral' : 'btn-secondary'} btn-full"
                >
                  <span>Ouvrir ${escapeHtml(provider.name)}</span>
                  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              </article>
            `
            )
            .join('')}
        </div>
      </section>
      </div>

      <div class="transport-subtab-panel" data-transport-panel="secondary" ${activeSubTab !== 'secondary' ? 'hidden' : ''}>
        ${secondaryBodyHtml}
      </div>
    </div>
  `;

  bindTransportSubTabs(container);

  // Boutons de copie des étapes routières pour ViaMichelin
  if (carPlan) {
    bindCarCopyButtons(container, carPlan, onToast);
  }
}

function bindTransportSubTabs(container) {
  const btns = container.querySelectorAll('[data-transport-subtab]');
  const panels = container.querySelectorAll('[data-transport-panel]');
  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.transportSubtab === 'secondary' ? 'secondary' : 'primary';
      store.activeTransportSubTab = target;
      btns.forEach((b) => {
        const isActive = b.dataset.transportSubtab === target;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
      });
      panels.forEach((p) => {
        p.hidden = p.dataset.transportPanel !== target;
      });
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
  });
}

function bindCarCopyButtons(container, carPlan, onToast) {
  const btnCopyAll = container.querySelector('.js-copy-car-all');
  if (btnCopyAll) {
    btnCopyAll.addEventListener('click', async () => {
      const ok = await copyTextSafe(carPlan.viaMichelinClipboardText);
      if (onToast) {
        onToast(
          ok
            ? `Liste des ${carPlan.stages.length} étapes copiée pour ViaMichelin !`
            : 'Impossible d\'accéder au presse-papiers.',
          ok ? 'success' : 'error'
        );
      }
    });
  }

  container.querySelectorAll('.js-copy-car-stage').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const txt = btn.dataset.stageText || '';
      const ok = await copyTextSafe(txt);
      if (ok) {
        const prev = btn.textContent;
        btn.textContent = 'Copié ✓';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1400);
        if (onToast) onToast(`« ${txt} » copié — prêt à coller dans ViaMichelin.`, 'success');
      }
    });
  });
}

/**
 * Affiche une fiche détaillée pour chacun des moyens de transport sélectionnés / cumulés
 * (ex: Avion + Voiture + Train + Bus), en fusionnant les données IA (transportBreakdown)
 * et les liens pratiques pré-remplis.
 */
function renderCombinedTransportDetailsSection({ criteria, circuit, fp }) {
  const selectedModes = Array.isArray(criteria.transportModes) ? criteria.transportModes.filter(Boolean) : [];
  const breakdown = Array.isArray(fp.transportBreakdown) ? fp.transportBreakdown : [];
  if (selectedModes.length <= 1 && breakdown.length === 0) {
    return '';
  }

  const orderedKeys = [...selectedModes];
  breakdown.forEach((b) => {
    if (b.mode && !orderedKeys.includes(b.mode)) {
      orderedKeys.push(b.mode);
    }
  });
  if (orderedKeys.length === 0) return '';

  const defaultOriginName = resolveNonFlightOrigin(criteria, criteria.transportMode || 'mixed');
  const firstStop = circuit.days?.[0]?.locationName || criteria.destination;

  return `
    <section class="card combined-transport-card">
      <div class="route-header">
        <div>
          <span class="tag tag-ocean">Transport combiné (${orderedKeys.length} moyen${orderedKeys.length > 1 ? 's' : ''})</span>
          <h3 style="margin-top:6px;">Détail par moyen de transport choisi</h3>
          <p class="field-meta">Organisation, trajets dédiés, estimation budgétaire et liens pratiques pour chaque transport de votre combinaison.</p>
        </div>
      </div>

      <div class="combined-transport-grid">
        ${orderedKeys
          .map((modeKey) => {
            const meta = COMBINABLE_TRANSPORT_META[modeKey] || { label: modeKey, badge: 'Transport', icon: '🚦' };
            const aiEntry = breakdown.find((b) => b.mode === modeKey) || null;
            const modeOriginName =
              modeKey === 'train'
                ? resolveNonFlightOrigin(criteria, 'train')
                : modeKey === 'car' || modeKey === 'van'
                  ? resolveNonFlightOrigin(criteria, 'car')
                  : modeKey === 'flight'
                    ? (criteria.originLabel || criteria.originIata || defaultOriginName)
                    : defaultOriginName;
            const localInfo = buildLinksForTransportMode(modeKey, {
              origin: modeOriginName,
              destination: criteria.destination,
              arrivalCity: criteria.arrivalCity || '',
              startDate: criteria.startDate || '',
              endDate: criteria.endDate || '',
              majorStops: criteria.majorStops || [],
              days: circuit.days || [],
              firstStopName: firstStop
            });

            const title = aiEntry?.label || meta.label;
            const roleText = aiEntry?.role || localInfo.defaultRole;
            const routes = aiEntry?.routes?.length ? aiEntry.routes : [];
            const tip = aiEntry?.tips || localInfo.defaultTip;
            const budgetBadge = aiEntry?.estimatedBudgetEur > 0 ? `<span class="tag tag-lagoon">~${formatEur(aiEntry.estimatedBudgetEur)}</span>` : '';

            const opLinks = (aiEntry?.operators || [])
              .map((op) => ({ name: op.name, url: resolveAirlineUrl(op.name, op.url).url }))
              .concat(localInfo.links)
              .filter((item, idx, arr) => item.name && arr.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase()) === idx)
              .slice(0, 5);

            return `
              <article class="transport-mode-detail-card transport-mode-detail-card--${escapeHtml(modeKey)}">
                <div class="transport-mode-detail-top">
                  <h4>${meta.icon} ${escapeHtml(title)}</h4>
                  <div style="display:flex;gap:6px;align-items:center;">
                    ${budgetBadge}
                    <span class="pill-muted">${escapeHtml(meta.badge)}</span>
                  </div>
                </div>
                <p style="font-size:0.83rem;color:var(--text-secondary);margin:0;"><strong>Rôle dans le voyage :</strong> ${escapeHtml(roleText)}</p>
                ${
                  routes.length > 0
                    ? `<ul class="transport-mode-detail-list">${routes.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`
                    : ''
                }
                ${tip ? `<p class="field-meta" style="margin:0;">💡 ${escapeHtml(tip)}</p>` : ''}
                ${
                  opLinks.length > 0
                    ? `<div class="transport-mode-detail-links no-print">
                        ${opLinks
                          .map(
                            (l) =>
                              `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill" style="padding:5px 10px;font-size:0.76rem;">${escapeHtml(l.name)} ${EXT_ICON}</a>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function renderMixedComplementaryLinks(criteria, circuit) {
  const originName = resolveNonFlightOrigin(criteria, criteria.transportMode || 'mixed');
  const firstStop = circuit.days?.[0]?.locationName || criteria.destination;
  const trainLink = buildTrainSearchLinks({ origin: originName, destination: criteria.destination, startDate: criteria.startDate, endDate: criteria.endDate })[0];
  const carLinks = buildCarRouteLinks({
    origin: originName,
    destination: criteria.destination,
    arrivalCity: criteria.arrivalCity || '',
    majorStops: criteria.majorStops || [],
    firstStopName: firstStop,
    days: circuit.days || [],
    startDate: criteria.startDate || ''
  });
  const ferryLink = buildCruiseSearchLinks({ originPort: originName, destination: criteria.destination })[1];

  return `
    <section class="card flight-route-card no-print">
      <div class="subblock-heading">Liaisons complémentaires (Mode Mixte : Train, Route &amp; Ferry)</div>
      <div class="airlines-links-grid">
        <a href="${escapeHtml(trainLink.url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">${getTransportIconSvg('train')} Trainline ${EXT_ICON}</a>
        <a href="${escapeHtml(carLinks[0].url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">${getTransportIconSvg('car')} Google Maps (Itinéraire) ${EXT_ICON}</a>
        <a href="${escapeHtml(carLinks[1].url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">${getTransportIconSvg('car')} ViaMichelin (Péages &amp; carburant) ${EXT_ICON}</a>
        <a href="${escapeHtml(ferryLink.url)}" target="_blank" rel="noopener noreferrer" class="airline-link-pill">${getTransportIconSvg('cruise')} Direct Ferries ${EXT_ICON}</a>
      </div>
    </section>
  `;
}

function renderOperatorsBlock(entries, title, flightRouteParams = null) {
  if (!entries || entries.length === 0) return '';
  return `
    <div class="airlines-direct-block">
      <div class="subblock-heading">${escapeHtml(title)}</div>
      <div class="airlines-links-grid">
        ${entries
          .map((op) => {
            const iata = flightRouteParams ? resolveAirlineIataCode(op.name) : '';
            const href =
              iata && flightRouteParams
                ? buildKayakUrl({ ...flightRouteParams, airlineCodes: [iata] })
                : op.url;
            const hint = iata && flightRouteParams
              ? `Voir les vols ${op.name} sur ce trajet exact (dates et passagers pré-remplis)`
              : `Ouvrir le site officiel de ${op.name}`;
            return `
              <a
                href="${escapeHtml(href)}"
                target="_blank"
                rel="noopener noreferrer"
                class="airline-link-pill"
                title="${escapeHtml(hint)}"
              >
                <span>${escapeHtml(op.name)}</span>
                ${EXT_ICON}
              </a>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function renderLiveTripTotalsBanner(segments, totalTravelers) {
  const mainSegments = segments.filter((s) => s.kind !== 'return_only');
  let sumBest = 0;
  let loadedCount = 0;

  mainSegments.forEach((seg) => {
    const offers = store.liveFlightsCache[seg.key];
    if (Array.isArray(offers) && offers.length > 0) {
      const prices = offers.map((o) => Number(o.totalEur) || 0).filter((n) => n > 0);
      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
      if (minPrice > 0) {
        sumBest += minPrice;
        loadedCount += 1;
      }
    }
  });

  if (loadedCount === 0) return '';

  return `
    <div class="live-totals-banner">
      <div>
        <small>CUMUL MEILLEURS TARIFS EN DIRECT (${loadedCount} / ${mainSegments.length} vol${mainSegments.length > 1 ? 's' : ''} interrogé${loadedCount > 1 ? 's' : ''})</small>
        <strong>${formatEur(sumBest)} pour le groupe</strong>
      </div>
      <div style="text-align:right;font-size:0.82rem;color:var(--text-secondary);">
        Soit <strong>~${formatEur(sumBest / Math.max(1, totalTravelers))} / pers.</strong>
      </div>
    </div>
  `;
}

function formatStopsSummaryText(leg) {
  if (!leg || leg.stops === 0) return 'Direct';
  const layovers = Array.isArray(leg.layovers) ? leg.layovers : [];
  if (layovers.length > 0) {
    const details = layovers
      .map((l) => `${l.id || l.name}${l.duration && l.duration !== '—' ? ` (${l.duration})` : ''}`)
      .join(', ');
    return `${leg.stops} escale${leg.stops > 1 ? 's' : ''} : ${details}`;
  }
  return `${leg.stops} escale${leg.stops > 1 ? 's' : ''}`;
}

function renderItineraryStopsDetailHtml(leg) {
  const legs = Array.isArray(leg?.legs) ? leg.legs : [];
  const layovers = Array.isArray(leg?.layovers) ? leg.layovers : [];
  if (legs.length <= 1 && layovers.length === 0) return '';

  const stepsHtml = legs
    .map((seg, idx) => {
      const lay = layovers[idx];
      const legLine = `
        <div class="live-leg-item">
          <span class="live-leg-badge">✈️ ${escapeHtml(seg.flightNumber || seg.airline)}</span>
          <span>
            <strong>${escapeHtml(seg.from)}</strong> (${escapeHtml(seg.departureAt)}) → <strong>${escapeHtml(seg.to)}</strong> (${escapeHtml(seg.arrivalAt)})
            • ${escapeHtml(seg.duration)} • ${escapeHtml(seg.airline)}${seg.airplane ? ` • ${escapeHtml(seg.airplane)}` : ''}
          </span>
        </div>
      `;
      const layoverLine = lay
        ? `
          <div class="live-layover-item">
            <span>⏱️ Escale à <strong>${escapeHtml(lay.name)}${lay.id && lay.name !== lay.id ? ` (${escapeHtml(lay.id)})` : ''}</strong> — ${escapeHtml(lay.duration)}${lay.overnight ? ' <span class="tag tag-amber">🌙 Nuit</span>' : ''}</span>
          </div>
        `
        : '';
      return legLine + layoverLine;
    })
    .join('');

  return `
    <details class="live-legs-details" open>
      <summary>Détail des tronçons et escales (${legs.length} vol${legs.length > 1 ? 's' : ''})</summary>
      <div class="live-legs-timeline">${stepsHtml}</div>
    </details>
  `;
}

function renderBookingOptionsHtml(bookingResult, seg) {
  if (!bookingResult) return '';
  const options = Array.isArray(bookingResult.options) ? bookingResult.options : [];
  const gfUrl = bookingResult.googleFlightsBookingUrl || (seg ? buildGoogleFlightsUrl(seg.params) : '');

  return `
    <div class="live-booking-options-box">
      <div class="live-booking-options-head">
        <strong>🎫 Réserver cet itinéraire exact (pré-rempli)</strong>
        ${
          gfUrl
            ? `<a href="${escapeHtml(gfUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-xs">Google Flights — Réserver ce vol exact ${EXT_ICON}</a>`
            : ''
        }
      </div>
      ${
        options.length > 0
          ? `<div class="live-booking-options-list">
              ${options
                .map(
                  (opt) => `
                  <div class="live-booking-option-row">
                    <div>
                      <strong>${escapeHtml(opt.bookWith)}</strong>
                      ${opt.isAirlineDirect ? '<span class="tag tag-lagoon" style="margin-left:5px;">Compagnie directe</span>' : ''}
                      ${opt.optionTitle ? `<small style="color:var(--text-muted);margin-left:6px;">${escapeHtml(opt.optionTitle)}</small>` : ''}
                      ${opt.baggageNotes ? `<div style="font-size:0.73rem;color:var(--text-secondary);">${escapeHtml(opt.baggageNotes)}</div>` : ''}
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                      ${opt.priceEur > 0 ? `<strong>${formatEur(opt.priceEur)}</strong>` : ''}
                      ${
                        opt.directUrl
                          ? `<a href="${escapeHtml(opt.directUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Ouvrir ${EXT_ICON}</a>`
                          : ''
                      }
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
          : '<p class="field-meta" style="margin:4px 0 0;">Ouvrez le lien Google Flights ci-dessus pour accéder directement à la page de réservation compagnie pré-remplie.</p>'
      }
    </div>
  `;
}

function renderMatchedReturnOffersHtml(retOffers, totalTravelers, seg = null) {
  if (!Array.isArray(retOffers) || retOffers.length === 0) {
    return `<p class="field-meta" style="margin-top:6px;">Aucun vol retour détaillé renvoyé pour ce créneau.</p>`;
  }

  return `
    <div class="matched-return-list">
      <div class="subblock-heading" style="font-size:0.72rem;margin-bottom:4px;">Vols retour disponibles avec cet aller :</div>
      ${retOffers
        .slice(0, 4)
        .map((rOffer, rIdx) => {
          const leg = rOffer.itineraries?.[0];
          if (!leg) return '';
          const kayakCarrierUrl = seg
            ? buildKayakUrl({ ...seg.params, airlineCodes: rOffer.airlineCodes || [] })
            : resolveAirlineUrl(String(leg.carrierName || '').split('/')[0].trim()).url;
          const gfUrl = rOffer.googleFlightsUrl || (seg ? buildGoogleFlightsUrl(seg.params) : '');
          const bookCacheKey = seg && rOffer.bookingToken ? `book:${seg.key}:ret:${rIdx}:${rOffer.bookingToken.slice(0, 14)}` : '';
          const cachedBooking = bookCacheKey ? store.liveFlightsCache[bookCacheKey] : null;
          return `
            <div class="matched-return-card">
              <div class="matched-return-row">
                <span>
                  <strong>Retour :</strong> ${escapeHtml(leg.from)} (${escapeHtml(leg.departureAt)}) → ${escapeHtml(leg.to)} (${escapeHtml(leg.arrivalAt)})
                  • ${escapeHtml(leg.duration)} • ${escapeHtml(formatStopsSummaryText(leg))}
                  • <a href="${escapeHtml(kayakCarrierUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" title="Rechercher ce trajet sur ${escapeHtml(leg.carrierName)} (dates et voyageurs pré-remplis)"><strong>${escapeHtml(leg.carrierName)} (trajet pré-rempli)</strong> ${EXT_ICON}</a>
                </span>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  ${rOffer.totalEur > 0 ? `<strong>${formatEur(rOffer.totalEur)} (~${formatEur(rOffer.totalEur / Math.max(1, totalTravelers))}/p)</strong>` : ''}
                  ${
                    seg && rOffer.bookingToken
                      ? `<button type="button" class="btn btn-primary btn-xs js-fetch-booking-options" data-seg-key="${escapeHtml(seg.key)}" data-booking-token="${escapeHtml(rOffer.bookingToken)}" data-book-cache-key="${escapeHtml(bookCacheKey)}">${cachedBooking ? 'Actualiser réservation' : '🎫 Réserver ce vol exact'}</button>`
                      : gfUrl
                        ? `<a href="${escapeHtml(gfUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Google Flights ${EXT_ICON}</a>`
                        : ''
                  }
                </div>
              </div>
              ${renderItineraryStopsDetailHtml(leg)}
              ${bookCacheKey ? `<div class="js-booking-options-zone" data-book-zone="${escapeHtml(bookCacheKey)}">${cachedBooking ? renderBookingOptionsHtml(cachedBooking, seg) : ''}</div>` : ''}
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderLiveOffersHtml(offers, totalTravelers, seg = null) {
  if (!offers) return '';
  if (offers.length === 0) {
    return `<p class="field-meta" style="margin-top:6px;">Aucune offre disponible pour ce trajet aux dates choisies.</p>`;
  }

  return `
    <div class="amadeus-offers-list" style="margin-top:8px;">
      ${offers
        .map((offer, idx) => {
          const perPers = offer.totalEur / Math.max(1, totalTravelers);
          const kayakCarrierUrl = seg
            ? buildKayakUrl({ ...seg.params, airlineCodes: offer.airlineCodes || [] })
            : '';
          const gfUrl = offer.googleFlightsUrl || (seg ? buildGoogleFlightsUrl(seg.params) : '');
          const legsHtml = offer.itineraries
            .map((leg) => {
              const primaryCarrier = String(leg.carrierName || '').split('/')[0].trim();
              const carrierHref = kayakCarrierUrl || resolveAirlineUrl(primaryCarrier).url;
              return `
                <div style="font-size:0.83rem;">
                  <strong>${escapeHtml(leg.label)} :</strong>
                  ${escapeHtml(leg.from)} (${escapeHtml(leg.departureAt)}) → ${escapeHtml(leg.to)} (${escapeHtml(leg.arrivalAt)})
                  • ${escapeHtml(leg.duration)} • ${escapeHtml(formatStopsSummaryText(leg))}
                  • <a href="${escapeHtml(carrierHref)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" title="Ouvrir ${escapeHtml(leg.carrierName)} sur ce trajet et ces dates exactes"><strong>${escapeHtml(leg.carrierName)} (trajet pré-rempli)</strong> ${EXT_ICON}</a>
                  ${renderItineraryStopsDetailHtml(leg)}
                </div>
              `;
            })
            .join('');

          const retCacheKey = seg ? `retToken:${seg.key}:${idx}` : '';
          const cachedRet = retCacheKey ? store.liveFlightsCache[retCacheKey] : null;
          const bookCacheKey = seg && offer.bookingToken ? `book:${seg.key}:main:${idx}:${offer.bookingToken.slice(0, 14)}` : '';
          const cachedBooking = bookCacheKey ? store.liveFlightsCache[bookCacheKey] : null;

          const returnBtnHtml =
            seg && offer.departureToken
              ? `
              <button
                type="button"
                class="btn btn-outline btn-xs js-fetch-return-options"
                data-seg-key="${escapeHtml(seg.key)}"
                data-departure-token="${escapeHtml(offer.departureToken)}"
                data-offer-idx="${idx}"
              >
                ${cachedRet ? 'Actualiser les vols retour' : 'Voir les vols retour correspondants'}
              </button>
            `
              : '';

          const directBookingBtnHtml =
            seg && offer.bookingToken
              ? `
              <button
                type="button"
                class="btn btn-primary btn-xs js-fetch-booking-options"
                data-seg-key="${escapeHtml(seg.key)}"
                data-booking-token="${escapeHtml(offer.bookingToken)}"
                data-book-cache-key="${escapeHtml(bookCacheKey)}"
              >
                ${cachedBooking ? 'Actualiser réservation' : '🎫 Réserver ce vol exact'}
              </button>
            `
              : '';

          return `
            <div class="offer-row" style="flex-direction:column;align-items:stretch;">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;">
                <div style="display:flex;flex-direction:column;gap:5px;flex:1 1 420px;min-width:0;">
                  ${legsHtml}
                  ${offer.note ? `<small style="color:var(--text-muted);">${escapeHtml(offer.provider)} — ${escapeHtml(offer.note)}</small>` : ''}
                  <div class="live-offer-actions no-print">
                    ${returnBtnHtml}
                    ${directBookingBtnHtml}
                    ${
                      gfUrl
                        ? `<a href="${escapeHtml(gfUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">Google Flights (ce trajet) ${EXT_ICON}</a>`
                        : ''
                    }
                  </div>
                  ${
                    offer.departureToken && !offer.bookingToken && !cachedRet
                      ? `<small style="color:var(--text-muted);">Astuce : cliquez sur « Voir les vols retour correspondants » pour afficher les escales du retour et le lien direct de réservation compagnie.</small>`
                      : ''
                  }
                </div>
                <div style="text-align:right;">
                  <div class="offer-price">${formatEur(offer.totalEur)}</div>
                  <small style="color:var(--text-muted);">~${formatEur(perPers)} / pers.</small>
                </div>
              </div>
              <div class="js-return-offers-zone" data-ret-id="${escapeHtml(seg ? `${seg.key}:${idx}` : '')}">
                ${cachedRet ? renderMatchedReturnOffersHtml(cachedRet, totalTravelers, seg) : ''}
              </div>
              ${bookCacheKey ? `<div class="js-booking-options-zone" data-book-zone="${escapeHtml(bookCacheKey)}">${cachedBooking ? renderBookingOptionsHtml(cachedBooking, seg) : ''}</div>` : ''}
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}
