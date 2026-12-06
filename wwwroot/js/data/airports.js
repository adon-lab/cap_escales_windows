/**
 * Référentiel enrichi d'aéroports de départ (coordonnées GPS, parkings officiels + parkings proches > 4,5/5)
 * et de grandes villes de résidence pour calculer automatiquement les aéroports dans un rayon choisi.
 */

import { normalizeText } from '../utils/formatters.js';

export const DEPARTURE_AIRPORTS = [
  { iata: 'LYS', city: 'Lyon', name: 'Lyon-Saint Exupéry', country: 'France', lat: 45.7256, lng: 5.0811 },
  { iata: 'CDG', city: 'Paris', name: 'Paris-Charles de Gaulle', country: 'France', lat: 49.0097, lng: 2.5479 },
  { iata: 'ORY', city: 'Paris', name: 'Paris-Orly', country: 'France', lat: 48.7262, lng: 2.3652 },
  { iata: 'BVA', city: 'Beauvais', name: 'Paris-Beauvais', country: 'France', lat: 49.4544, lng: 2.1128 },
  { iata: 'MRS', city: 'Marseille', name: 'Marseille Provence', country: 'France', lat: 43.4393, lng: 5.2214 },
  { iata: 'NCE', city: 'Nice', name: 'Nice Côte d\'Azur', country: 'France', lat: 43.6584, lng: 7.2159 },
  { iata: 'TLS', city: 'Toulouse', name: 'Toulouse-Blagnac', country: 'France', lat: 43.6291, lng: 1.3638 },
  { iata: 'BOD', city: 'Bordeaux', name: 'Bordeaux-Mérignac', country: 'France', lat: 44.8283, lng: -0.7156 },
  { iata: 'NTE', city: 'Nantes', name: 'Nantes Atlantique', country: 'France', lat: 47.1532, lng: -1.6107 },
  { iata: 'BSL', city: 'Bâle-Mulhouse', name: 'EuroAirport Bâle-Mulhouse', country: 'France / Suisse', lat: 47.5900, lng: 7.5299 },
  { iata: 'SXB', city: 'Strasbourg', name: 'Strasbourg-Entzheim', country: 'France', lat: 48.5383, lng: 7.6282 },
  { iata: 'LIL', city: 'Lille', name: 'Lille-Lesquin', country: 'France', lat: 50.5619, lng: 3.0894 },
  { iata: 'MPL', city: 'Montpellier', name: 'Montpellier-Méditerranée', country: 'France', lat: 43.5762, lng: 3.9630 },
  { iata: 'GNB', city: 'Grenoble', name: 'Grenoble Alpes Isère', country: 'France', lat: 45.3629, lng: 5.3294 },
  { iata: 'CFE', city: 'Clermont-Ferrand', name: 'Clermont-Ferrand Auvergne', country: 'France', lat: 45.7867, lng: 3.1692 },
  { iata: 'DLE', city: 'Dole', name: 'Dole-Jura', country: 'France', lat: 47.0390, lng: 5.4272 },
  { iata: 'RNS', city: 'Rennes', name: 'Rennes Bretagne', country: 'France', lat: 48.0695, lng: -1.7348 },
  { iata: 'BIQ', city: 'Biarritz', name: 'Biarritz Pays Basque', country: 'France', lat: 43.4684, lng: -1.5233 },
  { iata: 'GVA', city: 'Genève', name: 'Genève-Cointrin', country: 'Suisse', lat: 46.2381, lng: 6.1090 },
  { iata: 'ZRH', city: 'Zurich', name: 'Zurich-Kloten', country: 'Suisse', lat: 47.4647, lng: 8.5492 },
  { iata: 'BRU', city: 'Bruxelles', name: 'Bruxelles-National', country: 'Belgique', lat: 50.9014, lng: 4.4844 },
  { iata: 'CRL', city: 'Charleroi', name: 'Bruxelles-Sud Charleroi', country: 'Belgique', lat: 50.4592, lng: 4.4538 },
  { iata: 'LUX', city: 'Luxembourg', name: 'Luxembourg-Findel', country: 'Luxembourg', lat: 49.6233, lng: 6.2044 },
  { iata: 'BCN', city: 'Barcelone', name: 'Barcelone-El Prat', country: 'Espagne', lat: 41.2974, lng: 2.0833 },
  { iata: 'MXP', city: 'Milan', name: 'Milan Malpensa', country: 'Italie', lat: 45.6306, lng: 8.7281 },
  { iata: 'TRN', city: 'Turin', name: 'Turin-Caselle', country: 'Italie', lat: 45.2008, lng: 7.6496 },
  { iata: 'FRA', city: 'Francfort', name: 'Francfort-sur-le-Main', country: 'Allemagne', lat: 50.0379, lng: 8.5622 },
  { iata: 'LHR', city: 'Londres', name: 'Londres Heathrow', country: 'Royaume-Uni', lat: 51.4700, lng: -0.4543 }
];

/**
 * Villes de résidence courantes (France, Suisse, Belgique, Luxembourg) pour le calcul du rayon aéroports.
 */
export const HOME_CITIES = [
  { name: 'Lyon', lat: 45.7640, lng: 4.8357 },
  { name: 'Paris', lat: 48.8566, lng: 2.3522 },
  { name: 'Marseille', lat: 43.2965, lng: 5.3698 },
  { name: 'Toulouse', lat: 43.6047, lng: 1.4442 },
  { name: 'Nice', lat: 43.7102, lng: 7.2620 },
  { name: 'Nantes', lat: 47.2184, lng: -1.5536 },
  { name: 'Montpellier', lat: 43.6108, lng: 3.8767 },
  { name: 'Strasbourg', lat: 48.5734, lng: 7.7521 },
  { name: 'Bordeaux', lat: 44.8378, lng: -0.5792 },
  { name: 'Lille', lat: 50.6292, lng: 3.0573 },
  { name: 'Rennes', lat: 48.1173, lng: -1.6778 },
  { name: 'Reims', lat: 49.2583, lng: 4.0317 },
  { name: 'Saint-Étienne', lat: 45.4397, lng: 4.3872 },
  { name: 'Toulon', lat: 43.1242, lng: 5.9280 },
  { name: 'Grenoble', lat: 45.1885, lng: 5.7245 },
  { name: 'Annecy', lat: 45.8992, lng: 6.1294 },
  { name: 'Chambéry', lat: 45.5646, lng: 5.9178 },
  { name: 'Valence', lat: 44.9334, lng: 4.8924 },
  { name: 'Dijon', lat: 47.3220, lng: 5.0415 },
  { name: 'Besançon', lat: 47.2378, lng: 6.0241 },
  { name: 'Mulhouse', lat: 47.7508, lng: 7.3359 },
  { name: 'Colmar', lat: 48.0794, lng: 7.3585 },
  { name: 'Nancy', lat: 48.6921, lng: 6.1844 },
  { name: 'Metz', lat: 49.1193, lng: 6.1757 },
  { name: 'Clermont-Ferrand', lat: 45.7772, lng: 3.0870 },
  { name: 'Avignon', lat: 43.9493, lng: 4.8055 },
  { name: 'Aix-en-Provence', lat: 43.5297, lng: 5.4474 },
  { name: 'Nîmes', lat: 43.8367, lng: 4.3601 },
  { name: 'Perpignan', lat: 42.6887, lng: 2.8948 },
  { name: 'Pau', lat: 43.2951, lng: -0.3708 },
  { name: 'Bayonne', lat: 43.4929, lng: -1.4748 },
  { name: 'Biarritz', lat: 43.4832, lng: -1.5586 },
  { name: 'La Rochelle', lat: 46.1603, lng: -1.1511 },
  { name: 'Poitiers', lat: 46.5802, lng: 0.3404 },
  { name: 'Limoges', lat: 45.8336, lng: 1.2611 },
  { name: 'Tours', lat: 47.3941, lng: 0.6848 },
  { name: 'Orléans', lat: 47.9029, lng: 1.9093 },
  { name: 'Angers', lat: 47.4784, lng: -0.5632 },
  { name: 'Le Mans', lat: 48.0061, lng: 0.1996 },
  { name: 'Brest', lat: 48.3904, lng: -4.4861 },
  { name: 'Caen', lat: 49.1829, lng: -0.3707 },
  { name: 'Rouen', lat: 49.4432, lng: 1.0999 },
  { name: 'Le Havre', lat: 49.4944, lng: 0.1079 },
  { name: 'Amiens', lat: 49.8941, lng: 2.2958 },
  { name: 'Bourg-en-Bresse', lat: 46.2056, lng: 5.2258 },
  { name: 'Mâcon', lat: 46.3069, lng: 4.8287 },
  { name: 'Le Creusot', lat: 46.8067, lng: 4.4414 },
  { name: 'Chalon-sur-Saône', lat: 46.7808, lng: 4.8539 },
  { name: 'Montceau-les-Mines', lat: 46.6742, lng: 4.3652 },
  { name: 'Beaune', lat: 47.0260, lng: 4.8400 },
  { name: 'Nevers', lat: 46.9896, lng: 3.1590 },
  { name: 'Auxerre', lat: 47.7982, lng: 3.5738 },
  { name: 'Roanne', lat: 46.0367, lng: 4.0681 },
  { name: 'Vienne', lat: 45.5256, lng: 4.8743 },
  { name: 'Genève', lat: 46.2044, lng: 6.1432 },
  { name: 'Lausanne', lat: 46.5197, lng: 6.6323 },
  { name: 'Zurich', lat: 47.3769, lng: 8.5417 },
  { name: 'Bruxelles', lat: 50.8503, lng: 4.3517 },
  { name: 'Liège', lat: 50.6326, lng: 5.5797 },
  { name: 'Luxembourg', lat: 49.6116, lng: 6.1319 }
];

/**
 * Base de données des parkings aéroports officiels (tarifs estimés 7j / jour sup.)
 * et des parkings proches privés réputés avec note clients > 4,5 / 5.
 */
const AIRPORT_PARKINGS_DB = {
  LYS: {
    officialPortalUrl: 'https://www.lyonaeroports.com/acces-transports/parkings',
    official: [
      { name: 'P5 Eco (Officiel)', type: 'Extérieur • Navette gratuite 8 min', price7d: 75, extraDay: 8, url: 'https://www.lyonaeroports.com/acces-transports/parkings' },
      { name: 'P4 Couvert (Officiel)', type: 'Couvert • 5 min à pied des terminaux', price7d: 129, extraDay: 14, url: 'https://www.lyonaeroports.com/acces-transports/parkings' },
      { name: 'P0 / P1 Proximité (Officiel)', type: 'Couvert • Accès direct Terminal 1/2', price7d: 165, extraDay: 19, url: 'https://www.lyonaeroports.com/acces-transports/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Alyse Parc Auto', rating: 4.7, reviewCount: '4 800+ avis', access: 'Navette privée 7 min (24h/24)', price7d: 58, extraDay: 6, url: 'https://www.alyseparcauto.com/' },
      { name: 'Aeropark Saint-Exupéry', rating: 4.6, reviewCount: '2 400+ avis', access: 'Navette gratuite 6 min', price7d: 55, extraDay: 6, url: 'https://www.parking-aeropark.com/' },
      { name: 'Blue Valet Lyon (Voiturier)', rating: 4.7, reviewCount: '3 200+ avis', access: 'Dépose-minute au terminal (0 min navette)', price7d: 89, extraDay: 9, url: 'https://www.bluevalet.fr/fr/aeroport-lyon-saint-exupery' },
      { name: 'Ector Voiturier Lyon', rating: 4.8, reviewCount: '2 900+ avis', access: 'Prise en charge directe devant le terminal', price7d: 94, extraDay: 9, url: 'https://www.ectorparking.com/fr/parking-aeroport-lyon-saint-exupery' }
    ]
  },
  CDG: {
    officialPortalUrl: 'https://www.parisaeroport.fr/passagers/acces/paris-charles-de-gaulle/parking',
    official: [
      { name: 'PR Eco / PX Eco (Officiel ADP)', type: 'Extérieur • CDGVAL gratuit 8 min', price7d: 109, extraDay: 12, url: 'https://www.parisaeroport.fr/passagers/acces/paris-charles-de-gaulle/parking' },
      { name: 'P1 / PAB / PCD / PEF (Officiel)', type: 'Couvert • Contact direct terminal', price7d: 185, extraDay: 22, url: 'https://www.parisaeroport.fr/passagers/acces/paris-charles-de-gaulle/parking' }
    ],
    nearbyTopRated: [
      { name: 'Ector Voiturier Roissy CDG', rating: 4.8, reviewCount: '6 500+ avis', access: 'Dépose directe dépose-minute terminal', price7d: 115, extraDay: 11, url: 'https://www.ectorparking.com/fr/parking-aeroport-roissy-cdg' },
      { name: 'Blue Valet Roissy CDG', rating: 4.7, reviewCount: '4 200+ avis', access: 'Voiturier au dépose-minute', price7d: 109, extraDay: 10, url: 'https://www.bluevalet.fr/fr/aeroport-paris-charles-de-gaulle' },
      { name: 'ParkinGO Roissy / Quick Parking', rating: 4.6, reviewCount: '3 100+ avis', access: 'Navette 8–10 min (24h/24)', price7d: 74, extraDay: 8, url: 'https://www.parkos.fr/parking-roissy-cdg/' }
    ]
  },
  ORY: {
    officialPortalUrl: 'https://www.parisaeroport.fr/passagers/acces/paris-orly/parking',
    official: [
      { name: 'P Eco (Officiel ADP)', type: 'Extérieur • Navette gratuite 10 min', price7d: 95, extraDay: 11, url: 'https://www.parisaeroport.fr/passagers/acces/paris-orly/parking' },
      { name: 'P3 / P4a / P4b (Officiel)', type: 'Couvert • 3 à 5 min à pied', price7d: 165, extraDay: 20, url: 'https://www.parisaeroport.fr/passagers/acces/paris-orly/parking' }
    ],
    nearbyTopRated: [
      { name: 'Ector Voiturier Orly', rating: 4.8, reviewCount: '4 900+ avis', access: 'Prise en charge au terminal', price7d: 104, extraDay: 10, url: 'https://www.ectorparking.com/fr/parking-aeroport-orly' },
      { name: 'Blue Valet Orly', rating: 4.7, reviewCount: '3 600+ avis', access: 'Voiturier dépose-minute', price7d: 98, extraDay: 9, url: 'https://www.bluevalet.fr/fr/aeroport-paris-orly' },
      { name: 'Parking Orly — Parkos Sélection (>4,6)', rating: 4.6, reviewCount: '2 800+ avis', access: 'Navette privée 7–10 min', price7d: 68, extraDay: 7, url: 'https://www.parkos.fr/parking-orly/' }
    ]
  },
  GVA: {
    officialPortalUrl: 'https://www.gva.ch/fr/Site/Passagers/Acces-Transports/Parking',
    official: [
      { name: 'P51 Longue Durée (Officiel)', type: 'Couvert • 8 min à pied ou navette', price7d: 135, extraDay: 16, url: 'https://www.gva.ch/fr/Site/Passagers/Acces-Transports/Parking' },
      { name: 'P1 Principal (Officiel)', type: 'Couvert • Accès direct terminal', price7d: 185, extraDay: 22, url: 'https://www.gva.ch/fr/Site/Passagers/Acces-Transports/Parking' },
      { name: 'P20 Secteur France (Officiel)', type: 'Couvert • Côté France', price7d: 145, extraDay: 17, url: 'https://www.gva.ch/fr/Site/Passagers/Acces-Transports/Parking' }
    ],
    nearbyTopRated: [
      { name: 'Ector Voiturier Genève', rating: 4.8, reviewCount: '1 900+ avis', access: 'Remise des clés au dépose-minute', price7d: 118, extraDay: 12, url: 'https://www.ectorparking.com/fr/parking-aeroport-geneve' },
      { name: 'Parking Ferney-Voltaire / ParkVia (>4,6)', rating: 4.6, reviewCount: '1 400+ avis', access: 'Côté France • Navette 8 min', price7d: 79, extraDay: 9, url: 'https://www.parkos.fr/parking-geneve/' }
    ]
  },
  MRS: {
    officialPortalUrl: 'https://www.marseille.aeroport.fr/parkings-et-acces/parkings',
    official: [
      { name: 'P3 / P7 Chèque Parking (Officiel)', type: 'Extérieur • 5–8 min à pied', price7d: 64, extraDay: 7, url: 'https://www.marseille.aeroport.fr/parkings-et-acces/parkings' },
      { name: 'P1 / P6 Couvert (Officiel)', type: 'Couvert • 2 min à pied des halls', price7d: 128, extraDay: 15, url: 'https://www.marseille.aeroport.fr/parkings-et-acces/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Blue Valet Marseille Provence', rating: 4.7, reviewCount: '2 300+ avis', access: 'Voiturier direct terminal', price7d: 82, extraDay: 8, url: 'https://www.bluevalet.fr/fr/aeroport-marseille-provence' },
      { name: 'Ector Voiturier Marseille', rating: 4.8, reviewCount: '1 700+ avis', access: 'Prise en charge au terminal', price7d: 86, extraDay: 8, url: 'https://www.ectorparking.com/fr/parking-aeroport-marseille' },
      { name: 'Aero Parking Vitrolles', rating: 4.6, reviewCount: '1 500+ avis', access: 'Navette 5 min (sécurisé 24h/24)', price7d: 52, extraDay: 6, url: 'https://www.parkos.fr/parking-marseille/' }
    ]
  },
  NCE: {
    officialPortalUrl: 'https://www.nice.aeroport.fr/acces-parkings/parkings',
    official: [
      { name: 'P8 / P9 Eco (Officiel)', type: 'Extérieur • Tramway gratuit 6 min', price7d: 79, extraDay: 9, url: 'https://www.nice.aeroport.fr/acces-parkings/parkings' },
      { name: 'P5 / G2 Proximité (Officiel)', type: 'Couvert • 3 min à pied T2', price7d: 149, extraDay: 18, url: 'https://www.nice.aeroport.fr/acces-parkings/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Blue Valet Nice Côte d\'Azur', rating: 4.7, reviewCount: '2 700+ avis', access: 'Voiturier dépose-minute T1/T2', price7d: 92, extraDay: 9, url: 'https://www.bluevalet.fr/fr/aeroport-nice-cote-d-azur' },
      { name: 'Ector Voiturier Nice', rating: 4.8, reviewCount: '2 100+ avis', access: 'Dépose directe devant le terminal', price7d: 96, extraDay: 10, url: 'https://www.ectorparking.com/fr/parking-aeroport-nice' }
    ]
  },
  TLS: {
    officialPortalUrl: 'https://www.toulouse.aeroport.fr/acces-parkings/parkings',
    official: [
      { name: 'P6 Eco (Officiel)', type: 'Extérieur • Navette gratuite 8 min', price7d: 62, extraDay: 7, url: 'https://www.toulouse.aeroport.fr/acces-parkings/parkings' },
      { name: 'P2 Couvert (Officiel)', type: 'Couvert • 3 min à pied', price7d: 122, extraDay: 14, url: 'https://www.toulouse.aeroport.fr/acces-parkings/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Blue Valet Toulouse-Blagnac', rating: 4.7, reviewCount: '2 600+ avis', access: 'Voiturier dépose-minute', price7d: 79, extraDay: 8, url: 'https://www.bluevalet.fr/fr/aeroport-toulouse-blagnac' },
      { name: 'Parking Proxi Blagnac', rating: 4.6, reviewCount: '1 300+ avis', access: 'Navette 5 min (24h/24)', price7d: 49, extraDay: 5, url: 'https://www.parkos.fr/parking-toulouse/' }
    ]
  },
  BOD: {
    officialPortalUrl: 'https://www.bordeaux.aeroport.fr/acces-transports/parkings',
    official: [
      { name: 'P4 Longue Durée (Officiel)', type: 'Extérieur • Navette gratuite 6 min', price7d: 58, extraDay: 7, url: 'https://www.bordeaux.aeroport.fr/acces-transports/parkings' },
      { name: 'P0 Confort (Officiel)', type: 'Couvert • Accès direct Hall A/B', price7d: 125, extraDay: 15, url: 'https://www.bordeaux.aeroport.fr/acces-transports/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Blue Valet Bordeaux-Mérignac', rating: 4.8, reviewCount: '3 400+ avis', access: 'Voiturier dépose-minute', price7d: 78, extraDay: 8, url: 'https://www.bluevalet.fr/fr/aeroport-bordeaux-merignac' },
      { name: 'Park\'In Mérignac', rating: 4.6, reviewCount: '1 100+ avis', access: 'Navette 5 min', price7d: 48, extraDay: 5, url: 'https://www.parkos.fr/parking-bordeaux/' }
    ]
  },
  NTE: {
    officialPortalUrl: 'https://www.nantes.aeroport.fr/fr/parkings',
    official: [
      { name: 'P0 Eco (Officiel)', type: 'Extérieur • 7 min à pied', price7d: 64, extraDay: 7, url: 'https://www.nantes.aeroport.fr/fr/parkings' },
      { name: 'P2 / P3 Couvert (Officiel)', type: 'Couvert • 3 min à pied', price7d: 118, extraDay: 13, url: 'https://www.nantes.aeroport.fr/fr/parkings' }
    ],
    nearbyTopRated: [
      { name: 'Blue Valet Nantes Atlantique', rating: 4.7, reviewCount: '2 400+ avis', access: 'Voiturier direct terminal', price7d: 79, extraDay: 8, url: 'https://www.bluevalet.fr/fr/aeroport-nantes-atlantique' },
      { name: 'NG Park Nantes', rating: 4.7, reviewCount: '1 800+ avis', access: 'Navette privée 4 min', price7d: 54, extraDay: 6, url: 'https://www.parkos.fr/parking-nantes/' }
    ]
  },
  BSL: {
    officialPortalUrl: 'https://www.euroairport.com/fr/passagers-visiteurs/acces-parking/parking.html',
    official: [
      { name: 'F6 Eco Côté France (Officiel)', type: 'Extérieur • 8 min à pied', price7d: 68, extraDay: 8, url: 'https://www.euroairport.com/fr/passagers-visiteurs/acces-parking/parking.html' },
      { name: 'F4 Couvert Côté France (Officiel)', type: 'Couvert • 3 min à pied', price7d: 119, extraDay: 14, url: 'https://www.euroairport.com/fr/passagers-visiteurs/acces-parking/parking.html' }
    ],
    nearbyTopRated: [
      { name: 'Parking Blotzheim / Parkos (>4,6)', rating: 4.6, reviewCount: '1 600+ avis', access: 'Navette gratuite 5 min', price7d: 54, extraDay: 6, url: 'https://www.parkos.fr/parking-bale-mulhouse/' }
    ]
  }
};

/**
 * Calcule la distance routière approximative (Haversine × 1.22) en km entre deux points GPS.
 */
function estimateRoadDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straightKm = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straightKm * 1.22);
}

// Cache mémoire des villes géocodées dynamiquement (toutes les communes FR + monde)
const geocodedCityCache = new Map();

/**
 * Recherche synchrone des coordonnées d'une ville d'origine (base locale + cache).
 */
export function resolveHomeCityCoords(cityName) {
  const norm = normalizeText(cityName);
  if (!norm) return null;

  if (geocodedCityCache.has(norm)) {
    return geocodedCityCache.get(norm);
  }

  const exactCity = HOME_CITIES.find((c) => normalizeText(c.name) === norm);
  if (exactCity) return exactCity;

  const partialCity = HOME_CITIES.find((c) => normalizeText(c.name).includes(norm) || norm.includes(normalizeText(c.name)));
  if (partialCity) return partialCity;

  const airportMatch = DEPARTURE_AIRPORTS.find(
    (a) => normalizeText(a.city) === norm || normalizeText(a.iata) === norm
  );
  if (airportMatch) return { name: airportMatch.city, lat: airportMatch.lat, lng: airportMatch.lng };

  return null;
}

/**
 * Géocode n'importe quelle commune de France (via api-adresse.data.gouv.fr, gratuit sans clé)
 * ou ville internationale (via Open-Meteo Geocoding, gratuit sans clé), puis met en cache.
 */
export async function geocodeHomeCityAsync(cityName) {
  const local = resolveHomeCityCoords(cityName);
  if (local) return local;

  const norm = normalizeText(cityName);
  if (!norm || norm.length < 2) return null;

  // 1. API Adresse officielle de l'État français (adresse exacte ou commune, très rapide)
  try {
    const frResp = await fetch(
      `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(cityName.trim())}&limit=1`
    );
    if (frResp.ok) {
      const frData = await frResp.json();
      const feat = frData?.features?.[0];
      const coords = feat?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        const result = {
          name: feat.properties?.label || feat.properties?.city || cityName.trim(),
          city: feat.properties?.city || '',
          lat: Number(coords[1]),
          lng: Number(coords[0])
        };
        geocodedCityCache.set(norm, result);
        return result;
      }
    }
  } catch {
    // Fallback vers Open-Meteo
  }

  // 2. Fallback mondial (Suisse, Belgique, Europe, etc.)
  try {
    const worldResp = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName.trim())}&count=1&language=fr&format=json`
    );
    if (worldResp.ok) {
      const worldData = await worldResp.json();
      const item = worldData?.results?.[0];
      if (item && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)) {
        const result = {
          name: item.name || cityName.trim(),
          lat: Number(item.latitude),
          lng: Number(item.longitude)
        };
        geocodedCityCache.set(norm, result);
        return result;
      }
    }
  } catch {
    // Hors connexion
  }

  return null;
}

/**
 * Calcule les aéroports situés dans le rayon routier `maxDistanceKm` à partir de coordonnées GPS.
 */
export function findAirportsWithinRadiusByCoords(coords, maxDistanceKm = 200) {
  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) return [];
  const maxKm = Math.max(30, Number(maxDistanceKm) || 200);
  return DEPARTURE_AIRPORTS.map((airport) => ({
    ...airport,
    distanceKm: estimateRoadDistanceKm(coords.lat, coords.lng, airport.lat, airport.lng)
  }))
    .filter((a) => a.distanceKm <= maxKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Retourne tous les aéroports situés dans le rayon routier `maxDistanceKm` autour de `homeCity`,
 * triés du plus proche au plus éloigné (synchrone via base locale + cache).
 */
export function findAirportsWithinRadius(homeCity, maxDistanceKm = 200) {
  const coords = resolveHomeCityCoords(homeCity);
  return findAirportsWithinRadiusByCoords(coords, maxDistanceKm);
}

/**
 * Calcule le tarif estimé d'un parking pour une durée exacte en jours.
 */
function scaleParkingPrice(price7d, extraDay, durationDays) {
  const days = Math.max(2, Number(durationDays) || 7);
  if (days <= 7) {
    return Math.round((price7d * days) / 7);
  }
  return Math.round(price7d + (days - 7) * extraDay);
}

/**
 * Retourne les parkings officiels et les parkings proches notés > 4,5/5 pour un aéroport donné,
 * avec tarifs adaptés à `durationDays` et liens comparateurs pré-remplis (Parkos / OnePark).
 */
export function getAirportParkingInfo(iata, durationDays = 10, startDate = '', endDate = '') {
  const code = String(iata || '').toUpperCase();
  const airport = findAirportByIata(code);
  const entry = AIRPORT_PARKINGS_DB[code];

  const official = (entry?.official || [
    {
      name: `Parking Eco Officiel — ${airport.name}`,
      type: 'Longue durée officiel • Navette ou accès piéton',
      price7d: 75,
      extraDay: 9,
      url: `https://www.google.com/search?q=${encodeURIComponent(`parking officiel aéroport ${airport.name} tarifs`)}`
    },
    {
      name: `Parking Proximité Couvert — ${airport.name}`,
      type: 'Couvert au plus près du terminal',
      price7d: 145,
      extraDay: 17,
      url: `https://www.google.com/search?q=${encodeURIComponent(`parking officiel couvert aéroport ${airport.name}`)}`
    }
  ]).map((p) => ({
    ...p,
    estimatedTotalEur: scaleParkingPrice(p.price7d, p.extraDay, durationDays)
  }));

  const nearbyTopRated = (entry?.nearbyTopRated || [
    {
      name: `Comparatif parkings proches (> 4,5/5) — ${airport.city}`,
      rating: 4.6,
      reviewCount: 'Avis vérifiés',
      access: 'Navette privée ou voiturier (filtrer note ≥ 4,5)',
      price7d: 58,
      extraDay: 6,
      url: `https://www.parkos.fr/`
    }
  ]).map((p) => ({
    ...p,
    estimatedTotalEur: scaleParkingPrice(p.price7d, p.extraDay, durationDays)
  }));

  const comparators = [
    {
      name: 'Parkos (Filtré avis vérifiés)',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:parkos.fr parking ${airport.city} ${code}`)}`
    },
    {
      name: 'OnePark',
      url: `https://www.onepark.fr/`
    },
    {
      name: 'Parclick',
      url: `https://parclick.fr/`
    }
  ];

  return {
    iata: code,
    airportName: airport.name,
    durationDays,
    startDate,
    endDate,
    officialPortalUrl:
      entry?.officialPortalUrl ||
      `https://www.google.com/search?q=${encodeURIComponent(`parking officiel aéroport ${airport.name}`)}`,
    official,
    nearbyTopRated,
    comparators
  };
}

/**
 * Formate un aéroport pour l'affichage dans le champ texte.
 */
export function formatAirportLabel(airport) {
  return `${airport.iata} — ${airport.name}`;
}

/**
 * Extrait un code IATA 3 lettres à partir d'une saisie libre (ex: "LYS — Lyon..." ou "lyon" ou "CDG").
 */
export function resolveAirportIata(rawValue) {
  if (!rawValue) return '';
  const trimmed = rawValue.trim();

  const prefixMatch = trimmed.match(/^([A-Za-z]{3})\b/);
  if (prefixMatch) {
    return prefixMatch[1].toUpperCase();
  }

  const normalized = normalizeText(trimmed);
  const found = DEPARTURE_AIRPORTS.find(
    (a) =>
      normalizeText(a.city) === normalized ||
      normalizeText(a.name).includes(normalized) ||
      a.iata.toLowerCase() === normalized
  );
  if (found) return found.iata;

  const parenMatch = trimmed.match(/\(([A-Za-z]{3})\)/);
  if (parenMatch) return parenMatch[1].toUpperCase();

  return '';
}

/**
 * Retrouve les métadonnées d'un aéroport à partir de son code IATA.
 */
export function findAirportByIata(iata) {
  if (!iata) return null;
  const code = iata.toUpperCase();
  return (
    DEPARTURE_AIRPORTS.find((a) => a.iata === code) || {
      iata: code,
      city: code,
      name: `Aéroport ${code}`,
      country: ''
    }
  );
}
