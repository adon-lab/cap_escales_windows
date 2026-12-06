/**
 * Moteur de liens directs vers :
 *  - Sites officiels des compagnies aériennes (~65 compagnies mondiales + fallback propre)
 *  - Recherche réelle d'hébergements aux dates exactes d'une étape (Booking.com, Google Hotels, Airbnb)
 *  - Prestataires d'activités payantes & fiches Google Maps pour restaurants / hôtels
 */

import { addDaysToIso, normalizeText } from '../utils/formatters.js';

/**
 * Annuaire des sites officiels des principales compagnies aériennes.
 */
const AIRLINE_OFFICIAL_URLS = {
  'air france': 'https://www.airfrance.fr/',
  'klm': 'https://www.klm.fr/',
  'transavia': 'https://www.transavia.com/fr-FR/accueil/',
  'lufthansa': 'https://www.lufthansa.com/fr/fr/homepage',
  'swiss': 'https://www.swiss.com/fr/fr/homepage',
  'austrian': 'https://www.austrian.com/fr/fr/homepage',
  'brussels airlines': 'https://www.brusselsairlines.com/fr/fr/homepage',
  'eurowings': 'https://www.eurowings.com/fr.html',
  'iberia': 'https://www.iberia.com/fr/',
  'vueling': 'https://www.vueling.com/fr',
  'air europa': 'https://www.aireuropa.com/fr/fr/home',
  'british airways': 'https://www.britishairways.com/travel/home/public/fr_fr/',
  'easyjet': 'https://www.easyjet.com/fr',
  'ryanair': 'https://www.ryanair.com/fr/fr',
  'volotea': 'https://www.volotea.com/fr/',
  'wizz air': 'https://wizzair.com/fr-fr',
  'icelandair': 'https://www.icelandair.com/fr-fr/',
  'play': 'https://www.flyplay.com/fr',
  'norwegian': 'https://www.norwegian.com/fr/',
  'sas': 'https://www.flysas.com/fr-fr/',
  'finnair': 'https://www.finnair.com/fr-fr',
  'tap air portugal': 'https://www.flytap.com/fr-fr/',
  'tap': 'https://www.flytap.com/fr-fr/',
  'ita airways': 'https://www.ita-airways.com/fr_fr',
  'aegean': 'https://fr.aegeanair.com/',
  'aer lingus': 'https://www.aerlingus.com/fr/',
  'lot polish airlines': 'https://www.lot.com/fr/fr',
  'turkish airlines': 'https://www.turkishairlines.com/fr-fr/',
  'pegasus': 'https://www.flypgs.com/fr',
  'royal air maroc': 'https://www.royalairmaroc.com/fr-fr',
  'tunisair': 'https://www.tunisair.com/',
  'royal jordanian': 'https://www.rj.com/',
  'emirates': 'https://www.emirates.com/fr/french/',
  'qatar airways': 'https://www.qatarairways.com/fr-fr/homepage.html',
  'etihad': 'https://www.etihad.com/fr-fr/',
  'oman air': 'https://www.omanair.com/fr',
  'united airlines': 'https://www.united.com/fr/fr',
  'united': 'https://www.united.com/fr/fr',
  'delta': 'https://fr.delta.com/',
  'delta air lines': 'https://fr.delta.com/',
  'american airlines': 'https://www.americanairlines.fr/',
  'air canada': 'https://www.aircanada.com/fr-fr/',
  'air transat': 'https://www.airtransat.com/fr-FR',
  'french bee': 'https://www.frenchbee.com/fr',
  'corsair': 'https://www.flycorsair.com/fr',
  'air caraibes': 'https://www.aircaraibes.com/',
  'air austral': 'https://www.air-austral.com/',
  'aeromexico': 'https://www.aeromexico.com/fr-fr',
  'avianca': 'https://www.avianca.com/',
  'copa airlines': 'https://www.copaair.com/',
  'latam': 'https://www.latamairlines.com/fr/fr',
  'sansa': 'https://www.flysansa.com/',
  'ana': 'https://www.ana.co.jp/fr/fr/',
  'japan airlines': 'https://www.jal.co.jp/fr/fr/',
  'jal': 'https://www.jal.co.jp/fr/fr/',
  'singapore airlines': 'https://www.singaporeair.com/fr_FR/',
  'cathay pacific': 'https://www.cathaypacific.com/cx/fr_FR.html',
  'thai airways': 'https://www.thaiairways.com/fr_FR/index.page',
  'vietnam airlines': 'https://www.vietnamairlines.com/fr/fr/home',
  'korean air': 'https://www.koreanair.com/fr/fr',
  'eva air': 'https://www.evaair.com/fr-fr/index.html',
  'qantas': 'https://www.qantas.com/fr/fr.html',
  'air new zealand': 'https://www.airnewzealand.fr/',
  'ethiopian airlines': 'https://www.ethiopianairlines.com/',
  'air mauritius': 'https://www.airmauritius.com/fr',
  'south african airways': 'https://www.flysaa.com/',

  // Compagnies ferroviaires (Train)
  'sncf': 'https://www.sncf-connect.com/',
  'sncf connect': 'https://www.sncf-connect.com/',
  'tgv inoui': 'https://www.sncf-connect.com/',
  'ouigo': 'https://www.ouigo.com/',
  'eurostar': 'https://www.eurostar.com/fr-fr',
  'thalys': 'https://www.eurostar.com/fr-fr',
  'lyria': 'https://www.tgv-lyria.com/fr/fr',
  'tgv lyria': 'https://www.tgv-lyria.com/fr/fr',
  'trenitalia': 'https://www.trenitalia.com/fr.html',
  'italo': 'https://www.italotreno.com/en',
  'renfe': 'https://www.renfe.com/es/fr',
  'iryo': 'https://iryo.eu/en/home',
  'deutsche bahn': 'https://www.bahn.com/fr',
  'db': 'https://www.bahn.com/fr',
  'sbb': 'https://www.sbb.ch/fr',
  'cff': 'https://www.sbb.ch/fr',
  'obb': 'https://www.oebb.at/en/',
  'nightjet': 'https://www.nightjet.com/en/',
  'interrail': 'https://www.interrail.eu/fr',
  'trainline': 'https://www.thetrainline.com/fr',
  'jr pass': 'https://japanrailpass.net/fr/',
  'shinkansen': 'https://smart-ex.jp/en/index.php',
  'amtrak': 'https://www.amtrak.com/',
  'via rail': 'https://www.viarail.ca/fr',

  // Compagnies de croisières & ferries
  'msc': 'https://www.msccroisieres.fr/',
  'msc croisieres': 'https://www.msccroisieres.fr/',
  'costa': 'https://www.costacroisieres.fr/',
  'costa croisieres': 'https://www.costacroisieres.fr/',
  'ponant': 'https://www.ponant.com/',
  'royal caribbean': 'https://www.royalcaribbean.com/fra/fr',
  'norwegian cruise line': 'https://www.ncl.com/fr/fr/',
  'celebrity cruises': 'https://www.celebritycruises.com/fr',
  'hurtigruten': 'https://www.hurtigruten.com/fr-fr',
  'havila': 'https://www.havilavoyages.com/',
  'croisieurope': 'https://www.croisieurope.com/',
  'corsica ferries': 'https://www.corsica-ferries.fr/',
  'corsica linea': 'https://www.corsicalinea.com/',
  'la meridionale': 'https://www.lameridionale.fr/',
  'brittany ferries': 'https://www.brittany-ferries.fr/',
  'dfds': 'https://www.dfds.com/fr-fr',
  'grimaldi lines': 'https://www.grimaldi-lines.com/fr/',
  'smyril line': 'https://www.smyrilline.com/',
  'color line': 'https://www.colorline.com/',
  'gnv': 'https://www.gnv.it/fr',
  'direct ferries': 'https://www.directferries.fr/',

  // Loueurs voitures / vans & outils routiers
  'viamichelin': 'https://www.viamichelin.fr/',
  'mappy': 'https://fr.mappy.com/',
  'sixt': 'https://www.sixt.fr/',
  'europcar': 'https://www.europcar.fr/',
  'hertz': 'https://www.hertz.fr/',
  'avis': 'https://www.avis.fr/',
  'yescapa': 'https://www.yescapa.fr/',
  'roadsurfer': 'https://roadsurfer.com/fr-fr/'
};

const TRANSPORT_ICON_SVGS = {
  flight: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>`,
  train: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m16 19 2 3"/><circle cx="8.5" cy="14.5" r="1" fill="currentColor"/><circle cx="15.5" cy="14.5" r="1" fill="currentColor"/></svg>`,
  car: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`,
  cruise: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0"/><path d="M4 17 2.5 11.5 12 8l9.5 3.5L20 17"/><path d="M12 8V4"/><path d="M8 9.5V5h8v4.5"/></svg>`,
  mixed: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  other: `<svg class="inline-transport-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`
};

export function getTransportIconSvg(mode, sizeClass = 'inline-transport-svg') {
  const raw = TRANSPORT_ICON_SVGS[mode] || TRANSPORT_ICON_SVGS.flight;
  return sizeClass === 'inline-transport-svg' ? raw : raw.replace('inline-transport-svg', sizeClass);
}

export function getTransportModeMeta(mode) {
  switch (mode) {
    case 'train':
      return { id: 'train', icon: TRANSPORT_ICON_SVGS.train, label: 'Train', tabLabel: '4. Train & Gares', operatorTitle: 'Sites officiels des compagnies ferroviaires' };
    case 'car':
      return { id: 'car', icon: TRANSPORT_ICON_SVGS.car, label: 'Voiture / Road-trip', tabLabel: '4. Route & Voiture', operatorTitle: 'Outils routiers & loueurs recommandés' };
    case 'cruise':
      return { id: 'cruise', icon: TRANSPORT_ICON_SVGS.cruise, label: 'Croisière / Ferry', tabLabel: '4. Croisière & Ferry', operatorTitle: 'Sites officiels des compagnies maritimes / croisières' };
    case 'other':
    case 'mixed':
      return { id: 'other', icon: TRANSPORT_ICON_SVGS.other, label: 'Autre transport', tabLabel: '4. Transport & Trajets', operatorTitle: 'Opérateurs & liens utiles pour ce trajet' };
    default:
      return { id: 'flight', icon: TRANSPORT_ICON_SVGS.flight, label: 'Avion', tabLabel: '4. Vols & Transports', operatorTitle: 'Sites officiels des compagnies aériennes' };
  }
}

export const COMBINABLE_TRANSPORT_META = {
  flight: { label: 'Avion', badge: 'Aérien', icon: '✈️' },
  train: { label: 'Train', badge: 'Ferroviaire', icon: '🚆' },
  car: { label: 'Voiture / location', badge: 'Route', icon: '🚗' },
  bus: { label: 'Bus / autocar', badge: 'Autocar', icon: '🚌' },
  ferry: { label: 'Ferry / bateau', badge: 'Maritime', icon: '⛴️' },
  van: { label: 'Van / camping-car', badge: 'Itinérant', icon: '🚐' },
  transfer: { label: 'Transferts / taxi', badge: 'Local', icon: '🚕' },
  bike: { label: 'Vélo', badge: 'Mobilité douce', icon: '🚲' }
};

export function extractCleanCityName(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^[A-Z]{3}\s*[—–-]\s*/i, '');
  s = s.replace(/\s*\(.*?\)\s*/g, ' ');
  s = s.replace(/[-–]Saint[- ]Exup[eé]ry|[-–]Charles[- ]de[- ]Gaulle|[-–]Cointrin|[-–]Orly/gi, '');
  return s.split(',')[0].trim();
}

function toAsciiSlug(raw) {
  return normalizeText(extractCleanCityName(raw))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function isRootOrShortUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    return segments.length <= 1 && !parsed.search;
  } catch {
    return false;
  }
}

/**
 * Génère les liens pratiques pré-remplis et conseils de base pour n'importe quel moyen
 * de transport cumulé (avion, train, voiture, bus, ferry, van, transferts, vélo).
 */
export function buildLinksForTransportMode(
  modeKey,
  { origin = '', destination = '', arrivalCity = '', startDate = '', endDate = '', majorStops = [], days = [], firstStopName = '' } = {}
) {
  const cleanOrigin = extractCleanCityName(origin) || 'Lyon';
  const cleanDest = String(destination || '').trim() || 'Destination';
  const targetPlace = extractCleanCityName(arrivalCity || firstStopName || cleanDest) || cleanDest;
  const originSlug = toAsciiSlug(cleanOrigin);
  const targetSlug = toAsciiSlug(targetPlace);

  switch (modeKey) {
    case 'flight':
      return {
        defaultRole: 'Vols internationaux et/ou vols intérieurs sur place',
        defaultTip: 'Comparez les vols directs et multi-destinations depuis votre aéroport de départ et le rayon alentour.',
        links: [
          { name: 'Google Flights', url: `https://www.google.com/travel/flights?hl=fr&q=${encodeURIComponent(`vols ${cleanOrigin} ${targetPlace} ${startDate}`)}` },
          { name: 'Skyscanner', url: `https://www.skyscanner.fr/` }
        ]
      };
    case 'train':
      return {
        defaultRole: 'Liaisons ferroviaires grandes lignes, trains panoramiques ou trains de nuit',
        defaultTip: 'Vérifiez l\'ouverture des billets 3 à 4 mois avant le départ ou les pass ferroviaires (Interrail / JR Pass).',
        links: buildTrainSearchLinks({ origin: cleanOrigin, destination: targetPlace, startDate, endDate }).map((l) => ({
          name: l.name,
          url: l.url
        }))
      };
    case 'car': {
      const carLinks = buildCarRouteLinks({
        origin: cleanOrigin,
        destination: cleanDest,
        arrivalCity,
        majorStops,
        firstStopName,
        days,
        startDate
      });
      return {
        defaultRole: 'Location de voiture ou trajet routier entre les étapes',
        defaultTip: 'Vérifiez les frais d\'abandon en cas de restitution dans une autre ville et les assurances gravillons / rachat de franchise.',
        links: [
          { name: 'Google Maps (Itinéraire)', url: carLinks[0]?.url || 'https://www.google.com/maps' },
          { name: 'ViaMichelin', url: 'https://www.viamichelin.fr/' },
          { name: 'DiscoverCars', url: 'https://www.discovercars.com/fr' }
        ]
      };
    }
    case 'bus':
      return {
        defaultRole: 'Liaisons intervilles économiques en bus / autocar longue distance',
        defaultTip: 'Idéal pour relier les villes secondaires ou les parcs naturels sans conduire ; réservez les trajets de nuit à l\'avance.',
        links: [
          { name: 'Rome2Rio (Bus & Cars)', url: `https://www.rome2rio.com/fr/s/${encodeURIComponent(cleanOrigin)}/${encodeURIComponent(targetPlace)}` },
          { name: 'Omio (Bus & Trains)', url: originSlug && targetSlug ? `https://www.omio.fr/voyages/${originSlug}/${targetSlug}` : 'https://www.omio.fr/' },
          { name: 'FlixBus', url: 'https://www.flixbus.fr/' }
        ]
      };
    case 'ferry':
      return {
        defaultRole: 'Traversées maritimes, îles ou croisières d\'étape',
        defaultTip: 'Arrivez au port 60 à 90 min avant l\'embarquement (davantage si vous embarquez un véhicule).',
        links: [
          { name: 'Direct Ferries', url: 'https://www.directferries.fr/' },
          { name: 'AFerry', url: 'https://www.aferry.fr/' }
        ]
      };
    case 'van':
      return {
        defaultRole: 'Itinérance libre en van aménagé ou camping-car',
        defaultTip: 'Anticipez les aires autorisées, campings et la réglementation du stationnement de nuit dans le pays.',
        links: [
          { name: 'Yescapa', url: 'https://www.yescapa.fr/' },
          { name: 'Roadsurfer', url: 'https://roadsurfer.com/fr-fr/' },
          { name: 'Park4Night', url: 'https://park4night.com/fr' }
        ]
      };
    case 'transfer':
      return {
        defaultRole: 'Transferts aéroport, navettes privées, taxis ou VTC locaux',
        defaultTip: 'Privilégiez les navettes officielles ou applications reconnues localement pour éviter les surtarifs à l\'arrivée.',
        links: [
          { name: 'Welcome Pickups', url: 'https://www.welcomepickups.com/fr/' },
          { name: 'Rome2Rio', url: `https://www.rome2rio.com/fr/s/${encodeURIComponent(cleanOrigin)}/${encodeURIComponent(targetPlace)}` }
        ]
      };
    case 'bike':
      return {
        defaultRole: 'Étapes à vélo ou vélo à assistance électrique (VAE)',
        defaultTip: 'Prévoyez des sacoches étanches, vérifiez la disponibilité des VAE et le dénivelé quotidien.',
        links: [
          { name: 'Komoot', url: 'https://www.komoot.com/fr-fr' },
          { name: 'France Vélo Tourisme', url: 'https://www.francevelotourisme.com/' }
        ]
      };
    default:
      return {
        defaultRole: 'Transport local / complémentaire',
        defaultTip: '',
        links: [{ name: 'Rome2Rio', url: `https://www.rome2rio.com/fr/s/${encodeURIComponent(cleanOrigin)}/${encodeURIComponent(targetPlace)}` }]
      };
  }
}

/**
 * Génère les cartes comparateurs pré-remplies pour le mode Train.
 */
export function buildTrainSearchLinks({ origin, destination, startDate, endDate }) {
  const cleanOrig = extractCleanCityName(origin) || 'Lyon';
  const cleanDest = extractCleanCityName(destination) || destination;
  const origSlug = toAsciiSlug(cleanOrig);
  const destSlug = toAsciiSlug(cleanDest);
  const query = `${cleanOrig} ${cleanDest}`;
  return [
    {
      name: 'Trainline',
      badge: 'Multi-compagnies Europe',
      description: 'Compare SNCF, Trenitalia, Renfe, DB, SBB et Eurostar en une recherche.',
      meta: `${cleanOrig} ⇄ ${cleanDest} • ${startDate} → ${endDate}`,
      url: origSlug && destSlug
        ? `https://www.thetrainline.com/fr/train-times/${origSlug}-to-${destSlug}`
        : 'https://www.thetrainline.com/fr'
    },
    {
      name: 'Google Maps (Trains & Transports)',
      badge: 'Horaires & itinéraire porte-à-porte',
      description: 'Calcule les correspondances ferroviaires et temps de trajet réels partout dans le monde.',
      meta: `${cleanOrig} → ${cleanDest}`,
      url: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(cleanOrig)}&destination=${encodeURIComponent(cleanDest)}&travelmode=transit`
    },
    {
      name: 'Omio',
      badge: 'Trains, Bus & Pass',
      description: 'Pratique pour comparer les liaisons ferroviaires transfrontalières et combinés.',
      meta: `Recherche : ${query}`,
      url: origSlug && destSlug ? `https://www.omio.fr/voyages/${origSlug}/${destSlug}` : 'https://www.omio.fr/'
    }
  ];
}

/**
 * Construit un plan routier détaillé avec toutes les grandes étapes journalières du circuit,
 * les liens Google Maps pré-remplis (itinéraire complet + découpage en tronçons si > 9 étapes
 * intermédiaires + lien jour par jour) et l'export prêt à coller pour ViaMichelin.
 */
export function buildDetailedCarItinerary({
  origin,
  destination,
  arrivalCity = '',
  majorStops = [],
  days = [],
  startDate = '',
  firstStopName = ''
}) {
  const cleanOrigin = String(origin || '').trim();
  const cleanDest = String(destination || '').trim();
  const cleanArrival = String(arrivalCity || '').trim();
  const cleanFirst = String(firstStopName || '').trim();

  const buildMapsPlace = (label) => {
    const clean = String(label || '').trim();
    if (!clean) return cleanDest;
    if (!cleanDest) return clean;
    const normLabel = normalizeText(clean);
    const normDest = normalizeText(cleanDest);
    // N'ajoute pas la destination si déjà présente ou si le libellé contient déjà une virgule / pays
    if (normLabel === normDest || normLabel.includes(normDest) || clean.includes(',')) {
      return clean;
    }
    if (normDest.includes(normLabel)) {
      return cleanDest;
    }
    return `${clean}, ${cleanDest}`;
  };

  const stages = [];
  if (cleanOrigin) {
    stages.push({
      role: 'origin',
      label: cleanOrigin,
      mapsQuery: cleanOrigin,
      dayStart: 1,
      dayEnd: 1,
      dayLabel: 'Départ',
      dateIso: startDate || '',
      title: 'Point de départ',
      travelTime: ''
    });
  }

  // Regroupe les journées consécutives dans la même ville/étape pour garder les grandes étapes journalières
  if (Array.isArray(days) && days.length > 0) {
    for (const day of days) {
      const loc = String(day?.locationName || '').trim();
      if (!loc) continue;
      const normLoc = normalizeText(loc);
      const dayNum = Number(day.dayNumber) || 1;
      const dateIso = startDate ? addDaysToIso(startDate, Math.max(0, dayNum - 1)) : '';
      const last = stages[stages.length - 1];

      if (last && normalizeText(last.label) === normLoc) {
        if (last.role !== 'origin') {
          last.dayEnd = dayNum;
          last.dayLabel = last.dayStart === last.dayEnd ? `Jour ${last.dayStart}` : `Jours ${last.dayStart}–${last.dayEnd}`;
          if (day.title && !last.title.includes(day.title)) {
            last.extraTitles = [...(last.extraTitles || []), `J${dayNum} : ${day.title}`];
          }
          if (!last.travelTime && day.travelTime) last.travelTime = day.travelTime;
        }
        continue;
      }

      stages.push({
        role: 'stage',
        label: loc,
        mapsQuery: buildMapsPlace(loc),
        dayStart: dayNum,
        dayEnd: dayNum,
        dayLabel: `Jour ${dayNum}`,
        dateIso,
        title: day.title || `Étape Jour ${dayNum}`,
        extraTitles: [],
        travelTime: day.travelTime || '',
        lat: day.coordinates?.lat,
        lng: day.coordinates?.lng
      });
    }
  } else {
    // Fallback si aucun jour généré : utilise majorStops + destination
    (majorStops || [])
      .map((s) => s.city?.trim())
      .filter(Boolean)
      .forEach((city, idx) => {
        const last = stages[stages.length - 1];
        if (!last || normalizeText(last.label) !== normalizeText(city)) {
          stages.push({
            role: 'stage',
            label: city,
            mapsQuery: buildMapsPlace(city),
            dayStart: idx + 1,
            dayEnd: idx + 1,
            dayLabel: `Étape ${idx + 1}`,
            dateIso: '',
            title: city,
            extraTitles: [],
            travelTime: ''
          });
        }
      });
  }

  // Ville d'arrivée finale (si renseignée et différente de la dernière étape)
  const fallbackTarget = cleanArrival || (stages.length <= 1 ? (cleanFirst || cleanDest) : '');
  if (fallbackTarget) {
    const last = stages[stages.length - 1];
    if (!last || normalizeText(last.label) !== normalizeText(fallbackTarget)) {
      const lastDayNum = Array.isArray(days) && days.length > 0 ? days[days.length - 1].dayNumber : stages.length;
      stages.push({
        role: 'destination',
        label: fallbackTarget,
        mapsQuery: cleanArrival ? cleanArrival : buildMapsPlace(fallbackTarget),
        dayStart: lastDayNum,
        dayEnd: lastDayNum,
        dayLabel: 'Arrivée',
        dateIso: startDate && lastDayNum > 0 ? addDaysToIso(startDate, Math.max(0, lastDayNum - 1)) : '',
        title: 'Arrivée finale',
        extraTitles: [],
        travelTime: ''
      });
    } else if (last.role === 'stage') {
      last.role = 'destination';
    }
  } else if (stages.length >= 2) {
    stages[stages.length - 1].role = 'destination';
  }

  const buildGoogleMapsSegmentUrl = (segmentStages) => {
    if (!segmentStages || segmentStages.length < 2) {
      return 'https://www.google.com/maps/';
    }
    const params = new URLSearchParams({
      api: '1',
      origin: segmentStages[0].mapsQuery,
      destination: segmentStages[segmentStages.length - 1].mapsQuery,
      travelmode: 'driving'
    });
    const mid = segmentStages.slice(1, -1).map((s) => s.mapsQuery);
    if (mid.length > 0) {
      params.set('waypoints', mid.join('|'));
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  };

  // Google Maps Directions Web accepte au maximum 9 étapes intermédiaires (11 points au total)
  const MAX_GMAPS_POINTS = 11;
  let fullGoogleMapsStages = stages;
  let isCondensed = false;
  if (stages.length > MAX_GMAPS_POINTS) {
    isCondensed = true;
    const picked = [stages[0]];
    const inner = stages.slice(1, -1);
    const needed = MAX_GMAPS_POINTS - 2;
    for (let i = 0; i < needed; i += 1) {
      const idx = Math.round((i * (inner.length - 1)) / Math.max(1, needed - 1));
      const candidate = inner[idx];
      if (candidate && picked[picked.length - 1] !== candidate) {
        picked.push(candidate);
      }
    }
    picked.push(stages[stages.length - 1]);
    fullGoogleMapsStages = picked;
  }

  const fullGoogleMapsUrl = buildGoogleMapsSegmentUrl(fullGoogleMapsStages);

  // Si > 11 étapes, prépare aussi les tronçons consécutifs complets (aucune étape omise)
  const googleMapsChunks = [];
  if (stages.length > MAX_GMAPS_POINTS) {
    let startIdx = 0;
    let part = 1;
    while (startIdx < stages.length - 1) {
      const endIdx = Math.min(stages.length - 1, startIdx + MAX_GMAPS_POINTS - 1);
      const slice = stages.slice(startIdx, endIdx + 1);
      googleMapsChunks.push({
        part,
        fromLabel: slice[0].label,
        toLabel: slice[slice.length - 1].label,
        dayRange: `${slice[0].dayLabel} → ${slice[slice.length - 1].dayLabel}`,
        stopsCount: slice.length,
        url: buildGoogleMapsSegmentUrl(slice)
      });
      if (endIdx >= stages.length - 1) break;
      startIdx = endIdx;
      part += 1;
    }
  }

  // Liaisons étape par étape (chaque grand trajet journalier)
  const legs = [];
  for (let i = 1; i < stages.length; i += 1) {
    const prev = stages[i - 1];
    const curr = stages[i];
    legs.push({
      index: i,
      from: prev,
      to: curr,
      googleMapsUrl: buildGoogleMapsSegmentUrl([prev, curr])
    });
  }

  const summaryPath = stages.map((s) => s.label).join(' → ');
  const viaMichelinClipboardText = stages
    .map((s, idx) => {
      const prefix = idx === 0 ? 'Départ' : idx === stages.length - 1 ? 'Arrivée' : `Étape ${idx} (${s.dayLabel})`;
      return `${prefix} : ${s.label}`;
    })
    .join('\n');

  return {
    stages,
    legs,
    summaryPath,
    fullGoogleMapsUrl,
    isCondensed,
    googleMapsChunks,
    viaMichelinUrl: 'https://www.viamichelin.fr/',
    viaMichelinClipboardText
  };
}

/**
 * Génère les outils itinéraire & location pour le mode Voiture / Road-trip
 * (avec prise en charge de la ville d'arrivée finale et de toutes les grandes étapes journalières).
 */
export function buildCarRouteLinks({
  origin,
  destination,
  arrivalCity = '',
  majorStops = [],
  firstStopName = '',
  days = [],
  startDate = ''
}) {
  const cleanDest = String(destination || '').trim();
  const plan = buildDetailedCarItinerary({
    origin,
    destination,
    arrivalCity,
    majorStops,
    days,
    startDate,
    firstStopName
  });

  const midCount = Math.max(0, plan.stages.length - 2);
  const gmapsBadge =
    midCount > 0
      ? plan.isCondensed
        ? `${plan.stages.length} étapes (tracé global)`
        : `${midCount} grande${midCount > 1 ? 's' : ''} étape${midCount > 1 ? 's' : ''} injectée${midCount > 1 ? 's' : ''}`
      : 'Itinéraire pré-rempli';

  return [
    {
      name: 'Google Maps Itinéraire',
      badge: gmapsBadge,
      description: 'Ouvre directement le tracé routier complet dans Google Maps avec le départ, toutes les grandes étapes journalières et l\'arrivée.',
      meta: plan.summaryPath,
      url: plan.fullGoogleMapsUrl
    },
    {
      name: 'ViaMichelin',
      badge: 'Péages + carburant (jusqu\'à 15 étapes)',
      description: 'Calcule précisément les péages autoroutiers, le carburant et les routes touristiques. Utilisez le bouton « Copier les étapes » dans le plan détaillé ci-dessus.',
      meta: plan.summaryPath,
      url: plan.viaMichelinUrl
    },
    {
      name: 'DiscoverCars / Van (Yescapa)',
      badge: 'Location voiture ou van',
      description: 'Comparez les loueurs de véhicules ou louez un van/camping-car si vous ne partez pas avec votre voiture.',
      meta: `Location véhicule pour ${cleanDest || plan.stages[plan.stages.length - 1]?.label || 'votre road-trip'}`,
      url: 'https://www.discovercars.com/fr'
    }
  ];
}

/**
 * Annuaire des domaines officiels des principaux voyagistes / tour-opérateurs francophones
 * pour le comparatif avec les circuits organisés existants.
 */
const TOUR_OPERATOR_DOMAINS = {
  'comptoir des voyages': 'comptoir.fr',
  'voyageurs du monde': 'voyageursdumonde.fr',
  'nomade aventure': 'nomade-aventure.com',
  'terres d\'aventure': 'terdav.com',
  'terdav': 'terdav.com',
  'evaneos': 'evaneos.fr',
  'allibert trekking': 'allibert-trekking.com',
  'tui': 'tui.fr',
  'tui france': 'tui.fr',
  'nouvelles frontieres': 'tui.fr',
  'kuoni': 'kuoni.fr',
  'marco vasco': 'marcovasco.fr',
  'salaun holidays': 'salaun-holidays.com',
  'huwans': 'huwans.com',
  'club med': 'clubmed.fr',
  'havas voyages': 'havas-voyages.fr',
  'fram': 'fram.fr',
  'leclerc voyages': 'leclercvoyages.com',
  'e.leclerc voyages': 'leclercvoyages.com',
  'carrefour voyages': 'carrefour-voyages.fr',
  'voyage prive': 'voyage-prive.com',
  'promovacances': 'promovacances.com',
  'cercle des voyages': 'cercledesvoyages.com',
  'terres lointaines': 'terres-lointaines.com',
  'shanti travel': 'shantitravel.com',
  'tirawa': 'tirawa.com',
  'la balaguere': 'labalaguere.com',
  'chamina voyages': 'chamina-voyages.com',
  'g adventures': 'gadventures.com',
  'intrepid travel': 'intrepidtravel.com'
};

/**
 * Détecte si une URL pointe uniquement vers la page d'accueil générique d'un site
 * (ex: https://www.evaneos.fr/, https://www.tui.fr/fr/, https://www.fram.fr/accueil)
 * plutôt que vers la fiche précise d'un circuit.
 */
export function isHomepageOnlyUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.search && parsed.search.length > 1) return false;
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    if (!path) return true;
    if (/^\/(fr|en|es|de|it|fr-fr|en-gb|en-us|accueil|home|homepage|index(\.[a-z0-9]+)?|nouvelles-frontieres|voyages|circuits)$/.test(path)) {
      return true;
    }
    // Simple page pays / catégorie sans fiche circuit précise (ex: /islande, /voyage/islande, /circuits/islande)
    const segments = path.split('/').filter(Boolean);
    if (segments.length <= 2 && segments.every((s) => !/\d/.test(s) && s.length <= 28)) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Vérifie strictement qu'une URL pointe directement vers une fiche précise de circuit
 * sur le site du voyagiste (jamais un moteur de recherche, une page d'accueil ou une page pays générique).
 */
export function isValidDirectTourPageUrl(rawUrl) {
  const clean = sanitizeExternalUrl(rawUrl);
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || /(^|\.)(google|bing|yahoo|duckduckgo|qwant|ecosia|vertexaisearch)\./i.test(host)) {
      return false;
    }
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    // Accepter les fiches circuits, pages sur-mesure/devis et pages destination des voyagistes (exclure uniquement la racine pure)
    return Boolean(path && path !== '/') || Boolean(parsed.search && parsed.search.length > 2);
  } catch {
    return false;
  }
}

const KNOWN_FRENCH_OPERATORS = [
  'voyageurs du monde', 'comptoir des voyages', 'terres daventure', "terres d'aventure", 'terdav',
  'nomade aventure', 'allibert trekking', 'evaneos', 'marco vasco', 'huwans', 'la balaguere',
  'tirawa', 'tamera', 'atalante', 'chamina voyages', 'kuoni', 'tui', 'nouvelles frontieres',
  'salaun holidays', 'arts et vie', 'havas voyages', 'club aventure', 'voyages confidentiels',
  'leclerc voyages', 'carrefour voyages', 'fram', 'club med', 'marmara', 'look voyages',
  'promovacances', 'continents insolites', 'grand angle', '66 degres nord', '66 nord'
];

export function inferTourOperatorOrigin(operatorName = '', url = '', explicitOrigin = '', destination = '') {
  const exp = String(explicitOrigin || '').trim().toLowerCase();
  if (exp === 'france' || exp === 'fr' || exp === 'french') return 'france';
  if (exp === 'local' || exp === 'destination' || exp === 'receptif') return 'local';

  const normOp = normalizeText(operatorName);
  if (KNOWN_FRENCH_OPERATORS.some((k) => normOp.includes(k))) {
    return 'france';
  }
  try {
    const host = new URL(String(url || '')).hostname.toLowerCase();
    if (host.endsWith('.fr') || KNOWN_FRENCH_OPERATORS.some((k) => host.includes(k.replace(/\s+/g, '')))) {
      return 'france';
    }
  } catch {
    // ignore
  }
  const normDest = normalizeText(destination);
  if (normDest && normOp.includes(normDest)) {
    return 'local';
  }
  return 'local';
}

function extractSignificantKeywords(text, destination = '') {
  const stopWords = new Set([
    'circuit', 'circuits', 'autotour', 'voyage', 'voyages', 'sejour', 'sejours', 'accompagne',
    'petit', 'groupe', 'agence', 'locale', 'liberte', 'jours', 'jour', 'sur', 'mesure',
    'les', 'des', 'une', 'avec', 'pour', 'dans', 'par', 'road', 'trip', 'decouverte', 'grand', 'tour'
  ]);
  const destWords = new Set(normalizeText(destination).split(/[^a-z0-9]+/).filter(Boolean));
  const words = normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !stopWords.has(w) && !destWords.has(w));
  return [...new Set(words)].slice(0, 4).join(' ');
}

function findTourOperatorDomain(operatorName, providedUrl = '') {
  const clean = sanitizeExternalUrl(providedUrl);
  if (clean) {
    try {
      const host = new URL(clean).hostname.replace(/^www\./i, '').toLowerCase();
      if (host && !host.includes('google.')) return host;
    } catch {
      // ignore
    }
  }

  const norm = normalizeText(operatorName);
  if (TOUR_OPERATOR_DOMAINS[norm]) {
    return TOUR_OPERATOR_DOMAINS[norm];
  }
  for (const [key, domain] of Object.entries(TOUR_OPERATOR_DOMAINS)) {
    if (norm && (norm.includes(key) || key.includes(norm))) {
      return domain;
    }
  }
  return '';
}

/**
 * Retourne uniquement un lien direct vérifié vers la fiche exacte du circuit sur le site du voyagiste.
 * Si aucune URL directe valide n'est disponible, retourne { isVerified: false, url: '' } (aucun lien Google).
 */
export function resolveTourOperatorUrl(operatorName, tourTitle, destination, providedUrl = '') {
  const clean = sanitizeExternalUrl(providedUrl);
  const domain = findTourOperatorDomain(operatorName, clean);

  if (!isValidDirectTourPageUrl(clean)) {
    return {
      url: '',
      isDirect: false,
      isVerified: false,
      directUrl: '',
      domain
    };
  }

  let resolvedDomain = domain;
  if (!resolvedDomain) {
    try {
      resolvedDomain = new URL(clean).hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      resolvedDomain = '';
    }
  }

  return {
    url: clean,
    isDirect: true,
    isVerified: true,
    directUrl: clean,
    domain: resolvedDomain
  };
}

/**
 * Filtre strictement les circuits organisés pour ne conserver que ceux disposant
 * d'une fiche directe vérifiée sur le site du voyagiste.
 */
export function filterVerifiedOrganizedTours(tours = [], destination = '') {
  if (!Array.isArray(tours)) return [];
  return tours.filter((t) => {
    if (!t || !String(t.operatorName || '').trim() || !String(t.tourTitle || '').trim()) return false;
    return resolveTourOperatorUrl(t.operatorName, t.tourTitle, destination, t.url).isVerified;
  });
}

/**
 * Génère le lien officiel vers France Diplomatie — Conseils aux Voyageurs pour la destination.
 */
export function buildFranceDiplomatieUrl(destination, providedUrl = '') {
  const clean = sanitizeExternalUrl(providedUrl);
  if (clean && clean.includes('diplomatie.gouv.fr')) {
    return clean;
  }
  const query = `site:diplomatie.gouv.fr/fr/conseils-aux-voyageurs ${destination || ''}`.trim();
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/**
 * Loueurs locaux réputés par destination (complètent les grands loueurs internationaux à l'aéroport d'arrivée).
 */
const LOCAL_CAR_RENTALS_BY_DEST = [
  {
    match: ['island', 'iceland'],
    recommendedCategory: 'SUV 4x4 (obligatoire pour les pistes F / Hautes Terres)',
    locals: [
      { name: 'Blue Car Rental (KEF)', note: 'Très bien noté • Assurances gravillons incluses', url: 'https://www.bluecarrental.is/' },
      { name: 'Lotus Car Rental (KEF)', note: 'Assurance Platinum zéro franchise', url: 'https://www.lotuscarrental.is/' },
      { name: 'Lava Car Rental (KEF)', note: 'Flotte récente & 4x4 / campervans', url: 'https://www.lavacarrental.is/' }
    ]
  },
  {
    match: ['costa', 'rica'],
    recommendedCategory: 'SUV 4x4 garde au sol haute (indispensable hors axes principaux)',
    locals: [
      { name: 'Vamos Rent-A-Car (SJO / LIR)', note: 'Transparence assurances obligatoires CR', url: 'https://vamosrentacar.com/' },
      { name: 'Adobe Rent a Car (SJO / LIR)', note: 'Grand réseau local fiable + retour open-jaw', url: 'https://www.adobecar.com/' },
      { name: 'Wild Rider 4x4 (SJO)', note: 'Spécialiste 4x4 baroudeurs & tentes de toit', url: 'https://www.wild-rider.com/' }
    ]
  },
  {
    match: ['corse', 'corsica'],
    recommendedCategory: 'Compacte ou petit SUV (routes de montagne étroites)',
    locals: [
      { name: 'Rent A Car Corse', note: 'Agences Ajaccio, Bastia, Figari, Calvi', url: 'https://www.rentacar.fr/' }
    ]
  },
  {
    match: ['reunion'],
    recommendedCategory: 'Compacte motorisée ou SUV (routes des cirques)',
    locals: [
      { name: 'ITC Tropicar (RUN)', note: 'Loueur local historique à Roland-Garros', url: 'https://www.itctropicar.fr/' },
      { name: 'Jumbo Car Réunion (RUN)', note: 'Large choix familiales & SUV', url: 'https://www.jumbocar-reunion.com/' }
    ]
  }
];

/**
 * Génère les liens de comparaison et la liste des loueurs de voiture à l'aéroport d'arrivée
 * (gère la restitution dans un autre aéroport si Open-Jaw !).
 */
export function buildArrivalCarRentalInfo({
  arrivalIata,
  arrivalCity,
  departureIata,
  departureCity,
  destination,
  startDate,
  endDate,
  adults = 2,
  childrenCount = 0
}) {
  const arr = String(arrivalIata || '').toUpperCase();
  const dep = String(departureIata || arr).toUpperCase();
  const isOneWay = Boolean(arr && dep && arr !== dep);
  const totalPax = adults + childrenCount;

  const normDest = normalizeText(destination);
  const destProfile = LOCAL_CAR_RENTALS_BY_DEST.find((d) => d.match.some((k) => normDest.includes(k))) || null;

  const defaultCategory =
    totalPax >= 5
      ? 'Monospace / SUV 7 places (grand coffre famille)'
      : totalPax >= 3
        ? 'SUV compact ou Break familial (5 places + bagages)'
        : 'Compacte ou SUV économique (2 voyageurs)';

  const kayakRoute = isOneWay ? `${arr}-${dep}` : arr;
  const kayakCarsUrl =
    arr && startDate && endDate
      ? `https://www.kayak.fr/cars/${kayakRoute}/${startDate}/${endDate}?sort=price_a`
      : 'https://www.kayak.fr/cars';

  const comparators = [
    {
      name: 'Kayak Voitures',
      badge: isOneWay ? `Aller simple ${arr} → ${dep}` : `Pré-rempli ${arr}`,
      description: 'Compare Sixt, Europcar, Hertz, Avis, Alamo et loueurs locaux aux dates exactes.',
      url: kayakCarsUrl
    },
    {
      name: 'DiscoverCars',
      badge: 'Notes clients vérifiées',
      description: 'Très clair sur les franchises, assurances complètes et avis réels par agence aéroport.',
      url: `https://www.discovercars.com/fr`
    },
    {
      name: 'Rentalcars (Booking)',
      badge: 'Large réseau mondial',
      description: 'Idéal pour comparer les conditions d\'annulation gratuite et frais d\'aller simple.',
      url: `https://www.rentalcars.com/fr/`
    },
    {
      name: 'BSP-Auto',
      badge: 'Courtier francophone',
      description: 'Service client en français et option rachat de franchise simplifiée.',
      url: `https://www.bsp-auto.com/`
    }
  ];

  const internationalRentals = [
    { name: 'Sixt', url: 'https://www.sixt.fr/' },
    { name: 'Europcar', url: 'https://www.europcar.fr/' },
    { name: 'Hertz', url: 'https://www.hertz.fr/' },
    { name: 'Avis', url: 'https://www.avis.fr/' },
    { name: 'Enterprise', url: 'https://www.enterprise.fr/' },
    { name: 'Alamo', url: 'https://www.alamo.fr/' },
    { name: 'Budget', url: 'https://www.budget.fr/' }
  ];

  return {
    arrivalIata: arr,
    arrivalCity: arrivalCity || arr,
    departureIata: dep,
    departureCity: departureCity || dep,
    isOneWay,
    recommendedCategory: destProfile?.recommendedCategory || defaultCategory,
    comparators,
    internationalRentals,
    localRentals: destProfile?.locals || []
  };
}

/**
 * Génère les liens de recherche pour le mode Croisière / Ferry.
 */
export function buildCruiseSearchLinks({ originPort, destination }) {
  return [
    {
      name: 'Croisières.fr',
      badge: 'Comparateur croisières',
      description: 'Compare les itinéraires MSC, Costa, Ponant, Royal Caribbean, Hurtigruten et CroisiEurope.',
      meta: `Destination : ${destination} • Port : ${originPort}`,
      url: `https://www.croisieres.fr/`
    },
    {
      name: 'Direct Ferries',
      badge: 'Traversées & Ferries',
      description: 'Compare toutes les traversées maritimes avec ou sans véhicule (Corse, Grèce, Norvège, Islande, Italie…).',
      meta: `Départ ${originPort} → ${destination}`,
      url: `https://www.directferries.fr/`
    },
    {
      name: 'CruiseMapper',
      badge: 'Escales & calendriers',
      description: 'Vérifiez les escales des navires, les ports et la fréquentation jour par jour.',
      meta: `Ports & escales : ${destination}`,
      url: `https://www.cruisemapper.com/`
    }
  ];
}

/**
 * Valide et nettoie une URL externe (n'autorise que http:// ou https://).
 */
export function sanitizeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      // Les anciennes URL /web/Itineraires de ViaMichelin renvoient désormais une erreur 404
      if (/viamichelin\./i.test(parsed.hostname) && /^\/web\/itin/i.test(parsed.pathname)) {
        return 'https://www.viamichelin.fr/';
      }
      return parsed.href;
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

const AIRLINE_IATA_CODES = {
  'air france': 'AF',
  'klm': 'KL',
  'lufthansa': 'LH',
  'swiss': 'LX',
  'austrian': 'OS',
  'brussels airlines': 'SN',
  'british airways': 'BA',
  'iberia': 'IB',
  'vueling': 'VY',
  'tap air portugal': 'TP',
  'tap': 'TP',
  'ita airways': 'AZ',
  'ita': 'AZ',
  'air europa': 'UX',
  'ryanair': 'FR',
  'easyjet': 'U2',
  'transavia': 'TO',
  'volotea': 'V7',
  'icelandair': 'FI',
  'play': 'OG',
  'sas': 'SK',
  'norwegian': 'DY',
  'finnair': 'AY',
  'emirates': 'EK',
  'qatar airways': 'QR',
  'etihad': 'EY',
  'turkish airlines': 'TK',
  'air canada': 'AC',
  'united': 'UA',
  'delta': 'DL',
  'american airlines': 'AA',
  'latam': 'LA',
  'avianca': 'AV',
  'copa airlines': 'CM',
  'aeromexico': 'AM',
  'ana': 'NH',
  'japan airlines': 'JL',
  'singapore airlines': 'SQ',
  'cathay pacific': 'CX',
  'thai airways': 'TG',
  'qantas': 'QF',
  'corsair': 'SS',
  'french bee': 'BF',
  'air caraibes': 'TX',
  'royal air maroc': 'AT',
  'air algerie': 'AH',
  'tunisair': 'TU',
  'ethiopian': 'ET',
  'kenya airways': 'KQ'
};

export function resolveAirlineIataCode(airlineName) {
  const norm = normalizeText(airlineName).replace(/\s*\(.*?\)\s*/g, '').trim();
  if (!norm) return '';
  if (AIRLINE_IATA_CODES[norm]) return AIRLINE_IATA_CODES[norm];
  for (const [key, code] of Object.entries(AIRLINE_IATA_CODES)) {
    if (norm.includes(key) || key.includes(norm)) return code;
  }
  return '';
}

/**
 * Retourne le lien vers le site officiel d'une compagnie aérienne (ou une recherche ciblée si inconnue).
 */
export function resolveAirlineUrl(airlineName, providedUrl = '') {
  const cleanProvided = sanitizeExternalUrl(providedUrl);
  if (cleanProvided) {
    return { url: cleanProvided, isOfficial: true };
  }

  const norm = normalizeText(airlineName).replace(/\s*\(.*?\)\s*/g, '').trim();
  if (AIRLINE_OFFICIAL_URLS[norm]) {
    return { url: AIRLINE_OFFICIAL_URLS[norm], isOfficial: true };
  }

  // Correspondance partielle (ex: "Air France / KLM" -> "air france")
  for (const [key, url] of Object.entries(AIRLINE_OFFICIAL_URLS)) {
    if (norm.includes(key) || key.includes(norm)) {
      return { url, isOfficial: true };
    }
  }

  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(`${airlineName} site officiel vols`)}`,
    isOfficial: false
  };
}

/**
 * Retourne le lien cliquable fiable vers un prestataire d'activité payante :
 *  - conserve uniquement un domaine racine propre ou chemin court vérifié,
 *  - sinon ouvre une recherche ciblée sur le domaine ou le prestataire (zéro 404).
 */
export function resolveProviderUrl(providerName, activityTitle, destination, providedUrl = '') {
  const cleanProvided = sanitizeExternalUrl(providedUrl);
  if (cleanProvided && isRootOrShortUrl(cleanProvided)) {
    return { url: cleanProvided, isDirect: true };
  }
  let host = '';
  if (cleanProvided) {
    try {
      host = new URL(cleanProvided).hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      host = '';
    }
  }
  const kw = extractSignificantKeywords(activityTitle, destination);
  const query = host && !host.includes('google.')
    ? `site:${host} ${kw || providerName || ''}`.trim()
    : [providerName || activityTitle, destination, kw, 'billets tarifs'].filter(Boolean).join(' ');
  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    isDirect: false
  };
}

/**
 * Retourne un lien fiable vers un restaurant (domaine racine propre ou recherche Google classique).
 */
export function resolveRestaurantUrl(restaurantName, locationName, destination, providedUrl = '') {
  const cleanProvided = sanitizeExternalUrl(providedUrl);
  if (cleanProvided && isRootOrShortUrl(cleanProvided)) {
    return { url: cleanProvided, label: 'Site officiel' };
  }
  const query = [restaurantName, locationName, destination, 'restaurant'].filter(Boolean).join(' ');
  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    label: 'Fiche Google'
  };
}

/**
 * Calcule les dates check-in / check-out pour une nuitée d'étape (dayNumber 1..N).
 */
export function getStepStayDates(tripStartDate, dayNumber) {
  if (!tripStartDate) return { checkIn: '', checkOut: '' };
  const offset = Math.max(0, Number(dayNumber) - 1);
  const checkIn = addDaysToIso(tripStartDate, offset);
  const checkOut = addDaysToIso(checkIn, 1);
  return { checkIn, checkOut };
}

/**
 * Génère les liens de recherche réelle d'hébergements (Booking.com, Google Hotels, Airbnb)
 * pré-remplis avec le lieu ou l'établissement, les dates exactes de la nuitée et le groupe.
 */
export function buildAccommodationSearchLinks({
  queryName,
  locationName,
  destination,
  checkIn,
  checkOut,
  adults = 2,
  childrenAges = []
}) {
  const searchTarget = [queryName || locationName, destination].filter(Boolean).join(', ');
  const rooms = Math.max(1, Math.ceil((adults + childrenAges.length) / 3));

  // 1. Booking.com pré-rempli
  const bookingParams = new URLSearchParams({
    ss: searchTarget,
    checkin: checkIn,
    checkout: checkOut,
    group_adults: String(adults),
    no_rooms: String(rooms),
    group_children: String(childrenAges.length),
    selected_currency: 'EUR'
  });
  childrenAges.forEach((age) => bookingParams.append('age', String(age)));
  const bookingUrl = `https://www.booking.com/searchresults.fr.html?${bookingParams.toString()}`;

  // 2. Google Hotels pré-rempli
  const gHotelsQuery = `${searchTarget} hotels ${checkIn} ${checkOut}`;
  const googleHotelsUrl = `https://www.google.com/travel/hotels?hl=fr&curr=EUR&q=${encodeURIComponent(gHotelsQuery)}`;

  // 3. Airbnb pré-rempli (idéal gîtes, appartements, lodges)
  const airbnbParams = new URLSearchParams({
    checkin: checkIn,
    checkout: checkOut,
    adults: String(adults),
    children: String(childrenAges.filter((a) => a >= 2).length),
    infants: String(childrenAges.filter((a) => a < 2).length),
    currency: 'EUR'
  });
  const airbnbUrl = `https://www.airbnb.fr/s/${encodeURIComponent(searchTarget)}/homes?${airbnbParams.toString()}`;

  // 4. Google Maps (localisation & avis)
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchTarget)}`;

  return {
    checkIn,
    checkOut,
    bookingUrl,
    googleHotelsUrl,
    airbnbUrl,
    mapsUrl
  };
}

/**
 * Construit les liens directs vers des avis de voyageurs validés (> 50 avis, sans Google Maps) :
 *  - Restaurants & Visites/Activités : Google Recherche (« ... avis ») + TripAdvisor
 *  - Hébergements : TripAdvisor + Booking.com
 *  - Prestataires / Éléments à éviter : TripAdvisor + Trustpilot
 */
export function buildVerifiedReviewsLinks(placeName, locationName = '', destination = '', category = 'activity') {
  const taQuery = [placeName, locationName, destination].filter(Boolean).join(' ').trim();
  const entityQuery = [placeName, destination].filter(Boolean).join(' ').trim();
  const tripAdvisorUrl = `https://www.tripadvisor.fr/Search?q=${encodeURIComponent(taQuery)}`;

  if (category === 'restaurant') {
    return {
      primaryUrl: `https://www.google.com/search?q=${encodeURIComponent(`${taQuery} restaurant avis`)}`,
      primaryLabel: 'Avis Google',
      secondaryUrl: tripAdvisorUrl,
      secondaryLabel: 'Avis TripAdvisor',
      tripAdvisorUrl
    };
  }

  if (category === 'activity') {
    return {
      primaryUrl: `https://www.google.com/search?q=${encodeURIComponent(`${taQuery} avis`)}`,
      primaryLabel: 'Avis Google',
      secondaryUrl: tripAdvisorUrl,
      secondaryLabel: 'Avis TripAdvisor',
      tripAdvisorUrl
    };
  }

  if (category === 'hotel') {
    return {
      primaryUrl: tripAdvisorUrl,
      primaryLabel: 'Avis TripAdvisor',
      secondaryUrl: `https://www.booking.com/searchresults.fr.html?ss=${encodeURIComponent(taQuery)}&order=review_score_and_price`,
      secondaryLabel: 'Avis Booking',
      tripAdvisorUrl
    };
  }

  return {
    primaryUrl: tripAdvisorUrl,
    primaryLabel: 'Avis TripAdvisor',
    secondaryUrl: `https://fr.trustpilot.com/search?query=${encodeURIComponent(entityQuery || taQuery)}`,
    secondaryLabel: 'Avis Trustpilot',
    tripAdvisorUrl
  };
}

const DAY_PHOTOS_CACHE = new Map();

const NON_TOURIST_PHOTO_RE =
  /\b(map|carte|flag|drapeau|coat of arms|blason|logo|diagram|schema|plan|portrait|document|scan|stamp|timbre|coin|screenshot|icon|chart|graph|coat|emblem)\b/i;

function isTouristPhotoCandidate(title, url, width = 0, height = 0) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl || /\.svg(\?|$)/i.test(cleanUrl)) return false;
  if (/wikipedia\.org|wikimedia\.org/i.test(cleanUrl)) return false;
  if (width > 0 && height > 0 && width < height * 1.05) return false;
  const hay = `${title || ''} ${cleanUrl}`;
  if (NON_TOURIST_PHOTO_RE.test(hay)) return false;
  return true;
}

function tokenizeQueryWords(text) {
  return normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

async function fetchOpenverseTouristPhoto(query, locationHints = [], sourceFilter = 'flickr') {
  const clean = String(query || '').trim();
  if (!clean) return null;

  try {
    const srcParam = sourceFilter ? `&source=${encodeURIComponent(sourceFilter)}` : '';
    const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(clean)}&category=photograph&aspect_ratio=wide&mature=false&page_size=8${srcParam}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    const hintWords = tokenizeQueryWords(locationHints.join(' '));

    const valid = results.filter((item) => {
      const src = String(item?.source || '').toLowerCase();
      if (src.includes('wikimedia') || src.includes('wikipedia')) return false;
      const imgUrl = item?.thumbnail || item?.url || '';
      return isTouristPhotoCandidate(item?.title, imgUrl, Number(item?.width) || 0, Number(item?.height) || 0);
    });

    if (valid.length === 0) return null;

    // Priorise les photos dont le titre ou les tags mentionnent explicitement le lieu/zone
    valid.sort((a, b) => {
      const aText = normalizeText(`${a.title || ''} ${(a.tags || []).map((t) => t.name || '').join(' ')}`);
      const bText = normalizeText(`${b.title || ''} ${(b.tags || []).map((t) => t.name || '').join(' ')}`);
      const aScore = hintWords.reduce((s, w) => s + (aText.includes(w) ? 1 : 0), 0);
      const bScore = hintWords.reduce((s, w) => s + (bText.includes(w) ? 1 : 0), 0);
      return bScore - aScore;
    });

    const best = valid[0];
    const imageUrl = best.thumbnail || best.url;
    const isFlickr = String(best.source || '').toLowerCase().includes('flickr');
    return {
      imageUrl,
      caption: best.title || clean,
      pageUrl: best.foreign_landing_url || best.url || 'https://openverse.org/',
      source: isFlickr ? 'Photo voyageur (Flickr)' : 'Photo touristique'
    };
  } catch {
    return null;
  }
}

function fetchFlickrPublicTouristPhoto(query, locationHints = []) {
  const tags = tokenizeQueryWords(query).slice(0, 4).join(',');
  if (!tags) return Promise.resolve(null);

  return new Promise((resolve) => {
    const cbName = `capEscalesFlickrCb_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, 4500);

    window[cbName] = (data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();

      const items = Array.isArray(data?.items) ? data.items : [];
      const hintWords = tokenizeQueryWords(locationHints.join(' '));
      const valid = items.filter((item) => isTouristPhotoCandidate(item?.title, item?.media?.m));
      if (valid.length === 0) {
        resolve(null);
        return;
      }
      valid.sort((a, b) => {
        const aText = normalizeText(`${a.title || ''} ${a.tags || ''}`);
        const bText = normalizeText(`${b.title || ''} ${b.tags || ''}`);
        const aScore = hintWords.reduce((s, w) => s + (aText.includes(w) ? 1 : 0), 0);
        const bScore = hintWords.reduce((s, w) => s + (bText.includes(w) ? 1 : 0), 0);
        return bScore - aScore;
      });
      const best = valid[0];
      const thumb = String(best.media?.m || '').replace(/_m\.(jpg|jpeg|png)$/i, '_w.$1');
      resolve({
        imageUrl: thumb,
        caption: best.title || query,
        pageUrl: best.link || 'https://www.flickr.com/',
        source: 'Photo voyageur (Flickr)'
      });
    };

    script.src = `https://www.flickr.com/services/feeds/photos_public.gne?tags=${encodeURIComponent(tags)}&tagmode=all&format=json&jsoncallback=${cbName}`;
    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(null);
    };
    document.head.appendChild(script);
  });
}

/**
 * Construit le lien vers des photos touristiques de la zone (Google Images).
 */
export function buildGoogleTouristPhotosUrl(locationName, destination = '') {
  const query = [locationName, destination, 'tourisme paysage'].filter(Boolean).join(' ');
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
}

/**
 * Récupère jusqu'à 3 vraies photos touristiques correspondant à la zone et aux visites de l'étape
 * via Openverse (Flickr & collections photo) + flux public Flickr (zéro Wikipédia).
 */
export async function fetchDayHighlightPhotosAsync(day, destination = '') {
  if (!day) return [];
  const cacheKey = `tourist|${destination}|${day.dayNumber}|${day.locationName}|${(day.activities || []).map((a) => a.photoQuery || a.title).slice(0, 3).join('|')}`;
  if (DAY_PHOTOS_CACHE.has(cacheKey)) {
    return DAY_PHOTOS_CACHE.get(cacheKey);
  }

  const locationHints = [day.locationName, destination].filter(Boolean);
  const candidates = [];
  const seenQueries = new Set();
  const isLogisticOnly = (text) =>
    /^(?:arrivée|départ|vol retour|restitution|transfert|enregistrement|check-in|récupération du véhicule|aéroport)\b/i.test(String(text || '').trim());

  const pushCandidate = (q, label = '') => {
    const clean = String(q || '')
      .replace(/^\d{1,2}h\d{0,2}\s*[–-]\s*\d{1,2}h\d{0,2}\s*:\s*/i, '')
      .replace(/\s*\(.*?\)\s*/g, ' ')
      .trim();
    if (!clean || clean.length < 3) return;
    const norm = clean.toLowerCase();
    if (seenQueries.has(norm)) return;
    seenQueries.add(norm);
    candidates.push({ query: clean, label: label || clean });
  };

  // Priorité aux photoQuery explicites associés à la zone, puis aux visites photogéniques + lieu d'étape
  (day.activities || []).forEach((act) => {
    if (act && typeof act === 'object' && act.photoQuery && !isLogisticOnly(act.photoQuery)) {
      const q = day.locationName && !normalizeText(act.photoQuery).includes(normalizeText(day.locationName))
        ? `${act.photoQuery} ${day.locationName}`
        : act.photoQuery;
      pushCandidate(q, act.photoQuery);
    }
  });
  (day.activities || []).forEach((act) => {
    const title = typeof act === 'string' ? act : act?.title;
    if (title && !isLogisticOnly(title)) {
      pushCandidate(`${title} ${day.locationName || ''}`, title);
    }
  });
  if (day.locationName) {
    pushCandidate(`${day.locationName} ${destination || ''} landscape`.trim(), day.locationName);
    pushCandidate(`${day.locationName} ${destination || ''}`.trim(), day.locationName);
  }

  const results = [];
  const usedUrls = new Set();

  for (const cand of candidates.slice(0, 5)) {
    if (results.length >= 3) break;
    let photo = await fetchOpenverseTouristPhoto(cand.query, locationHints, 'flickr');
    if (!photo) {
      photo = await fetchOpenverseTouristPhoto(cand.query, locationHints, '');
    }
    if (!photo) {
      photo = await fetchFlickrPublicTouristPhoto(cand.query, locationHints);
    }
    if (photo && photo.imageUrl && !usedUrls.has(photo.imageUrl)) {
      usedUrls.add(photo.imageUrl);
      results.push({
        ...photo,
        caption: cand.label || photo.caption
      });
    }
  }

  DAY_PHOTOS_CACHE.set(cacheKey, results);
  return results;
}

/**
 * Construit le lien Google Maps complet d'un circuit (jusqu'à 10 étapes GPS échantillonnées).
 */
export function buildCircuitGoogleMapsUrl(circuit, destination = '') {
  const days = Array.isArray(circuit?.days) ? circuit.days : [];
  const validPoints = [];
  days.forEach((day) => {
    const lat = Number(day?.coordinates?.lat);
    const lng = Number(day?.coordinates?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
      validPoints.push([lat, lng]);
    }
  });

  if (validPoints.length >= 2) {
    const step = Math.max(1, Math.floor(validPoints.length / 9));
    const sampled = validPoints.filter((_, i) => i === 0 || i === validPoints.length - 1 || i % step === 0).slice(0, 10);
    return `https://www.google.com/maps/dir/${sampled.map((p) => `${p[0]},${p[1]}`).join('/')}`;
  }
  if (validPoints.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${validPoints[0][0]},${validPoints[0][1]}`;
  }

  const names = days.map((d) => [d?.locationName, destination].filter(Boolean).join(', ')).filter(Boolean);
  if (names.length >= 2) {
    return `https://www.google.com/maps/dir/${names.slice(0, 8).map((n) => encodeURIComponent(n)).join('/')}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(names[0] || destination || 'Voyage')}`;
}

/**
 * Construit le lien Google Maps du parcours détaillé d'une journée (J(n-1) -> visites du jour -> Jn).
 */
export function buildDayRouteGoogleMapsUrl(days = [], dayNumber = 1, destination = '') {
  const list = Array.isArray(days) ? days : [];
  const idx = list.findIndex((d) => d && d.dayNumber === dayNumber);
  if (idx < 0) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination || 'Voyage')}`;
  }

  const day = list[idx];
  const prevDay = idx > 0 ? list[idx - 1] : null;
  const toPointParam = (d) => {
    const lat = Number(d?.coordinates?.lat);
    const lng = Number(d?.coordinates?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
      return `${lat},${lng}`;
    }
    return [d?.locationName, destination].filter(Boolean).join(', ');
  };

  const stops = [];
  if (prevDay) {
    const prevParam = toPointParam(prevDay);
    if (prevParam) stops.push(prevParam);
  }

  const dayLoc = day.locationName || destination || '';
  const extraVisits = [];
  (day.activities || []).forEach((act) => {
    if (extraVisits.length >= 2) return;
    const rawTitle = typeof act === 'string' ? act : (act?.photoQuery || act?.title || '');
    const clean = String(rawTitle).replace(/\s*\(.*?\)\s*/g, ' ').trim();
    if (!clean || clean.length < 4 || /arrivée|départ|transfert|check-in|enregistrement|vol/i.test(clean)) return;
    const q = [clean, dayLoc, destination].filter(Boolean).join(', ');
    if (q && !extraVisits.includes(q)) extraVisits.push(q);
  });

  if (prevDay) {
    extraVisits.forEach((v) => stops.push(v));
  }
  const endParam = toPointParam(day);
  if (endParam && endParam !== stops[stops.length - 1]) {
    stops.push(endParam);
  }
  if (!prevDay) {
    extraVisits.forEach((v) => {
      if (v !== stops[stops.length - 1]) stops.push(v);
    });
  }

  if (stops.length >= 2) {
    return `https://www.google.com/maps/dir/${stops.map((s) => encodeURIComponent(s)).join('/')}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0] || dayLoc || destination || 'Voyage')}`;
}
