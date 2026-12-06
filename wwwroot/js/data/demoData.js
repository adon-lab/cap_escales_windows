/**
 * Jeux de données complets du Mode Démonstration / Hors-ligne :
 *  1. Islande (Aller-Retour KEF, 3 circuits complets)
 *  2. Costa Rica (Multi-destinations Open-Jaw SJO → LIR, 3 circuits complets)
 *
 * Les budgets et configurations d'hébergement s'adaptent dynamiquement au nombre de voyageurs
 * et au niveau de budget choisi par l'utilisateur.
 */

import { normalizeText } from '../utils/formatters.js';
import { validateAndNormalizePlan } from '../utils/validators.js';

const BUDGET_MULTIPLIER = {
  'Économique': 0.8,
  'Moyen': 1.0,
  'Confort / Premium': 1.35
};

/**
 * Répertoire réel d'établissements (hôtels, gîtes, lodges) et de restaurants (midi / soir)
 * par étape pour les jeux de données de démonstration Islande & Costa Rica.
 */
const DEMO_STAGE_DIRECTORY = [
  // ---- ISLANDE ----
  {
    match: ['reykjavik', 'reykjanes'],
    hotels: [
      { name: 'Center Hotels Plaza', type: 'Hôtel confort / charme', baseNightEur: 195, websiteUrl: 'https://www.centerhotels.com/en/hotel-plaza-reykjavik', note: 'Place Ingólfstorg, centre historique à pied' },
      { name: 'Rey Apartments Reykjavík', type: 'Gîte / Appartement', baseNightEur: 215, websiteUrl: 'https://www.reyapartments.is/', note: 'Appartements équipés en plein centre' }
    ],
    lunch: [{ name: 'Bæjarins Beztu Pylsur / Hlemmur Mathöll', cuisine: 'Street-food & halles islandaises', priceRangeEur: '12–22 €/pers', url: 'https://www.hlemmurmatholl.is/' }],
    dinner: [{ name: 'Messinn Reykjavík', cuisine: 'Poêlées de poissons frais islandais', priceRangeEur: '32–48 €/pers', url: 'https://www.messinn.com/' }],
    toAvoid: [
      { name: 'Boutiques souvenirs attrape-touristes de Laugavegur (pulls importés)', category: 'piege', rating: '3.2/5 (145 avis mitigés)', reason: 'Pulls industriels vendus au prix de la laine islandaise authentique', betterAlternative: 'Handknitting Association of Iceland (Skólavörðustígur 19)' },
      { name: 'Excursions bus géants de 60 places vers les aurores', category: 'prestataire', rating: '3.4/5 (230 avis mitigés)', reason: 'Groupes bruyants et peu de flexibilité météo', betterAlternative: 'Sortie minibus petit groupe (12–16 pers max)' }
    ]
  },
  {
    match: ['selfoss', 'fludir', 'reykholt'],
    hotels: [
      { name: 'Icelandair Hotel Flúðir', type: 'Hôtel confort / charme', baseNightEur: 205, websiteUrl: 'https://www.icehotels.is/en/hotels-in-iceland/south-iceland/fludir', note: 'À 5 min du Secret Lagoon' },
      { name: 'Guesthouse Dalbær (Flúðir)', type: 'Gîte / Appartement', baseNightEur: 185, websiteUrl: '', note: 'Cottages calmes entourés de nature' }
    ],
    lunch: [{ name: 'Friðheimar Greenhouse Restaurant', cuisine: 'Soupe de tomates & pains maison en serre', priceRangeEur: '24–36 €/pers', url: 'https://www.fridheimar.is/en' }],
    dinner: [{ name: 'Minilik Ethiopian Restaurant (Flúðir) ou Tryggvaskáli', cuisine: 'Spécialités locales & chaleureuses', priceRangeEur: '28–42 €/pers', url: '' }]
  },
  {
    match: ['vik', 'hella'],
    hotels: [
      { name: 'Hotel Kría (Vík)', type: 'Hôtel confort / charme', baseNightEur: 230, websiteUrl: 'https://hotelkria.is/', note: 'Vue directe sur les montagnes et falaises' },
      { name: 'Black Beach Suites', type: 'Gîte / Appartement', baseNightEur: 245, websiteUrl: 'https://www.blackbeachsuites.com/', note: 'Studios panoramiques face à l\'océan' }
    ],
    lunch: [{ name: 'The Soup Company (Vík)', cuisine: 'Soupes islandaises dans du pain de lave', priceRangeEur: '16–24 €/pers', url: 'https://www.thesoupcompanyiceland.com/' }],
    dinner: [{ name: 'Suður-Vík', cuisine: 'Agneau islandais, poissons & pizzas artisanales', priceRangeEur: '30–46 €/pers', url: 'https://www.sudurvik.is/' }],
    toAvoid: [
      { name: 'Épave d’avion DC-3 de Sólheimasandur à pied par mauvais temps', category: 'visite', rating: '3.3/5 (310 avis mitigés)', reason: '8 km A/R monotones sur sable noir exposé au vent pour une carcasse très encombrée', betterAlternative: 'Cap Dyrhólaey & falaises de Reynisfjara en restant loin des vagues' }
    ]
  },
  {
    match: ['skaftafell', 'kirkjubaejarklaustur'],
    hotels: [
      { name: 'Fosshotel Glacier Lagoon', type: 'Lodge / Écolodge', baseNightEur: 255, websiteUrl: 'https://www.islandshotel.is/hotels-in-iceland/fosshotel-glacier-lagoon/', note: 'Design nordique au pied du Vatnajökull' },
      { name: 'Hotel Skaftafell', type: 'Hôtel confort / charme', baseNightEur: 215, websiteUrl: 'https://www.hotelskaftafell.is/', note: 'À 5 min du parc national Skaftafell' }
    ],
    lunch: [{ name: 'Glacier Goodies Food Truck (Skaftafell)', cuisine: 'Burgers d\'agneau & plats chauds rapides', priceRangeEur: '15–24 €/pers', url: '' }],
    dinner: [{ name: 'Systrakaffi (Kirkjubæjarklaustur)', cuisine: 'Omble chevalier grillé & cuisine familiale', priceRangeEur: '28–42 €/pers', url: '' }]
  },
  {
    match: ['hofn', 'jokulsarlon'],
    hotels: [
      { name: 'Hotel Höfn', type: 'Hôtel confort / charme', baseNightEur: 210, websiteUrl: 'https://www.hotelhofn.is/', note: 'Vue sur les glaciers depuis le port' },
      { name: 'Hali Country Hotel', type: 'Gîte / Appartement', baseNightEur: 220, websiteUrl: 'https://www.hali.is/', note: 'À 12 km seulement de Jökulsárlón' }
    ],
    lunch: [{ name: 'Heimahumar (Food Truck langoustines)', cuisine: 'Lobster rolls frais de Höfn', priceRangeEur: '18–26 €/pers', url: '' }],
    dinner: [{ name: 'Pakkhús Restaurant (Höfn)', cuisine: 'Langoustines de Höfn & poissons locaux', priceRangeEur: '38–58 €/pers', url: 'https://www.pakkhus.is/' }],
    toAvoid: [
      { name: 'Navigation Zodiac sans réservation aux heures de pointe (11h–15h)', category: 'activite', rating: '3.5/5 (185 avis mitigés)', reason: 'Complet sur place et forte affluence sur la rive principale de Jökulsárlón', betterAlternative: 'Premier départ du matin (9h) ou lagune voisine de Fjallsárlón' }
    ]
  },
  {
    match: ['hvolsvollur', 'hveragerdi'],
    hotels: [
      { name: 'Midgard Base Camp (Hvolsvöllur)', type: 'Hôtel confort / charme', baseNightEur: 190, websiteUrl: 'https://midgardbasecamp.is/', note: 'Ambiance chaleureuse, hot-tub & sauna sur le toit' },
      { name: 'Frost and Fire Hotel (Hveragerði)', type: 'Lodge / Écolodge', baseNightEur: 225, websiteUrl: 'https://www.frostandfire.is/', note: 'Piscine géothermale au bord de la rivière' }
    ],
    lunch: [{ name: 'Gróðurhúsið Food Hall (Hveragerði)', cuisine: 'Halles gourmandes dans une serre design', priceRangeEur: '16–26 €/pers', url: 'https://thegreenhouse.is/' }],
    dinner: [{ name: 'Midgard Restaurant (Hvolsvöllur)', cuisine: 'Cuisine locale bio & conviviale', priceRangeEur: '26–40 €/pers', url: 'https://midgardbasecamp.is/restaurant/' }]
  },
  {
    match: ['borgarnes'],
    hotels: [
      { name: 'Hotel Hamar (Borgarnes)', type: 'Hôtel confort / charme', baseNightEur: 205, websiteUrl: 'https://www.icehotels.is/en/hotels-in-iceland/west-iceland/hamar', note: 'Bains chauds extérieurs face au fjord' },
      { name: 'B59 Hotel Borgarnes', type: 'Hôtel confort / charme', baseNightEur: 195, websiteUrl: 'https://www.b59hotel.is/', note: 'Moderne avec spa sur place' }
    ],
    lunch: [{ name: 'Geirabakarí Kaffihús', cuisine: 'Boulangerie artisanale & soupes vue mer', priceRangeEur: '12–20 €/pers', url: '' }],
    dinner: [{ name: 'The Settlement Center Restaurant', cuisine: 'Buffet et plats traditionnels islandais', priceRangeEur: '28–44 €/pers', url: 'https://www.landnam.is/' }]
  },
  {
    match: ['snaefellsnes', 'grundarfjordur', 'stykkisholmur', 'arnarstapi'],
    hotels: [
      { name: 'Hotel Egilsen (Stykkishólmur)', type: 'Hôtel confort / charme', baseNightEur: 225, websiteUrl: 'https://www.egilsen.is/', note: 'Maison historique de charme face au port' },
      { name: 'Kirkjufell Guesthouse & Apartments', type: 'Gîte / Appartement', baseNightEur: 205, websiteUrl: '', note: 'Vue directe sur le mont Kirkjufell' }
    ],
    lunch: [{ name: 'Stapinn (Arnarstapi)', cuisine: 'Soupe de poisson maison & fish and chips', priceRangeEur: '18–26 €/pers', url: '' }],
    dinner: [{ name: 'Narfeyrarstofa (Stykkishólmur)', cuisine: 'Coquilles Saint-Jacques de Breiðafjörður', priceRangeEur: '34–52 €/pers', url: 'https://www.narfeyrarstofa.is/' }]
  },
  {
    match: ['hrauneyjar', 'landmannalaugar'],
    hotels: [
      { name: 'The Highland Center Hrauneyjar', type: 'Lodge / Écolodge', baseNightEur: 195, websiteUrl: 'https://www.hrauneyjar.is/', note: 'Base idéale à l\'entrée de la piste F208' },
      { name: 'Landmannalaugar Mountain Hut (FÍ)', type: 'Auberge / Guesthouse', baseNightEur: 110, websiteUrl: 'https://www.fi.is/en/mountain-huts/landmannalaugar', note: 'Refuge mythique au cœur des montagnes colorées' }
    ],
    lunch: [{ name: 'Mountain Mall Bus Café (Landmannalaugar)', cuisine: 'Soupe chaude & sandwichs randonneurs', priceRangeEur: '12–18 €/pers', url: '' }],
    dinner: [{ name: 'Restaurant Hrauneyjar Highland Center', cuisine: 'Plats chauds réconfortants après randonnée', priceRangeEur: '26–38 €/pers', url: 'https://www.hrauneyjar.is/' }]
  },
  {
    match: ['seydisfjordur'],
    hotels: [
      { name: 'Hótel Aldan (Seyðisfjörður)', type: 'Hôtel confort / charme', baseNightEur: 205, websiteUrl: 'https://www.hotelaldan.com/', note: 'Maisons historiques en bois restaurées' },
      { name: 'Við Lónið Guesthouse', type: 'Gîte / Appartement', baseNightEur: 185, websiteUrl: '', note: 'Vue directe sur le lagon et le fjord' }
    ],
    lunch: [{ name: 'Skaftfell Bistro', cuisine: 'Pizzas artisanales & café artistique', priceRangeEur: '18–28 €/pers', url: 'https://skaftfell.is/' }],
    dinner: [{ name: 'Nordic Restaurant (Hótel Aldan)', cuisine: 'Poissons des fjords de l\'Est & agneau', priceRangeEur: '34–48 €/pers', url: 'https://www.hotelaldan.com/' }]
  },
  {
    match: ['myvatn'],
    hotels: [
      { name: 'Fosshotel Mývatn', type: 'Lodge / Écolodge', baseNightEur: 225, websiteUrl: 'https://www.islandshotel.is/hotels-in-iceland/fosshotel-myvatn/', note: 'Architecture bois panoramique sur le lac' },
      { name: 'Vogafjós Farm Resort', type: 'Gîte / Appartement', baseNightEur: 210, websiteUrl: 'https://www.vogafjosfarmresort.is/', note: 'Chalets en bois dans une ferme familiale' }
    ],
    lunch: [{ name: 'Vogafjós Farm Café', cuisine: 'Truite fumée du lac & pain de lave géothermal', priceRangeEur: '18–28 €/pers', url: 'https://www.vogafjosfarmresort.is/' }],
    dinner: [{ name: 'Kvika Restaurant (Mývatn Nature Baths)', cuisine: 'Cuisine nordique de saison', priceRangeEur: '28–42 €/pers', url: 'https://myvatnnaturebaths.is/' }]
  },
  {
    match: ['akureyri'],
    hotels: [
      { name: 'Hotel Kea by Keahotels', type: 'Hôtel confort / charme', baseNightEur: 205, websiteUrl: 'https://www.keahotels.is/hotel-kea', note: 'Au cœur piéton d\'Akureyri' },
      { name: 'Acco Luxury Apartments Akureyri', type: 'Gîte / Appartement', baseNightEur: 195, websiteUrl: '', note: 'Grands appartements familiaux en centre-ville' }
    ],
    lunch: [{ name: 'Salka Restaurant (Húsavík) ou Kaffi Ilmur', cuisine: 'Soupe de poissons du Nord & pâtisseries', priceRangeEur: '16–26 €/pers', url: '' }],
    dinner: [{ name: 'Rub 23 Akureyri', cuisine: 'Poissons grillés & sushis islandais réputés', priceRangeEur: '35–55 €/pers', url: 'https://www.rub23.is/' }]
  },
  {
    match: ['keflavik', 'grindavik'],
    hotels: [
      { name: 'Courtyard by Marriott Reykjavik Keflavik Airport', type: 'Hôtel confort / charme', baseNightEur: 210, websiteUrl: 'https://www.marriott.com/', note: 'À 5 min de l\'aéroport KEF' },
      { name: 'Hotel Berg by Keflavik Airport', type: 'Hôtel confort / charme', baseNightEur: 225, websiteUrl: 'https://www.hotelberg.is/', note: 'Hôtel boutique familial avec piscine chauffée sur le toit' }
    ],
    lunch: [{ name: 'Kaffi Duus (Keflavík)', cuisine: 'Poissons du port & vue sur la baie', priceRangeEur: '18–28 €/pers', url: 'https://www.duus.is/' }],
    dinner: [{ name: 'Ráin Restaurant (Keflavík)', cuisine: 'Spécialités islandaises & fruits de mer', priceRangeEur: '28–42 €/pers', url: '' }]
  },

  // ---- COSTA RICA ----
  {
    match: ['alajuela', 'san jose', 'heredia', 'sarchi'],
    hotels: [
      { name: 'Hotel Buena Vista Chic Hotel (Alajuela)', type: 'Hôtel confort / charme', baseNightEur: 155, websiteUrl: 'https://www.hotelbuenavistacr.com/', note: 'Vue panoramique sur la Vallée Centrale, à 20 min de SJO' },
      { name: 'Finca Rosa Blanca Coffee Farm & Inn', type: 'Lodge / Écolodge', baseNightEur: 215, websiteUrl: 'https://fincarosablanca.com/', note: 'Écolodge de charme au cœur d\'une plantation de café bio' }
    ],
    lunch: [{ name: 'Soda Tapia ou Mercado Central de San José', cuisine: 'Casado traditionnel & jus de fruits frais', priceRangeEur: '10–16 €/pers', url: '' }],
    dinner: [{ name: 'Restaurante La Princesa Marina / Jalapeños Central', cuisine: 'Ceviches & cuisine costaricienne conviviale', priceRangeEur: '16–28 €/pers', url: '' }]
  },
  {
    match: ['tortuguero'],
    hotels: [
      { name: 'Mawamba Lodge Tortuguero', type: 'Lodge / Écolodge', baseNightEur: 205, websiteUrl: 'https://www.mawamba.com/', note: 'Entre canaux et plage, accès bateau inclus' },
      { name: 'Pachira Lodge', type: 'Lodge / Écolodge', baseNightEur: 195, websiteUrl: 'https://www.pachiralodge.com/', note: 'Bungalows dans la jungle face au canal principal' }
    ],
    lunch: [{ name: 'Soda Doña María (Village de Tortuguero)', cuisine: 'Rice & Beans façon Caraïbe au lait de coco', priceRangeEur: '10–15 €/pers', url: '' }],
    dinner: [{ name: 'Budda Café Tortuguero', cuisine: 'Poissons grillés & vue sur la lagune', priceRangeEur: '18–28 €/pers', url: '' }]
  },
  {
    match: ['fortuna', 'arenal'],
    hotels: [
      { name: 'Arenal Observatory Lodge & Trails', type: 'Lodge / Écolodge', baseNightEur: 195, websiteUrl: 'https://www.arenalobservatorylodge.com/', note: 'Vue imprenable sur le volcan et 11 km de sentiers privés' },
      { name: 'Hotel El Silencio del Campo', type: 'Hôtel confort / charme', baseNightEur: 225, websiteUrl: 'https://www.hotelsilenciodelcampo.com/', note: 'Villas individuelles avec sources thermales privées' }
    ],
    lunch: [{ name: 'Soda Víquez (La Fortuna)', cuisine: 'Cuisine tica authentique et généreuse', priceRangeEur: '10–15 €/pers', url: '' }],
    dinner: [{ name: 'Don Rufino ou Jalapas Restaurant', cuisine: 'Cuisine costaricienne moderne vue volcan', priceRangeEur: '24–38 €/pers', url: 'https://www.donrufino.com/' }],
    toAvoid: [
      { name: 'Tabacón en entrée journée sans réservation (tarif très élevé aux heures de foule)', category: 'activite', rating: '3.7/5 (260 avis mitigés)', reason: 'Très fréquenté entre 11h et 16h et budget élevé', betterAlternative: 'Ecotermales Fortuna (jauge limitée) ou Baldi/Paradise en soirée' },
      { name: 'Excursions en quad bruyantes près des zones naturelles', category: 'activite', rating: '3.3/5 (95 avis mitigés)', reason: 'Poussière, bruit et peu d’observation de faune', betterAlternative: 'Ponts suspendus Mistico tôt le matin avec guide naturaliste' }
    ]
  },
  {
    match: ['bijagua', 'tenorio'],
    hotels: [
      { name: 'Celeste Mountain Lodge', type: 'Lodge / Écolodge', baseNightEur: 175, websiteUrl: 'https://www.celestemountainlodge.com/', note: 'Écolodge franco-costaricien face aux volcans Tenorio et Miravalles' },
      { name: 'Rio Celeste Hideaway Hotel', type: 'Lodge / Écolodge', baseNightEur: 235, websiteUrl: 'https://www.riocelestehideaway.com/', note: 'Bungalows luxueux au bord de la rivière' }
    ],
    lunch: [{ name: 'Soda El Sabor de Doña Carmen (Bijagua)', cuisine: 'Plats mijotés locaux & tortillas maison', priceRangeEur: '9–14 €/pers', url: '' }],
    dinner: [{ name: 'Restaurante Pizzería El Barrigón / Table du Lodge', cuisine: 'Produits frais de la vallée de Bijagua', priceRangeEur: '16–26 €/pers', url: '' }]
  },
  {
    match: ['monteverde', 'santa elena', 'curi-cancha'],
    hotels: [
      { name: 'Hotel Belmar Monteverde', type: 'Lodge / Écolodge', baseNightEur: 220, websiteUrl: 'https://www.hotelbelmar.net/', note: 'Chalet écologique primé en forêt de nuages' },
      { name: 'Trapp Family Lodge Monteverde', type: 'Hôtel confort / charme', baseNightEur: 165, websiteUrl: 'https://www.trappfamilylodge.com/', note: 'Tout proche de l\'entrée de la réserve' }
    ],
    lunch: [{ name: 'Soda La Amistad (Santa Elena)', cuisine: 'Casados familiaux & café de Monteverde', priceRangeEur: '10–15 €/pers', url: '' }],
    dinner: [{ name: 'Tree House Restaurant ou Celajes (Hotel Belmar)', cuisine: 'Cuisine de la ferme à la table en forêt de nuages', priceRangeEur: '22–38 €/pers', url: 'https://www.hotelbelmar.net/dining' }],
    toAvoid: [
      { name: 'Réserve de Monteverde sans réservation créneau matinal (en haute saison)', category: 'visite', rating: '3.6/5 (175 avis mitigés)', reason: 'Foule importante après 10h qui disperse les oiseaux et quetzals', betterAlternative: 'Réserve Curi-Cancha à 7h00 (moins fréquentée, faune plus visible)' }
    ]
  },
  {
    match: ['samara', 'carrillo', 'nosara', 'guaitil', 'nicoya'],
    hotels: [
      { name: 'Hotel Belvedere Playa Sámara', type: 'Hôtel confort / charme', baseNightEur: 165, websiteUrl: 'https://www.belvederesamara.com/', note: 'Piscines tropicales, calme et proche plage' },
      { name: 'Villas Playa Sámara Beachfront Resort', type: 'Gîte / Appartement', baseNightEur: 205, websiteUrl: 'https://www.villasplayasamara.com/', note: 'Villas familiales directement sur le sable' }
    ],
    lunch: [{ name: 'Gusto Beach Restaurant (Sámara)', cuisine: 'Salades fraîches, pizzas & poissons pieds dans le sable', priceRangeEur: '14–24 €/pers', url: '' }],
    dinner: [{ name: 'Lo Que Hay (Sámara) ou El Lagarto', cuisine: 'Ceviches, tacos de poisson & grillades au feu de bois', priceRangeEur: '20–35 €/pers', url: '' }]
  },
  {
    match: ['orosi', 'san gerardo', 'dota'],
    hotels: [
      { name: 'Savegre Hotel Natural Reserve & Spa', type: 'Lodge / Écolodge', baseNightEur: 185, websiteUrl: 'https://www.savegre.com/', note: 'Référence mondiale pour l\'observation du quetzal' },
      { name: 'Trogón Lodge (San Gerardo de Dota)', type: 'Lodge / Écolodge', baseNightEur: 170, websiteUrl: 'https://www.trogonlodge.com/', note: 'Chalets chauffés au bord de la rivière Savegre' }
    ],
    lunch: [{ name: 'Comidas Típicas Miriam (San Gerardo)', cuisine: 'Truite fraîche de rivière & soupes de montagne', priceRangeEur: '12–18 €/pers', url: '' }],
    dinner: [{ name: 'Las Bromelias Restaurant (Savegre)', cuisine: 'Cuisine montagnarde fraîche & truites grillées', priceRangeEur: '20–32 €/pers', url: 'https://www.savegre.com/' }]
  },
  {
    match: ['uvita', 'dominical'],
    hotels: [
      { name: 'Cristal Ballena Boutique Hotel & Spa', type: 'Hôtel confort / charme', baseNightEur: 195, websiteUrl: 'https://www.cristal-ballena.com/', note: 'Vue spectaculaire sur le Parc Marin Ballena' },
      { name: 'Oxygen Jungle Villas (Uvita)', type: 'Lodge / Écolodge', baseNightEur: 240, websiteUrl: 'https://www.oxygenjunglevillas.com/', note: 'Villas vitrées en pleine jungle avec piscine à débordement' }
    ],
    lunch: [{ name: 'Sibú Café Uvita', cuisine: 'Café de spécialité, bowls & sandwichs artisanaux', priceRangeEur: '12–20 €/pers', url: '' }],
    dinner: [{ name: 'Citrus Restaurant (Ojochal / Uvita)', cuisine: 'Table franco-costaricienne réputée', priceRangeEur: '28–45 €/pers', url: '' }]
  },
  {
    match: ['drake', 'corcovado', 'cano'],
    hotels: [
      { name: 'Aguila de Osa Rainforest & Marine Adventure Lodge', type: 'Lodge / Écolodge', baseNightEur: 255, websiteUrl: 'https://aguiladeosa.com/', note: 'Lodge mythique au départ des bateaux vers Corcovado' },
      { name: 'Jinetes de Osa (Drake Bay)', type: 'Lodge / Écolodge', baseNightEur: 195, websiteUrl: 'https://www.jinetesdeosa.com/', note: 'Ambiance familiale et excellente organisation Corcovado' }
    ],
    lunch: [{ name: 'Pique-nique ou Soda Mar y Bosque (Drake Bay)', cuisine: 'Plats locaux frais face à la baie', priceRangeEur: '12–18 €/pers', url: '' }],
    dinner: [{ name: 'Kalaluna Bistro (Drake Bay)', cuisine: 'Poissons pêchés du jour & cuisine fusion tropicale', priceRangeEur: '22–36 €/pers', url: '' }]
  },
  {
    match: ['manuel antonio', 'quepos'],
    hotels: [
      { name: 'Si Como No Resort & Wildlife Refuge', type: 'Lodge / Écolodge', baseNightEur: 215, websiteUrl: 'https://www.sicomono.com/', note: 'Très apprécié des familles, navette plage incluse' },
      { name: 'Hotel San Bada Resort & Spa', type: 'Hôtel confort / charme', baseNightEur: 195, websiteUrl: 'https://www.hotelsanbada.com/', note: 'À 2 min à pied de l\'entrée du parc Manuel Antonio' }
    ],
    lunch: [{ name: 'Café Milagro (Manuel Antonio)', cuisine: 'Torréfacteur local, poissons & salades fraîches', priceRangeEur: '14–22 €/pers', url: 'https://www.cafemilagro.com/' }],
    dinner: [{ name: 'El Avión Restaurant', cuisine: 'Restaurant insolite dans un avion cargo avec vue coucher de soleil', priceRangeEur: '22–38 €/pers', url: 'https://www.elavion.net/' }],
    toAvoid: [
      { name: 'Faux rabatteurs de parking & guides non certifiés à l’entrée du parc', category: 'piege', rating: '2.6/5 (210 avis négatifs)', reason: 'Surfacturation fréquente et visites bâclées hors sentiers officiels', betterAlternative: 'Achat officiel sur serviciosenlinea.sinac.go.cr + guide certifié ICT' }
    ]
  },
  {
    match: ['poas'],
    hotels: [
      { name: 'Poás Volcano Lodge', type: 'Lodge / Écolodge', baseNightEur: 185, websiteUrl: 'https://www.poasvolcanolodge.com/', note: 'Atmosphère cosy de montagne près du cratère' },
      { name: 'Altura Hotel Poás', type: 'Hôtel confort / charme', baseNightEur: 160, websiteUrl: 'https://alturahotel.com/', note: 'Vue panoramique sur la vallée et les nuages' }
    ],
    lunch: [{ name: 'Chubascos Restaurant (Route du Poás)', cuisine: 'Spécialités de montagne, fraises & fromages locaux', priceRangeEur: '14–22 €/pers', url: '' }],
    dinner: [{ name: 'Table du Poás Volcano Lodge / Restaurante Freddo Fresas', cuisine: 'Plats chauds de montagne & desserts aux fraises', priceRangeEur: '18–30 €/pers', url: '' }]
  }
];

/**
 * Règles d'enrichissement des activités payantes (vrais prestataires, tarifs & sites officiels).
 */
const PAID_ACTIVITY_RULES = [
  { match: 'secret lagoon', price: 28, major: false, provider: 'Secret Lagoon (Gamla Laugin)', url: 'https://secretlagoon.is/' },
  { match: 'sky lagoon', price: 88, major: true, provider: 'Sky Lagoon Iceland', url: 'https://www.skylagoon.com/' },
  { match: 'blue lagoon', price: 95, major: true, provider: 'Blue Lagoon Iceland', url: 'https://www.bluelagoon.com/' },
  {
    match: 'zodiac', price: 98, major: true, provider: 'Ice Lagoon Zodiac Boat Tours', url: 'https://icelagoon.is/',
    providers: [
      { name: 'Ice Lagoon Zodiac Boat Tours', url: 'https://icelagoon.is/', rating: '4.9/5 (1 450 avis)', estimatedPricePerPersonEur: 98, highlight: 'Embarquement direct sur Jökulsárlón, approche proche des icebergs' },
      { name: 'Fjallsárlón Glacier Boat Tours', url: 'https://fjallsarlon.is/', rating: '4.8/5 (890 avis)', estimatedPricePerPersonEur: 89, highlight: 'Lagune plus intime au pied du glacier, moins de foule' }
    ]
  },
  {
    match: 'crampons', price: 120, major: true, provider: 'Arctic Adventures — Glacier Walk', url: 'https://adventures.is/',
    providers: [
      { name: 'Arctic Adventures — Glacier Walk', url: 'https://adventures.is/', rating: '4.9/5 (2 100 avis)', estimatedPricePerPersonEur: 120, highlight: 'Matériel fourni, petits groupes et guides certifiés' },
      { name: 'Troll Expeditions — Skaftafell', url: 'https://troll.is/', rating: '4.8/5 (1 680 avis)', estimatedPricePerPersonEur: 112, highlight: 'Départs fréquents toute la journée, très bon rapport qualité/prix' }
    ]
  },
  { match: 'lava centre', price: 32, major: false, provider: 'LAVA Centre Hvolsvöllur', url: 'https://lavacentre.is/' },
  { match: 'lava show', price: 46, major: false, provider: 'Icelandic Lava Show (Vík)', url: 'https://www.icelandiclavashow.com/' },
  { match: 'krauma', price: 49, major: false, provider: 'Krauma Geothermal Baths', url: 'https://www.krauma.is/' },
  { match: 'hvammsvik', price: 58, major: false, provider: 'Hvammsvík Hot Springs', url: 'https://hvammsvik.com/' },
  { match: 'perlan', price: 39, major: false, provider: 'Perlan Wonders of Iceland', url: 'https://www.perlan.is/' },
  {
    match: 'husavik', price: 85, major: true, provider: 'North Sailing (Bateaux électriques)', url: 'https://www.northsailing.is/',
    providers: [
      { name: 'North Sailing (Bateaux électriques)', url: 'https://www.northsailing.is/', rating: '4.9/5 (1 920 avis)', estimatedPricePerPersonEur: 85, highlight: 'Voiliers silencieux zéro émission, idéal pour approcher les baleines' },
      { name: 'Gentle Giants Whale Watching', url: 'https://www.gentlegiants.is/', rating: '4.8/5 (1 340 avis)', estimatedPricePerPersonEur: 88, highlight: 'Option semi-rigide rapide pour couvrir plus de large' }
    ]
  },
  {
    match: 'observation des baleines au depart', price: 92, major: true, provider: 'Elding Whale Watching Reykjavík', url: 'https://elding.is/',
    providers: [
      { name: 'Elding Whale Watching Reykjavík', url: 'https://elding.is/', rating: '4.7/5 (2 400 avis)', estimatedPricePerPersonEur: 92, highlight: 'Pionnier éco-certifié au départ du Vieux-Port, combinaison chaude fournie' },
      { name: 'Special Tours Reykjavík', url: 'https://specialtours.is/', rating: '4.6/5 (1 520 avis)', estimatedPricePerPersonEur: 89, highlight: 'Bateaux stables avec pont d’observation panoramique' }
    ]
  },
  { match: 'musee folklorique de skogar', price: 20, major: false, provider: 'Skógar Museum', url: 'https://www.skogasafn.is/' },
  { match: 'settlement center', price: 22, major: false, provider: 'The Settlement Center Borgarnes', url: 'https://www.landnam.is/' },
  { match: 'fridheimar', price: 32, major: false, provider: 'Friðheimar Greenhouse', url: 'https://www.fridheimar.is/en' },
  { match: 'canoe electrique', price: 35, major: false, provider: 'SINAC Parc National Tortuguero + Guide', url: 'https://serviciosenlinea.sinac.go.cr/' },
  { match: 'ecotermales', price: 48, major: false, provider: 'Ecotermales Fortuna', url: 'https://ecotermalesfortuna.cr/' },
  { match: 'mistico park', price: 32, major: false, provider: 'Mistico Arenal Hanging Bridges Park', url: 'https://www.misticopark.com/' },
  { match: 'cascade de la fortuna', price: 18, major: false, provider: 'Catarata Río Fortuna (ADIFORT)', url: 'https://www.arenalwaterfall.com/' },
  { match: 'rio celeste', price: 15, major: false, provider: 'SINAC — Parc National Volcan Tenorio', url: 'https://serviciosenlinea.sinac.go.cr/' },
  { match: 'curi-cancha', price: 22, major: false, provider: 'Reserva Curi-Cancha Monteverde', url: 'https://reservacuricancha.com/' },
  {
    match: 'tyroliennes', price: 75, major: false, provider: 'Selvatura Adventure Park Monteverde', url: 'https://selvatura.com/',
    providers: [
      { name: 'Selvatura Adventure Park Monteverde', url: 'https://selvatura.com/', rating: '4.8/5 (2 300 avis)', estimatedPricePerPersonEur: 75, highlight: '15 câbles en pleine forêt de nuages + ponts suspendus' },
      { name: 'Sky Adventures Monteverde Park', url: 'https://skyadventures.travel/', rating: '4.8/5 (1 750 avis)', estimatedPricePerPersonEur: 82, highlight: 'Télécabine Sky Tram et longs câbles panoramiques' }
    ]
  },
  { match: 'isla chora', price: 55, major: false, provider: 'Sámara Adventures Kayak & Snorkel', url: 'https://samaraadventures.com/' },
  { match: 'nauyaca', price: 12, major: false, provider: 'Nauyaca Waterfalls Nature Park', url: 'https://nauyacawaterfallscr.com/' },
  { match: 'sierpe', price: 22, major: false, provider: 'Bateaux collectifs Sierpe – Drake Bay', url: '' },
  {
    match: 'sirena', price: 135, major: true, provider: 'Surcos Tours — Expédition Corcovado Sirena (SINAC)', url: 'https://www.surcostours.com/',
    providers: [
      { name: 'Surcos Tours (Guides naturalistes certifiés)', url: 'https://www.surcostours.com/', rating: '4.9/5 (940 avis)', estimatedPricePerPersonEur: 135, highlight: 'Guides naturalistes experts en faune, permis SINAC inclus' },
      { name: 'Osa Wild Travel — Drake Bay', url: 'https://osawild.travel/', rating: '4.9/5 (620 avis)', estimatedPricePerPersonEur: 139, highlight: 'Petits groupes (6 pers max) au départ matinal de Drake Bay' }
    ]
  },
  {
    match: 'isla del cano', price: 98, major: true, provider: 'Drake Bay Snorkeling — Isla del Caño', url: 'https://www.surcostours.com/',
    providers: [
      { name: 'Surcos Tours — Snorkeling Isla del Caño', url: 'https://www.surcostours.com/', rating: '4.8/5 (780 avis)', estimatedPricePerPersonEur: 98, highlight: 'Matériel fourni, collation plage et observation tortues/raies' },
      { name: 'Costa Rica Adventure Divers', url: 'https://www.costaricadiving.com/', rating: '4.9/5 (540 avis)', estimatedPricePerPersonEur: 105, highlight: 'Encadrement plongée/snorkeling très rigoureux' }
    ]
  },
  { match: 'parc manuel antonio', price: 18, major: false, provider: 'SINAC — Parc National Manuel Antonio', url: 'https://serviciosenlinea.sinac.go.cr/' },
  { match: 'volcan poas', price: 16, major: false, provider: 'SINAC — Parc National Volcan Poás', url: 'https://serviciosenlinea.sinac.go.cr/' },
  { match: 'la paz waterfall', price: 52, major: false, provider: 'La Paz Waterfall Gardens', url: 'https://waterfallgardens.com/' },
  { match: 'catamaran', price: 89, major: true, provider: 'Sámara Sunset Catamaran', url: '' }
];

function findStageMeta(locationName) {
  const norm = normalizeText(locationName);
  return DEMO_STAGE_DIRECTORY.find((entry) => entry.match.some((k) => norm.includes(k))) || null;
}

function enrichActivityText(activityText) {
  const norm = normalizeText(activityText);
  const rule = PAID_ACTIVITY_RULES.find((r) => norm.includes(r.match));
  if (rule) {
    return {
      title: activityText,
      isPaid: true,
      isMajorExpense: rule.major,
      estimatedPricePerPersonEur: rule.price,
      providerName: rule.provider,
      providerUrl: rule.url,
      providers: Array.isArray(rule.providers) ? rule.providers : [],
      note: ''
    };
  }
  return {
    title: activityText,
    isPaid: false,
    isMajorExpense: false,
    estimatedPricePerPersonEur: 0,
    providerName: '',
    providerUrl: '',
    providers: [],
    note: ''
  };
}

/**
 * Construit une configuration de chambre réaliste selon la taille du groupe.
 */
function buildRoomConfig(adults, childrenCount, accomType) {
  const total = adults + childrenCount;
  if (accomType.includes('Camping') || accomType.includes('Van')) {
    return total <= 2 ? 'Van aménagé 2 couchages' : `Grand camping-car / ${total} couchages`;
  }
  if (accomType.includes('Gîte') || accomType.includes('Appart')) {
    const rooms = Math.max(1, Math.ceil(total / 2));
    return `Gîte / Appartement ${rooms} chambre${rooms > 1 ? 's' : ''} (${total} pers.)`;
  }
  if (childrenCount > 0) {
    return total <= 4 ? `Chambre familiale (${adults} ad. + ${childrenCount} enf.)` : `2 chambres communicantes (${total} pers.)`;
  }
  const rooms = Math.max(1, Math.ceil(adults / 2));
  return `${rooms} chambre${rooms > 1 ? 's' : ''} double${rooms > 1 ? 's' : ''}`;
}

/**
 * Évalue dynamiquement la météo selon le mois choisi par l'utilisateur pour les exemples Démo.
 */
function evaluateDemoSeason(demoKey, startDateIso) {
  const month = startDateIso ? Number(String(startDateIso).split('-')[1]) : 7;

  if (demoKey === 'costa_rica') {
    if ([12, 1, 2, 3, 4].includes(month)) {
      return {
        periodLabel: 'Saison sèche (Verano)',
        avgTempC: '24°C – 31°C (18°C en altitude)',
        weatherSummary: 'Ensoleillement généreux sur la côte Pacifique, routes sèches et conditions optimales pour les parcs.',
        crowdLevel: 'Élevée — réserver lodges & billets SINAC tôt',
        weatherVerdict: 'favorable',
        weatherAlertTitle: 'Période météo favorable (Saison sèche)',
        weatherAlertDetail: 'Excellentes conditions d\'ensoleillement sur la quasi-totalité du pays, routes secondaires praticables et observation de faune idéale.',
        bestPeriodRecommendation: 'Décembre à Avril (et Juillet–Août sur la côte Caraïbe)'
      };
    }
    if ([9, 10].includes(month)) {
      return {
        periodLabel: 'Pic de la saison des pluies (Septembre – Octobre)',
        avgTempC: '23°C – 28°C • Pluies intenses',
        weatherSummary: 'Fortes précipitations quotidiennes sur la côte Pacifique, pistes boueuses et fermetures ponctuelles (Corcovado en octobre).',
        crowdLevel: 'Très faible (basse saison)',
        weatherVerdict: 'deconseille',
        weatherAlertTitle: 'Période déconseillée sur la côte Pacifique et Corcovado',
        weatherAlertDetail: 'Septembre et octobre correspondent au pic des pluies sur le versant Pacifique (risques d\'inondations, glissements de terrain et fermeture annuelle du parc Corcovado en octobre). Si vous maintenez ces dates, privilégiez exclusivement le versant Caraïbe (Tortuguero, Cahuita, Puerto Viejo) qui est alors plus sec.',
        bestPeriodRecommendation: 'Décembre à Avril (Saison sèche)'
      };
    }
    return {
      periodLabel: 'Saison verte (Mi-saison tropicale)',
      avgTempC: '24°C – 30°C • Matins ensoleillés',
      weatherSummary: 'Matinées lumineuses suivies d\'averses tropicales en fin d\'après-midi. Nature luxuriante et tarifs plus doux.',
      crowdLevel: 'Modérée',
      weatherVerdict: 'mitige',
      weatherAlertTitle: 'Météo mitigée (Saison verte — averses l\'après-midi)',
      weatherAlertDetail: 'Voyage tout à fait agréable en démarrant vos visites tôt le matin (6h–13h), mais prévoyez impérativement un 4x4 et un poncho pour les averses de fin de journée.',
      bestPeriodRecommendation: 'Décembre à Avril pour un temps sec garanti'
    };
  }

  // Islande
  if ([6, 7, 8, 9].includes(month)) {
    return {
      periodLabel: 'Été & Mi-saison (Juin – Septembre)',
      avgTempC: '10°C – 15°C',
      weatherSummary: 'Journées très longues, routes côtières dégagées et accès ouvert aux Hautes Terres (Landmannalaugar de fin juin à début septembre).',
      crowdLevel: 'Élevée sur la côte Sud, calme dans les Fjords',
      weatherVerdict: 'favorable',
      weatherAlertTitle: 'Période météo favorable (Été islandais)',
      weatherAlertDetail: 'Saison la plus fiable pour un circuit complet, avec toutes les routes ouvertes et jusqu\'à 20h de clarté par jour.',
      bestPeriodRecommendation: 'Juin à Septembre (ou Février–Mars uniquement pour un court séjour aurores boréales)'
    };
  }
  if ([11, 12, 1, 2, 3].includes(month)) {
    return {
      periodLabel: 'Hiver arctique (Novembre – Mars)',
      avgTempC: '-4°C – +3°C • Tempêtes & verglas',
      weatherSummary: 'Jours très courts (4h à 8h de lumière), vents violents, routes F totalement fermées et fermetures imprévues de la Route 1.',
      crowdLevel: 'Faible à modérée (saison aurores boréales)',
      weatherVerdict: 'deconseille',
      weatherAlertTitle: 'Période déconseillée pour un grand circuit / Hautes Terres',
      weatherAlertDetail: 'En hiver, toutes les pistes des Hautes Terres (Landmannalaugar, Askja) sont strictement fermées et les blizzards peuvent bloquer la Route 1 plusieurs jours. Limitez votre itinéraire au Sud-Ouest (Reykjavík, Cercle d\'Or, Vík) avec un 4x4 à pneus cloutés si vous partez à cette période.',
      bestPeriodRecommendation: 'Juin à Septembre pour un circuit complet'
    };
  }
  return {
    periodLabel: 'Intersaison islandaise (Avril – Mai / Octobre)',
    avgTempC: '3°C – 9°C • Changeant',
    weatherSummary: 'Météo très variable mêlant soleil, pluie et neige possible. Routes côtières praticables mais pistes des Hautes Terres fermées.',
    crowdLevel: 'Modérée — bon compromis tarifs/calme',
    weatherVerdict: 'mitige',
    weatherAlertTitle: 'Météo mitigée (Intersaison — Hautes Terres fermées)',
    weatherAlertDetail: 'Bon compromis pour la côte Sud et Snæfellsnes avec moins de monde, mais le circuit Hautes Terres (F208 / Landmannalaugar) est fermé à cette période.',
    bestPeriodRecommendation: 'Juin à Septembre pour l\'ensemble de l\'île'
  };
}

const DEMO_COUNTRY_RISKS = {
  islande: {
    overallRiskLevel: 'faible',
    summary: 'L\'Islande est l\'un des pays les plus sûrs au monde sur le plan sécuritaire ; les risques majeurs sont liés à la nature et à la météo changeante.',
    security: [
      'Délinquance quasi inexistante et grande sécurité partout sur l\'île, y compris en solo ou en famille.',
      'Vigilance standard sur les effets personnels dans les lieux très fréquentés de Reykjavík.'
    ],
    health: [
      'Aucun vaccin obligatoire ; système médical de très haut niveau (prenez la Carte Européenne d\'Assurance Maladie — CEAM).',
      'Eau du robinet potable partout et d\'excellente qualité.'
    ],
    naturalAndRoads: [
      'Vagues scélérates (« sneaker waves ») mortelles sur la plage noire de Reynisfjara : ne tournez jamais le dos à l\'océan.',
      'Rafales de vent très violentes (tenir fermement les portières de voiture en les ouvrant) et changement météo en 15 minutes.',
      'Activité volcanique active sur la péninsule de Reykjanes : suivre impérativement SafeTravel.is et road.is.',
      'Passages de gués sur les pistes F non couverts par les assurances classiques.'
    ],
    practicalRules: [
      'Conduite hors-piste (« off-road ») strictement illégale et passible d\'amendes très lourdes.',
      'Carte bancaire de CRÉDIT (pas débit seul) exigée par de nombreux loueurs pour la caution.'
    ],
    officialAdvisoryUrl: 'https://www.diplomatie.gouv.fr/fr/conseils-aux-voyageurs/conseils-par-pays-destination/islande/'
  },
  costa_rica: {
    overallRiskLevel: 'modere',
    summary: 'Destination globalement sûre et très accueillante pour les familles, demandant une vigilance classique contre les vols dans les véhicules et sur la route.',
    security: [
      'Vols d\'opportunité fréquents dans les voitures de location : ne JAMAIS laisser de bagages visibles ni dans le coffre sans surveillance.',
      'Éviter de circuler à pied la nuit dans certains quartiers périphériques de San José et de Limón.'
    ],
    health: [
      'Risque de dengue, Zika et chikungunya (moustiques en journée et au crépuscule) : répulsif tropical indispensable.',
      'Pas de vaccin fièvre jaune exigé depuis la France ; vaccins universels + Hépatite A recommandés.',
      'Eau potable dans la majorité des zones touristiques (préférez eau filtrée/bouteille dans les zones très isolées).'
    ],
    naturalAndRoads: [
      'Conduite de nuit fortement déconseillée (routes étroites non éclairées, nids-de-poule, piétons et animaux).',
      'Courants d\'arrachement (« rip currents ») puissants sur la côte Pacifique : respectez les zones de baignade.',
      'Activité sismique et volcanique modérée + faune sauvage (crocodiles dans les rivières côtières, serpents en forêt).'
    ],
    practicalRules: [
      'Billet retour ou de continuation obligatoire pour entrer sur le territoire (séjour touristique sans visa jusqu\'à 180 jours).',
      'Réservation préalable obligatoire sur le portail officiel SINAC pour les parcs nationaux (Tenorio, Poás, Manuel Antonio, Corcovado).'
    ],
    officialAdvisoryUrl: 'https://www.diplomatie.gouv.fr/fr/conseils-aux-voyageurs/conseils-par-pays-destination/costa-rica/'
  }
};

const DEMO_ORGANIZED_TOURS = {
  islande: [
    {
      operatorName: 'Nomade Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Voyage Islande hiver : Un hiver en Islande',
      tourFormat: 'Autotour / Liberté',
      durationDays: 8,
      estimatedPricePerPersonEur: 1590,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Départs flexibles d\'octobre à avril',
      includes: 'Voyage en liberté (8 jours) : chasse aux aurores boréales, Cercle d\'Or, glaciers de la côte sud, Blue Lagoon, hébergements',
      excludes: 'Repas libres, options complémentaires, assurances',
      styleNote: 'Circuit liberté hiver (fiche officielle vérifiée)',
      url: 'https://www.nomade-aventure.com/voyage-aventure/islande/voyage-islande-hiver/isl18l'
    },
    {
      operatorName: 'Nomade Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Road trip Islande Van : L\'Islande au naturel',
      tourFormat: 'Autotour / Liberté',
      durationDays: 12,
      estimatedPricePerPersonEur: 1590,
      isQuoteOnly: false,
      datesMatch: 'other_dates',
      datesNote: 'Autres dates : départs conseillés de mai à septembre',
      includes: 'Road trip en van aménagé en liberté (12 jours) : Cercle d\'Or, Landmannalaugar, Skaftafell, sites emblématiques de l\'île',
      excludes: 'Carburant, repas, entrées bains & campings, assurances',
      styleNote: 'Road trip van en liberté (fiche officielle vérifiée)',
      url: 'https://www.nomade-aventure.com/voyage-aventure/islande/road-trip-islande-van/isl14l'
    },
    {
      operatorName: 'Voyageurs du Monde',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Autotour à la découverte des plus impressionnants sites d\'Islande',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 8,
      estimatedPricePerPersonEur: 2100,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Dates au choix toute l\'année',
      includes: 'Voyage sur mesure (8 jours) : Cercle d\'Or, côte sud, fjords de l\'Est, lac Mývatn & Reykjavík, location de voiture, hébergements sélectionnés',
      excludes: 'Déjeuners, dîners, carburant, entrées payantes optionnelles',
      styleNote: 'Autotour sur mesure de geysers en glaciers (fiche officielle vérifiée)',
      url: 'https://www.voyageursdumonde.fr/voyage-sur-mesure/voyage-islande-cercle-d-or-cote-sud-fjords-de-l-est-lac-myvatn-reykjavik/autotour-a-la-decouverte-des-plus-impressionnants-sites-d-islande/pei5607'
    },
    {
      operatorName: 'Terres d\'Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Objectif neige et aurores boréales — Tour de l\'île en hiver',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 10,
      estimatedPricePerPersonEur: 2500,
      isQuoteOnly: false,
      datesMatch: 'exact',
      datesNote: 'Disponible sur la période hivernale demandée',
      includes: 'Voyage sur mesure (10 jours) : tour complet de l\'île en hiver, Cercle d\'Or, lagune glaciaire de Jökulsárlón, lac de Mývatn',
      excludes: 'Activités hivernales optionnelles, repas libres, assurances',
      styleNote: 'Voyage sur mesure tour complet en hiver (fiche officielle vérifiée)',
      url: 'https://www.terdav.com/ps-islande/tp-voyage-sur-mesure/at-aurores-boreales/isll60--objectif-neige-aurores-boreales'
    },
    {
      operatorName: 'Voyageurs du Monde',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Voyage en Islande en famille — Plages, fjords et volcans',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 10,
      estimatedPricePerPersonEur: 2500,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Dates flexibles sur mesure',
      includes: 'Voyage sur mesure en famille (10 jours) : vallée de Reykholt, Cercle d\'Or, côte sud, Selfoss, Höfn & Vík, voiture & hébergements adaptés',
      excludes: 'Repas libres, carburant, activités optionnelles',
      styleNote: 'Road-trip islandais en famille sur mesure (fiche officielle vérifiée)',
      url: 'https://www.voyageursdumonde.fr/voyage-sur-mesure/voyage-islande-vallee-de-reykholt-cercle-d-or-cote-sud-selfoss-hofn-vik/voyage-en-islande-en-famille-plages-fjords-et-volcans/pei5610'
    },
    {
      operatorName: 'Terres d\'Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Laugavegur : le trek incontournable',
      tourFormat: 'Trek / Aventure',
      durationDays: 8,
      estimatedPricePerPersonEur: 4320,
      isQuoteOnly: false,
      datesMatch: 'other_dates',
      datesNote: 'Autres dates : départs en petit groupe de juin à août',
      includes: 'Circuit accompagné (8 jours) : trek dans les Hautes Terres du Laugavegur, transport des bagages, repas du soir, jour libre à Reykjavík',
      excludes: 'Équipement personnel de randonnée, repas libres à Reykjavík, assurances',
      styleNote: 'Trek accompagné en petit groupe (fiche officielle vérifiée)',
      url: 'https://www.terdav.com/ps-islande/tp-circuit-accompagne/at-trek/isl052--laugavegur-trek-incontournable'
    },
    {
      operatorName: 'Guide to Iceland',
      operatorOrigin: 'local',
      operatorCountry: 'Islande',
      tourTitle: 'Circuits & séjours hiver sur mesure en Islande (agence locale Reykjavík)',
      tourFormat: 'Petit groupe',
      durationDays: 8,
      estimatedPricePerPersonEur: 0,
      isQuoteOnly: true,
      datesMatch: 'flexible',
      datesNote: 'Départs quotidiens ou sur devis selon vos dates',
      includes: 'Agence réceptive locale islandaise : hébergements, excursions aurores boréales & glaciers avec guides locaux',
      excludes: 'Vols internationaux, repas libres, assurances',
      styleNote: 'Agence locale basée en Islande • Tarif sur devis',
      url: 'https://guidetoiceland.is/book-trips-holiday/vacation-packages'
    }
  ],
  costa_rica: [
    {
      operatorName: 'Terres d\'Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Aventuriers du Costa Rica, de Cahuita à Monteverde',
      tourFormat: 'Petit groupe',
      durationDays: 12,
      estimatedPricePerPersonEur: 3390,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Départs en petit groupe plusieurs fois par mois',
      includes: 'Circuit accompagné randonnée (12 jours) : canaux de Tortuguero, Monteverde, volcan Arenal, parc de Cahuita, guide expert, déplacements en bus public',
      excludes: 'Repas libres, activités optionnelles sur les temps libres, assurances',
      styleNote: 'Circuit accompagné randonnée & immersion locale (fiche officielle vérifiée)',
      url: 'https://www.terdav.com/ps-costa-rica/rn-cote-caraibe/tp-circuit-accompagne/at-randonnee/cos012--aventuriers-costa-rica-cahuita-monteverde'
    },
    {
      operatorName: 'Terres d\'Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Safari exotique au Costa Rica — Tortuguero, Playa Sámara & faune',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 13,
      estimatedPricePerPersonEur: 3400,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Dates flexibles sur mesure',
      includes: 'Voyage sur mesure observation animalière (13 jours) : randonnées guidées faune à Tortuguero, séjour balnéaire & excursion snorkeling sur la côte Pacifique',
      excludes: 'Repas libres, options complémentaires, assurances',
      styleNote: 'Voyage sur mesure observation faune & Pacifique (fiche officielle vérifiée)',
      url: 'https://www.terdav.com/ps-costa-rica/rn-cote-caraibe/tp-voyage-sur-mesure/at-observation-animaux/cosl22--safari-exotique-costa-rica'
    },
    {
      operatorName: 'Voyageurs du Monde',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Partir à deux au Costa Rica — Volcans, Vallée Centrale & côte Pacifique',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 10,
      estimatedPricePerPersonEur: 3800,
      isQuoteOnly: false,
      datesMatch: 'exact',
      datesNote: 'Adapté à vos dates de voyage',
      includes: 'Voyage sur mesure en couple (10 jours) : caféiers, Vallée Centrale, région des volcans et plages du Pacifique, hébergements sélectionnés',
      excludes: 'Repas libres, options complémentaires, assurances',
      styleNote: 'Voyage sur mesure en tête-à-tête (fiche officielle vérifiée)',
      url: 'https://www.voyageursdumonde.fr/voyage-sur-mesure/voyage-costa-rica-vallee-centrale-region-des-volcans-cote-pacifique/partir-a-deux-au-costa-rica-volcans-vallee-centrale-cote-pacifique/pbi5638'
    },
    {
      operatorName: 'Nomade Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Voyage Nicaragua Costa Rica : Entre volcans et Pacifique',
      tourFormat: 'Groupe accompagné',
      durationDays: 16,
      estimatedPricePerPersonEur: 4199,
      isQuoteOnly: false,
      datesMatch: 'other_dates',
      datesNote: 'Autres dates : départs programmés de novembre à avril',
      includes: 'Circuit combiné (16 jours) : randonnées de forêts en volcans, baignades, snorkeling dans le Pacifique et rencontres locales',
      excludes: 'Repas libres, frais frontaliers éventuels, pourboires, assurances',
      styleNote: 'Circuit accompagné nature & volcans (fiche officielle vérifiée)',
      url: 'https://www.nomade-aventure.com/voyage-aventure/costa-rica/voyage-nicaragua-costa-rica/cos100'
    },
    {
      operatorName: 'Nomade Aventure',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Parcs Nationaux Costa Rica : Le Costa Rica sans concession',
      tourFormat: 'Petit groupe',
      durationDays: 14,
      estimatedPricePerPersonEur: 4299,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Départs réguliers en petit groupe',
      includes: 'Circuit accompagné (14 jours) : le meilleur des parcs nationaux de Tortuguero au Corcovado en passant par Cahuita, Manuel Antonio & le volcan Arenal',
      excludes: 'Repas libres, activités optionnelles, assurances',
      styleNote: 'Circuit accompagné grands parcs nationaux (fiche officielle vérifiée)',
      url: 'https://www.nomade-aventure.com/voyage-aventure/costa-rica/parcs-nationaux-costa-rica/cos08'
    },
    {
      operatorName: 'Voyageurs du Monde',
      operatorOrigin: 'france',
      operatorCountry: 'France',
      tourTitle: 'Périple à la découverte du Costa Rica hors des sentiers battus',
      tourFormat: 'Autotour / Liberté',
      durationDays: 12,
      estimatedPricePerPersonEur: 4800,
      isQuoteOnly: false,
      datesMatch: 'flexible',
      datesNote: 'Dates flexibles toute l\'année',
      includes: 'Road-trip sur mesure (12 jours) : San José, Turrialba, Caño Negro, Playa Naranjo, Dominical & Puriscal, véhicule & lodges sélectionnés',
      excludes: 'Repas libres, carburant, entrées de parcs optionnelles',
      styleNote: 'Road-trip sur mesure hors des sentiers battus (fiche officielle vérifiée)',
      url: 'https://www.voyageursdumonde.fr/voyage-sur-mesure/voyage-costa-rica-san-jose-turrialba-cano-negro-playa-naranjo-dominical-pluriscal/periple-a-la-decouverte-du-costa-rica-hors-des-sentiers-battus/pbi7096'
    },
    {
      operatorName: 'Costa Rica Découverte (Agence locale)',
      operatorOrigin: 'local',
      operatorCountry: 'Costa Rica',
      tourTitle: 'Circuit privatif francophone au Costa Rica sur devis',
      tourFormat: 'Privatif / Sur mesure',
      durationDays: 12,
      estimatedPricePerPersonEur: 0,
      isQuoteOnly: true,
      datesMatch: 'flexible',
      datesNote: '100 % sur mesure aux dates de votre choix',
      includes: 'Agence locale basée à San José : véhicule 4x4 ou chauffeur-guide francophone, lodges nature, parcs nationaux',
      excludes: 'Vols internationaux, repas libres, assurances',
      styleNote: 'Agence réceptive locale francophone • Tarif sur devis',
      url: 'https://www.costarica-decouverte.com/voyages-sur-mesure/'
    }
  ]
};

/**
 * Adapte un jeu de données de base aux critères utilisateurs (voyageurs, budget, hébergement)
 * et enrichit chaque étape avec de vrais hôtels/gîtes, prestataires payants, restaurants,
 * alertes météo dynamiques, risques pays et comparatif circuits organisés.
 */
function adaptDemoPlan(basePlan, criteria, demoKey = 'islande') {
  const plan = structuredClone(basePlan);
  plan.seasonSummary = evaluateDemoSeason(demoKey, criteria.startDate);
  plan.countryRisks = DEMO_COUNTRY_RISKS[demoKey] || DEMO_COUNTRY_RISKS.islande;
  plan.organizedToursComparison = DEMO_ORGANIZED_TOURS[demoKey] || DEMO_ORGANIZED_TOURS.islande;
  plan.eventsAndFestivals =
    demoKey === 'costa_rica'
      ? [
          {
            name: 'Fiestas Cívicas & Rodeos traditionnels (Tope)',
            category: 'festival',
            dates: 'Selon la saison sèche (Décembre – Avril)',
            location: 'Guanacaste (Liberia, Santa Cruz) & Vallée Centrale',
            isRecurringAnnual: true,
            priceEstimate: 'Gratuit (arènes : 10–25 €)',
            description: 'Défilés équestres traditionnels, musique marimba, danses folkloriques et stands gastronomiques typiques.',
            bookingTip: 'Accès libre en centre-ville ; privilégiez la fin d\'après-midi pour l\'ambiance.',
            bookingUrl: 'https://www.visitcostarica.com/'
          },
          {
            name: 'Observation nocturne de la ponte des tortues luth & vertes',
            category: 'local',
            dates: 'Toute l\'année selon les plages (Tortuguero : Juil.–Oct. / Pacifique : Oct.–Mars)',
            location: 'Tortuguero & Côte Pacifique (Ostional)',
            isRecurringAnnual: true,
            priceEstimate: '35–55 € / pers. (guide officiel)',
            description: 'Sortie nocturne encadrée par des guides naturalistes officiels pour observer les tortues sur le sable.',
            bookingTip: 'Réservation obligatoire via votre lodge ou un guide certifié MINAE.',
            bookingUrl: 'https://www.sinac.go.cr/'
          },
          {
            name: 'Théâtre National du Costa Rica — Spectacles & concerts',
            category: 'spectacle',
            dates: 'Toute l\'année (programmation hebdomadaire)',
            location: 'San José (Centre historique)',
            isRecurringAnnual: false,
            priceEstimate: '15–45 € / pers.',
            description: 'Concerts symphoniques, danse contemporaine et visites théâtralisées dans le joyau architectural néoclassique de San José.',
            bookingTip: 'Billets en ligne sur le site officiel du Teatro Nacional.',
            bookingUrl: 'https://www.teatronacional.go.cr/'
          },
          {
            name: 'Marchés fermiers du samedi (Feria del Agricultor)',
            category: 'local',
            dates: 'Chaque samedi matin',
            location: 'San José, La Fortuna & Quepos',
            isRecurringAnnual: true,
            priceEstimate: 'Accès libre',
            description: 'Fruits tropicaux frais, café artisanal et spécialités locales à prix doux au contact des habitants.',
            bookingTip: 'Y aller entre 07h30 et 10h30 pour le meilleur choix.',
            bookingUrl: ''
          }
        ]
      : [
          {
            name: 'Reykjavík Culture Night (Menningarnótt) & Festivals d\'été',
            category: 'festival',
            dates: 'Mi-août (récurrent chaque année) & concerts estivaux',
            location: 'Reykjavík (Centre & Harpa)',
            isRecurringAnnual: true,
            priceEstimate: 'Gratuit (scènes publiques)',
            description: 'Concerts gratuits en plein air, expositions dans les musées, spectacles de rue et feu d\'artifice sur le vieux port.',
            bookingTip: 'Réservez votre hébergement à Reykjavík plusieurs mois à l\'avance si vos dates coïncident.',
            bookingUrl: 'https://visitreykjavik.is/'
          },
          {
            name: 'Spectacles & concerts à la salle Harpa',
            category: 'spectacle',
            dates: 'Toute l\'année selon programmation',
            location: 'Reykjavík — Salle Harpa',
            isRecurringAnnual: false,
            priceEstimate: '30–95 € / pers.',
            description: 'Concerts symphoniques, musique islandaise contemporaine et spectacles visuels dans l\'architecture de verre emblématique.',
            bookingTip: 'Consultez la billetterie officielle Harpa 2 à 4 semaines avant le départ.',
            bookingUrl: 'https://www.harpa.is/en/events'
          },
          {
            name: 'Iceland Airwaves / Festivals musicaux de Reykjavík',
            category: 'concert',
            dates: 'Automne / selon calendrier annuel',
            location: 'Reykjavík (salles du centre-ville)',
            isRecurringAnnual: true,
            priceEstimate: 'Pass festival ~130–180 €',
            description: 'Scène musicale internationale et groupes islandais réputés dans les bars et salles emblématiques de la capitale.',
            bookingTip: 'Pass à réserver tôt sur la billetterie officielle du festival.',
            bookingUrl: 'https://icelandairwaves.is/'
          },
          {
            name: 'Récolte des moutons (Réttir) en campagne',
            category: 'local',
            dates: 'Fin août à mi-septembre',
            location: 'Sud & Ouest de l\'Islande',
            isRecurringAnnual: true,
            priceEstimate: 'Gratuit',
            description: 'Tradition rurale ancestrale où les fermiers rassemblent les troupeaux descendus des hauts plateaux.',
            bookingTip: 'Renseignez-vous auprès des offices de tourisme locaux sur place.',
            bookingUrl: ''
          }
        ];
  plan.advanceBookingAlerts =
    demoKey === 'costa_rica'
      ? [
          {
            name: 'Parc National Manuel Antonio (billets officiels SINAC)',
            category: 'nature',
            leadTime: '1 à 2 mois à l\'avance (haute saison)',
            location: 'Quepos / Côte Pacifique',
            reason: 'Quota journalier strict ; aucune vente de billets aux guichets à l\'entrée du parc.',
            tip: 'Achetez exclusivement sur le portail officiel SINAC et choisissez le créneau de 07h00 (fermé le mardi).',
            bookingUrl: 'https://serviciosenlinea.sinac.go.cr/'
          },
          {
            name: 'Parc National Corcovado (secteur Sirena avec guide obligatoire)',
            category: 'nature',
            leadTime: '2 à 4 mois à l\'avance',
            location: 'Péninsule d\'Osa',
            reason: 'Accès très contingenté pour préserver la faune et nuitées au poste de Sirena limitées.',
            tip: 'Passez par une agence/guide certifié dès que vos dates de vol sont fixées.',
            bookingUrl: 'https://serviciosenlinea.sinac.go.cr/'
          },
          {
            name: 'Parc National Volcan Poás (cratère)',
            category: 'nature',
            leadTime: '2 à 4 semaines à l\'avance',
            location: 'Vallée Centrale (Alajuela)',
            reason: 'Créneaux horaires de 20 min au belvédère en quantité limitée, surtout le matin avant les nuages.',
            tip: 'Privilégiez les premiers créneaux entre 08h00 et 09h20 sur SINAC.',
            bookingUrl: 'https://serviciosenlinea.sinac.go.cr/'
          }
        ]
      : [
          {
            name: 'Blue Lagoon (créneaux horaires d\'entrée)',
            category: 'attraction',
            leadTime: '1 à 3 mois à l\'avance',
            location: 'Péninsule de Reykjanes (Grindavík)',
            reason: 'Entrée uniquement sur créneau horaire réservé ; les horaires de milieu de journée et fin d\'après-midi affichent complet très tôt.',
            tip: 'Réservez directement sur bluelagoon.com (formule Comfort ou Premium) en lien avec votre vol à Keflavík.',
            bookingUrl: 'https://www.bluelagoon.com/'
          },
          {
            name: 'Grottes de glace naturelles du Vatnajökull / Katla',
            category: 'nature',
            leadTime: '1 à 2 mois à l\'avance',
            location: 'Jökulsárlón / Vík',
            reason: 'Groupes restreints avec guides glaciers certifiés et créneaux matinaux très demandés.',
            tip: 'Réservez auprès d\'un opérateur certifié avec politique d\'annulation météo flexible.',
            bookingUrl: 'https://www.guidetoiceland.is/'
          },
          {
            name: 'Sky Lagoon (Rituel 7 étapes)',
            category: 'attraction',
            leadTime: '3 à 6 semaines à l\'avance',
            location: 'Kópavogur / Reykjavík',
            reason: 'Créneaux coucher de soleil et week-ends rapidement complets.',
            tip: 'Réservez sur skylagoon.com pour garantir l\'horaire souhaité.',
            bookingUrl: 'https://www.skylagoon.com/'
          }
        ];
  plan.majorDisruptiveEvents =
    demoKey === 'costa_rica'
      ? [
          {
            name: 'Semana Santa (Semaine Sainte) & Fêtes de fin d\'année',
            severity: 'modere',
            dates: 'Fin décembre – début janvier et semaine de Pâques',
            affectedArea: 'Côte Pacifique (Manuel Antonio, Guanacaste) & Routes nationales',
            impact: 'Forte affluence locale, embouteillages vers les plages et tarifs d\'hébergement en hausse.',
            advice: 'Réservez vos hébergements et billets de parcs nationaux (SINAC) plusieurs semaines à l\'avance.'
          }
        ]
      : [
          {
            name: 'Haute saison estivale & croisières à Reykjavík / Cercle d\'Or',
            severity: 'info',
            dates: 'Juillet – Août',
            affectedArea: 'Reykjavík, Cercle d\'Or, Vík',
            impact: 'Affluence importante aux heures de pointe (11h–15h) et disponibilité limitée sur les hôtels de charme.',
            advice: 'Visitez les sites majeurs tôt le matin (avant 9h30) ou en soirée grâce à la lumière prolongée.'
          }
        ];
  const adults = criteria.adults || 2;
  const childrenCount = criteria.childrenAges?.length || 0;
  const effectiveTravelers = adults + childrenCount * 0.78;
  const roomsFactor = Math.max(1, Math.ceil((adults + childrenCount) / 2.5));
  const budgetMult = BUDGET_MULTIPLIER[criteria.budgetLevel] || 1.0;
  const preferredAccom = criteria.accommodations?.[0] || 'Hôtel confort / charme';
  const duration = Math.max(3, criteria.durationDays || plan.circuits[0].days.length);

  plan.circuits = plan.circuits.map((circuit) => {
    circuit.weatherBadge = `${plan.seasonSummary.avgTempC} • ${plan.seasonSummary.periodLabel}`;
    let accomSum = 0;
    const adjustedDays = circuit.days.map((day, idx) => {
      const isLastDay = idx === circuit.days.length - 1;
      const stageMeta = findStageMeta(day.locationName);
      const scaledNight = Math.round(day.accommodation.estimatedNightEur * roomsFactor * budgetMult);
      if (!isLastDay) {
        accomSum += scaledNight;
      }

      // Enrichissement activités payantes & prestataires
      const enrichedActivities = (day.activities || []).map((a) =>
        typeof a === 'string' ? enrichActivityText(a) : a
      );

      // Option survol hélicoptère emblématique sur le circuit Nature Islande (Jour 3 Landmannalaugar) ou Costa Rica (Jour 5)
      if (circuit.id === 'islande-nature' && day.dayNumber === 3) {
        enrichedActivities.push({
          title: 'Option coup de cœur : Survol en hélicoptère des crêtes volcaniques et glaciers',
          isPaid: true,
          isMajorExpense: true,
          estimatedPricePerPersonEur: 390,
          providerName: 'Norðurflug Helicopter Tours',
          providerUrl: 'https://helicopter.is/',
          note: 'Départ Reykjavík ou Hautes Terres (sur réservation)'
        });
      }
      if (circuit.id === 'cr-nature' && day.dayNumber === 5) {
        enrichedActivities.push({
          title: 'Option rapide : Vol panoramique en petit avion vers Drake Bay (45 min au lieu de 5h de route)',
          isPaid: true,
          isMajorExpense: true,
          estimatedPricePerPersonEur: 145,
          providerName: 'SANSA Airlines Costa Rica',
          providerUrl: 'https://www.flysansa.com/',
          note: 'Vol domestique direct San José → Drake Bay (DRK)'
        });
      }

      // Propositions concrètes d'hôtels / gîtes réels
      let accommodationOptions;
      if (isLastDay) {
        accommodationOptions = [
          {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: 'Départ vers l\'aéroport',
            estimatedNightEur: 0,
            websiteUrl: '',
            note: ''
          }
        ];
      } else if (stageMeta?.hotels?.length) {
        accommodationOptions = stageMeta.hotels.map((h) => ({
          name: h.name,
          type: h.type,
          roomConfig: buildRoomConfig(adults, childrenCount, h.type),
          estimatedNightEur: Math.round(h.baseNightEur * roomsFactor * budgetMult),
          websiteUrl: h.websiteUrl || '',
          note: h.note || ''
        }));
      } else {
        accommodationOptions = [
          {
            ...day.accommodation,
            type: preferredAccom,
            roomConfig: buildRoomConfig(adults, childrenCount, preferredAccom),
            estimatedNightEur: scaledNight,
            websiteUrl: ''
          }
        ];
      }

      // Restaurants midi & soir
      const meals = {
        lunch: stageMeta?.lunch || [
          { name: `Café / Bistro local à ${day.locationName}`, cuisine: 'Spécialités régionales', priceRangeEur: '14–22 €/pers', url: '' }
        ],
        dinner: isLastDay
          ? []
          : stageMeta?.dinner || [
              { name: `Table locale recommandée à ${day.locationName}`, cuisine: 'Cuisine du terroir', priceRangeEur: '24–38 €/pers', url: '' }
            ]
      };

      return {
        ...day,
        activities: enrichedActivities,
        toAvoid: Array.isArray(day.toAvoid) && day.toAvoid.length > 0 ? day.toAvoid : stageMeta?.toAvoid || [],
        meals,
        accommodation: accommodationOptions[0],
        accommodationOptions
      };
    });

    const avgFlightPerPers =
      (circuit.flightPlan.estimatedPricePerPersonEur.min + circuit.flightPlan.estimatedPricePerPersonEur.max) / 2;
    const flightsTotal = Math.round(avgFlightPerPers * effectiveTravelers);
    const localTransportTotal = Math.round(
      circuit.budgetEstimateEur.localTransportTotal * (duration / circuit.days.length) * (roomsFactor > 1 ? 1.25 : 1)
    );
    const activitiesAndFoodTotal = Math.round(
      circuit.budgetEstimateEur.activitiesAndFoodTotal * (effectiveTravelers / 2) * budgetMult
    );

    // Ajoute les vols intérieurs pertinents dans la liste des vols pour les circuits concernés
    const domesticFlights = [...(circuit.flightPlan.domesticFlights || [])];
    if (circuit.id === 'cr-nature' && domesticFlights.length === 0) {
      domesticFlights.push(
        {
          dayNumber: 5,
          fromIata: 'SJO',
          fromCity: 'San José',
          toIata: 'DRK',
          toCity: 'Drake Bay (Osa)',
          airlineName: 'SANSA Airlines',
          airlineUrl: 'https://www.flysansa.com/',
          duration: '45 min',
          estimatedPricePerPersonEur: 145,
          reason: 'Option rapide : relie la Vallée Centrale à Drake Bay (Corcovado) en 45 min au lieu de 5h30 de route + bateau'
        },
        {
          dayNumber: 8,
          fromIata: 'DRK',
          fromCity: 'Drake Bay (Osa)',
          toIata: 'XQP',
          toCity: 'Quepos (Manuel Antonio)',
          airlineName: 'SANSA Airlines',
          airlineUrl: 'https://www.flysansa.com/',
          duration: '30 min',
          estimatedPricePerPersonEur: 125,
          reason: 'Option confort : liaison aérienne côtière directe entre Osa et Manuel Antonio'
        }
      );
    }
    if (circuit.id === 'islande-nature' && domesticFlights.length === 0) {
      domesticFlights.push({
        dayNumber: 9,
        fromIata: 'AEY',
        fromCity: 'Akureyri (Nord)',
        toIata: 'RKV',
        toCity: 'Reykjavík (Domestique)',
        airlineName: 'Icelandair',
        airlineUrl: 'https://www.icelandair.com/fr-fr/',
        duration: '45 min',
        estimatedPricePerPersonEur: 110,
        reason: 'Option rapide si restitution du 4x4 au Nord : évite 4h30 de route entre Akureyri et Reykjavík'
      });
    }

    return {
      ...circuit,
      flightPlan: {
        ...circuit.flightPlan,
        domesticFlights
      },
      days: adjustedDays,
      budgetEstimateEur: {
        flightsTotal,
        accommodationTotal: accomSum,
        localTransportTotal,
        activitiesAndFoodTotal,
        grandTotal: flightsTotal + accomSum + localTransportTotal + activitiesAndFoodTotal
      }
    };
  });

  if (childrenCount > 0) {
    const hasYoungKids = criteria.childrenAges.some((a) => a <= 6);
    plan.checklist.push({
      category: 'Spécial Famille & Enfants',
      items: [
        'Passeports / pièces d\'identité individuels et livret de famille',
        hasYoungKids
          ? 'Rehausseur ou siège auto (à réserver avec le loueur) + porte-bébé de randonnée'
          : 'Jumelles, carnet de voyage et petite trousse d\'activités pour les trajets',
        'Trousse pharmacie pédiatrique (antipyrétique, pansements, crème solaire haute protection)'
      ]
    });
  }

  return validateAndNormalizePlan(plan);
}

/* ==========================================================================
   DATASET 1 : ISLANDE (Aller-Retour KEF)
   ========================================================================== */
const ICELAND_BASE_PLAN = {
  destination: 'Islande',
  seasonSummary: {
    periodLabel: 'Été & Mi-saison (Juin – Septembre)',
    avgTempC: '10°C – 15°C',
    weatherSummary: 'Journées très longues (soleil de minuit en juin/juillet), alternance éclaircies et averses brèves. Routes côtières parfaitement dégagées.',
    crowdLevel: 'Élevée sur la côte Sud, calme dans les Fjords'
  },
  circuits: [
    {
      id: 'islande-classique',
      style: 'Classique / Incontournable',
      title: 'Grand Sud, Glaciers & Péninsule de Snæfellsnes',
      tagline: 'Tous les paysages emblématiques de l\'Islande sans courir : cascades, geysers, lagunes glaciaires et volcans.',
      highlights: [
        'Cercle d\'Or (Þingvellir, Geysir, Gullfoss) & bains géothermiques',
        'Plages de sable noir de Vík et glacier du Vatnajökull',
        'Navigation parmi les icebergs à Jökulsárlón & Diamond Beach',
        'Péninsule de Snæfellsnes, « l\'Islande en miniature »'
      ],
      totalDistanceKm: 1620,
      pace: 'Équilibré',
      weatherBadge: '12°C moy. • 18h–21h de jour',
      flightPlan: {
        isOpenJaw: false,
        arrivalAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        departureAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        airlines: ['Icelandair', 'Transavia', 'PLAY', 'Lufthansa', 'easyJet'],
        typicalStops: 'Direct (Paris/Genève) ou 1 escale',
        avgFlightDuration: '3h45 (direct) à 6h30',
        estimatedPricePerPersonEur: { min: 270, max: 460 },
        bookingTip: 'Réservez les vols 4 mois avant l\'été et comparez les vols du mardi/jeudi souvent 25 % moins chers.'
      },
      budgetEstimateEur: {
        flightsTotal: 730,
        accommodationTotal: 1950,
        localTransportTotal: 780,
        activitiesAndFoodTotal: 960,
        grandTotal: 4420
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée à Keflavík & Péninsule de Reykjanes',
          locationName: 'Reykjavík',
          coordinates: { lat: 64.1466, lng: -21.9426 },
          travelTime: '50 min (50 km)',
          activities: [
            'Récupération du véhicule à l\'aéroport de Keflavík',
            'Arrêt aux fumerolles de Gunnuhver et au pont entre deux continents',
            'Première balade sur le vieux port de Reykjavík et église Hallgrímskirkja'
          ],
          logisticsTip: 'Faites vos courses de base chez Bónus ou Krónan dès la sortie de Keflavík pour alléger le budget repas.',
          accommodation: {
            name: 'Guesthouse / Hôtel au calme près du centre de Reykjavík',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre double',
            estimatedNightEur: 195,
            note: 'Parking inclus ou facile'
          }
        },
        {
          dayNumber: 2,
          title: 'Le Cercle d\'Or : Faille tectonique, Geysers & Cascades',
          locationName: 'Selfoss / Flúðir',
          coordinates: { lat: 64.3271, lng: -20.1199 },
          travelTime: '3h00 cumulées (210 km)',
          activities: [
            'Marche dans la faille de Þingvellir (site UNESCO)',
            'Observation des éruptions du geyser Strokkur toutes les 6 minutes',
            'Puissante cascade de Gullfoss et détente au Secret Lagoon de Flúðir'
          ],
          logisticsTip: 'Partez tôt (8h30) pour profiter de Gullfoss avant l\'arrivée des bus d\'excursion.',
          accommodation: {
            name: 'Cottage rural proche de Flúðir',
            type: 'Gîte / Appartement',
            roomConfig: 'Cottage 2 chambres',
            estimatedNightEur: 210,
            note: 'Cuisine équipée et terrasse vue campagne'
          }
        },
        {
          dayNumber: 3,
          title: 'Cascades géantes de la Côte Sud & Plage noire',
          locationName: 'Vík í Mýrdal',
          coordinates: { lat: 63.4186, lng: -19.0060 },
          travelTime: '2h15 (165 km)',
          activities: [
            'Passage derrière le rideau d\'eau de Seljalandsfoss et visite de Gljúfrabúi',
            'Ascension au sommet de Skógafoss (60 m de chute)',
            'Falaises de basalte de Reynisfjara et cap de Dyrhólaey (macareux en été)'
          ],
          logisticsTip: 'À Reynisfjara, restez toujours loin du bord de l\'eau : les vagues dites « sneaker waves » sont imprévisibles.',
          accommodation: {
            name: 'Hôtel vue mer et falaises à Vík',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre vue océan',
            estimatedNightEur: 225,
            note: 'Petit-déjeuner islandais inclus'
          }
        },
        {
          dayNumber: 4,
          title: 'Champs de lave, Canyon de Fjaðrárgljúfur & Skaftafell',
          locationName: 'Skaftafell / Kirkjubæjarklaustur',
          coordinates: { lat: 64.0167, lng: -16.9667 },
          travelTime: '2h10 (155 km)',
          activities: [
            'Traversée des champs de lave recouverts de mousse d\'Eldhraun',
            'Sentier panoramique du canyon de Fjaðrárgljúfur',
            'Randonnée accessible jusqu\'à la cascade aux orgues basaltiques de Svartifoss (1h30 A/R)'
          ],
          logisticsTip: 'Réservez l\'hébergement de la zone Skaftafell / Höfn en priorité, l\'offre y est très limitée.',
          accommodation: {
            name: 'Lodge au pied du glacier Vatnajökull',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre panoramique',
            estimatedNightEur: 235,
            note: 'Départ des marches sur glacier à 10 min'
          }
        },
        {
          dayNumber: 5,
          title: 'Lagunes glaciaires de Jökulsárlón & Diamond Beach',
          locationName: 'Höfn / Jökulsárlón',
          coordinates: { lat: 64.0784, lng: -16.2306 },
          travelTime: '1h30 (110 km)',
          activities: [
            'Matinée magique devant les icebergs bleutés et les phoques de Jökulsárlón',
            'Balade sur Diamond Beach parmi les blocs de glace échoués sur le sable noir',
            'Sortie en zodiac ou bateau amphibie sur la lagune + visite de Fjallsárlón'
          ],
          logisticsTip: 'Prévoyez coupe-vent et bonnets même en juillet : le vent descendant du glacier refroidit vite l\'air.',
          accommodation: {
            name: 'Guesthouse chaleureuse près de Höfn',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre familiale',
            estimatedNightEur: 215,
            note: 'Goûtez aux langoustines locales le soir'
          }
        },
        {
          dayNumber: 6,
          title: 'Retour scénique vers l\'Ouest & Îles Vestmann (option) ou Hvolsvöllur',
          locationName: 'Hvolsvöllur',
          coordinates: { lat: 63.7533, lng: -20.2243 },
          travelTime: '3h45 (305 km)',
          activities: [
            'Arrêts photo dans les sandurs et gorges de Kvernufoss (pépite calme près de Skógar)',
            'Visite du musée interactif LAVA Centre à Hvolsvöllur (idéal petits et grands)',
            'Détente en fin d\'après-midi à la piscine géothermale municipale'
          ],
          logisticsTip: 'Fractionner le trajet retour ici évite une trop longue journée de route vers l\'Ouest.',
          accommodation: {
            name: 'Ferme-auberge de charme à Hvolsvöllur',
            type: 'Gîte / Appartement',
            roomConfig: 'Appartement campagne',
            estimatedNightEur: 190,
            note: 'Chevaux islandais dans les prés voisins'
          }
        },
        {
          dayNumber: 7,
          title: 'Cap vers l\'Ouest : Borgarfjörður & Cascades de lave',
          locationName: 'Borgarnes',
          coordinates: { lat: 64.5383, lng: -21.9206 },
          travelTime: '2h45 (215 km)',
          activities: [
            'Cascades féeriques de Hraunfossar jaillissant directement sous la coulée de lave',
            'Source bouillonnante de Deildartunguhver et bains chauds de Krauma',
            'Visite du Settlement Center à Borgarnes sur l\'histoire des sagas'
          ],
          logisticsTip: 'Le tunnel de Hvalfjörður est désormais gratuit, mais contourner le fjord (+40 min) offre des vues superbes.',
          accommodation: {
            name: 'Hôtel contemporain face au fjord à Borgarnes',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre vue fjord',
            estimatedNightEur: 205,
            note: 'Très belle boulangerie artisanale à 5 min'
          }
        },
        {
          dayNumber: 8,
          title: 'Péninsule de Snæfellsnes : Phoques, Falaises & Kirkjufell',
          locationName: 'Grundarfjörður / Stykkishólmur',
          coordinates: { lat: 64.9244, lng: -23.2611 },
          travelTime: '2h50 (205 km)',
          activities: [
            'Observation des phoques sur la plage dorée d\'Ytri Tunga',
            'Marche côtière entre les arches d\'Arnarstapi et Hellnar',
            'Coucher de soleil sur la montagne iconique Kirkjufell et sa cascade'
          ],
          logisticsTip: 'C\'est l\'une des plus belles boucles de l\'île : comptez une journée pleine avec de nombreux arrêts.',
          accommodation: {
            name: 'Maison d\'hôtes avec vue sur le port à Stykkishólmur',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre charme',
            estimatedNightEur: 215,
            note: 'Excellent restaurant de poissons sur le quai'
          }
        },
        {
          dayNumber: 9,
          title: 'Retour à Reykjavík & Bains face à l\'Océan',
          locationName: 'Reykjavík',
          coordinates: { lat: 64.1112, lng: -21.9465 },
          travelTime: '2h15 (170 km)',
          activities: [
            'Flânerie dans la rue colorée Skólavörðustígur et shopping de laine islandaise',
            'Visite de l\'observatoire Perlan (grotte de glace et exposition aurores boréales)',
            'Soirée détente au Sky Lagoon avec piscine à débordement sur l\'Atlantique'
          ],
          logisticsTip: 'Réservez votre créneau au Sky Lagoon ou Blue Lagoon au moins 2 semaines à l\'avance.',
          accommodation: {
            name: 'Hôtel design près du centre ou de Keflavík',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre confort',
            estimatedNightEur: 210,
            note: 'Pratique selon l\'horaire du vol retour'
          }
        },
        {
          dayNumber: 10,
          title: 'Derniers regards sur l\'Atlantique & Vol retour',
          locationName: 'Aéroport de Keflavík (KEF)',
          coordinates: { lat: 63.9850, lng: -22.6056 },
          travelTime: '45 min (50 km)',
          activities: [
            'Restitution du véhicule de location à Keflavík (prévoir 2h30 avant le vol)',
            'Démarche Tax-Free à l\'aéroport pour vos achats islandais',
            'Vol retour vers votre aéroport de départ'
          ],
          logisticsTip: 'Pensez à faire le plein d\'essence à la station Orkan située juste avant le dépôt des loueurs.',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    },
    {
      id: 'islande-nature',
      style: 'Nature & Hors des sentiers battus',
      title: 'Hautes Terres du Landmannalaugar & Fjords Sauvages',
      tagline: 'Pour les amoureux de grands espaces, pistes volcaniques, randonnées colorées et sources chaudes sauvages.',
      highlights: [
        'Montagnes multicolores de rhyolite au Landmannalaugar (4x4)',
        'Vallée secrète de Þjórsárdalur et cascade de Háifoss (122 m)',
        'Observation des baleines dans la baie de Húsavík ou Skjálfandi',
        'Sources chaudes naturelles loin des grands circuits touristiques'
      ],
      totalDistanceKm: 1980,
      pace: 'Soutenu',
      weatherBadge: '9°C – 13°C • Venté en altitude',
      flightPlan: {
        isOpenJaw: false,
        arrivalAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        departureAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        airlines: ['Icelandair', 'Transavia', 'PLAY', 'Lufthansa'],
        typicalStops: 'Direct ou 1 escale',
        avgFlightDuration: '3h45 à 6h30',
        estimatedPricePerPersonEur: { min: 270, max: 460 },
        bookingTip: 'Indispensable : réservez un véritable véhicule 4x4 autorisé sur les pistes F (F-roads) avec assurance gravillons.'
      },
      budgetEstimateEur: {
        flightsTotal: 730,
        accommodationTotal: 1780,
        localTransportTotal: 1120,
        activitiesAndFoodTotal: 890,
        grandTotal: 4520
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée à Keflavík & Vallée géothermique de Hveragerði',
          locationName: 'Hveragerði',
          coordinates: { lat: 64.0003, lng: -21.1833 },
          travelTime: '1h15 (90 km)',
          activities: [
            'Prise en main du 4x4 et ravitaillement complet',
            'Randonnée d\'échauffement vers la rivière chaude naturelle de Reykjadalur (baignade gratuite en pleine montagne)'
          ],
          logisticsTip: 'Téléchargez l\'application SafeTravel.is et consultez road.is chaque matin avant de prendre les pistes.',
          accommodation: {
            name: 'Cabane en bois au pied des montagnes',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chalet nature',
            estimatedNightEur: 185,
            note: 'Calme absolu'
          }
        },
        {
          dayNumber: 2,
          title: 'Vallée de Þjórsárdalur & Cascade vertigineuse de Háifoss',
          locationName: 'Hrauneyjar',
          coordinates: { lat: 64.2078, lng: -19.6872 },
          travelTime: '2h30 (145 km)',
          activities: [
            'Découverte de l\'oasis de Gjáin et de la ferme viking reconstituée de Stöng',
            'Piste vers Háifoss, l\'une des plus hautes chutes du pays (122 m)'
          ],
          logisticsTip: 'Les derniers kilomètres vers Háifoss sont caillouteux : roulez lentement même en 4x4.',
          accommodation: {
            name: 'Highland Center Hrauneyjar (porte des Hautes Terres)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre standard',
            estimatedNightEur: 195,
            note: 'Dernière station essence avant le Landmannalaugar'
          }
        },
        {
          dayNumber: 3,
          title: 'Piste F208 Nord & Randonnée au Landmannalaugar',
          locationName: 'Landmannalaugar',
          coordinates: { lat: 63.9912, lng: -19.0616 },
          travelTime: '1h30 (45 km de piste)',
          activities: [
            'Arrivée par la piste F208 Nord (sans passage de gué majeur jusqu\'au parking)',
            'Randonnée mythique sur les crêtes de Brennisteinsalda et Bláhnúkur',
            'Bain naturel dans la rivière géothermale du camp de base'
          ],
          logisticsTip: 'Stationnez avant le dernier gué et traversez la passerelle à pied : cela évite tout risque mécanique.',
          accommodation: {
            name: 'Refuge ou hôtel aux portes de la F208 (Hella / Hrauneyjar)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre / Refuge',
            estimatedNightEur: 190,
            note: 'Réservation du permis parking Landmannalaugar en ligne'
          }
        },
        {
          dayNumber: 4,
          title: 'Piste volcanique vers le Sud : Canyon Eldgjá & Côte Sauvage',
          locationName: 'Kirkjubæjarklaustur',
          coordinates: { lat: 63.7908, lng: -18.0611 },
          travelTime: '3h30 (150 km)',
          activities: [
            'Arrêt à la faille volcanique géante d\'Eldgjá et sa cascade Ófærufoss',
            'Descente panoramique vers les plaines vertes du Sud-Est'
          ],
          logisticsTip: 'Si les rivières sont hautes après de fortes pluies, contournez par la route 26 + Route 1.',
          accommodation: {
            name: 'Guesthouse rurale isolée près de Kirkjubæjarklaustur',
            type: 'Gîte / Appartement',
            roomConfig: 'Chalet indépendant',
            estimatedNightEur: 195,
            note: 'Vue dégagée sur les montagnes'
          }
        },
        {
          dayNumber: 5,
          title: 'Glaciers méconnus : Svínafellsjökull & Fjallsárlón',
          locationName: 'Höfn',
          coordinates: { lat: 64.2539, lng: -15.2082 },
          travelTime: '2h45 (200 km)',
          activities: [
            'Randonnée guidée avec crampons sur une langue glaciaire du Vatnajökull',
            'Balade au coucher du soleil sur la plage sauvage de Stokksnes face au mont Vestrahorn'
          ],
          logisticsTip: 'La lumière rasante de fin de journée à Stokksnes offre les plus beaux reflets de l\'île.',
          accommodation: {
            name: 'Cabane design face aux montagnes de Höfn',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chalet panoramique',
            estimatedNightEur: 215,
            note: ''
          }
        },
        {
          dayNumber: 6,
          title: 'Les Fjords de l\'Est : Routes sinueuses & Villages de pêcheurs',
          locationName: 'Seyðisfjörður',
          coordinates: { lat: 65.2602, lng: -14.0101 },
          travelTime: '3h45 (260 km)',
          activities: [
            'Traversée des fjords sauvages, observation des rennes sauvages de l\'Est',
            'Découverte du village coloré et artistique de Seyðisfjörður'
          ],
          logisticsTip: 'Les routes côtières des fjords alternent bitume et gravier : prenez le temps d\'admirer les panoramas.',
          accommodation: {
            name: 'Ancienne maison en bois restaurée à Seyðisfjörður',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre charme',
            estimatedNightEur: 195,
            note: 'Ambiance bohème et calme'
          }
        },
        {
          dayNumber: 7,
          title: 'Canyon de Stuðlagil, Dettifoss & Région de Mývatn',
          locationName: 'Lac Mývatn',
          coordinates: { lat: 65.6039, lng: -16.9961 },
          travelTime: '3h15 (240 km)',
          activities: [
            'Randonnée vers les colonnes basaltiques turquoise du canyon de Stuðlagil',
            'Puissante cascade de Dettifoss et zone géothermique de Hverir (marmites de boue)'
          ],
          logisticsTip: 'Prévoyez une moustiquaire de tête en été autour du lac Mývatn (moucherons non piqueurs mais nombreux).',
          accommodation: {
            name: 'Écolodge près du lac Mývatn',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre vue lac',
            estimatedNightEur: 210,
            note: 'Mývatn Nature Baths à 10 min'
          }
        },
        {
          dayNumber: 8,
          title: 'Baleines à Húsavík, Goðafoss & Akureyri',
          locationName: 'Akureyri',
          coordinates: { lat: 65.6885, lng: -18.1262 },
          travelTime: '2h00 (145 km)',
          activities: [
            'Sortie en mer silencieuse (bateau électrique) pour observer les baleines à bosse à Húsavík',
            'Arrêt à la « Cascade des Dieux » Goðafoss puis soirée à Akureyri'
          ],
          logisticsTip: 'Les bateaux électriques de Húsavík offrent une approche très respectueuse de la faune marine.',
          accommodation: {
            name: 'Appartement ou hôtel boutique à Akureyri',
            type: 'Gîte / Appartement',
            roomConfig: 'Appartement centre',
            estimatedNightEur: 195,
            note: 'Bains Forest Lagoon juste en face du fjord'
          }
        },
        {
          dayNumber: 9,
          title: 'Traversée du Nord-Ouest & Péninsule de Vatnsnes',
          locationName: 'Reykjavík / Borgarnes',
          coordinates: { lat: 64.5383, lng: -21.9206 },
          travelTime: '4h30 (340 km)',
          activities: [
            'Rocher sculpté de Hvítserkur et colonies de phoques de Vatnsnes',
            'Retour progressif vers le Sud-Ouest avec arrêt cratère de Grábrók'
          ],
          logisticsTip: 'Journée la plus roulante du circuit : multipliez les pauses cafés dans les fermes locales.',
          accommodation: {
            name: 'Guesthouse confortable près de Reykjavík',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre confort',
            estimatedNightEur: 200,
            note: ''
          }
        },
        {
          dayNumber: 10,
          title: 'Péninsule de Reykjanes & Vol retour depuis KEF',
          locationName: 'Aéroport de Keflavík (KEF)',
          coordinates: { lat: 63.9850, lng: -22.6056 },
          travelTime: '1h00 (75 km)',
          activities: [
            'Dernier arrêt sur les champs de lave récents de Fagradalsfjall (si horaire compatible)',
            'Restitution du 4x4 et vol retour'
          ],
          logisticsTip: 'Lavez rapidement le châssis / carrosserie si le véhicule est très boueux avant la restitution.',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    },
    {
      id: 'islande-detente',
      style: 'Détente & Culture',
      title: 'Sources Chaudes, Villages Côtiers & Douceur Islandaise',
      tagline: 'Un rythme apaisé avec peu de route, de grands bains géothermiques, des musées vivants et des étapes de 2 nuits.',
      highlights: [
        'Seulement 4 points de chute pour poser ses valises sans stress',
        'Circuit bien-être : Secret Lagoon, Krauma, Hvammsvík & Sky Lagoon',
        'Découverte culturelle : sagas vikings, serres géothermales et gastronomie',
        'Trajets quotidiens courts (< 2h de voiture par jour)'
      ],
      totalDistanceKm: 980,
      pace: 'Tranquille',
      weatherBadge: '12°C – 15°C • Bains à 39°C',
      flightPlan: {
        isOpenJaw: false,
        arrivalAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        departureAirport: { iata: 'KEF', name: 'Keflavík International', city: 'Reykjavík' },
        airlines: ['Icelandair', 'Transavia', 'Air France (partenaires)', 'Lufthansa'],
        typicalStops: 'Direct ou 1 escale',
        avgFlightDuration: '3h45 à 6h00',
        estimatedPricePerPersonEur: { min: 270, max: 460 },
        bookingTip: 'Un véhicule citadin ou SUV compact 2WD suffit largement pour tout cet itinéraire goudronné.'
      },
      budgetEstimateEur: {
        flightsTotal: 730,
        accommodationTotal: 2150,
        localTransportTotal: 620,
        activitiesAndFoodTotal: 1180,
        grandTotal: 4680
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée en douceur & Reykjavík culturelle',
          locationName: 'Reykjavík',
          coordinates: { lat: 64.1466, lng: -21.9426 },
          travelTime: '45 min (50 km)',
          activities: [
            'Installation tranquille dans votre hôtel du centre',
            'Promenade architecturale vers la salle de concert Harpa et le Sun Voyager'
          ],
          logisticsTip: 'Profitez des boulangeries réputées (Brauð & Co, Sandholt) pour les goûters et petits-déjeuners.',
          accommodation: {
            name: 'Hôtel boutique chaleureux au cœur de Reykjavík (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre charme',
            estimatedNightEur: 230,
            note: 'Séjour de 2 nuits sans refaire les valises'
          }
        },
        {
          dayNumber: 2,
          title: 'Reykjavík : Musées, Baleines & Sky Lagoon',
          locationName: 'Reykjavík',
          coordinates: { lat: 64.1510, lng: -21.9510 },
          travelTime: 'Sur place',
          activities: [
            'Croisière calme d\'observation des baleines au départ du vieux port (3h)',
            'Visite du Musée National d\'Islande ou de l\'exposition Whales of Iceland',
            'Fin d\'après-midi bien-être au Sky Lagoon (rituel en 7 étapes)'
          ],
          logisticsTip: 'Les navettes ou bus locaux desservent facilement le Sky Lagoon en 15 min.',
          accommodation: {
            name: 'Hôtel boutique au cœur de Reykjavík (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre charme',
            estimatedNightEur: 230,
            note: ''
          }
        },
        {
          dayNumber: 3,
          title: 'Fjord des Baleines & Sources marines de Hvammsvík',
          locationName: 'Borgarnes',
          coordinates: { lat: 64.3545, lng: -21.5567 },
          travelTime: '1h30 (105 km)',
          activities: [
            'Route panoramique le long du paisible Hvalfjörður',
            'Baignade dans les 8 bassins chauds naturels en bord de mer à Hvammsvík Hot Springs'
          ],
          logisticsTip: 'Hvammsvík est beaucoup plus intime que les grands lagons et entouré de montagnes.',
          accommodation: {
            name: 'Maison d\'hôtes avec hot-tub privé vers Borgarnes (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite nature',
            estimatedNightEur: 240,
            note: 'Vue dégagée sur le fjord'
          }
        },
        {
          dayNumber: 4,
          title: 'Excursion douce sur la Péninsule de Snæfellsnes',
          locationName: 'Arnarstapi / Snæfellsnes',
          coordinates: { lat: 64.7691, lng: -23.6256 },
          travelTime: '2h00 A/R local (150 km)',
          activities: [
            'Observation des phoques d\'Ytri Tunga et église noire de Búðir',
            'Déjeuner de soupe de poisson maison à Arnarstapi et courte marche côtière plate'
          ],
          logisticsTip: 'Idéal sans changer d\'hôtel : revenez profiter de votre bain chaud en soirée.',
          accommodation: {
            name: 'Maison d\'hôtes vers Borgarnes (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite nature',
            estimatedNightEur: 240,
            note: ''
          }
        },
        {
          dayNumber: 5,
          title: 'Cercle d\'Or tranquille & Déjeuner dans la serre Friðheimar',
          locationName: 'Reykholt / Flúðir',
          coordinates: { lat: 64.1782, lng: -20.4437 },
          travelTime: '2h00 (145 km)',
          activities: [
            'Balade douce à Þingvellir et spectacle du geyser Strokkur',
            'Déjeuner insolite au milieu des plants de tomates chauffés par géothermie chez Friðheimar'
          ],
          logisticsTip: 'Réservez votre table chez Friðheimar plusieurs semaines avant le départ !',
          accommodation: {
            name: 'Hôtel campagne & spa dans le Cercle d\'Or (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre supérieure',
            estimatedNightEur: 245,
            note: 'Accès sauna et jacuzzis géothermiques'
          }
        },
        {
          dayNumber: 6,
          title: 'Gullfoss, Secret Lagoon & Rencontre avec les chevaux islandais',
          locationName: 'Flúðir',
          coordinates: { lat: 64.1375, lng: -20.3095 },
          travelTime: '1h10 (75 km)',
          activities: [
            'Découverte de Gullfoss le matin puis ferme équestre locale (balade douce ou visite)',
            'Après-midi détente au Secret Lagoon, la plus ancienne piscine naturelle d\'Islande (1891)'
          ],
          logisticsTip: 'Les piscines municipales islandaises sont aussi une vraie expérience culturelle locale.',
          accommodation: {
            name: 'Hôtel campagne & spa dans le Cercle d\'Or (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre supérieure',
            estimatedNightEur: 245,
            note: ''
          }
        },
        {
          dayNumber: 7,
          title: 'Cascades du Sud & Côte de Vík sans précipitation',
          locationName: 'Hella / Vík',
          coordinates: { lat: 63.5321, lng: -19.5114 },
          travelTime: '1h45 (130 km)',
          activities: [
            'Arrêts tranquilles aux cascades Seljalandsfoss et Skógafoss',
            'Visite du musée folklorique de Skógar (maisons en tourbe traditionnelles)'
          ],
          logisticsTip: 'Le musée de Skógar passionne autant les adultes que les enfants curieux d\'histoire.',
          accommodation: {
            name: 'Hôtel design en pleine nature dans le Sud (2 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre panoramique',
            estimatedNightEur: 245,
            note: 'Table gastronomique locale sur place'
          }
        },
        {
          dayNumber: 8,
          title: 'Plages noires, Macareux & Show de lave à Vík',
          locationName: 'Vík í Mýrdal',
          coordinates: { lat: 63.4186, lng: -19.0060 },
          travelTime: '1h00 (70 km)',
          activities: [
            'Point de vue panoramique de Dyrhólaey (oiseaux marins)',
            'Expérience Icelandic Lava Show à Vík : vraie coulée de lave en fusion en toute sécurité'
          ],
          logisticsTip: 'Arrêtez-vous à la boutique de laine Icewear et à la micro-brasserie locale Smiðjan Brugghús.',
          accommodation: {
            name: 'Hôtel design dans le Sud (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chambre panoramique',
            estimatedNightEur: 245,
            note: ''
          }
        },
        {
          dayNumber: 9,
          title: 'Côte de Reykjanes & Dernier bain géothermal',
          locationName: 'Grindavík / Keflavík',
          coordinates: { lat: 63.9985, lng: -22.5567 },
          travelTime: '2h15 (175 km)',
          activities: [
            'Village côtier d\'Eyrarbakki et ses maisons historiques colorées',
            'Bain final au Blue Lagoon ou promenade paisible sur les falaises de Garður'
          ],
          logisticsTip: 'Dormir près de Keflavík la dernière nuit rend le matin du départ totalement serein.',
          accommodation: {
            name: 'Hôtel confortable près de Keflavík',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre confort',
            estimatedNightEur: 210,
            note: 'À 10 min de l\'aéroport'
          }
        },
        {
          dayNumber: 10,
          title: 'Petit-déjeuner tranquille & Vol retour',
          locationName: 'Aéroport de Keflavík (KEF)',
          coordinates: { lat: 63.9850, lng: -22.6056 },
          travelTime: '15 min (10 km)',
          activities: [
            'Restitution sereine du véhicule et embarquement vers votre aéroport de départ'
          ],
          logisticsTip: 'Profitez du Duty-Free de Keflavík pour les spécialités (sel de lave, chocolat Omnom).',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    }
  ],
  checklist: [
    {
      category: 'Documents & Conduite',
      items: [
        'Carte d\'identité ou passeport valide (espace Schengen)',
        'Permis de conduire + carte bancaire de CRÉDIT (pas débit seul) pour la caution voiture',
        'Carte Européenne d\'Assurance Maladie (CEAM) gratuite'
      ]
    },
    {
      category: 'Vêtements & Météo (Système 3 couches)',
      items: [
        'Veste imperméable & coupe-vent à capuche (indispensable même en été)',
        'Polaire chaude, bonnet léger et gants fins',
        'Chaussures de randonnée imperméables déjà faites',
        'Maillot de bain + serviette microfibre (sources chaudes chaque jour !)'
      ]
    },
    {
      category: 'Logistique & Applications utiles',
      items: [
        'Masque de nuit pour dormir pendant le soleil de minuit',
        'Applications installées : SafeTravel.is, Vedur.is (météo) et Parka (parkings)',
        'Gourde réutilisable (l\'eau du robinet islandaise est l\'une des plus pures au monde)'
      ]
    }
  ]
};

/* ==========================================================================
   DATASET 2 : COSTA RICA (Multi-destinations Open-Jaw SJO → LIR)
   ========================================================================== */
const COSTA_RICA_BASE_PLAN = {
  destination: 'Costa Rica',
  seasonSummary: {
    periodLabel: 'Saison sèche & Verano (Décembre – Avril)',
    avgTempC: '24°C – 31°C (18°C en altitude)',
    weatherSummary: 'Ensoleillement généreux sur la côte Pacifique, brume tropicale fraîche à Monteverde et averses courtes sur le versant Caraïbe.',
    crowdLevel: 'Haute de janvier à mars — réserver lodges & parcs tôt'
  },
  circuits: [
    {
      id: 'cr-classique',
      style: 'Classique / Incontournable',
      title: 'Volcans, Forêt de Nuages & Plages du Pacifique (Open-Jaw)',
      tagline: 'Optimisé en multi-destinations (Arrivée San José SJO, Départ Liberia LIR) pour éviter 5 heures de route retour !',
      highlights: [
        'Canaux sauvages de Tortuguero (singes, caïmans, toucans)',
        'Volcan Arenal, ponts suspendus et sources thermales naturelles',
        'Forêt de nuages de Monteverde & observation du quetzal',
        'Fin de séjour balnéaire sur les plages dorées du Guanacaste'
      ],
      totalDistanceKm: 840,
      pace: 'Équilibré',
      weatherBadge: '27°C moy. • Soleil & tropical',
      flightPlan: {
        isOpenJaw: true,
        arrivalAirport: { iata: 'SJO', name: 'Juan Santamaría', city: 'San José' },
        departureAirport: { iata: 'LIR', name: 'Daniel Oduber Quirós', city: 'Liberia (Guanacaste)' },
        airlines: ['Air France', 'Iberia', 'KLM', 'Lufthansa', 'United Airlines'],
        typicalStops: 'Direct (CDG → SJO) ou 1 escale',
        avgFlightDuration: '11h30 à 15h00',
        estimatedPricePerPersonEur: { min: 680, max: 1050 },
        bookingTip: 'Un billet multi-destinations (Open-Jaw SJO / LIR) coûte souvent le même prix qu\'un A/R San José et fait gagner une journée entière de trajet.'
      },
      budgetEstimateEur: {
        flightsTotal: 1730,
        accommodationTotal: 1780,
        localTransportTotal: 690,
        activitiesAndFoodTotal: 1020,
        grandTotal: 5220
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée à San José & Vallée Centrale',
          locationName: 'Alajuela / San José',
          coordinates: { lat: 9.9981, lng: -84.2041 },
          travelTime: '20 min (10 km)',
          activities: [
            'Accueil à l\'aéroport Juan Santamaría (SJO) et installation au calme près des plantations de café',
            'Repos après le vol transatlantique et premier dîner typique (Casado)'
          ],
          logisticsTip: 'Ne louez le 4x4 qu\'après Tortuguero si vous y allez en transfert bateau/navette : vous économisez 2 jours de location.',
          accommodation: {
            name: 'Hôtel de charme dans un jardin tropical à Alajuela',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre jardin',
            estimatedNightEur: 140,
            note: 'À 15 min de SJO'
          }
        },
        {
          dayNumber: 2,
          title: 'Navigation vers Tortuguero, la « petite Amazonie »',
          locationName: 'Tortuguero',
          coordinates: { lat: 10.5436, lng: -83.5025 },
          travelTime: '3h route + 1h15 bateau',
          activities: [
            'Traversée du parc Braulio Carrillo puis embarquement à La Pavona sur la rivière',
            'Découverte du village caribéen sans voiture de Tortuguero',
            'Balade au coucher du soleil le long de la plage sauvage'
          ],
          logisticsTip: 'Limitez vos bagages à 12 kg/pers pour le bateau (le reste reste sécurisé au bureau du lodge).',
          accommodation: {
            name: 'Écolodge au bord des canaux de Tortuguero (2 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow nature',
            estimatedNightEur: 195,
            note: 'Pension complète souvent incluse'
          }
        },
        {
          dayNumber: 3,
          title: 'Safari en barque silencieuse dans les canaux de Tortuguero',
          locationName: 'Parc National Tortuguero',
          coordinates: { lat: 10.5250, lng: -83.5100 },
          travelTime: 'Sur place (bateau)',
          activities: [
            'Excursion matinale en canoë électrique : singes hurleurs, paresseux, toucans et caïmans',
            'Sentier Jaguar en forêt tropicale et détente au bord de la piscine du lodge'
          ],
          logisticsTip: 'Partez dès 6h00 du matin : c\'est le moment où la faune est la plus active.',
          accommodation: {
            name: 'Écolodge au bord des canaux (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow nature',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 4,
          title: 'Prise du SUV 4x4 & Route vers le Volcan Arenal',
          locationName: 'La Fortuna (Arenal)',
          coordinates: { lat: 10.4678, lng: -84.6427 },
          travelTime: '3h15 (155 km)',
          activities: [
            'Récupération du 4x4 à Guápiles et route à travers les plantations d\'ananas et bananes',
            'Première vue sur le cône parfait du volcan Arenal',
            'Soirée dans les sources chaudes volcaniques naturelles (Ecotermales ou Tabacón)'
          ],
          logisticsTip: 'Évitez toujours de conduire de nuit au Costa Rica (nuit à 17h45 toute l\'année).',
          accommodation: {
            name: 'Lodge avec vue directe sur le volcan Arenal (2 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow vue volcan',
            estimatedNightEur: 185,
            note: 'Jardins fréquentés par les colibris'
          }
        },
        {
          dayNumber: 5,
          title: 'Ponts suspendus d\'Arenal & Cascade de La Fortuna',
          locationName: 'Parc National Volcan Arenal',
          coordinates: { lat: 10.4626, lng: -84.7032 },
          travelTime: '30 min (25 km)',
          activities: [
            'Marche à la cime des arbres sur les ponts suspendus de Mistico Park avec guide naturaliste',
            'Randonnée sur les anciennes coulées de lave de 1968',
            'Baignade fraîche au pied de la cascade de La Fortuna (70 m)'
          ],
          logisticsTip: 'Un guide avec longue-vue multiplie par 5 vos chances d\'observer paresseux et grenouilles rainettes.',
          accommodation: {
            name: 'Lodge vue volcan Arenal (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow vue volcan',
            estimatedNightEur: 185,
            note: ''
          }
        },
        {
          dayNumber: 6,
          title: 'Rivière bleu céleste du Río Celeste (Parc Tenorio)',
          locationName: 'Bijagua / Tenorio',
          coordinates: { lat: 10.7042, lng: -84.9912 },
          travelTime: '1h45 (85 km)',
          activities: [
            'Randonnée dans la forêt primaire jusqu\'à la cascade bleu turquoise irréelle du Río Celeste',
            'Observation des tapirs ou paresseux dans les réserves familiales de Bijagua'
          ],
          logisticsTip: 'Achetez impérativement les billets du Parc Tenorio à l\'avance sur le portail officiel SINAC.',
          accommodation: {
            name: 'Écolodge paisible dans les collines de Bijagua',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chalet forêt',
            estimatedNightEur: 165,
            note: 'Excellent accueil local'
          }
        },
        {
          dayNumber: 7,
          title: 'Montée vers la Forêt de Nuages de Monteverde',
          locationName: 'Monteverde / Santa Elena',
          coordinates: { lat: 10.3016, lng: -84.8255 },
          travelTime: '2h45 (115 km)',
          activities: [
            'Route panoramique autour du lac Arenal jusqu\'aux sommets frais de Monteverde',
            'Visite d\'une ferme familiale de café et de cacao (dégustation artisanale)',
            'Balade nocturne guidée (kinkajous, grenouilles, insectes tropicaux)'
          ],
          logisticsTip: 'La température descend à 16°C le soir à Monteverde : gardez un pull et un coupe-vent sous la main.',
          accommodation: {
            name: 'Hôtel de charme en bois dans la forêt de nuages (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre forêt',
            estimatedNightEur: 170,
            note: ''
          }
        },
        {
          dayNumber: 8,
          title: 'Réserve de Monteverde, Quetzals & Tyroliennes',
          locationName: 'Réserve Curi-Cancha / Monteverde',
          coordinates: { lat: 10.3025, lng: -84.7945 },
          travelTime: '20 min',
          activities: [
            'Marche matinale dans la réserve privée Curi-Cancha (moins fréquentée, idéale pour le quetzal resplendissant)',
            'Après-midi sensations douces ou sportives : tyroliennes au-dessus de la canopée ou jardin de colibris'
          ],
          logisticsTip: 'Curi-Cancha limite le nombre de visiteurs par créneau : réservez 2 semaines avant.',
          accommodation: {
            name: 'Hôtel de charme à Monteverde (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre forêt',
            estimatedNightEur: 170,
            note: ''
          }
        },
        {
          dayNumber: 9,
          title: 'Descente vers la Côte Pacifique & Plages du Guanacaste',
          locationName: 'Sámara / Carrillo',
          coordinates: { lat: 9.8816, lng: -85.5276 },
          travelTime: '3h30 (170 km)',
          activities: [
            'Changement radical de décor : des montagnes brumeuses aux cocotiers du Pacifique',
            'Première baignade dans la baie calme et protégée de Playa Sámara'
          ],
          logisticsTip: 'Playa Sámara est l\'une des plages les plus sûres et familiales du Costa Rica (peu de courant).',
          accommodation: {
            name: 'Hôtel boutique ou villa proche plage à Sámara (3 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite tropicale',
            estimatedNightEur: 180,
            note: 'Piscine et plage accessible à pied'
          }
        },
        {
          dayNumber: 10,
          title: 'Plage paradisiaque de Playa Carrillo & Kayak vers Isla Chora',
          locationName: 'Playa Carrillo',
          coordinates: { lat: 9.8669, lng: -85.4892 },
          travelTime: '15 min (10 km)',
          activities: [
            'Sortie kayak + snorkeling vers l\'îlot désert d\'Isla Chora (poissons tropicaux)',
            'Farniente sous les palmiers de Playa Carrillo, plage vierge de toute construction'
          ],
          logisticsTip: 'Prévoyez de la crème solaire minérale respectueuse des récifs coralliens.',
          accommodation: {
            name: 'Hôtel boutique proche plage à Sámara (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite tropicale',
            estimatedNightEur: 180,
            note: ''
          }
        },
        {
          dayNumber: 11,
          title: 'Surf doux, Dauphins & Dernier coucher de soleil Pacifique',
          locationName: 'Sámara / Nosara',
          coordinates: { lat: 9.9300, lng: -85.6500 },
          travelTime: '45 min (option Nosara)',
          activities: [
            'Cours de surf initiation ou sortie bateau dauphins & baleines (selon saison)',
            'Dîner les pieds dans le sable pour fêter la fin du voyage (Pura Vida !)'
          ],
          logisticsTip: 'Vérifiez l\'horaire du vol depuis Liberia (LIR) : comptez 2h de route depuis Sámara.',
          accommodation: {
            name: 'Hôtel boutique proche plage à Sámara (3e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite tropicale',
            estimatedNightEur: 180,
            note: ''
          }
        },
        {
          dayNumber: 12,
          title: 'Route vers l\'aéroport de Liberia (LIR) & Vol retour',
          locationName: 'Aéroport de Liberia (LIR)',
          coordinates: { lat: 10.5933, lng: -85.5444 },
          travelTime: '2h00 (115 km)',
          activities: [
            'Route fluide sur goudron jusqu\'à Liberia (Guanacaste)',
            'Restitution du 4x4 à l\'aéroport LIR et vol retour direct ou avec escale'
          ],
          logisticsTip: 'Grâce à l\'arrivée SJO et au retour LIR, vous économisez plus de 3 heures de trajet ce dernier jour.',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    },
    {
      id: 'cr-nature',
      style: 'Nature & Hors des sentiers battus',
      title: 'Péninsule d\'Osa, Corcovado & Côte Caraïbe Sauvage',
      tagline: 'Immersion totale dans 2,5 % de la biodiversité mondiale, entre jungle primaire du Corcovado et vallées secrètes.',
      highlights: [
        'Parc National du Corcovado (la forêt la plus riche en faune d\'Amérique centrale)',
        'Snorkeling à Isla del Caño (tortues marines, raies et requins de récif)',
        'Vallée brumeuse de San Gerardo de Dota (paradis des quetzals)',
        'Hébergements en écolodges engagés loin des grandes stations'
      ],
      totalDistanceKm: 1040,
      pace: 'Soutenu',
      weatherBadge: '26°C – 31°C • Jungle humide',
      flightPlan: {
        isOpenJaw: false,
        arrivalAirport: { iata: 'SJO', name: 'Juan Santamaría', city: 'San José' },
        departureAirport: { iata: 'SJO', name: 'Juan Santamaría', city: 'San José' },
        airlines: ['Air France', 'Iberia', 'KLM', 'Lufthansa'],
        typicalStops: 'Direct (CDG) ou 1 escale',
        avgFlightDuration: '11h30 à 14h30',
        estimatedPricePerPersonEur: { min: 650, max: 990 },
        bookingTip: 'Pour réduire la route vers le Corcovado, un vol domestique Sansa (45 min) relie San José à Drake Bay.'
      },
      budgetEstimateEur: {
        flightsTotal: 1640,
        accommodationTotal: 1920,
        localTransportTotal: 780,
        activitiesAndFoodTotal: 1240,
        grandTotal: 5580
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée à San José & Vallée d\'Orosi',
          locationName: 'Vallée d\'Orosi',
          coordinates: { lat: 9.7966, lng: -83.8544 },
          travelTime: '1h30 (55 km)',
          activities: [
            'Prise du 4x4 et route vers la vallée verdoyante d\'Orosi',
            'Découverte de l\'église coloniale et des sources chaudes locales'
          ],
          logisticsTip: 'Excellent point de départ au sud-est de San José pour éviter les embouteillages le lendemain.',
          accommodation: {
            name: 'Écolodge familial dans la vallée d\'Orosi',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow vallée',
            estimatedNightEur: 145,
            note: ''
          }
        },
        {
          dayNumber: 2,
          title: 'San Gerardo de Dota & Quête du Quetzal',
          locationName: 'San Gerardo de Dota',
          coordinates: { lat: 9.5528, lng: -83.8069 },
          travelTime: '2h15 (85 km)',
          activities: [
            'Descente spectaculaire dans la vallée montagnarde de San Gerardo (2200 m)',
            'Balade le long de la rivière Savegre et observation des colibris'
          ],
          logisticsTip: 'Nuits fraîches (10–12°C) : prévoyez polaire et chaussettes chaudes.',
          accommodation: {
            name: 'Lodge de montagne au bord de la rivière Savegre',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chalet bois',
            estimatedNightEur: 170,
            note: 'Randonnée quetzal au lever du jour incluse ou sur place'
          }
        },
        {
          dayNumber: 3,
          title: 'Descente vers Uvita & Parc Marin Ballena',
          locationName: 'Uvita (Costa Ballena)',
          coordinates: { lat: 9.1636, lng: -83.7376 },
          travelTime: '2h30 (110 km)',
          activities: [
            'Observation du quetzal à l\'aube avant de descendre vers l\'océan Pacifique',
            'Marche à marée basse sur la langue de sable en forme de queue de baleine à Uvita'
          ],
          logisticsTip: 'Vérifiez impérativement les horaires des marées pour marcher sur la « Queue de Baleine ».',
          accommodation: {
            name: 'Lodge perché entre jungle et océan à Uvita (2 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Villa jungle',
            estimatedNightEur: 180,
            note: ''
          }
        },
        {
          dayNumber: 4,
          title: 'Cascades de Nauyaca & Mangroves',
          locationName: 'Uvita / Dominical',
          coordinates: { lat: 9.2662, lng: -83.8225 },
          travelTime: '45 min',
          activities: [
            'Randonnée vers les impressionnantes chutes doubles de Nauyaca (baignade dans la vasque)',
            'Après-midi plage sauvage à Playa Ventanas et ses grottes marines'
          ],
          logisticsTip: 'Partez tôt pour profiter de Nauyaca au frais avant midi.',
          accommodation: {
            name: 'Lodge jungle & océan à Uvita (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Villa jungle',
            estimatedNightEur: 180,
            note: ''
          }
        },
        {
          dayNumber: 5,
          title: 'Cap sur Drake Bay en bateau par la mangrove de Sierpe',
          locationName: 'Bahía Drake (Osa)',
          coordinates: { lat: 8.6908, lng: -83.6682 },
          travelTime: '1h30 route + 1h bateau',
          activities: [
            'Stationnement sécurisé du 4x4 à Sierpe et embarquement à travers la plus grande mangrove du pays',
            'Arrivée magique sur la plage sauvage de Drake Bay'
          ],
          logisticsTip: 'Portez des sandales d\'eau : le débarquement à Drake Bay se fait directement les pieds dans les vagues.',
          accommodation: {
            name: 'Écolodge face à l\'océan à Drake Bay (3 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow océan',
            estimatedNightEur: 225,
            note: 'Demi-pension ou pension complète recommandée'
          }
        },
        {
          dayNumber: 6,
          title: 'Journée inoubliable au Parc National du Corcovado (Sirena)',
          locationName: 'Station Sirena — Corcovado',
          coordinates: { lat: 8.4804, lng: -83.5903 },
          travelTime: '1h15 bateau A/R',
          activities: [
            'Expédition guidée obligatoire dans la forêt primaire de Sirena',
            'Observation fréquente de tapirs, 4 espèces de singes, aras rouges, fourmiliers et pécaris'
          ],
          logisticsTip: 'Réservez votre permis Corcovado + guide certifié 2 à 3 mois avant : le quota journalier est très strict.',
          accommodation: {
            name: 'Écolodge à Drake Bay (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow océan',
            estimatedNightEur: 225,
            note: ''
          }
        },
        {
          dayNumber: 7,
          title: 'Snorkeling à la Réserve Marine d\'Isla del Caño',
          locationName: 'Isla del Caño',
          coordinates: { lat: 8.7056, lng: -83.8789 },
          travelTime: '45 min bateau',
          activities: [
            'Deux sessions de snorkeling encadrées autour de l\'île (tortues, raies aigles, bancs de poissons)',
            'Observation de dauphins ou baleines pendant la traversée'
          ],
          logisticsTip: 'Prenez un t-shirt anti-UV à manches longues pour le snorkeling.',
          accommodation: {
            name: 'Écolodge à Drake Bay (3e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow océan',
            estimatedNightEur: 225,
            note: ''
          }
        },
        {
          dayNumber: 8,
          title: 'Retour vers Manuel Antonio / Quepos & Plages tropicales',
          locationName: 'Quepos / Manuel Antonio',
          coordinates: { lat: 9.3923, lng: -84.1369 },
          travelTime: '1h bateau + 2h30 route',
          activities: [
            'Navigation retour à Sierpe, reprise du 4x4 et remontée côtière',
            'Détente en fin d\'après-midi sur la plage sauvage de Playa Biesanz'
          ],
          logisticsTip: 'Attention : le parc Manuel Antonio est fermé tous les mardis.',
          accommodation: {
            name: 'Hôtel nature proche de Manuel Antonio (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre jungle',
            estimatedNightEur: 185,
            note: ''
          }
        },
        {
          dayNumber: 9,
          title: 'Parc Manuel Antonio ou Kayak dans la mangrove d\'Isla Damas',
          locationName: 'Manuel Antonio',
          coordinates: { lat: 9.3840, lng: -84.1422 },
          travelTime: '15 min',
          activities: [
            'Matinée dans les criques turquoise du parc Manuel Antonio (capucins et paresseux)',
            'Option calme : balade en kayak dans la mangrove d\'Isla Damas'
          ],
          logisticsTip: 'Aucun plastique à usage unique ni nourriture n\'est autorisé à l\'entrée du parc.',
          accommodation: {
            name: 'Hôtel nature proche de Manuel Antonio (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre jungle',
            estimatedNightEur: 185,
            note: ''
          }
        },
        {
          dayNumber: 10,
          title: 'Pont aux crocodiles de Tárcoles & Volcan Poás',
          locationName: 'Poás / Alajuela',
          coordinates: { lat: 10.1978, lng: -84.2306 },
          travelTime: '3h15 (175 km)',
          activities: [
            'Arrêt spectaculaire sur le pont du Río Tárcoles (crocodiles géants)',
            'Installation dans les collines fraîches près du volcan Poás'
          ],
          logisticsTip: 'Dormir près du volcan Poás permet d\'accéder au cratère dès 8h00 avant les nuages.',
          accommodation: {
            name: 'Lodge de montagne près du Volcan Poás',
            type: 'Lodge / Écolodge',
            roomConfig: 'Chalet montagne',
            estimatedNightEur: 165,
            note: ''
          }
        },
        {
          dayNumber: 11,
          title: 'Cratère du Volcan Poás & Cascades de La Paz',
          locationName: 'Alajuela',
          coordinates: { lat: 10.2032, lng: -84.1604 },
          travelTime: '1h15 (55 km)',
          activities: [
            'Découverte du cratère acide fumant du volcan Poás (billet horodaté SINAC)',
            'Visite des jardins de cascades La Paz Waterfall Gardens et dernier dîner tico'
          ],
          logisticsTip: 'Le créneau 8h00–9h00 offre la meilleure visibilité sur la lagune du cratère.',
          accommodation: {
            name: 'Hôtel de charme à Alajuela (proche SJO)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Chambre confort',
            estimatedNightEur: 145,
            note: ''
          }
        },
        {
          dayNumber: 12,
          title: 'Achats de café local & Vol retour depuis San José (SJO)',
          locationName: 'Aéroport de San José (SJO)',
          coordinates: { lat: 9.9939, lng: -84.2088 },
          travelTime: '20 min (12 km)',
          activities: [
            'Restitution du 4x4 et vol retour vers la France'
          ],
          logisticsTip: 'Prévoyez 3h d\'avance à SJO pour la restitution du véhicule et les contrôles.',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    },
    {
      id: 'cr-detente',
      style: 'Détente & Culture',
      title: 'Sources Thermales d\'Arenal, Café & Plages Secrètes du Nicoya',
      tagline: 'Un voyage « Pura Vida » sans changement d\'hôtel incessant : 3 étapes majeures de 3 à 4 nuits, bien-être et découvertes locales.',
      highlights: [
        'Seulement 3 hébergements pour profiter pleinement de chaque lieu',
        'Rencontres culturelles : café de spécialité, chocolat artisanal et cuisine locale',
        'Sources thermales naturelles face au volcan Arenal',
        '4 nuits de détente sur les plages préservées de la péninsule de Nicoya'
      ],
      totalDistanceKm: 620,
      pace: 'Tranquille',
      weatherBadge: '26°C – 31°C • Ensoleillé',
      flightPlan: {
        isOpenJaw: true,
        arrivalAirport: { iata: 'SJO', name: 'Juan Santamaría', city: 'San José' },
        departureAirport: { iata: 'LIR', name: 'Daniel Oduber Quirós', city: 'Liberia (Guanacaste)' },
        airlines: ['Air France', 'Iberia', 'KLM', 'Lufthansa', 'United Airlines'],
        typicalStops: 'Direct (CDG → SJO) ou 1 escale',
        avgFlightDuration: '11h30 à 15h00',
        estimatedPricePerPersonEur: { min: 680, max: 1050 },
        bookingTip: 'L\'arrivée à San José (SJO) et le départ de Liberia (LIR) réduisent la route à 3 courtes étapes très confortables.'
      },
      budgetEstimateEur: {
        flightsTotal: 1730,
        accommodationTotal: 2040,
        localTransportTotal: 590,
        activitiesAndFoodTotal: 1050,
        grandTotal: 5410
      },
      days: [
        {
          dayNumber: 1,
          title: 'Arrivée à San José & Plantation de café historique',
          locationName: 'Vallée Centrale (Heredia)',
          coordinates: { lat: 10.0361, lng: -84.1165 },
          travelTime: '30 min (18 km)',
          activities: [
            'Installation dans une finca de café entourée de jardins',
            'Repos au bord de la piscine et coucher de soleil sur la vallée'
          ],
          logisticsTip: 'Idéal pour absorber le décalage horaire (7h en hiver) tout en douceur.',
          accommodation: {
            name: 'Finca boutique de café près de Heredia (2 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite caféière',
            estimatedNightEur: 185,
            note: ''
          }
        },
        {
          dayNumber: 2,
          title: 'Culture du café, Artisanat de Sarchí & Volcan Poás',
          locationName: 'Sarchí / Poás',
          coordinates: { lat: 10.0897, lng: -84.3478 },
          travelTime: '1h30 cumulées',
          activities: [
            'Visite matinale du cratère du Poás et dégustation de café grand cru',
            'Découverte des charrettes peintes traditionnelles (UNESCO) à Sarchí'
          ],
          logisticsTip: 'Sarchí est le meilleur endroit du pays pour des souvenirs artisanaux authentiques en bois.',
          accommodation: {
            name: 'Finca boutique de café (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite caféière',
            estimatedNightEur: 185,
            note: ''
          }
        },
        {
          dayNumber: 3,
          title: 'Route douce vers le Volcan Arenal & Thermes',
          locationName: 'La Fortuna (Arenal)',
          coordinates: { lat: 10.4678, lng: -84.6427 },
          travelTime: '2h45 (130 km)',
          activities: [
            'Arrivée à La Fortuna et installation pour 4 nuits au calme',
            'Premier bain relaxant dans les rivières thermales chaudes en soirée'
          ],
          logisticsTip: 'Poser ses valises 4 nuits ici permet d\'alterner matinées nature et après-midis spa/piscine.',
          accommodation: {
            name: 'Resort écologique avec thermes privés à Arenal (4 nuits)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow confort',
            estimatedNightEur: 215,
            note: 'Accès illimité aux bassins thermaux'
          }
        },
        {
          dayNumber: 4,
          title: 'Ponts suspendus & Atelier chocolat artisanal',
          locationName: 'Arenal',
          coordinates: { lat: 10.4830, lng: -84.7495 },
          travelTime: '25 min',
          activities: [
            'Balade accessible sur les ponts suspendus de Mistico Park',
            'Atelier « de la fève à la tablette » dans une cacaoyère locale (gourmand et ludique)'
          ],
          logisticsTip: 'Activité idéale pour les familles comme pour les amateurs de gastronomie.',
          accommodation: {
            name: 'Resort écologique à Arenal (2e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow confort',
            estimatedNightEur: 215,
            note: ''
          }
        },
        {
          dayNumber: 5,
          title: 'Balade sur le Lac Arenal & Observation des paresseux',
          locationName: 'Lac Arenal',
          coordinates: { lat: 10.5120, lng: -84.8200 },
          travelTime: '20 min',
          activities: [
            'Sentier plat du Sloth\'s Territory pour observer les paresseux dans leur habitat naturel',
            'Croisière calme au coucher du soleil sur le lac Arenal'
          ],
          logisticsTip: 'L\'après-midi reste entièrement libre pour profiter des sources thermales.',
          accommodation: {
            name: 'Resort écologique à Arenal (3e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow confort',
            estimatedNightEur: 215,
            note: ''
          }
        },
        {
          dayNumber: 6,
          title: 'Excursion à la journée au Río Celeste ou Cours de cuisine tica',
          locationName: 'Arenal / Bijagua',
          coordinates: { lat: 10.7042, lng: -84.9912 },
          travelTime: '1h30 (option)',
          activities: [
            'Au choix : découverte du Río Celeste bleu lagon ou cours de cuisine costaricienne chez l\'habitant',
            'Dîner gastronomique à La Fortuna'
          ],
          logisticsTip: 'Les marchés fermiers locaux proposent des fruits exotiques incroyables (maracuja, mangoustan, ananas).',
          accommodation: {
            name: 'Resort écologique à Arenal (4e nuit)',
            type: 'Lodge / Écolodge',
            roomConfig: 'Bungalow confort',
            estimatedNightEur: 215,
            note: ''
          }
        },
        {
          dayNumber: 7,
          title: 'Cap vers la Péninsule de Nicoya (Zone Bleue de longévité)',
          locationName: 'Playa Sámara / Nosara',
          coordinates: { lat: 9.8816, lng: -85.5276 },
          travelTime: '3h45 (210 km)',
          activities: [
            'Traversée du pont de l\'Amitié vers la péninsule de Nicoya, l\'une des 5 « Zones Bleues » mondiales',
            'Installation en bord de mer pour 5 nuits de vraie déconnexion'
          ],
          logisticsTip: 'Arrêtez-vous déjeuner en route dans un « soda » (petit restaurant familial typique).',
          accommodation: {
            name: 'Hôtel boutique de charme pieds dans le sable (5 nuits)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite océan',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 8,
          title: 'Farniente à Playa Carrillo & Massages sous les palmiers',
          locationName: 'Playa Carrillo',
          coordinates: { lat: 9.8669, lng: -85.4892 },
          travelTime: '15 min',
          activities: [
            'Matinée baignade dans les eaux chaudes (28°C) de Playa Carrillo',
            'Séance yoga face à la mer ou massage relaxant en fin de journée'
          ],
          logisticsTip: 'Privilégiez la plage le matin et dès 15h30 pour éviter le soleil zénithal.',
          accommodation: {
            name: 'Hôtel boutique pieds dans le sable (2e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite océan',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 9,
          title: 'Village artisanal de Guaitil (Poterie Chorotega) & Plage',
          locationName: 'Guaitil / Nicoya',
          coordinates: { lat: 10.2205, lng: -85.5023 },
          travelTime: '1h10 A/R',
          activities: [
            'Rencontre avec les artisans potiers de Guaitil perpétuant le savoir-faire précolombien Chorotega',
            'Retour à la plage pour un verre de jus naturel (batido) au coucher du soleil'
          ],
          logisticsTip: 'Les poteries sont cuites au feu de bois selon une tradition vieille de plus de 800 ans.',
          accommodation: {
            name: 'Hôtel boutique pieds dans le sable (3e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite océan',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 10,
          title: 'Catamaran au coucher du soleil & Snorkeling',
          locationName: 'Baie de Sámara',
          coordinates: { lat: 9.8720, lng: -85.5350 },
          travelTime: 'Sur place',
          activities: [
            'Matinée libre au village et marché artisanal',
            'Navigation douce en catamaran l\'après-midi avec baignade en crique et apéritif face au soleil couchant'
          ],
          logisticsTip: 'Souvent ponctué par la visite de dauphins jouant à l\'étrave du bateau.',
          accommodation: {
            name: 'Hôtel boutique pieds dans le sable (4e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite océan',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 11,
          title: 'Dernière journée Pura Vida au bord du Pacifique',
          locationName: 'Playa Sámara',
          coordinates: { lat: 9.8816, lng: -85.5276 },
          travelTime: 'Sur place',
          activities: [
            'Balade matinale sur le sable, lecture en hamac et dernier bain',
            'Dîner d\'adieu face aux vagues (ceviche frais et poisson grillé)'
          ],
          logisticsTip: 'Préparez sereinement vos valises en soirée avant le transfert vers Liberia.',
          accommodation: {
            name: 'Hôtel boutique pieds dans le sable (5e nuit)',
            type: 'Hôtel confort / charme',
            roomConfig: 'Suite océan',
            estimatedNightEur: 195,
            note: ''
          }
        },
        {
          dayNumber: 12,
          title: 'Transfert paisible vers Liberia (LIR) & Vol retour',
          locationName: 'Aéroport de Liberia (LIR)',
          coordinates: { lat: 10.5933, lng: -85.5444 },
          travelTime: '2h00 (115 km)',
          activities: [
            'Restitution du véhicule à l\'aéroport international de Liberia (LIR) et vol retour'
          ],
          logisticsTip: 'Aéroport moderne, fluide et à taille humaine pour un départ sans stress.',
          accommodation: {
            name: 'Fin du séjour',
            type: 'Vol retour',
            roomConfig: '—',
            estimatedNightEur: 0,
            note: ''
          }
        }
      ]
    }
  ],
  checklist: [
    {
      category: 'Documents & Santé',
      items: [
        'Passeport valide (au moins 6 mois après le retour recommandé) + billet retour imprimé',
        'Permis de conduire national (valable 90 jours au Costa Rica)',
        'Répulsif anti-moustiques tropicaux (DEET ou Icaridine) et crème solaire respectueuse des coraux'
      ]
    },
    {
      category: 'Équipement Tropical & Montagne',
      items: [
        'Vêtements légers respirants + 1 polaire et poncho léger pour Monteverde / Tortuguero',
        'Chaussures fermées de marche (sentiers boueux) + sandales d\'eau',
        'Jumelles compactes pour observer paresseux, singes et toucans dans la canopée'
      ]
    },
    {
      category: 'Logistique & Réservations Clés',
      items: [
        'Billets parcs nationaux achetés en avance sur le site officiel SINAC (Tenorio, Corcovado, Manuel Antonio)',
        'Adaptateur prise électrique type A/B (identique USA)',
        'Cartes hors-ligne (Waze / Google Maps) téléchargées pour la navigation routière'
      ]
    }
  ]
};

/**
 * Retourne un plan de démonstration adapté aux critères de l'utilisateur.
 * Match automatique sur Islande ou Costa Rica ; sinon retourne l'exemple demandé ou Islande par défaut
 * avec un drapeau `isFallback` pour informer l'utilisateur proprement.
 */
export function getDemoPlanForCriteria(criteria, forcedDemoKey = null) {
  const normDest = normalizeText(criteria.destination);

  let selectedKey = forcedDemoKey;
  let isFallback = false;

  if (!selectedKey) {
    if (normDest.includes('costa') || normDest.includes('rica')) {
      selectedKey = 'costa_rica';
    } else if (normDest.includes('island') || normDest.includes('iceland')) {
      selectedKey = 'islande';
    } else {
      selectedKey = 'islande';
      isFallback = Boolean(normDest);
    }
  }

  const basePlan = selectedKey === 'costa_rica' ? COSTA_RICA_BASE_PLAN : ICELAND_BASE_PLAN;
  const plan = adaptDemoPlan(basePlan, criteria, selectedKey);

  return {
    plan,
    demoKey: selectedKey,
    isFallback,
    requestedDestination: criteria.destination
  };
}
