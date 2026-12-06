/**
 * Connecteur modulaire de recherche de vols temps réel :
 *  1. SerpApi — Google Flights API (Aller-Retour, Open-Jaw, Aller simple vols intérieurs + vols retour via departure_token)
 *  2. Duffel API v2 — Mode Test & Production (A/R, Open-Jaw & Aller simple vols intérieurs)
 *
 * Utilise le bridge HTTP natif .NET (WebView2) pour éviter tout blocage CORS.
 */

import { splitPassengers } from './flightLinks.js';

const pendingProxyRequests = new Map();
let proxyListenerReady = false;

function ensureWebViewBridgeListener() {
  if (proxyListenerReady || !window.chrome?.webview) return;
  proxyListenerReady = true;

  window.chrome.webview.addEventListener('message', (event) => {
    // Ignore silencieusement les messages non JSON envoyés sur le pont WebView2
    let msg;
    try {
      msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }
    if (!msg || msg.type !== 'http_proxy_response') return;
    const pending = pendingProxyRequests.get(msg.id);
    if (!pending) return;
    pendingProxyRequests.delete(msg.id);
    pending.resolve(msg);
  });
}

async function nativeHttpRequest({ url, method = 'GET', headers = {}, body = null }) {
  if (window.chrome?.webview) {
    ensureWebViewBridgeListener();
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const response = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pendingProxyRequests.delete(id);
        reject(new Error('Délai d\'attente dépassé lors de la recherche de vols (45s).'));
      }, 45_000);

      pendingProxyRequests.set(id, {
        resolve: (res) => {
          clearTimeout(timeout);
          resolve(res);
        }
      });

      window.chrome.webview.postMessage({
        type: 'http_proxy',
        id,
        url,
        method,
        headers,
        body
      });
    });

    if (response.error && response.status === 0) {
      throw new Error(`Erreur réseau : ${response.error}`);
    }
    return {
      ok: Boolean(response.ok),
      status: response.status,
      text: response.body || ''
    };
  }

  const resp = await fetch(url, {
    method,
    headers,
    body: body || undefined
  });
  return {
    ok: resp.ok,
    status: resp.status,
    text: await resp.text()
  };
}

export function getActiveLiveFlightProvider(settings) {
  const pref = settings?.flightApiProvider || 'serpapi';
  if (pref === 'duffel' && settings?.duffelToken?.trim()) {
    return { id: 'duffel', label: 'Duffel API v2' };
  }
  if (pref === 'serpapi' && settings?.serpApiKey?.trim()) {
    return { id: 'serpapi', label: 'SerpApi (Google Flights)' };
  }
  if (settings?.serpApiKey?.trim()) {
    return { id: 'serpapi', label: 'SerpApi (Google Flights)' };
  }
  if (settings?.duffelToken?.trim()) {
    return { id: 'duffel', label: 'Duffel API v2' };
  }
  return null;
}

function formatMinutes(totalMin) {
  const num = Number(totalMin);
  if (!Number.isFinite(num) || num <= 0) return '—';
  const h = Math.floor(num / 60);
  const m = num % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}

function formatIsoDuration(isoDur) {
  if (!isoDur) return '—';
  const match = isoDur.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return isoDur;
  const h = match[1] ? `${match[1]}h` : '';
  const m = match[2] ? `${match[2].padStart(2, '0')}` : '';
  return `${h}${m}` || isoDur;
}

/* ==========================================================================
   1. SERPAPI — GOOGLE FLIGHTS ENGINE (A/R, Open-Jaw, Aller simple & Retour token)
   ========================================================================== */
function extractAirlineCode(flightNumber) {
  const match = String(flightNumber || '').trim().toUpperCase().match(/^([A-Z0-9]{2})\b/);
  return match ? match[1] : '';
}

function normalizeSerpApiOffers(data, { orig, arr, legLabel, noteText, isReturnQuery = false }) {
  const rawOffers = [...(data.best_flights || []), ...(data.other_flights || [])].slice(0, 6);
  const googleFlightsUrl = data?.search_metadata?.google_flights_url || '';

  return rawOffers.map((item, idx) => {
    const segments = item.flights || [];
    const first = segments[0];
    const last = segments[segments.length - 1];
    const airlines = [...new Set(segments.map((s) => s.airline).filter(Boolean))];

    const legs = segments.map((s) => {
      const fNum = String(s.flight_number || '').trim();
      const depTimeRaw = String(s.departure_airport?.time || '');
      const arrTimeRaw = String(s.arrival_airport?.time || '');
      return {
        from: s.departure_airport?.id || '—',
        fromName: s.departure_airport?.name || s.departure_airport?.id || '—',
        to: s.arrival_airport?.id || '—',
        toName: s.arrival_airport?.name || s.arrival_airport?.id || '—',
        departureAt: depTimeRaw.slice(11, 16) || '—',
        arrivalAt: arrTimeRaw.slice(11, 16) || '—',
        departureDate: depTimeRaw.slice(0, 10) || '',
        arrivalDate: arrTimeRaw.slice(0, 10) || '',
        duration: formatMinutes(s.duration),
        airline: s.airline || 'Compagnie',
        airlineCode: extractAirlineCode(fNum),
        flightNumber: fNum,
        airplane: s.airplane || '',
        legroom: s.legroom || '',
        overnight: Boolean(s.overnight)
      };
    });

    const layovers = Array.isArray(item.layovers)
      ? item.layovers.map((l) => ({
          id: l.id || '',
          name: l.name || l.id || 'Escale',
          duration: formatMinutes(l.duration),
          durationMin: Number(l.duration) || 0,
          overnight: Boolean(l.overnight)
        }))
      : [];

    const airlineCodes = [...new Set(legs.map((l) => l.airlineCode).filter(Boolean))];

    return {
      id: `serp-${isReturnQuery ? 'ret-' : ''}${idx}`,
      provider: 'Google Flights (SerpApi)',
      totalEur: Number(item.price) || 0,
      departureToken: isReturnQuery ? '' : (item.departure_token || ''),
      bookingToken: item.booking_token || '',
      googleFlightsUrl,
      airlineCodes,
      note: noteText,
      itineraries: [
        {
          label: legLabel,
          from: first?.departure_airport?.id || orig,
          to: last?.arrival_airport?.id || arr,
          departureAt: first?.departure_airport?.time?.slice(11, 16) || '—',
          arrivalAt: last?.arrival_airport?.time?.slice(11, 16) || '—',
          duration: formatMinutes(item.total_duration),
          stops: Math.max(0, segments.length - 1),
          carrierName: airlines.join(' / ') || 'Compagnie régulière',
          legs,
          layovers
        }
      ]
    };
  });
}

async function searchViaSerpApi(params, apiKey) {
  const orig = params.originIata.toUpperCase();
  const arr = params.arrivalIata.toUpperCase();
  const oneWay = Boolean(params.oneWay);
  const dep = params.forceRoundTrip ? arr : (params.departureIata || arr).toUpperCase();
  const isOpenJaw = !oneWay && arr !== dep;
  const pax = splitPassengers(params.adults, params.childrenAges);

  const serpCabinMap = { economy: '1', premium_economy: '2', business: '3', first: '4' };
  const serpStopsMap = { any: '0', direct: '1', one_stop: '2', two_plus_stops: '0' };

  const query = new URLSearchParams({
    engine: 'google_flights',
    currency: 'EUR',
    hl: 'fr',
    gl: 'fr',
    adults: String(pax.airlineAdults),
    travel_class: serpCabinMap[params.cabinClass || 'economy'] || '1',
    api_key: apiKey.trim()
  });

  if (params.stopsFilter && params.stopsFilter !== 'any' && params.stopsFilter !== 'two_plus_stops') {
    query.set('stops', serpStopsMap[params.stopsFilter]);
  }

  if (pax.childrenCount > 0) query.set('children', String(pax.childrenCount));
  if (pax.infantsCount > 0) query.set('infants_on_lap', String(pax.infantsCount));

  if (params.departureToken) {
    // Requête du vol retour correspondant au vol aller sélectionné
    query.set('departure_token', params.departureToken);
    if (isOpenJaw) {
      query.set('type', '3');
      query.set(
        'multi_city_json',
        JSON.stringify([
          { departure_id: orig, arrival_id: arr, date: params.startDate },
          { departure_id: dep, arrival_id: orig, date: params.endDate }
        ])
      );
    } else {
      query.set('type', '1');
      query.set('departure_id', orig);
      query.set('arrival_id', arr);
      query.set('outbound_date', params.startDate);
      query.set('return_date', params.endDate);
    }
  } else if (oneWay) {
    query.set('type', '2');
    query.set('departure_id', orig);
    query.set('arrival_id', arr);
    query.set('outbound_date', params.startDate);
  } else if (isOpenJaw) {
    query.set('type', '3');
    query.set(
      'multi_city_json',
      JSON.stringify([
        { departure_id: orig, arrival_id: arr, date: params.startDate },
        { departure_id: dep, arrival_id: orig, date: params.endDate }
      ])
    );
  } else {
    query.set('type', '1');
    query.set('departure_id', orig);
    query.set('arrival_id', arr);
    query.set('outbound_date', params.startDate);
    query.set('return_date', params.endDate);
  }

  const resp = await nativeHttpRequest({
    url: `https://serpapi.com/search.json?${query.toString()}`,
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  let data = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    // ignore
  }

  if (!resp.ok || data?.error) {
    throw new Error(
      `Erreur SerpApi (${resp.status || 'API'}) : ${data?.error || 'Vérifiez votre clé SerpApi dans Paramètres API.'}`
    );
  }

  if (params.departureToken) {
    return normalizeSerpApiOffers(data, {
      orig: dep,
      arr: orig,
      legLabel: 'Retour apparié',
      noteText: 'Prix total Aller-Retour / Multi-destinations inclus',
      isReturnQuery: true
    });
  }

  const legLabel = oneWay ? 'Aller simple' : isOpenJaw ? 'Aller (Segment 1)' : 'Aller (A/R)';
  const noteText = oneWay
    ? `Vol aller simple (${orig} → ${arr})`
    : isOpenJaw
      ? `Prix total multi-destinations (${orig}→${arr} / ${dep}→${orig})`
      : `Prix total Aller-Retour (${orig} ⇄ ${arr})`;

  const normalized = normalizeSerpApiOffers(data, {
    orig,
    arr,
    legLabel,
    noteText,
    isReturnQuery: false
  });

  if (params.stopsFilter === 'two_plus_stops') {
    const multiStop = normalized.filter((o) => (o.itineraries?.[0]?.stops || 0) >= 2);
    return multiStop.length > 0 ? multiStop : normalized;
  }
  if (params.stopsFilter === 'one_stop') {
    const exactOne = normalized.filter((o) => (o.itineraries?.[0]?.stops || 0) === 1);
    return exactOne.length > 0 ? exactOne : normalized;
  }
  return normalized;
}

/* ==========================================================================
   2. DUFFEL API V2 — OFFER REQUESTS (A/R, Open-Jaw & Aller simple natifs)
   ========================================================================== */
async function searchViaDuffel(params, token) {
  const orig = params.originIata.toUpperCase();
  const arr = params.arrivalIata.toUpperCase();
  const oneWay = Boolean(params.oneWay);
  const dep = params.forceRoundTrip ? arr : (params.departureIata || arr).toUpperCase();
  const pax = splitPassengers(params.adults, params.childrenAges);

  const passengers = [];
  for (let i = 0; i < pax.airlineAdults; i += 1) {
    passengers.push({ type: 'adult' });
  }
  for (const age of params.childrenAges) {
    if (age < 2) {
      passengers.push({ type: 'infant_without_seat' });
    } else if (age < 12) {
      passengers.push({ age });
    }
  }

  const slices = [{ origin: orig, destination: arr, departure_date: params.startDate }];
  if (!oneWay && params.endDate) {
    slices.push({ origin: dep, destination: orig, departure_date: params.endDate });
  }

  const payload = {
    data: {
      slices,
      passengers,
      cabin_class: params.cabinClass || 'economy'
    }
  };

  const resp = await nativeHttpRequest({
    url: 'https://api.duffel.com/air/offer_requests?return_offers=true',
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      'Duffel-Version': 'v2',
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(payload)
  });

  let json = null;
  try {
    json = JSON.parse(resp.text);
  } catch {
    // ignore
  }

  if (!resp.ok) {
    const apiErr = json?.errors?.[0]?.message || json?.errors?.[0]?.title || '';
    throw new Error(
      `Erreur Duffel API (${resp.status}) : ${apiErr || 'Vérifiez votre token Duffel (duffel_test_... ou duffel_live_...).'}`
    );
  }

  const offers = Array.isArray(json?.data?.offers) ? json.data.offers : [];
  offers.sort((a, b) => Number(a.total_amount || 0) - Number(b.total_amount || 0));

  return offers.slice(0, 6).map((offer) => {
    const airlineCodesSet = new Set();
    const itineraries = (offer.slices || []).map((slice, idx) => {
      const segs = slice.segments || [];
      const first = segs[0];
      const last = segs[segs.length - 1];
      const legs = segs.map((s) => {
        const code = String(s.operating_carrier?.iata_code || s.marketing_carrier?.iata_code || '').toUpperCase().slice(0, 2);
        if (code) airlineCodesSet.add(code);
        return {
          from: s.origin?.iata_code || '—',
          fromName: s.origin?.name || s.origin?.iata_code || '—',
          to: s.destination?.iata_code || '—',
          toName: s.destination?.name || s.destination?.iata_code || '—',
          departureAt: s.departing_at?.slice(11, 16) || '—',
          arrivalAt: s.arriving_at?.slice(11, 16) || '—',
          departureDate: s.departing_at?.slice(0, 10) || '',
          arrivalDate: s.arriving_at?.slice(0, 10) || '',
          duration: formatIsoDuration(s.duration),
          airline: s.operating_carrier?.name || s.marketing_carrier?.name || offer.owner?.name || 'Compagnie',
          airlineCode: code,
          flightNumber: s.operating_carrier_flight_number ? `${code} ${s.operating_carrier_flight_number}`.trim() : '',
          airplane: s.aircraft?.name || '',
          legroom: '',
          overnight: false
        };
      });
      const layovers = [];
      for (let i = 0; i < segs.length - 1; i += 1) {
        const arrMs = Date.parse(segs[i]?.arriving_at || '');
        const depMs = Date.parse(segs[i + 1]?.departing_at || '');
        const diffMin = Number.isFinite(arrMs) && Number.isFinite(depMs) && depMs > arrMs
          ? Math.round((depMs - arrMs) / 60000)
          : 0;
        layovers.push({
          id: segs[i]?.destination?.iata_code || '',
          name: segs[i]?.destination?.name || segs[i]?.destination?.iata_code || 'Escale',
          duration: diffMin > 0 ? formatMinutes(diffMin) : '—',
          durationMin: diffMin,
          overnight: false
        });
      }
      return {
        label: oneWay ? 'Aller simple' : idx === 0 ? 'Aller' : 'Retour',
        from: slice.origin?.iata_code || first?.origin?.iata_code || '—',
        to: slice.destination?.iata_code || last?.destination?.iata_code || '—',
        departureAt: first?.departing_at?.slice(11, 16) || '—',
        arrivalAt: last?.arriving_at?.slice(11, 16) || '—',
        duration: formatIsoDuration(slice.duration),
        stops: Math.max(0, segs.length - 1),
        carrierName: offer.owner?.name || first?.operating_carrier?.name || 'Compagnie',
        legs,
        layovers
      };
    });

    return {
      id: offer.id,
      provider: token.trim().startsWith('duffel_test_') ? 'Duffel (Mode Test)' : 'Duffel Live',
      totalEur: Number(offer.total_amount || 0),
      currency: offer.total_currency || 'EUR',
      departureToken: '',
      bookingToken: '',
      googleFlightsUrl: '',
      airlineCodes: Array.from(airlineCodesSet),
      note: offer.owner?.name ? `Opéré par ${offer.owner.name}` : '',
      itineraries
    };
  });
}

/**
 * Récupère les options de réservation et le lien Google Flights verrouillé sur un vol exact (SerpApi booking_token).
 */
export async function fetchLiveFlightBookingOptions(bookingToken, params, settings) {
  const apiKey = settings?.serpApiKey?.trim();
  if (!apiKey || !bookingToken) {
    throw new Error('Jeton de réservation ou clé SerpApi manquant.');
  }

  const pax = splitPassengers(params.adults, params.childrenAges);
  const query = new URLSearchParams({
    engine: 'google_flights',
    booking_token: bookingToken,
    currency: 'EUR',
    hl: 'fr',
    gl: 'fr',
    adults: String(pax.airlineAdults),
    api_key: apiKey
  });

  if (pax.childrenCount > 0) query.set('children', String(pax.childrenCount));
  if (pax.infantsCount > 0) query.set('infants_on_lap', String(pax.infantsCount));

  const resp = await nativeHttpRequest({
    url: `https://serpapi.com/search.json?${query.toString()}`,
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  let data = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    // ignore
  }

  if (!resp.ok || data?.error) {
    throw new Error(`Impossible de charger les liens de réservation (${data?.error || resp.status}).`);
  }

  const rawOptions = Array.isArray(data?.booking_options) ? data.booking_options : [];
  const options = [];
  rawOptions.forEach((opt) => {
    const together = opt?.together || opt?.departing || opt;
    if (!together) return;
    const bookWith = together.book_with || 'Compagnie / Agence';
    const priceEur = Number(together.price) || 0;
    const reqUrl = together.booking_request?.url || '';
    const hasPostData = Boolean(together.booking_request?.post_data);
    options.push({
      bookWith,
      priceEur,
      optionTitle: together.option_title || '',
      isAirlineDirect: Boolean(together.airline),
      baggageNotes: Array.isArray(together.baggage_prices) ? together.baggage_prices.join(' • ') : '',
      directUrl: !hasPostData && /^https?:\/\//i.test(reqUrl) ? reqUrl : ''
    });
  });

  return {
    googleFlightsBookingUrl: data?.search_metadata?.google_flights_url || '',
    options: options.slice(0, 6)
  };
}

/**
 * Point d'entrée unique : interroge le fournisseur configuré (SerpApi ou Duffel)
 * pour un vol international (A/R ou Open-Jaw), un vol retour apparié (departureToken),
 * ou un vol intérieur aller simple (oneWay: true).
 */
export async function searchLiveFlightOffers(params, settings) {
  const provider = getActiveLiveFlightProvider(settings);
  if (!provider) {
    throw new Error('Aucun fournisseur de vols temps réel configuré (SerpApi ou Duffel).');
  }

  if (provider.id === 'duffel') {
    return searchViaDuffel(params, settings.duffelToken);
  }
  return searchViaSerpApi(params, settings.serpApiKey);
}
