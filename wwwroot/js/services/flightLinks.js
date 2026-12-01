/**
 * Moteur de construction d'URL dynamiques pré-remplplies pour les comparateurs de vols :
 *  - Google Flights : encodage Protobuf binaire `tfs=` (Base64URL) reconnu nativement par Google Flights
 *    (aéroports IATA, dates exactes, aller-retour / aller simple / open-jaw, adultes/enfants/bébés, filtre escales)
 *  - Skyscanner (A/R, Open-Jaw, Aller simple intérieur, preferdirects)
 *  - Kayak (A/R, Open-Jaw, Aller simple intérieur, filtre stops=0 / stops=~1)
 */

function toSkyscannerDate(isoDate) {
  const [y, m, d] = String(isoDate || '').split('-');
  if (!y || !m || !d) return '';
  return `${y.slice(-2)}${m}${d}`;
}

export function splitPassengers(adults = 2, childrenAges = []) {
  const infants = childrenAges.filter((a) => a < 2);
  const children = childrenAges.filter((a) => a >= 2 && a < 12);
  const teens = childrenAges.filter((a) => a >= 12);

  return {
    adults: Math.max(1, Number(adults) || 1),
    childrenAges: childrenAges.map(Number),
    infantsCount: infants.length,
    childrenCount: children.length,
    teensCount: teens.length,
    airlineAdults: Math.max(1, Number(adults) || 1) + teens.length
  };
}

/* ==========================================================================
   Encodeur Protobuf léger pour le paramètre Google Flights `tfs=`
   ========================================================================== */
function encodeVarint(value) {
  let v = value >>> 0;
  const bytes = [];
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return bytes;
}

function encodeFieldVarint(fieldNum, value) {
  return [...encodeVarint((fieldNum << 3) | 0), ...encodeVarint(value)];
}

function encodeFieldBytes(fieldNum, payloadBytes) {
  return [...encodeVarint((fieldNum << 3) | 2), ...encodeVarint(payloadBytes.length), ...payloadBytes];
}

function encodeFieldString(fieldNum, str) {
  const utf8 = Array.from(new TextEncoder().encode(String(str)));
  return encodeFieldBytes(fieldNum, utf8);
}

function encodeAirportProto(iata) {
  return [
    ...encodeFieldVarint(1, 1), // Type 1 = Code aéroport IATA
    ...encodeFieldString(2, String(iata).toUpperCase().slice(0, 3))
  ];
}

function encodeFlightLegProto({ date, fromIata, toIata, stopsFilter = 'any' }) {
  const leg = [
    ...encodeFieldString(2, date)
  ];
  if (stopsFilter === 'direct') {
    leg.push(...encodeFieldVarint(5, 1)); // 1 = Direct sans escale
  } else if (stopsFilter === 'one_stop') {
    leg.push(...encodeFieldVarint(5, 2)); // 2 = Max 1 escale
  }
  leg.push(...encodeFieldBytes(13, encodeAirportProto(fromIata)));
  leg.push(...encodeFieldBytes(14, encodeAirportProto(toIata)));
  return leg;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Construit une URL Google Flights exacte via le paramètre binaire Protobuf `tfs=`.
 * Pré-remplit de façon fiable : aéroports, dates, A/R ou Open-Jaw ou Aller simple, passagers et escales.
 */
export function buildGoogleFlightsUrl({
  originIata,
  arrivalIata,
  departureIata,
  startDate,
  endDate,
  adults,
  childrenAges = [],
  forceRoundTrip = false,
  oneWay = false,
  stopsFilter = 'any',
  cabinClass = 'economy'
}) {
  const orig = String(originIata || '').toUpperCase().slice(0, 3);
  const arr = String(arrivalIata || '').toUpperCase().slice(0, 3);
  const dep = forceRoundTrip ? arr : String(departureIata || arr).toUpperCase().slice(0, 3);
  const isOpenJaw = !oneWay && arr !== dep;
  const pax = splitPassengers(adults, childrenAges);

  const rootBytes = [
    ...encodeFieldVarint(1, 28), // query_mode standard Google Flights (CBw)
    ...encodeFieldVarint(2, 2)   // query_context (EA)
  ];

  // Segments (Field 3)
  rootBytes.push(
    ...encodeFieldBytes(3, encodeFlightLegProto({ date: startDate, fromIata: orig, toIata: arr, stopsFilter }))
  );

  if (!oneWay && endDate) {
    rootBytes.push(
      ...encodeFieldBytes(3, encodeFlightLegProto({ date: endDate, fromIata: dep, toIata: orig, stopsFilter }))
    );
  }

  // Passagers (Field 8 : 1 = Adulte, 2 = Enfant 2-11, 4 = Bébé sur genoux <2)
  for (let i = 0; i < pax.airlineAdults; i += 1) {
    rootBytes.push(...encodeFieldVarint(8, 1));
  }
  for (let i = 0; i < pax.childrenCount; i += 1) {
    rootBytes.push(...encodeFieldVarint(8, 2));
  }
  for (let i = 0; i < pax.infantsCount; i += 1) {
    rootBytes.push(...encodeFieldVarint(8, 4));
  }

  // Classe cabine (Field 9 : 1 = Éco, 2 = Éco Premium, 3 = Affaires, 4 = Première)
  const cabinProtoMap = { economy: 1, premium_economy: 2, business: 3, first: 4 };
  rootBytes.push(...encodeFieldVarint(9, cabinProtoMap[cabinClass] || 1));

  // Type de trajet (Field 19 : 1 = Aller-retour, 2 = Aller simple, 3 = Multi-destinations)
  const tripType = oneWay ? 2 : isOpenJaw ? 3 : 1;
  rootBytes.push(...encodeFieldVarint(19, tripType));

  const tfs = bytesToBase64Url(rootBytes);
  return `https://www.google.com/travel/flights/search?tfs=${tfs}&hl=fr&curr=EUR`;
}

/**
 * Construit l'URL Skyscanner France pré-remplie (A/R, Open-Jaw ou Aller simple, avec filtre direct & classe).
 */
export function buildSkyscannerUrl({
  originIata,
  arrivalIata,
  departureIata,
  startDate,
  endDate,
  adults,
  childrenAges = [],
  forceRoundTrip = false,
  oneWay = false,
  stopsFilter = 'any',
  cabinClass = 'economy'
}) {
  const orig = originIata.toLowerCase();
  const arr = arrivalIata.toLowerCase();
  const dep = forceRoundTrip ? arr : (departureIata || arr).toLowerCase();
  const isOpenJaw = !oneWay && arr !== dep;

  const outShort = toSkyscannerDate(startDate);
  const retShort = toSkyscannerDate(endDate);

  const skyAdults = Math.max(1, Number(adults) || 1) + childrenAges.filter((a) => a >= 16).length;
  const skyChildren = childrenAges.filter((a) => a < 16);
  const skyCabinMap = { economy: 'economy', premium_economy: 'premiumeconomy', business: 'business', first: 'first' };

  const query = new URLSearchParams({
    adults: String(skyAdults),
    cabinclass: skyCabinMap[cabinClass] || 'economy',
    preferdirects: stopsFilter === 'direct' ? 'true' : 'false',
    outboundaltsenabled: 'false',
    inboundaltsenabled: 'false'
  });

  if (skyChildren.length > 0) {
    query.set('childrenv2', skyChildren.join('|'));
  }

  if (oneWay) {
    query.set('rtn', '0');
    return `https://www.skyscanner.fr/transport/vols/${orig}/${arr}/${outShort}/?${query.toString()}`;
  }

  if (isOpenJaw) {
    return `https://www.skyscanner.fr/transport/d/${orig}/${startDate}/${arr}/${dep}/${endDate}/${orig}/?${query.toString()}`;
  }

  query.set('rtn', '1');
  return `https://www.skyscanner.fr/transport/vols/${orig}/${arr}/${outShort}/${retShort}/?${query.toString()}`;
}

/**
 * Construit l'URL Kayak France pré-remplie (A/R, Open-Jaw ou Aller simple, avec filtre escales).
 */
export function buildKayakUrl({
  originIata,
  arrivalIata,
  departureIata,
  startDate,
  endDate,
  adults,
  childrenAges = [],
  forceRoundTrip = false,
  oneWay = false,
  stopsFilter = 'any',
  cabinClass = 'economy',
  airlineCodes = []
}) {
  const orig = originIata.toUpperCase();
  const arr = arrivalIata.toUpperCase();
  const dep = forceRoundTrip ? arr : (departureIata || arr).toUpperCase();
  const isOpenJaw = !oneWay && arr !== dep;

  const adultCount = Math.max(1, Number(adults) || 1);
  const pathSegments = [];

  if (oneWay) {
    pathSegments.push(`${orig}-${arr}`, startDate);
  } else if (isOpenJaw) {
    pathSegments.push(`${orig}-${arr}`, startDate, `${dep}-${orig}`, endDate);
  } else {
    pathSegments.push(`${orig}-${arr}`, startDate, endDate);
  }

  const kayakCabinMap = { economy: '', premium_economy: 'premium', business: 'business', first: 'first' };
  if (kayakCabinMap[cabinClass]) {
    pathSegments.push(kayakCabinMap[cabinClass]);
  }
  pathSegments.push(`${adultCount}adults`);

  if (childrenAges.length > 0) {
    const kayakChildTokens = childrenAges.map((age) => (age < 2 ? '1L' : String(age)));
    pathSegments.push(`children-${kayakChildTokens.join('-')}`);
  }

  const query = new URLSearchParams({ sort: 'bestflight_a' });
  const fsParts = [];
  if (stopsFilter === 'direct') {
    fsParts.push('stops=0');
  } else if (stopsFilter === 'one_stop') {
    fsParts.push('stops=~1');
  } else if (stopsFilter === 'two_plus_stops') {
    fsParts.push('stops=2');
  }
  const cleanAirlines = Array.isArray(airlineCodes)
    ? [...new Set(airlineCodes.map((c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2)).filter((c) => c.length === 2))]
    : [];
  if (cleanAirlines.length > 0) {
    fsParts.push(`airlines=${cleanAirlines.join(',')}`);
  }
  if (fsParts.length > 0) {
    query.set('fs', fsParts.join(';'));
  }

  return `https://www.kayak.fr/flights/${pathSegments.join('/')}?${query.toString()}`;
}

/**
 * Génère les 3 liens comparateurs pour un vol aller simple (idéal pour les vols intérieurs).
 */
export function generateOneWayFlightLinks({ fromIata, toIata, date, adults, childrenAges = [], cabinClass = 'economy' }) {
  const base = {
    originIata: fromIata,
    arrivalIata: toIata,
    startDate: date,
    endDate: date,
    adults,
    childrenAges,
    oneWay: true,
    stopsFilter: 'any',
    cabinClass
  };
  return {
    googleFlights: buildGoogleFlightsUrl(base),
    skyscanner: buildSkyscannerUrl(base),
    kayak: buildKayakUrl(base)
  };
}

/**
 * Génère l'ensemble des liens comparateurs + métadonnées pour affichage UI et export.
 */
export function generateAllFlightLinks(params) {
  const arr = params.arrivalIata.toUpperCase();
  const dep = params.forceRoundTrip ? arr : (params.departureIata || arr).toUpperCase();
  const isOpenJaw = arr !== dep;
  const stopsLabel =
    params.stopsFilter === 'direct'
      ? ' • Direct sans escale'
      : params.stopsFilter === 'one_stop'
        ? ' • 1 escale max'
        : params.stopsFilter === 'two_plus_stops'
          ? ' • Plus d\'1 escale (2+)'
          : ' • Avec ou sans escale';
  const cabinNames = { economy: 'Économique', premium_economy: 'Éco Premium', business: 'Affaires', first: 'Première' };
  const cabinLabel = cabinNames[params.cabinClass || 'economy'] || 'Économique';

  const routeLabel = isOpenJaw
    ? `${params.originIata} → ${arr}  /  ${dep} → ${params.originIata}`
    : `${params.originIata} ⇄ ${arr}`;

  return {
    isOpenJaw,
    routeLabel,
    stopsLabel,
    cabinLabel,
    providers: [
      {
        id: 'google-flights',
        name: 'Google Flights',
        badge: 'Vue calendrier & alertes prix',
        description: 'Aéroports, dates, passagers et filtre d\'escales pré-remplis nativement.',
        url: buildGoogleFlightsUrl(params)
      },
      {
        id: 'skyscanner',
        name: 'Skyscanner',
        badge: 'Large couverture low-cost',
        description: 'Compare les compagnies régulières, low-cost et agences sur les dates exactes.',
        url: buildSkyscannerUrl(params)
      },
      {
        id: 'kayak',
        name: 'Kayak',
        badge: 'Filtres escales & multi-villes',
        description: 'Très efficace sur les billets multi-destinations (open-jaw) et les filtres d\'escales.',
        url: buildKayakUrl(params)
      }
    ]
  };
}
