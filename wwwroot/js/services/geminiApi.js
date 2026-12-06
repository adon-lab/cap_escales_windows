/**
 * Moteur de préparation des demandes multi-IA (Gemini, ChatGPT, Claude, Mistral, Perplexity, Copilot)
 * et d'import / fusion des réponses de voyage (création complète ou modification ciblée).
 */

import { formatDateFr, formatTravelersSummary } from '../utils/formatters.js';
import { validateAndNormalizePlan } from '../utils/validators.js';

/**
 * Construit une demande riche et précise en français pour générer 3 circuits distincts,
 * adaptée au mode de transport choisi (Avion, Train, Voiture, Croisière ou Mixte).
 */
function buildTravelPrompt(criteria) {
  const travelersDesc = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const budgetCapText = criteria.budgetCapEur
    ? `avec un plafond cible d'environ ${criteria.budgetCapEur} € pour l'ensemble du groupe`
    : 'sans plafond fixe strict';

  const childrenGuidance =
    criteria.childrenAges.length > 0
      ? `Le groupe inclut des enfants (${criteria.childrenAges.map((a) => `${a} ans`).join(', ')}) : adapte les durées de trajet quotidiennes, propose des activités adaptées à leur âge et précise des configurations de chambres familiales/communicantes ou gîtes adaptés.`
      : 'Groupe composé uniquement d\'adultes.';

  const wishesBlock = criteria.wishes?.trim()
    ? `\n- PRIORITÉS, ENVIES & EXCLUSIONS (Y COMPRIS TOUT CE QUE LES VOYAGEURS NE VEULENT PAS FAIRE — À RESPECTER IMPÉRATIVEMENT) :\n  """${criteria.wishes.trim()}"""`
    : '';

  const majorStopsBlock =
    Array.isArray(criteria.majorStops) && criteria.majorStops.length > 0
      ? `\n- VILLES / ÉTAPES MAJEURES À INCLURE IMPÉRATIVEMENT :\n${criteria.majorStops
          .map((s, idx) => `  ${idx + 1}. ${s.city}${s.days ? ` — EXACTEMENT ${s.days} jour${s.days > 1 ? 's' : ''} sur place` : ' — durée adaptée au circuit'}`)
          .join('\n')}`
      : '';

  const transportMode = criteria.transportMode || 'flight';
  const otherTransportDesc = (criteria.otherTransportDescription || '').trim();
  const selectedPrimary = Array.isArray(criteria.selectedPrimaryTransports) && criteria.selectedPrimaryTransports.length > 0
    ? criteria.selectedPrimaryTransports
    : [transportMode === 'mixed' ? 'flight' : transportMode];
  const hasFlight = selectedPrimary.includes('flight') || transportMode === 'flight';
  const homeCityName = (criteria.homeCity || '').trim();
  const originDisplay = transportMode === 'other'
    ? (otherTransportDesc || 'Selon moyen de transport libre')
    : hasFlight
      ? (criteria.originLabel || criteria.originIata || homeCityName || 'Lyon')
      : (criteria.trainDepartureStation || criteria.carRentalCity || homeCityName || criteria.originLabel || 'Départ');
  const arrivalCityText =
    transportMode === 'car'
      ? criteria.arrivalCity?.trim()
        ? `\n- Ville d'arrivée finale (route) : ${criteria.arrivalCity.trim()} (itinéraire linéaire de ${originDisplay} jusqu'à ${criteria.arrivalCity.trim()})`
        : `\n- Ville d'arrivée finale (route) : ${homeCityName || originDisplay} (boucle aller-retour avec retour complet inclus)`
      : '';

  const nearbyAirportsList =
    Array.isArray(criteria.nearbyAirports) && criteria.nearbyAirports.length > 0
      ? criteria.nearbyAirports.map((a) => `${a.iata} (${a.city}, ~${a.distanceKm} km)`).join(', ')
      : '';

  const scaleNameMap = {
    eco: 'Économique (< 2 000 € / pers.)',
    mid: 'Intermédiaire (2 000 – 3 500 € / pers.)',
    comfort: 'Confort / Supérieur (3 500 – 5 000 € / pers.)',
    luxury: 'Haut de gamme / Luxe (> 5 000 € / pers.)'
  };
  const selectedScales =
    Array.isArray(criteria.organizedBudgetScales) && criteria.organizedBudgetScales.length > 0
      ? criteria.organizedBudgetScales
      : ['eco', 'mid', 'comfort', 'luxury'];
  const organizedScaleText =
    selectedScales.length >= 4
      ? 'Répartis sur TOUTES les gammes de budget (au moins 1–2 économiques < 2 000 €, 2 intermédiaires 2 000–3 500 €, 1–2 confort 3 500–5 000 € et 1 luxe > 5 000 € / pers.)'
      : `Répartis uniquement sur les tranches de budget cochées : ${selectedScales.map((s) => scaleNameMap[s] || s).join(' + ')}`;

  const planningDetailLevel = Math.max(1, Math.min(5, Number(criteria.planningDetailLevel) || 3));
  const planningDetailMap = {
    1: {
      label: '1/5 — Journée libre',
      rule: 'NIVEAU DE DÉTAIL DU PLANNING (1/5 — JOURNÉE LIBRE) : propose uniquement 1 à 2 suggestions très souples par jour sans horaire imposé, en laissant une très grande liberté de flânerie et de repos.'
    },
    2: {
      label: '2/5 — Souple',
      rule: 'NIVEAU DE DÉTAIL DU PLANNING (2/5 — SOUPLE) : propose 2 grandes idées par jour (1 le matin, 1 l\'après-midi) avec de larges plages libres.'
    },
    3: {
      label: '3/5 — Équilibré',
      rule: 'NIVEAU DE DÉTAIL DU PLANNING (3/5 — ÉQUILIBRÉ) : propose 2 à 3 activités ou visites clés par jour avec un bon équilibre entre découvertes et temps libre.'
    },
    4: {
      label: '4/5 — Bien rempli',
      rule: 'NIVEAU DE DÉTAIL DU PLANNING (4/5 — BIEN REMPLI) : propose 4 activités structurées par jour (matin, fin de matinée, après-midi, fin de journée/soir) avec durées conseillées.'
    },
    5: {
      label: '5/5 — Très détaillé (heure par heure)',
      rule: 'NIVEAU DE DÉTAIL DU PLANNING (5/5 — TRÈS DÉTAILLÉ) : rédige un planning COMPLET créneau par créneau avec 4 à 6 entrées par jour dans activities, chacune commençant par une plage horaire précise (ex: "08h30 – 10h30 : ...", "11h00 – 12h30 : ...", "14h00 – 16h30 : ...", "17h30 – 19h00 : ..."), avec temps de visite et conseils d\'enchaînement.'
    }
  };
  const planningDetailMeta = planningDetailMap[planningDetailLevel];

  const localGuideMode = criteria.localGuideMode || 'none';
  const localGuideMap = {
    none: {
      label: 'Sans guide (100 % autonomie)',
      rule: 'GUIDE SUR PLACE : voyage 100 % en autonomie (ne prévois de guide local que si un site naturel ou culturel l\'impose réglementairement).'
    },
    optional: {
      label: 'Guide local sur les visites clés',
      rule: 'GUIDE SUR PLACE : intègre un guide local francophone ou une visite guidée sur les étapes/sites majeurs où un guide apporte une forte plus-value (culture, faune, volcans, quartiers historiques). Indique le nom réel d\'un prestataire/guide/agence locale dans providerName + providerUrl, isPaid: true et le tarif estimé par personne.'
    },
    dedicated: {
      label: 'Guide privé dédié sur place',
      rule: 'GUIDE SUR PLACE : prévois un guide privé francophone (ou guide-chauffeur selon le pays) sur l\'ensemble du séjour ! Précise son accompagnement dans les journées clés, indique des agences ou réseaux de guides locaux réels (ex: Evaneos, guides locaux certifiés, agences réceptives) dans providerName/providerUrl et intègre clairement le coût du guide dans les activités payantes et dans budgetEstimateEur.'
    }
  };
  const localGuideMeta = localGuideMap[localGuideMode] || localGuideMap.none;

  const returnMode = criteria.returnAirportMode || 'auto';
  const returnAirportInstruction =
    returnMode === 'same'
      ? 'CONTRAINTE OBLIGATOIRE AÉROPORT RETOUR : Le vol retour DOIT IMPÉRATIVEMENT repartir du MÊME aéroport que l\'aéroport d\'arrivée (isOpenJaw: false, departureAirport strictement identique à arrivalAirport, itinéraire en boucle revenant à cet aéroport le dernier jour).'
      : returnMode === 'different'
        ? 'CONTRAINTE OBLIGATOIRE AÉROPORT RETOUR : Privilégie un vol multi-destinations / Open-Jaw (isOpenJaw: true) où l\'aéroport du vol retour (departureAirport) est DIFFÉRENT de l\'aéroport d\'arrivée (arrivalAirport) pour optimiser le tracé sans revenir au point d\'arrivée.'
        : 'Choisis librement entre un Aller-Retour classique (même aéroport : isOpenJaw: false) ou un vol multi-destinations (aéroport retour différent : isOpenJaw: true) selon ce qui est le plus pertinent pour chaque circuit.';

  const returnAirportSummaryLine =
    hasFlight
      ? `\n- Aéroport du vol retour : ${returnMode === 'same' ? 'MÊME aéroport que l\'arrivée (Aller-Retour boucle obligatoire)' : returnMode === 'different' ? 'Aéroport DIFFÉRENT de l\'arrivée (Multi-destinations / Open-Jaw privilégié)' : 'Au mieux (Aller-Retour ou Multi-destinations selon le circuit)'}`
      : '';

  const flightStopsMap = {
    any: 'Indifférent (direct ou avec escales)',
    direct: 'Vols directs privilégiés',
    one_stop: 'Vols avec 1 escale acceptés',
    two_plus_stops: 'Vols avec plus d\'1 escale (2+) acceptés pour optimiser le tarif'
  };
  const cabinMap = {
    economy: 'Classe Économique',
    premium_economy: 'Classe Éco Premium',
    business: 'Classe Affaires (Business)',
    first: 'Première Classe (First)'
  };
  const flightPrefsLine =
    hasFlight
      ? `\n- Préférences de vol : ${flightStopsMap[criteria.flightStopsFilter || 'any'] || flightStopsMap.any} • ${cabinMap[criteria.flightCabinClass || 'economy'] || cabinMap.economy} (adapter les estimations de tarifs aériens à cette classe)`
      : '';

  const homeCoordsText = criteria.homeCoords && Number.isFinite(criteria.homeCoords.lat) && Number.isFinite(criteria.homeCoords.lng)
    ? ` (GPS : ${Number(criteria.homeCoords.lat).toFixed(5)}, ${Number(criteria.homeCoords.lng).toFixed(5)})`
    : '';
  const homeAddressInstruction = homeCityName
    ? `\n- Adresse exacte de résidence (point de départ ET de retour) : ${homeCityName}${homeCoordsText}`
    : '';
  const returnTarget = criteria.arrivalCity?.trim() || homeCityName || originDisplay;
  const nonFlightReturnRule = !hasFlight && transportMode !== 'other' && returnTarget
    ? `\n- RETOUR OBLIGATOIRE À L'ADRESSE EXACT DE DÉPART (SANS AVION) : le voyage ne comporte pas d'avion ; la planification DOIT partir de l'adresse exacte "${homeCityName || originDisplay}"${homeCoordsText} au Jour 1 (trajet domicile → gare/route inclus) et inclure le trajet de retour complet jusqu'à "${returnTarget}"${homeCoordsText}${selectedPrimary.includes('train') && criteria.trainDepartureStation ? ` (arrivée en gare de ${criteria.trainDepartureStation} puis retour à l'adresse)` : ''} lors du dernier jour (Jour ${criteria.durationDays}), avec ses coordonnées GPS exactes, sa durée, sa distance dans totalDistanceKm et son coût dans budgetEstimateEur.`
    : '';

  const multiTransportParts = [];
  if (selectedPrimary.includes('flight')) {
    multiTransportParts.push(`✈️ AVION : départ principal ${criteria.originIata || originDisplay}${nearbyAirportsList ? ` (autres aéroports dans un rayon de ${criteria.maxAirportDistanceKm || 500} km autour de ${criteria.homeCity || 'la ville de résidence'} : ${nearbyAirportsList})` : ''}. ${returnAirportInstruction} Liste les compagnies dans airlineDetails et les éventuels vols intérieurs dans domesticFlights.`);
  }
  if (selectedPrimary.includes('train')) {
    const trainOrigin = criteria.trainDepartureStation || criteria.homeCity || originDisplay;
    multiTransportParts.push(`🚆 TRAIN / TGV : départ depuis "${trainOrigin}". Inclus OBLIGATOIREMENT la gare TGV la plus proche de "${criteria.homeCity || trainOrigin}" dans la recherche, utilise des gares réelles (SNCF Connect, Trenitalia, DB, Eurostar, etc.), renseigne transferFromPrev.mode="train" sur les trajets ferroviaires et détaille les liaisons + opérateurs dans transportBreakdown / airlineDetails.`);
  }
  if (selectedPrimary.includes('car')) {
    const isRentalCar = criteria.carUsageMode === 'rental';
    const rentalCity = criteria.carRentalCity || criteria.homeCity || originDisplay;
    if (isRentalCar) {
      multiTransportParts.push(`🚗 VOITURE DE LOCATION : recherche de VRAIS loueurs (Sixt, Europcar, Hertz, Avis, Enterprise, ADA…) à proximité de "${rentalCity}" ainsi que dans les gares les plus proches (notamment les gares TGV voisines)${criteria.arrivalCity?.trim() ? `, arrivée route : ${criteria.arrivalCity.trim()}` : ''}. Renseigne transferFromPrev.mode="car" sur les trajets routiers et détaille loueurs / budget location + carburant + péages dans transportBreakdown.`);
    } else {
      multiTransportParts.push(`🚗 VOITURE PERSONNELLE : le voyageur utilise sa propre voiture au départ de "${homeCityName || originDisplay}"${criteria.arrivalCity?.trim() ? `, arrivée route : ${criteria.arrivalCity.trim()}` : ''}. Ne cherche PAS de loueurs de voiture ni de frais de location : estime uniquement le carburant, les péages et les parkings, et renseigne transferFromPrev.mode="car" sur les trajets routiers.`);
    }
  }

  const combinedMultiChoiceInstruction =
    multiTransportParts.length > 1
      ? `MOYENS DE TRANSPORT SÉLECTIONNÉS (${selectedPrimary.join(' + ')}) :
${multiTransportParts.map((p) => `- ${p}`).join('\n')}
- Propose des circuits qui combinent ces modes OU comparent directement ces options (par ex. si Train + Voiture sont cochés, propose au moins un circuit en TGV/Train et un circuit en Voiture).`
      : (multiTransportParts[0] || '');

  const transportInstructionsByMode = {
    flight: combinedMultiChoiceInstruction,
    train: selectedPrimary.length > 1
      ? `${combinedMultiChoiceInstruction}${nonFlightReturnRule}`
      : `Moyen de transport principal : TRAIN (départ : ${criteria.trainDepartureStation || homeCityName || originDisplay} — inclus la gare TGV la plus proche de ${homeCityName || originDisplay}).${nonFlightReturnRule}
Conçois des itinéraires 100 % réalisables en train (TGV, trains régionaux, trains panoramiques, trains de nuit, Shinkansen/Interrail selon la zone) sans avion !
Pour flightPlan : mets OBLIGATOIREMENT dans arrivalAirport la gare/ville de DESTINATION PRINCIPALE (ex: iata="PAR", name="Paris Gare de Lyon", city="Paris" — JAMAIS la ville de départ ni un aéroport !) et dans departureAirport la gare de DÉPART/RETOUR (ex: name="${criteria.trainDepartureStation || homeCityName || originDisplay}", city="${homeCityName || originDisplay}"), dans airlineDetails les vraies compagnies ferroviaires (SNCF Connect, Trenitalia, SBB, DB, Eurostar, Renfe, JR Pass...) avec leurs sites officiels, et le budget billets de train aller-retour dans flightsTotal.`,
    car: selectedPrimary.length > 1
      ? `${combinedMultiChoiceInstruction}${nonFlightReturnRule}`
      : criteria.carUsageMode === 'rental'
        ? `Moyen de transport principal : VOITURE DE LOCATION (ville loueur / départ : ${criteria.carRentalCity || homeCityName || originDisplay}${criteria.arrivalCity?.trim() ? `, arrivée finale : ${criteria.arrivalCity.trim()}` : `, retour complet à ${homeCityName || originDisplay} inclus le dernier jour`}).${nonFlightReturnRule}
Conçois un vrai road-trip routier en voiture de location auprès de vrais loueurs proches de ${criteria.carRentalCity || homeCityName || originDisplay} et des gares TGV voisines, avec des étapes de conduite réalistes et des hébergements avec parking.
Pour flightPlan : mets OBLIGATOIREMENT dans arrivalAirport la destination principale du road-trip (city="${criteria.destination}", name="${criteria.destination}") et dans departureAirport le point de départ/retour (${criteria.arrivalCity?.trim() || homeCityName || originDisplay}), dans airlineDetails les loueurs/outils utiles (Sixt, Europcar, Hertz, Avis, ViaMichelin…) avec leurs sites officiels, et mets l'estimation location + carburant + péages dans flightsTotal (et dépenses route locales dans localTransportTotal).`
        : `Moyen de transport principal : VOITURE PERSONNELLE (départ : ${homeCityName || originDisplay}${criteria.arrivalCity?.trim() ? `, arrivée finale : ${criteria.arrivalCity.trim()}` : `, retour complet à ${homeCityName || originDisplay} inclus le dernier jour`}).${nonFlightReturnRule}
Conçois un vrai road-trip routier avec la voiture personnelle du voyageur (NE PAS inclure de location de voiture ni de loueurs), avec des étapes de conduite réalistes et des hébergements avec parking.
Pour flightPlan : mets OBLIGATOIREMENT dans arrivalAirport la destination principale du road-trip (city="${criteria.destination}", name="${criteria.destination}") et dans departureAirport le point de départ/retour (${criteria.arrivalCity?.trim() || homeCityName || originDisplay}), dans airlineDetails uniquement des outils routiers utiles (ViaMichelin, Mappy, Chargemap…) si pertinent, et mets l'estimation carburant + péages dans flightsTotal (et parkings/dépenses locales dans localTransportTotal).`,
    cruise: `Moyen de transport principal : CROISIÈRE MARITIME / FLUVIALE ou FERRY (au départ de ${originDisplay}).${nonFlightReturnRule}
Conçois 3 propositions de croisières ou voyages maritimes/ferry réalistes (ports d'escale réels, temps de navigation et excursions à terre jour par jour).
Pour flightPlan : indique dans arrivalAirport / departureAirport les ports d'embarquement et de débarquement (name="Port de ...", city="Ville"), dans airlineDetails les VRAIES compagnies de croisière ou ferry opérant cette route (MSC Croisières, Costa, Ponant, Hurtigruten, CroisiEurope, Corsica Ferries, Brittany Ferries...) avec leurs URLs officielles, et le coût des cabines/traversées dans flightsTotal.`,
    mixed: (combinedMultiChoiceInstruction ? `${combinedMultiChoiceInstruction}${nonFlightReturnRule}` : '') || `Moyen de transport principal : PERSONNALISÉ (au départ de ${originDisplay} — combine intelligemment les modes adaptés).${nonFlightReturnRule}
- ${returnAirportInstruction}
Précise clairement dans chaque journée et dans flightPlan la combinaison de transports choisie et renseigne les sites officiels de tous les opérateurs dans airlineDetails.`,
    other: `Moyen de transport principal : AUTRE (décrit librement par le voyageur : """${otherTransportDesc || 'Transport personnalisé'}""").
Conçois les 3 itinéraires, les temps de trajet quotidiens, les hébergements (parking/accès adapté) et les estimations de budget (flightsTotal pour le trajet principal + localTransportTotal sur place) en respectant STRICTEMENT ce moyen de transport libre.
Pour flightPlan : renseigne dans arrivalAirport / departureAirport les villes/étapes principales de départ et d'arrivée (name="Étape ...", city="Ville"), et dans airlineDetails les sites officiels des éventuels opérateurs/loueurs/ferries ou plateformes utiles.`
  };

  const ecoLine = criteria.ecoResponsible
    ? '\n- Engagement environnemental : VOYAGE ÉCO-RESPONSABLE ACTIVÉ (priorité bas-carbone, hébergements engagés, tourisme durable)'
    : '';

  const hotelStandingsList =
    Array.isArray(criteria.hotelStandings) && criteria.hotelStandings.length > 0
      ? criteria.hotelStandings
      : ['Confort (3★)'];
  const hotelStandingsText = hotelStandingsList.join(', ');
  const accomOptionsList = Array.isArray(criteria.accommodationOptions) ? criteria.accommodationOptions.filter(Boolean) : [];
  const accomOptionsText = accomOptionsList.length > 0 ? ` (options souhaitées : ${accomOptionsList.join(', ')})` : '';

  const selectedExpectations = Array.isArray(criteria.tripExpectations) ? criteria.tripExpectations.filter(Boolean) : [];
  const useMagic = criteria.magicOpere !== false && selectedExpectations.length === 0;
  const expectationsLine = useMagic
    ? '\n- Attentes prioritaires du parcours : ✨ LAISSE LA MAGIE OPÉRER (carte blanche à l\'IA pour composer le meilleur équilibre d\'expériences mémorables et variées)'
    : `\n- Attentes prioritaires du parcours (À PRIVILÉGIER) : ${selectedExpectations.join(' • ')}`;
  const expectationsRule = useMagic
    ? 'Mode « Laisse la magie opérer » activé : tu as carte blanche créative pour imaginer les expériences les plus mémorables, variées et emblématiques de la destination selon la saison et les voyageurs.'
    : `Les voyageurs attendent en priorité : ${selectedExpectations.join(', ')}. Fais de ces attentes le fil rouge des 3 circuits tout en proposant 3 équilibres ou angles distincts.`;

  const ecoRule = criteria.ecoResponsible
    ? `\n19. VOYAGE ÉCO-RESPONSABLE (OBLIGATOIRE) :
   - Transports : privilégie les vols directs (limite les escales et évite les vols intérieurs dès qu'un train, bus ou ferry existe) et les mobilités douces / transports en commun / véhicules électriques ou hybrides sur place.
   - Hébergements : propose en priorité des écolodges, hôtels écolabellisés (Clef Verte, Green Globe, Écolabel Européen…), gîtes indépendants ou maisons d'hôtes familiales locales.
   - Activités : favorise les découvertes nature respectueuses, artisans locaux et sites hors surtourisme ; bannis les activités fortement polluantes (hélicoptère, jet-ski, quad motorisé) ou nuisibles à la faune sauvage.
   - Restauration : privilégie les tables locales, circuits courts, produits de saison et options végétariennes.
   - Checklist : intègre des réflexes éco-voyageur (gourde, zéro plastique, crème solaire respectueuse des milieux marins, respect des sentiers).`
    : '';

  const travelerProfileMap = {
    couple: {
      label: 'En couple',
      rule: 'PROFIL VOYAGEURS — EN COUPLE : privilégie les adresses de charme ou intimistes, les panoramas romantiques, les bonnes tables et un équilibre harmonieux entre découvertes et moments à deux.'
    },
    family: {
      label: 'En famille',
      rule: `PROFIL VOYAGEURS — EN FAMILLE (${criteria.childrenAges.length > 0 ? criteria.childrenAges.map((a) => `${a} ans`).join(', ') : 'avec enfants'}) : adapte IMPÉRATIVEMENT chaque journée, activité, durée de trajet et hébergement à chaque tranche d'âge présente (0–2 ans : rythme très doux, trajets < 1h30, poussette ; 3–6 ans : activités ludiques/animaux, pauses fréquentes ; 7–11 ans : découvertes interactives, nature, musées vivants ; 12–17 ans : activités sportives/culturelles stimulantes pour ados) et propose des chambres familiales/communicantes ou gîtes adaptés.`
    },
    solo: {
      label: 'Seul(e)',
      rule: 'PROFIL VOYAGEURS — SOLO : hébergements confortables et bien situés (chambres individuelles bien notées), étapes accessibles facilement, visites guidées ou points d\'intérêt propices aux rencontres.'
    },
    friends: {
      label: 'Entre amis',
      rule: 'PROFIL VOYAGEURS — ENTRE AMIS : privilégie les activités conviviales, expériences partagées, quartiers animés le soir et grands appartements/gîtes ou chambres multiples.'
    },
    small_group: {
      label: 'Petit groupe',
      rule: 'PROFIL VOYAGEURS — PETIT GROUPE : prévois des hébergements pouvant accueillir un petit groupe (4 à 12 personnes), véhicules adaptés et visites réservables facilement à plusieurs.'
    },
    group: {
      label: 'En groupe',
      rule: 'PROFIL VOYAGEURS — EN GROUPE : privilégie des étapes fluides avec hébergements de capacité adaptée, transferts collectifs et activités compatibles avec un groupe.'
    },
    organized: {
      label: 'Voyage organisé',
      rule: 'PROFIL VOYAGEURS — VOYAGE ORGANISÉ : privilégie des circuits structurés avec logistique encadrée et mets particulièrement en avant des offres comparables de voyagistes (français et locaux).'
    },
    organized_private: {
      label: 'Voyage organisé privatif',
      rule: 'PROFIL VOYAGEURS — VOYAGE ORGANISÉ PRIVATIF : conçois un circuit sur mesure 100 % privatif et clé en main (véhicule privé avec chauffeur ou guide francophone dédié au groupe uniquement, transferts privés, horaires flexibles sans groupe imposé) et privilégie dans organizedToursComparison les agences locales et voyagistes spécialisés dans le voyage privatif sur mesure.'
    }
  };
  const rawProfiles = Array.isArray(criteria.travelerProfiles) && criteria.travelerProfiles.length > 0
    ? criteria.travelerProfiles
    : [criteria.travelerProfile || (criteria.childrenAges?.length > 0 ? 'family' : 'couple')];
  const resolvedProfiles = rawProfiles.map((p) => (p === 'backpacker_m' || p === 'backpacker_f' ? 'solo' : p));
  const matchedMetas = resolvedProfiles.map((k) => travelerProfileMap[k]).filter(Boolean);
  const travelerProfileMeta = matchedMetas.length > 0
    ? {
        label: matchedMetas.map((m) => m.label).join(' + '),
        rule: matchedMetas.map((m) => m.rule).join('\n   ')
      }
    : travelerProfileMap.couple;

  const adventureMap = {
    serenity: {
      label: 'Tranquillité & Sérénité (zéro risque inutile)',
      rule: 'TEMPÉRAMENT — TRANQUILLITÉ & SÉRÉNITÉ : privilégie le calme, le confort sûr, les routes principales faciles et les sites accessibles. Bannis toute activité à risque ou stressante.'
    },
    balanced: {
      label: 'Équilibré & Curieux',
      rule: 'TEMPÉRAMENT — ÉQUILIBRÉ & CURIEUX : bon équilibre entre découvertes marquantes, immersion locale et sérénité logistique.'
    },
    adventurer: {
      label: 'Aventurier & Explorateur',
      rule: 'TEMPÉRAMENT — AVENTURIER & EXPLORATEUR : privilégie les pistes reculées, treks immersifs, nuits en zones sauvages/isolées et expériences brutes hors des sentiers battus (les voyageurs tolèrent l\'imprévu et l\'inconfort ponctuel).'
    },
    adrenaline: {
      label: 'Adrénaline & Sensations (accepte le danger mesuré)',
      rule: 'TEMPÉRAMENT — ADRÉNALINE & SENSATIONS FORTES : les voyageurs recherchent l\'adrénaline et acceptent le danger mesuré ! Intègre des activités engagées emblématiques de la destination (volcans actifs, rafting/canyoning, via ferrata, parapente, plongée dérivante, routes de montagne/pistes exigeantes…) toujours via des prestataires professionnels certifiés.'
    }
  };
  const adventureMeta = adventureMap[criteria.adventureProfile || 'balanced'] || adventureMap.balanced;

  const comboNamesMap = {
    flight: 'Avion',
    train: 'Train',
    car: 'Voiture / location',
    bus: 'Bus / autocar',
    ferry: 'Ferry / bateau',
    van: 'Van / camping-car',
    transfer: 'Transferts / taxi',
    bike: 'Vélo'
  };
  const selectedTransportModes =
    Array.isArray(criteria.transportModes) && criteria.transportModes.length > 0
      ? criteria.transportModes
      : [transportMode === 'cruise' ? 'ferry' : transportMode];
  const comboLabelsStr = selectedTransportModes.map((m) => comboNamesMap[m] || m).join(' + ');
  const combinedTransportLine =
    selectedTransportModes.length > 1
      ? `\n- Moyens de transport cumulés souhaités : ${comboLabelsStr} (À COMBINER OBLIGATOIREMENT dans l'itinéraire)`
      : '';
  const combinedTransportRule = `18. DÉTAIL PAR MOYEN DE TRANSPORT CHOISI (flightPlan.transportBreakdown) :
   ${
     transportMode === 'other'
       ? `Les voyageurs ont décrit un transport personnalisé (« ${otherTransportDesc || 'Libre'} »). Crée autant de fiches détaillées dans flightPlan.transportBreakdown qu'il y a de modes réellement utilisés (ex: une fiche "flight", une fiche "train", une fiche "car" si l'itinéraire combine plusieurs modes).`
       : `Les voyageurs utilisent ${selectedTransportModes.length > 1 ? `PLUSIEURS moyens de transport combinés : ${comboLabelsStr}` : `le moyen de transport : ${comboLabelsStr}`}. Tu DOIS renseigner flightPlan.transportBreakdown avec une fiche détaillée pour CHACUN des moyens sélectionnés (${selectedTransportModes.join(', ')}).`
   }
   Chaque fiche contient :
   - mode ("flight" | "train" | "car" | "bus" | "ferry" | "van" | "transfer" | "bike"), label (nom français), role (à quoi il sert dans le circuit, ex: "Vol international + 1 vol intérieur", "TGV Chengdu → Jiuzhaigou", "Location SUV sur place"),
   - routes (tableau des trajets précis effectués avec ce transport),
   - operators (noms et URLs officielles des compagnies/loueurs/opérateurs),
   - estimatedBudgetEur (part estimée du budget groupe pour ce moyen), tips (conseil pratique concret).`;

  const diningStylesList =
    Array.isArray(criteria.diningStyles) && criteria.diningStyles.length > 0
      ? criteria.diningStyles
      : ['Cuisine familiale / Bistrot'];
  const diningStylesText = diningStylesList.join(', ');

  const hikingMap = {
    none: {
      label: 'Aucune randonnée (< 2 km)',
      rule: 'LONGUEUR DES RANDONNÉES À PIED : AUCUNE randonnée sportive ! Uniquement des balades plates, courtes et très accessibles (< 2 km, faible dénivelé).'
    },
    short: {
      label: 'Courtes balades (< 5 km)',
      rule: 'LONGUEUR DES RANDONNÉES À PIED : propose uniquement de courtes balades faciles de 2 à 5 km (1 à 2h max, faible dénivelé) ; précise la distance et le dénivelé.'
    },
    moderate: {
      label: 'Randonnées modérées (5–12 km)',
      rule: 'LONGUEUR DES RANDONNÉES À PIED : randonnées demi-journée de 5 à 12 km (2 à 4h de marche, dénivelé modéré) bien réparties dans le séjour ; précise distance/durée.'
    },
    long: {
      label: 'Longues randonnées (12–20 km)',
      rule: 'LONGUEUR DES RANDONNÉES À PIED : intègre de belles randonnées à la journée de 12 à 20 km (4 à 7h, dénivelé soutenu) avec conseils d\'équipement/eau et horaires de départ.'
    },
    trek: {
      label: 'Treks engagés (> 20 km)',
      rule: 'LONGUEUR DES RANDONNÉES À PIED : propose des randonnées sportives ou treks engagés (> 20 km et/ou fort dénivelé), avec matériel adapté dans la checklist et refuges/étapes cohérentes.'
    }
  };
  const hikingMeta = hikingMap[criteria.hikingLevel || 'moderate'] || hikingMap.moderate;

  const tourFormatLabelsMap = {
    private: 'Privatif / Sur mesure',
    small_group: 'Petit groupe (4–14 pers.)',
    group: 'Groupe accompagné',
    self_drive: 'Autotour / Liberté',
    adventure: 'Trek / Aventure guidée'
  };
  const selectedTourFormats =
    Array.isArray(criteria.organizedTourFormats) && criteria.organizedTourFormats.length > 0
      ? criteria.organizedTourFormats
      : ['private', 'small_group', 'group', 'self_drive', 'adventure'];
  const organizedFormatsText = selectedTourFormats.map((f) => tourFormatLabelsMap[f] || f).join(', ');

  return `Tu es un expert en création de voyages sur mesure et logistique de transport francophone.
Conçois exactement 3 propositions de circuits DISTINCTS et complémentaires en français pour les critères suivants :

- Destination(s) : ${criteria.destination}
- Mode de transport principal : ${transportMode === 'other' ? `AUTRE (libre) — ${otherTransportDesc || 'Transport personnalisé'}` : `${transportMode.toUpperCase()}${combinedTransportLine}`}
${transportMode === 'other' ? '' : `- Point de départ : ${originDisplay}${homeAddressInstruction}${arrivalCityText}${returnAirportSummaryLine}${flightPrefsLine}\n`}
- Dates : du ${formatDateFr(criteria.startDate)} au ${formatDateFr(criteria.endDate)} (${criteria.durationDays} jours)
- Voyageurs : ${travelersDesc}
- Profil des voyageurs : ${travelerProfileMeta.label}
- Tempérament & appétence aventure : ${adventureMeta.label}
- Types d'hébergement souhaités : ${criteria.accommodations.join(', ')}
- Gamme (étoiles) : ${hotelStandingsText}${accomOptionsText}
- Types de restauration souhaités : ${diningStylesText}
- Longueur des randonnées à pied souhaitée : ${hikingMeta.label}
- Rythme souhaité : ${criteria.pace}
- Détail du planning quotidien : ${planningDetailMeta.label}
- Guide sur place : ${localGuideMeta.label}${ecoLine}${expectationsLine}
- Niveau de budget : ${criteria.budgetLevel} (${budgetCapText})${majorStopsBlock}${wishesBlock}

Consignes impératives :
1. Propose 3 styles distincts (${expectationsRule}) :
   - Circuit 1 : "Classique / Incontournable"
   - Circuit 2 : "Nature & Hors des sentiers battus"
   - Circuit 3 : "Détente & Culture"
2. ÉVALUATION MÉTÉO & ALERTE PÉRIODE DÉCONSEILLÉE (seasonSummary) : évalue honnêtement la météo de ${criteria.destination} aux dates choisies (${formatDateFr(criteria.startDate)} – ${formatDateFr(criteria.endDate)}).
   - Mets weatherVerdict à "deconseille" si la période est objectivement mauvaise/dangereuse (cyclone, mousson lourde, pistes fermées/inondées, canicule extrême >42°C, grand froid arctique bloquant le circuit), à "mitige" si la période est de transition ou contrastée selon les zones, ou à "favorable" si la saison est bonne.
   - Remplis weatherAlertTitle, weatherAlertDetail (explique concrètement pourquoi) et bestPeriodRecommendation (les mois idéaux).
3. RISQUES INHÉRENTS AU PAYS / À LA ZONE (countryRisks) : sois factuel, nuancé et utile.
   - overallRiskLevel : "faible", "modere", "eleve" ou "deconseille".
   - Renseigne 2 à 3 points concis pour chaque catégorie : security (zones à éviter, délinquance, frontières), health (vaccins obligatoires/recommandés, paludisme, dengue, eau, altitude), naturalAndRoads (séismes, volcans, cyclones, faune, conduite de nuit, routes), practicalRules (visa/AVE/ESTA, lois locales, arnaques courantes, assurances).
   - Mets officialAdvisoryUrl à l'URL France Diplomatie si connue (sinon "").
4. COMPARATIF CIRCUITS ORGANISÉS EXISTANTS (organizedToursComparison) — RECHERCHE TRÈS APPROFONDIE & EXHAUSTIVE :
   - Effectue une recherche web TRÈS APPROFONDIE et la plus EXHAUSTIVE POSSIBLE (vise 10 à 20+ résultats réels, sans te limiter à 3 ou 6 circuits) en testant un maximum d'opérateurs :
     • Voyagistes FRANÇAIS (Voyageurs du Monde, Comptoir des Voyages, Terres d'Aventure, Nomade Aventure, Allibert Trekking, Evaneos, Marco Vasco, Huwans, La Balaguère, Tirawa, Tamera, Atalante, Chamina Voyages, Kuoni, TUI / Nouvelles Frontières, Salaün Holidays, Arts et Vie, Havas Voyages, Club Aventure, Voyages Confidentiels, etc.) ;
     • Agences LOCALES / RÉCEPTIVES basées dans le pays choisi (${criteria.destination}) proposant des circuits francophones ou anglophones.
   - Cible les formules souhaitées : ${organizedFormatsText}, et couvre plusieurs gammes de prix (${organizedScaleText}).
   - TRÈS IMPORTANT :
     • INCLUS AUSSI les voyagistes qui ne proposent que des voyages **sur devis** (mets "isQuoteOnly": true et "estimatedPricePerPersonEur": 0) ;
     • INCLUS AUSSI les circuits réels dont les **dates de départ ne correspondent pas exactement** aux dates demandées (mets "datesMatch": "other_dates" ou "flexible" et précise dans "datesNote" les dates/saisons disponibles).
   - RÈGLE ANTI-INVENTION : ne mets un résultat dans organizedToursComparison QUE SI tu as vérifié en ligne l'existence réelle du voyagiste et du circuit/offre pour ${criteria.destination}, avec une URL réelle sur le site officiel du voyagiste (fiche circuit, page voyage sur-mesure/devis ou page destination du voyagiste — JAMAIS Google/Bing ni URL inventée).
   - Pour chaque entrée, renseigne obligatoirement :
     • operatorOrigin : "france" (voyagiste français) ou "local" (agence basée dans le pays choisi : ${criteria.destination}),
     • operatorCountry : "France" ou le nom du pays de l'agence locale,
     • tourFormat : "Privatif / Sur mesure" | "Petit groupe" | "Groupe accompagné" | "Autotour / Liberté" | "Trek / Aventure",
     • isQuoteOnly : true si tarif uniquement sur devis, sinon false,
     • datesMatch : "exact" | "flexible" | "other_dates",
     • datesNote : courte précision sur les dates (ex: "Dates flexibles toute l'année" ou "Départs programmés à d'autres dates : juin à sept."),
     • url : URL réelle vérifiée sur le site officiel du voyagiste.
5. Chaque circuit sur mesure comporte exactement ${criteria.durationDays} jours (dayNumber de 1 à ${criteria.durationDays}), avec de vraies coordonnées GPS exactes (lat, lng) du lieu d'arrivée/nuitée du jour (ex : Uchon près du Creusot ≈ 46.813, 4.253 — JAMAIS les coordonnées d'une autre ville !).
   - Si une journée démarre dans un lieu A et se termine dans un lieu B (ou combine voiture + train), renseigne "startLocation": { "name": "Lieu de départ du jour", "lat": 0.0, "lng": 0.0 } et "routeLegs": [{ "mode": "car|train|flight|ferry|bus", "fromName": "Départ ou Gare exacte", "fromCoords": { "lat": 0.0, "lng": 0.0 }, "toName": "Arrivée ou Gare exacte", "toCoords": { "lat": 0.0, "lng": 0.0 }, "label": "ex: TGV Le Creusot TGV → Paris Gare de Lyon" }].
   - Renseigne "transferFromPrev": { "mode": "car|train|flight|ferry|bus", "label": "...", "fromStation": "Gare départ si train", "toStation": "Gare arrivée si train" }.${!hasFlight && transportMode !== 'other' && returnTarget ? `\n   - Le dernier jour (Jour ${criteria.durationDays}) DOIT inclure le trajet de retour complet jusqu'à "${returnTarget}".` : ''}
6. TRANSPORT : ${transportInstructionsByMode[transportMode] || transportInstructionsByMode.flight}
7. HÉBERGEMENTS RÉELS (accommodationOptions) : sur chaque nuitée (sauf le dernier jour retour où estimatedNightEur = 0 ; en croisière indique le navire/catégorie de cabine ou l'hôtel d'étape), propose 3 à 4 VRAIS établissements existants et réputés dans la ville/zone d'étape correspondant aux types souhaités (${criteria.accommodations.join(', ')}) ET à la gamme demandée (${hotelStandingsText}${accomOptionsText} — varie les adresses pour refléter ces gammes ; privilégie les options cochées comme Insolite, Écologique, Piscine ou Spa lorsqu'elles sont demandées), avec roomConfig adaptée au groupe, estimatedNightEur réaliste, websiteUrl officielle si vérifiée (sinon ""), rating et reviewSnippet UNIQUEMENT si tu as pu les vérifier en ligne (sinon laisse rating: "" et reviewSnippet: "" — NE JAMAIS INVENTER de note ni de nombre d'avis).
8. ACTIVITÉS & PRESTATAIRES MULTIPLES (activities) : pour CHAQUE visite ou activité payante (musées, parcs nationaux, bains, excursions croisière, ferries, ET frais importants comme vol en hélicoptère, survol en avion, train panoramique payant, excursion guidée...), renseigne obligatoirement :
   - isPaid: true, estimatedPricePerPersonEur (prix réel estimé en € / personne),
   - isMajorExpense: true si le coût est important (>= 80 €/pers ou transport aérien/hélico/excursion majeure),
   - providerName (nom réel du prestataire ou de l'organisme officiel), providerUrl (URL officielle vérifiée https://..., sinon ""),
   - providers : lorsque plusieurs prestataires réels sont connus et vérifiés dans la zone, renseigne "providers" ({ name, url, rating, estimatedPricePerPersonEur, highlight }), sinon laisse providers: [].
   - rating et reviewSnippet : UNIQUEMENT si vérifiés en ligne (sinon ""), et photoQuery (nom précis du monument/site emblématique pour charger sa photo touristique, ex: "Golden Gate Bridge").
   Pour les activités gratuites (balade, plage, point de vue libre), mets isPaid: false, estimatedPricePerPersonEur: 0, providerName: "", providerUrl: "", providers: [], mais renseigne photoQuery si c'est un site majeur.
9. VISITES À NE PAS FAIRE & PRESTATAIRES À ÉVITER (toAvoid) : sur chaque journée (days[i].toAvoid), renseigne 0 à 2 éléments concrets MAXIMUM uniquement s'il existe un piège à touristes ou prestataire problématique avéré dans cette zone (category: "visite"|"piege"|"activite"|"prestataire"|"restaurant", name, rating si vérifié sinon "", reason, betterAlternative). S'il n'y a rien de notable à éviter ce jour-là, laisse "toAvoid": [] (NE JAMAIS INVENTER).
10. RESTAURANTS MIDI & SOIR (meals.lunch et meals.dinner) : sur chaque étape, propose 2 à 3 vraies adresses réelles de restaurants/cafés pour le MIDI et 2 à 3 pour le SOIR respectant les styles demandés (${diningStylesText}), avec name réel, cuisine, priceRangeEur (ex: "12–20 €/pers"), url officielle si vérifiée (sinon ""), rating et reviewSnippet uniquement si vérifiés en ligne (sinon "").
11. ${childrenGuidance}
   - ${travelerProfileMeta.rule}
   - ${adventureMeta.rule}
12. Pour budgetEstimateEur : estime de façon réaliste en euros (€) pour TOUT le groupe (flightsTotal = coût du transport principal avion/train/carburant-péages/croisière, accommodationTotal, localTransportTotal, activitiesAndFoodTotal incluant activités payantes + repas, grandTotal = somme exacte).
13. ${planningDetailMeta.rule}
14. ${localGuideMeta.rule}
15. ${hikingMeta.rule}
16. Génère une checklist de préparation (3 catégories, 3 à 4 éléments chacune) adaptée au pays, à la saison et au mode de transport.
17. ÉVÉNEMENTS, RÉSERVATIONS TRÈS ANTICIPÉES & ALERTES PERTURBATRICES (eventsAndFestivals, advanceBookingAlerts & majorDisruptiveEvents) :
    - Recherche sur la période EXACTEMENT demandée (${formatDateFr(criteria.startDate)} → ${formatDateFr(criteria.endDate)}) et dans les régions/étapes traversées :
      • eventsAndFestivals : 4 à 8 vraies suggestions concrètes (spectacles, concerts/résidences célèbres, festivals annuels récurrents comme Carnaval, Fête nationale, floraisons, événements culturels/sportifs ou fêtes locales sur les étapes) avec name, category ("festival"|"spectacle"|"concert"|"local"|"culture"|"sport"), dates, location, isRecurringAnnual (true/false), priceEstimate (ex: "Gratuit" ou "40–90 € / pers."), description détaillée, bookingTip concret et bookingUrl (URL officielle de billetterie/information si connue, sinon "").
      • advanceBookingAlerts : TOUTES les visites, musées, attractions, spectacles ou sites naturels du circuit nécessitant une réservation très longtemps à l'avance (semaines ou mois avant le départ : quotas limités, créneaux pris d'assaut, permis obligatoires — ex: Alhambra, Maison d'Anne Frank, Statue de la Liberté, Blue Lagoon, Manuel Antonio/Corcovado SINAC, Sagrada Família, Studio Ghibli, grands spectacles…) avec name, category ("musee"|"attraction"|"spectacle"|"nature"|"autre"), leadTime (ex: "2 à 3 mois à l'avance"), location, reason, tip et bookingUrl (URL officielle de réservation ou "").
      • majorDisruptiveEvents : avertissements sur tout événement majeur susceptible de perturber fortement le voyage sur cette période (Coupe du Monde, Jeux Olympiques, grand sommet international, salon géant, grande fête nationale / Golden Week saturant hôtels, transports et sites) avec name, severity ("eleve"|"modere"|"info"), dates, affectedArea, impact et advice (ou tableau vide [] s'il n'y en a aucun).
${combinedTransportRule}${ecoRule}

Réponds uniquement en JSON valide respectant strictement le schéma fourni.`;
}

/**
 * Construit un prompt autonome prêt à coller dans Gemini Web (gemini.google.com)
 * demandant à Gemini d'effectuer de vraies recherches web pour les hôtels, prestataires payants,
 * compagnies, restaurants, circuits organisés existants, risques pays et alertes météo.
 */
export function buildGeminiWebPrompt(criteria) {
  if (criteria?.generationMode === 'two_step') {
    return buildTwoStepOverviewPrompt(criteria);
  }
  const basePrompt = buildTravelPrompt(criteria);
  return `${basePrompt}

RECHERCHE WEB : Utilise ta capacité de recherche web pour vérifier :
- la météo réelle aux dates choisies (et indiquer clairement si la période est déconseillée),
- les risques actuels du pays (sécurité, santé/vaccins, risques naturels/route — référence France Diplomatie),
- des circuits organisés et offres sur mesure existants de façon TRÈS APPROFONDIE (teste le maximum de voyagistes français ET d'agences locales du pays, y compris les offres uniquement sur devis et les départs à d'autres dates, pour les formules demandées ; renseigne leur URL officielle vérifiée, operatorOrigin "france"|"local", operatorCountry, tourFormat, isQuoteOnly, datesMatch et datesNote — retourne autant de résultats vérifiés que possible),
- les éventuels vols intérieurs du circuit (domesticFlights avec codes IATA, compagnie locale et tarif),
- de vrais noms d'hôtels/gîtes dans les gammes demandées, au moins 2 prestataires les mieux notés (> 50 avis vérifiés) par activité multi-opérateurs, les visites/pièges à éviter et prestataires mal notés (> 50 avis négatifs/mitigés) par journée, restaurants midi/soir (> 50 avis vérifiés) et compagnies de transport.
Ne mets une URL de circuit organisé que si tu as vérifié qu'elle existe et correspond EXACTEMENT au descriptif ; sinon n'inclus pas ce circuit.

IMPORTANT : Réponds UNIQUEMENT avec un bloc de code JSON valide (\`\`\`json ... \`\`\`), sans aucun texte avant ni après, en respectant EXACTEMENT cette structure :

\`\`\`json
{
  "destination": "${criteria.destination}",
  "seasonSummary": {
    "periodLabel": "Mois / Saison",
    "avgTempC": "18°C - 24°C",
    "weatherSummary": "Résumé météo en 1 phrase.",
    "crowdLevel": "Modérée",
    "weatherVerdict": "favorable | mitige | deconseille",
    "weatherAlertTitle": "Période favorable (ou Période déconseillée — ...)",
    "weatherAlertDetail": "Explication concrète sur les pluies, températures, accès routes ou cyclones.",
    "bestPeriodRecommendation": "Mois idéaux recommandés (ex: Juin à Septembre)"
  },
  "countryRisks": {
    "overallRiskLevel": "faible | modere | eleve | deconseille",
    "summary": "Synthèse factuelle en 1 phrase sur le niveau de vigilance.",
    "security": ["Point sécurité 1", "Point sécurité 2"],
    "health": ["Vaccins / paludisme / eau / altitude"],
    "naturalAndRoads": ["Risques naturels, météo extrême, état des routes"],
    "practicalRules": ["Visa / formalités / règles locales / assurances"],
    "officialAdvisoryUrl": ""
  },
  "organizedToursComparison": [
    {
      "operatorName": "Nom réel du voyagiste (ex: Nomade Aventure)",
      "operatorOrigin": "france | local",
      "operatorCountry": "France (ou pays de l'agence locale)",
      "tourTitle": "Titre réel d'un circuit ou offre sur mesure comparable",
      "tourFormat": "Privatif / Sur mesure | Petit groupe | Groupe accompagné | Autotour / Liberté | Trek / Aventure",
      "durationDays": ${criteria.durationDays},
      "estimatedPricePerPersonEur": 2890,
      "isQuoteOnly": false,
      "datesMatch": "exact | flexible | other_dates",
      "datesNote": "Départs flexibles toute l'année (ou autres dates disponibles)",
      "includes": "Vols A/R, hébergements, guide francophone, transferts",
      "excludes": "Repas libres, pourboires, assurances",
      "styleNote": "Circuit accompagné en petit groupe",
      "url": "https://www.exemple-voyagiste.fr/..."
    }
  ],
  "circuits": [
    {
      "id": "classique",
      "style": "Classique / Incontournable",
      "title": "Titre du circuit",
      "tagline": "Phrase d'accroche courte",
      "highlights": ["Point fort 1", "Point fort 2", "Point fort 3"],
      "totalDistanceKm": 1200,
      "pace": "${criteria.pace}",
      "weatherBadge": "20°C moy. • Ensoleillé",
      "flightPlan": {
        "isOpenJaw": false,
        "arrivalAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
        "departureAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
        "airlines": ["Air France", "Lufthansa"],
        "airlineDetails": [
          { "name": "Air France", "url": "https://www.airfrance.fr/" },
          { "name": "Lufthansa", "url": "https://www.lufthansa.com/fr/fr/homepage" }
        ],
        "domesticFlights": [
          {
            "dayNumber": 5,
            "fromIata": "AAA",
            "fromCity": "Ville A",
            "toIata": "BBB",
            "toCity": "Ville B",
            "airlineName": "Compagnie locale",
            "airlineUrl": "https://site-compagnie-locale.com",
            "duration": "1h00",
            "estimatedPricePerPersonEur": 120,
            "reason": "Évite un long trajet routier"
          }
        ],
        "transportBreakdown": [
          {
            "mode": "flight",
            "label": "Avion",
            "role": "Vol international A/R",
            "routes": ["LYS → AAA (aller)", "BBB → LYS (retour)"],
            "operators": [{ "name": "Air France", "url": "https://www.airfrance.fr/" }],
            "estimatedBudgetEur": 700,
            "tips": "Réserver 3 mois à l'avance."
          }
        ],
        "typicalStops": "Direct ou 1 escale",
        "avgFlightDuration": "3h30 - 5h00",
        "estimatedPricePerPersonEur": { "min": 250, "max": 450 },
        "flightChoiceRationale": "Explication en 2 phrases du choix des aéroports (A/R ou Open-Jaw), des compagnies et des éventuels vols intérieurs.",
        "bookingTip": "Conseil court UNIQUEMENT sur les vols et billets d'avion (ne jamais parler de voiture ou véhicule ici)."
      },
      "budgetEstimateEur": {
        "flightsTotal": 700,
        "accommodationTotal": 1200,
        "localTransportTotal": 450,
        "activitiesAndFoodTotal": 850,
        "grandTotal": 3200
      },
      "days": [
        {
          "dayNumber": 1,
          "title": "Titre de la journée",
          "locationName": "Ville / Étape",
          "coordinates": { "lat": 45.7640, "lng": 4.8357 },
          "startLocation": { "name": "Point de départ du jour", "lat": 45.7640, "lng": 4.8357 },
          "travelTime": "1h30 (110 km)",
          "transferFromPrev": { "mode": "car | train | flight | ferry", "label": "Voiture / TGV", "fromStation": "", "toStation": "" },
          "routeLegs": [],
          "activities": [
            {
              "title": "Visite libre ou balade panoramique",
              "isPaid": false,
              "isMajorExpense": false,
              "estimatedPricePerPersonEur": 0,
              "providerName": "",
              "providerUrl": "",
              "rating": "4.8/5",
              "reviewSnippet": "Vue panoramique incontournable au lever du soleil",
              "photoQuery": "Nom exact du lieu emblématique"
            },
            {
              "title": "Excursion majeure (ex: survol hélicoptère ou entrée site)",
              "isPaid": true,
              "isMajorExpense": true,
              "estimatedPricePerPersonEur": 195,
              "providerName": "Nom réel du prestataire #1",
              "providerUrl": "https://site-officiel-prestataire-1.com",
              "providers": [
                {
                  "name": "Prestataire #1 le mieux noté",
                  "url": "https://site-officiel-prestataire-1.com",
                  "rating": "4.9/5 (980 avis)",
                  "estimatedPricePerPersonEur": 195,
                  "highlight": "Petit groupe, guide francophone très bien noté"
                },
                {
                  "name": "Prestataire #2 alternatif fiable",
                  "url": "https://site-officiel-prestataire-2.com",
                  "rating": "4.8/5 (640 avis)",
                  "estimatedPricePerPersonEur": 185,
                  "highlight": "Horaires souples et annulation gratuite 24h"
                }
              ],
              "rating": "4.9/5",
              "reviewSnippet": "Organisation impeccable et guide passionné",
              "photoQuery": "Nom du site visité"
            }
          ],
          "toAvoid": [
            {
              "name": "Nom de la visite ou du prestataire à éviter",
              "category": "visite | activite | prestataire | restaurant | piege",
              "rating": "3.1/5 — avis très mitigés",
              "reason": "Trop cher / trop touristique / mauvaise organisation fréquemment signalée",
              "betterAlternative": "Alternative concrète mieux notée dans la même zone"
            }
          ],
          "meals": {
            "lunch": [
              { "name": "Vrai restaurant midi 1", "cuisine": "Spécialité locale", "priceRangeEur": "15–25 €/pers", "url": "", "rating": "4.6/5", "reviewSnippet": "Accueil chaleureux, plats faits maison" }
            ],
            "dinner": [
              { "name": "Vrai restaurant soir 1", "cuisine": "Table locale / bistrot", "priceRangeEur": "28–45 €/pers", "url": "", "rating": "4.7/5", "reviewSnippet": "Excellente cuisine régionale" }
            ]
          },
          "logisticsTip": "Astuce logistique courte.",
          "accommodationOptions": [
            {
              "name": "Nom réel Hôtel ou Gîte 1",
              "type": "${criteria.accommodations?.[0] || 'Hôtel'}",
              "roomConfig": "Configuration adaptée au groupe",
              "estimatedNightEur": 145,
              "websiteUrl": "https://site-hotel-1.com",
              "note": "Emplacement / point fort",
              "rating": "4.6/5",
              "reviewSnippet": "Chambres calmes et petit-déjeuner copieux"
            },
            {
              "name": "Nom réel Hôtel ou Gîte 2",
              "type": "Gîte / Appartement",
              "roomConfig": "Configuration adaptée au groupe",
              "estimatedNightEur": 130,
              "websiteUrl": "",
              "note": "Alternative calme"
            }
          ]
        }
      ]
    }
  ],
  "checklist": [
    {
      "category": "Documents & Logistique",
      "items": ["Élément 1", "Élément 2", "Élément 3"]
    }
  ],
  "eventsAndFestivals": [
    {
      "name": "Nom du festival, spectacle, concert ou fête locale",
      "category": "festival | spectacle | concert | local | culture | sport",
      "dates": "Dates exactes ou période",
      "location": "Ville / Étape",
      "isRecurringAnnual": true,
      "priceEstimate": "Ex : Gratuit ou 45–85 € / pers.",
      "description": "Description concrète de l'événement et de son intérêt pour le voyageur.",
      "bookingTip": "Conseil de réservation, placement ou horaire conseillé",
      "bookingUrl": ""
    }
  ],
  "advanceBookingAlerts": [
    {
      "name": "Nom du musée, site naturel, attraction ou spectacle à réserver très tôt",
      "category": "musee | attraction | spectacle | nature | autre",
      "leadTime": "Ex : 2 à 3 mois à l'avance",
      "location": "Ville / Étape",
      "reason": "Pourquoi les places partent vite (quotas journaliers, créneaux limités…).",
      "tip": "Créneau conseillé, site officiel à utiliser, pièces à prévoir.",
      "bookingUrl": ""
    }
  ],
  "majorDisruptiveEvents": [
    {
      "name": "Nom de l'événement majeur perturbateur (ou tableau [] si aucun)",
      "severity": "eleve | modere | info",
      "dates": "Période concernée",
      "affectedArea": "Villes / Régions impactées",
      "impact": "Forte affluence, hausse des tarifs hôteliers, routes bloquées…",
      "advice": "Conseil concret pour limiter la gêne (réserver très tôt, contourner tel secteur…)"
    }
  ]
}
\`\`\`

Vérifie bien que "circuits" contient 3 objets complets et que chaque circuit contient ${criteria.durationDays} jours dans "days" avec de vraies coordonnées GPS numériques (lat, lng).`;
}

/**
 * Extrait, parse et valide un plan JSON collé depuis Gemini Web (tolère les blocs markdown et textes autour).
 */
export function parseImportedPlanJson(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new Error('Veuillez coller la réponse générée par votre assistant IA.');
  }

  let text = rawText.trim();

  // 1. Si un bloc ```json ... ``` est présent, on l'extrait en priorité
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    text = fencedMatch[1].trim();
  }

  // 2. Isole l'objet JSON externe { ... } si du texte subsiste autour
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Aucun voyage valide trouvé. Vérifiez que vous avez bien copié toute la réponse de votre assistant IA.');
  }
  const candidate = text.slice(firstBrace, lastBrace + 1);

  try {
    const parsed = JSON.parse(candidate);
    return validateAndNormalizePlan(parsed);
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(
        `La réponse collée semble incomplète ou mal formée (${err.message}). Vérifiez que votre assistant IA a terminé toute sa réponse avant de la copier.`
      );
    }
    throw err;
  }
}

/* ==========================================================================
   MODIFICATION CIBLÉE (Sans regénérer les 3 circuits complets)
   ========================================================================== */

/**
 * Construit une demande légère de modification ciblée sur le circuit actif uniquement.
 * Compatible avec toutes les IA Web (Gemini, ChatGPT, Claude, Mistral, Perplexity, Copilot).
 */
export function buildCircuitPatchPrompt(
  criteria,
  circuit,
  instruction,
  { newStartDate = null, newEndDate = null, newDurationDays = null, checkSeasonality = false } = {}
) {
  const effectiveStart = newStartDate || criteria.startDate;
  const targetDays = newDurationDays || criteria.durationDays || circuit.days?.length || 10;
  const effectiveEnd = newEndDate || criteria.endDate;
  const datesChanged = Boolean(newStartDate && newStartDate !== criteria.startDate) || Boolean(newEndDate && newEndDate !== criteria.endDate);
  const mustUpdateSeason = checkSeasonality || datesChanged;

  const compactCircuit = {
    id: circuit.id,
    style: circuit.style,
    title: circuit.title,
    tagline: circuit.tagline,
    totalDistanceKm: circuit.totalDistanceKm,
    pace: circuit.pace,
    weatherBadge: circuit.weatherBadge,
    flightPlan: circuit.flightPlan,
    budgetEstimateEur: circuit.budgetEstimateEur,
    days: (circuit.days || []).map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      locationName: d.locationName,
      coordinates: d.coordinates,
      travelTime: d.travelTime,
      activities: d.activities,
      toAvoid: d.toAvoid || [],
      meals: d.meals,
      logisticsTip: d.logisticsTip,
      accommodationOptions: d.accommodationOptions
    }))
  };

  return `Tu es un expert voyage. L'utilisateur a déjà un voyage généré pour "${criteria.destination}" (${effectiveStart} → ${effectiveEnd}, ${targetDays} jours, ${criteria.adults} adulte(s) + ${(criteria.childrenAges || []).length} enfant(s), départ ${criteria.originLabel || criteria.originIata || 'non précisé'}, transport : ${criteria.transportMode || 'flight'}).

Il souhaite appliquer une MODIFICATION CIBLÉE sur le circuit actif ci-dessous SANS regénérer les 2 autres circuits ni les risques pays ni le comparatif voyagistes.

DEMANDE DE L'UTILISATEUR :
"${instruction.trim()}"
${
  mustUpdateSeason
    ? `\nCHANGEMENT DE DATES / SAISON OBLIGATOIRE : Les NOUVELLES dates exactes du voyage sont désormais du ${effectiveStart} au ${effectiveEnd} (${targetDays} jours).
Tu DOIS OBLIGATOIREMENT :
1. Réévaluer complètement "seasonSummary" (periodLabel, avgTempC, weatherSummary, crowdLevel, weatherVerdict = "favorable" | "mitige" | "deconseille", weatherAlertTitle, weatherAlertDetail, bestPeriodRecommendation) pour la période EXACTEMENT demandée (${effectiveStart} → ${effectiveEnd}) — ne reprends JAMAIS l'ancienne météo !
2. Mettre à jour "circuitPatch.weatherBadge" pour cette nouvelle saison.
3. Adapter les visites/activités, les conseils logistiques (routes fermées en hiver, neige, pluie, saisons touristiques), les hôtels/tarifs saisonniers et "budgetEstimateEur" aux nouvelles dates !`
    : ''
}
${newDurationDays && newDurationDays !== (circuit.days || []).length ? `\nDURÉE CIBLE : Le circuit modifié doit comporter exactement ${targetDays} jours (dayNumber de 1 à ${targetDays}) dans "circuitPatch.days".` : ''}

CIRCUIT ACTIF ACTUEL :
${JSON.stringify(compactCircuit)}

RÈGLES DE RÉPONSE (JSON UNIQUEMENT, sans texte autour) :
Retourne UNIQUEMENT un bloc JSON valide au format suivant, en n'incluant QUE les clés réellement modifiées :
\`\`\`json
{
  "changeSummary": "Phrase courte en français résumant les modifications appliquées",
  "seasonSummary": {
    "periodLabel": "Mois Année (ex: Juillet 2027)",
    "avgTempC": "Ex: 11°C – 16°C",
    "weatherSummary": "Résumé météo concret pour la nouvelle période.",
    "crowdLevel": "Faible / Modérée / Élevée",
    "weatherVerdict": "favorable | mitige | deconseille",
    "weatherAlertTitle": "Titre clair de l'alerte météo (ex: Période météo favorable — Été ou Période déconseillée — Hiver polaire)",
    "weatherAlertDetail": "Explication concrète (températures, ensoleillement, pluies, accès routes, saison).",
    "bestPeriodRecommendation": "Mois idéaux recommandés pour cette destination"
  },
  "circuitPatch": {
    "title": "(optionnel si modifié)",
    "tagline": "(optionnel si modifié)",
    "totalDistanceKm": 1200,
    "weatherBadge": "Ex: 14°C moy. • Été lumineux",
    "budgetEstimateEur": {
      "flightsTotal": 0,
      "accommodationTotal": 0,
      "localTransportTotal": 0,
      "activitiesAndFoodTotal": 0,
      "grandTotal": 0
    },
    "flightPlan": { "(optionnel, uniquement si vols/aéroports changent)" : true },
    "updatedDays": [
      { "(UTILISE CE CHAMP si seuls 1 ou quelques jours changent sans changer la durée totale : mets uniquement les jours modifiés avec leur dayNumber complet, coordinates {lat,lng}, activities, meals, accommodationOptions)" : true }
    ],
    "days": [
      { "(UTILISE CE CHAMP si les dates changent de saison, si la durée change ou si l'itinéraire est réorganisé : liste complète des jours 1..N adaptés)" : true }
    ]
  }
}
\`\`\`
Supprime les clés exemple non utilisées (ne mets JAMAIS de clés factices, et n'inclus "flightPlan" que s'il change réellement). Réponds uniquement en français avec un JSON valide.`;
}

/**
 * Extrait et parse un JSON de patch (tolère les balises ```json et le texte autour).
 */
export function parseCircuitPatchJson(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new Error('Veuillez coller la réponse de modification retournée par votre assistant IA.');
  }

  let text = rawText.trim();
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    text = fencedMatch[1].trim();
  }

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Aucun objet JSON valide trouvé dans la réponse de modification.');
  }

  let parsed;
  try {
    parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
  } catch (err) {
    throw new Error(`Le JSON de modification est mal formatté (${err.message}).`);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Le patch JSON est vide ou invalide.');
  }

  // Tolère si l'IA a renvoyé directement un circuit ou un tableau days à la racine
  if (!parsed.circuitPatch && !parsed.seasonSummary) {
    if (Array.isArray(parsed.days) || Array.isArray(parsed.updatedDays) || parsed.budgetEstimateEur || parsed.flightPlan) {
      return {
        changeSummary: parsed.changeSummary || 'Modifications appliquées au circuit.',
        circuitPatch: parsed
      };
    }
    throw new Error('Le JSON ne contient ni "circuitPatch" ni "seasonSummary". Vérifiez la réponse copiée.');
  }

  return parsed;
}

/**
 * Fusionne un patch IA ciblé dans le plan existant sans toucher aux autres circuits,
 * ni aux risques pays, ni au comparatif voyagistes.
 */
export function applyCircuitPatchToPlan(plan, circuitId, patchObj) {
  if (!plan || !Array.isArray(plan.circuits)) {
    throw new Error('Aucun voyage actif à modifier.');
  }

  const merged = structuredClone(plan);
  const idx = merged.circuits.findIndex((c) => c.id === circuitId);
  const targetIdx = idx >= 0 ? idx : 0;
  const target = merged.circuits[targetIdx];

  if (patchObj.seasonSummary && typeof patchObj.seasonSummary === 'object') {
    const rawS = patchObj.seasonSummary;
    const verdict = rawS.weatherVerdict || rawS.recommendationLevel || '';
    const alertTitle = rawS.weatherAlertTitle || rawS.recommendationHeadline || '';
    const alertDetail = rawS.weatherAlertDetail || rawS.recommendationReason || rawS.weatherSummary || '';

    // Remplace proprement les champs météo pour éviter que l'ancienne alerte ne reste affichée
    merged.seasonSummary = {
      periodLabel: rawS.periodLabel || merged.seasonSummary?.periodLabel || 'Nouvelle période',
      avgTempC: rawS.avgTempC || merged.seasonSummary?.avgTempC || '—',
      weatherSummary: rawS.weatherSummary || alertDetail || merged.seasonSummary?.weatherSummary || '',
      crowdLevel: rawS.crowdLevel || merged.seasonSummary?.crowdLevel || 'Modérée',
      weatherVerdict: verdict || merged.seasonSummary?.weatherVerdict || 'favorable',
      weatherAlertTitle: alertTitle,
      weatherAlertDetail: alertDetail,
      bestPeriodRecommendation:
        rawS.bestPeriodRecommendation !== undefined
          ? rawS.bestPeriodRecommendation
          : (merged.seasonSummary?.bestPeriodRecommendation || '')
    };

    // Synchronise aussi le badge météo des circuits avec la nouvelle saison
    const newBadge = patchObj.circuitPatch?.weatherBadge || `${merged.seasonSummary.avgTempC} • ${merged.seasonSummary.periodLabel}`;
    merged.circuits.forEach((c) => {
      c.weatherBadge = newBadge;
    });
  }

  const cp = patchObj.circuitPatch;
  if (cp && typeof cp === 'object') {
    if (typeof cp.title === 'string' && cp.title.trim()) target.title = cp.title.trim();
    if (typeof cp.tagline === 'string' && cp.tagline.trim()) target.tagline = cp.tagline.trim();
    if (typeof cp.pace === 'string' && cp.pace.trim()) target.pace = cp.pace.trim();
    if (typeof cp.weatherBadge === 'string' && cp.weatherBadge.trim()) target.weatherBadge = cp.weatherBadge.trim();
    if (Array.isArray(cp.highlights) && cp.highlights.length > 0) target.highlights = cp.highlights;
    if (Number.isFinite(Number(cp.totalDistanceKm)) && Number(cp.totalDistanceKm) > 0) {
      target.totalDistanceKm = Math.round(Number(cp.totalDistanceKm));
    }

    if (cp.flightPlan && typeof cp.flightPlan === 'object' && Object.keys(cp.flightPlan).length > 0) {
      target.flightPlan = {
        ...(target.flightPlan || {}),
        ...cp.flightPlan
      };
    }

    if (cp.budgetEstimateEur && typeof cp.budgetEstimateEur === 'object') {
      const b = { ...(target.budgetEstimateEur || {}), ...cp.budgetEstimateEur };
      const sum =
        (Number(b.flightsTotal) || 0) +
        (Number(b.accommodationTotal) || 0) +
        (Number(b.localTransportTotal) || 0) +
        (Number(b.activitiesAndFoodTotal) || 0);
      b.grandTotal = Number(b.grandTotal) > 0 ? Math.round(Number(b.grandTotal)) : Math.round(sum);
      target.budgetEstimateEur = b;
    }

    if (Array.isArray(cp.days) && cp.days.length > 0) {
      target.days = cp.days;
    } else if (Array.isArray(cp.updatedDays) && cp.updatedDays.length > 0) {
      const existingDays = Array.isArray(target.days) ? [...target.days] : [];
      cp.updatedDays.forEach((upd) => {
        if (!upd || typeof upd !== 'object') return;
        const dNum = Number(upd.dayNumber);
        const existingIdx = existingDays.findIndex((d) => Number(d.dayNumber) === dNum);
        if (existingIdx >= 0) {
          existingDays[existingIdx] = { ...existingDays[existingIdx], ...upd };
        } else {
          existingDays.push(upd);
        }
      });
      existingDays.sort((a, b) => (Number(a.dayNumber) || 0) - (Number(b.dayNumber) || 0));
      target.days = existingDays;
    }
    const hasDetails = (Array.isArray(target.days) ? target.days : []).some((d) => {
      const hasActs = Array.isArray(d.activities) && d.activities.length > 0;
      const hasRealAccom = (Array.isArray(d.accommodationOptions) ? d.accommodationOptions : []).some(
        (a) =>
          a &&
          (a.isUserCustom ||
            Number(a.estimatedNightEur) > 0 ||
            (a.name && a.name.trim() !== '' && a.name.trim() !== 'Hébergement local recommandé'))
      );
      return hasActs || hasRealAccom;
    });
    if (hasDetails) {
      target.isOverviewOnly = false;
    }
  }

  if (Array.isArray(patchObj.organizedToursComparison) && patchObj.organizedToursComparison.length > 0) {
    merged.organizedToursComparison = patchObj.organizedToursComparison;
  }
  if (Array.isArray(patchObj.eventsAndFestivals) && patchObj.eventsAndFestivals.length > 0) {
    merged.eventsAndFestivals = patchObj.eventsAndFestivals;
  }
  if (Array.isArray(patchObj.advanceBookingAlerts) && patchObj.advanceBookingAlerts.length > 0) {
    merged.advanceBookingAlerts = patchObj.advanceBookingAlerts;
  }

  const normalized = validateAndNormalizePlan(merged);
  const updatedCircuit = normalized.circuits[targetIdx];

  return {
    plan: normalized,
    changeSummary: patchObj.changeSummary || 'Circuit mis à jour avec succès.',
    newDurationDays: updatedCircuit?.days?.length || null
  };
}

/**
 * Mode 2 temps (Phase 1) : génère uniquement l'aperçu léger des 3 circuits
 * (sans le détail des hôtels, restaurants ni activités) afin de réduire le JSON par ~3.
 */
export function buildTwoStepOverviewPrompt(criteria) {
  const basePrompt = buildTravelPrompt(criteria);
  return `${basePrompt}

MODE GÉNÉRATION EN 2 TEMPS (PHASE 1 — APERÇU LÉGER UNIQUEMENT) :
Pour rendre la réponse beaucoup plus rapide, légère et fiable, NE GÉNÈRE PAS encore le détail des hôtels, restaurants, activités ni pièges à éviter :
- Renseigne normalement : seasonSummary, countryRisks, eventsAndFestivals, advanceBookingAlerts, majorDisruptiveEvents et checklist.
- NE RECHERCHE PAS les voyagistes / tour-opérateurs en Phase 1 : laisse "organizedToursComparison": [] (l'utilisateur pourra lancer la recherche de voyagistes ensuite selon ses dates ou en Phase 2).
- Pour chacun des 3 circuits, mets "isOverviewOnly": true, renseigne title, tagline, highlights, totalDistanceKm, pace, weatherBadge, flightPlan (complet avec transportBreakdown et flightChoiceRationale) et budgetEstimateEur.
- Pour days[] de chaque circuit, renseigne UNIQUEMENT : dayNumber, locationName, title, summary (1–2 phrases), travelTime, transferFromPrev ({ mode, label, fromStation, toStation }), startLocation ({ name, lat, lng } si départ différent), routeLegs (si multi-tronçons voiture/train) et coordinates ({ lat, lng }). Laisse activities: [], accommodationOptions: [], meals: { lunch: [], dinner: [] }, toAvoid: [].

Respecte EXACTEMENT les noms de clés racines ci-dessous (en particulier le tableau "circuits" contenant les 3 propositions) et réponds UNIQUEMENT avec un bloc de code JSON valide (\`\`\`json ... \`\`\`), sans aucun texte avant ni après :

\`\`\`json
{
  "destination": "${criteria.destination}",
  "seasonSummary": {
    "periodLabel": "Mois / Saison",
    "avgTempC": "18°C - 24°C",
    "weatherSummary": "Résumé météo en 1 phrase.",
    "crowdLevel": "Modérée",
    "weatherVerdict": "favorable | mitige | deconseille",
    "weatherAlertTitle": "Période favorable (ou Période déconseillée — ...)",
    "weatherAlertDetail": "Explication concrète.",
    "bestPeriodRecommendation": "Mois idéaux recommandés"
  },
  "countryRisks": {
    "overallRiskLevel": "faible | modere | eleve | deconseille",
    "summary": "Synthèse factuelle en 1 phrase.",
    "security": ["Point sécurité 1"],
    "health": ["Vaccins / santé"],
    "naturalAndRoads": ["Risques naturels / routes"],
    "practicalRules": ["Visa / formalités"],
    "officialAdvisoryUrl": ""
  },
  "organizedToursComparison": [],
  "circuits": [
    {
      "id": "classique",
      "style": "Classique / Incontournable",
      "title": "Titre du circuit",
      "tagline": "Phrase d'accroche courte",
      "isOverviewOnly": true,
      "highlights": ["Point fort 1", "Point fort 2", "Point fort 3"],
      "totalDistanceKm": 1200,
      "pace": "${criteria.pace}",
      "weatherBadge": "20°C moy. • Ensoleillé",
      "flightPlan": {
        "isOpenJaw": false,
        "arrivalAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
        "departureAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
        "airlines": ["Air France"],
        "airlineDetails": [{ "name": "Air France", "url": "https://www.airfrance.fr/" }],
        "domesticFlights": [],
        "transportBreakdown": [
          {
            "mode": "flight",
            "label": "Avion",
            "role": "Vol international A/R",
            "routes": ["CDG → XXX (aller-retour)"],
            "operators": [{ "name": "Air France", "url": "https://www.airfrance.fr/" }],
            "estimatedBudgetEur": 700,
            "tips": "Conseil court."
          }
        ],
        "typicalStops": "Direct ou 1 escale",
        "avgFlightDuration": "3h30 - 5h00",
        "estimatedPricePerPersonEur": { "min": 250, "max": 450 },
        "flightChoiceRationale": "Explication en 2 phrases du choix des aéroports et compagnies.",
        "bookingTip": "Conseil court sur les billets d'avion."
      },
      "budgetEstimateEur": {
        "flightsTotal": 700,
        "accommodationTotal": 1200,
        "localTransportTotal": 450,
        "activitiesAndFoodTotal": 850,
        "grandTotal": 3200
      },
      "days": [
        {
          "dayNumber": 1,
          "title": "Titre de la journée",
          "locationName": "Ville / Étape",
          "summary": "Résumé de l'étape en 1 à 2 phrases.",
          "coordinates": { "lat": 45.7640, "lng": 4.8357 },
          "startLocation": { "name": "Point de départ du jour", "lat": 45.7640, "lng": 4.8357 },
          "travelTime": "1h30 (110 km)",
          "transferFromPrev": { "mode": "flight | train | car | ferry", "label": "Vol / Train / Voiture", "fromStation": "", "toStation": "" },
          "routeLegs": [],
          "activities": [],
          "toAvoid": [],
          "meals": { "lunch": [], "dinner": [] },
          "accommodationOptions": []
        }
      ]
    }
  ],
  "checklist": [
    { "category": "Documents & Logistique", "items": ["Élément 1", "Élément 2"] }
  ],
  "eventsAndFestivals": [],
  "advanceBookingAlerts": [],
  "majorDisruptiveEvents": []
}
\`\`\`

Vérifie bien que "circuits" contient 3 objets complets et que chaque circuit contient ${criteria.durationDays} jours dans "days" avec de vraies coordonnées GPS numériques (lat, lng).`;
}

/**
 * Mode 2 temps (Phase 2) : génère le détail complet jour par jour UNIQUEMENT pour le circuit choisi.
 */
export function buildCircuitDetailExpansionPrompt(criteria, circuit) {
  const daysOutline = (circuit?.days || [])
    .map((d) => `J${d.dayNumber} — ${d.locationName} : ${d.title} (${d.summary || ''})`)
    .join('\n');
  const hotelStandingsText =
    Array.isArray(criteria?.hotelStandings) && criteria.hotelStandings.length > 0
      ? criteria.hotelStandings.join(', ')
      : 'Confort (3★)';
  const accomTypes = Array.isArray(criteria?.accommodations) && criteria.accommodations.length > 0
    ? criteria.accommodations.join(', ')
    : 'Hôtel, Gîte / Appartement';
  const diningStylesText =
    Array.isArray(criteria?.diningStyles) && criteria.diningStyles.length > 0
      ? criteria.diningStyles.join(', ')
      : 'Cuisine familiale / Bistrot';
  const tourFormatLabelsMap = {
    private: 'Privatif / Sur mesure',
    small_group: 'Petit groupe (4–14 pers.)',
    group: 'Groupe accompagné',
    self_drive: 'Autotour / Liberté',
    adventure: 'Trek / Aventure guidée'
  };
  const selectedTourFormats =
    Array.isArray(criteria?.organizedTourFormats) && criteria.organizedTourFormats.length > 0
      ? criteria.organizedTourFormats
      : ['private', 'small_group', 'group', 'self_drive', 'adventure'];
  const organizedFormatsText = selectedTourFormats.map((f) => tourFormatLabelsMap[f] || f).join(', ');
  const hasFlightInExpansion = Array.isArray(criteria?.selectedPrimaryTransports)
    ? criteria.selectedPrimaryTransports.includes('flight')
    : (criteria?.transportMode || 'flight') === 'flight';
  const nearbyAirportsList = hasFlightInExpansion
    ? (Array.isArray(criteria?.nearbyAirports) && criteria.nearbyAirports.length > 0
        ? criteria.nearbyAirports.slice(0, 8).map((a) => `${a.iata} (${a.city}, ${a.distanceKm} km)`).join(', ')
        : (criteria?.originLabel || criteria?.originIata || 'LYS'))
    : '';

  return `Tu es un expert en création de voyages sur mesure et en recherche web.
Génère MAINTENANT le DOSSIER COMPLET (même niveau d'exigence et de richesse qu'une génération complète : étapes jour par jour, transports détaillés, budget affiné ET comparatif approfondi d'agences/voyagistes) UNIQUEMENT pour le circuit sélectionné ci-dessous :
- Destination : ${criteria?.destination || ''}
- Circuit choisi : "${circuit?.title || ''}" (${circuit?.style || ''}, id="${circuit?.id || 'classique'}")
- Dates : du ${formatDateFr(criteria?.startDate)} au ${formatDateFr(criteria?.endDate)} (${circuit?.days?.length || criteria?.durationDays || 10} jours)
- Départ / résidence : ${criteria?.homeCity || ''} — Transports choisis : ${(criteria?.selectedPrimaryTransports || [criteria?.transportMode || 'flight']).join(' + ')}${criteria?.trainDepartureStation ? ` • Gare : ${criteria.trainDepartureStation} (inclure gare TGV la plus proche)` : ''}${criteria?.selectedPrimaryTransports?.includes('car') || criteria?.transportMode === 'car' ? (criteria?.carUsageMode === 'rental' ? ` • Voiture de location : ${criteria.carRentalCity || criteria?.homeCity || ''} (et gares TGV proches)` : ' • Voiture personnelle (sans location)') : ''}${hasFlightInExpansion ? ` — Aéroports proches : ${nearbyAirportsList}` : ` — Retour obligatoire inclus jusqu'à ${criteria?.arrivalCity?.trim() || criteria?.homeCity || 'la ville de départ'}` }
- Voyageurs : ${criteria?.adults || 2} adulte(s)${criteria?.childrenAges?.length ? ` + ${criteria.childrenAges.length} enfant(s) (${criteria.childrenAges.join(', ')} ans)` : ''}
- Hébergements souhaités : ${accomTypes} (Gamme : ${hotelStandingsText})
- Restauration souhaitée : ${diningStylesText}
- Formules de voyages organisés à rechercher : ${organizedFormatsText}

ÉTAPES FIXÉES DU CIRCUIT (conserve ces dayNumber, locationName, coordinates et transferFromPrev) :
${daysOutline}

EXIGENCES DE NIVEAU COMPLET (4 VOLETS OBLIGATOIRES) :
1. JOURNÉES COMPLÈTES (circuitPatch.days) :
   - Activités concrètes avec isPaid, isMajorExpense, estimatedPricePerPersonEur, providerName, providerUrl, photoQuery, et au moins 2 prestataires vérifiés dans providers[] pour chaque activité payante multi-opérateurs.
   - 3 vrais restaurants pour le midi et 3 pour le soir (adaptés à ${diningStylesText}).
   - 3 à 4 vrais hébergements par nuitée (sauf le dernier jour retour) dans les gammes demandées.
   - toAvoid[] : 0 à 2 pièges réels ou prestataires à éviter si pertinent (laisser [] sinon).
2. PARTIE TRANSPORTS COMPLÈTE (circuitPatch.flightPlan + circuitPatch.budgetEstimateEur) :
   - Précise isOpenJaw, arrivalAirport, departureAirport, airlines, airlineDetails (URLs officielles), domesticFlights (vols intérieurs avec codes IATA, compagnie locale, durée, tarif et raison), transportBreakdown (une fiche détaillée par mode de transport réellement utilisé : avion, train, voiture/4x4, bus, ferry…), typicalStops, avgFlightDuration, estimatedPricePerPersonEur, flightChoiceRationale (explication claire du choix des aéroports/vols) et bookingTip.
   - Mets à jour circuitPatch.budgetEstimateEur (flightsTotal, accommodationTotal, localTransportTotal, activitiesAndFoodTotal, grandTotal).
3. PARTIE AGENCES & VOYAGISTES APPROFONDIE (organizedToursComparison) :
   - Effectue une recherche web approfondie auprès des voyagistes français (spécialistes indépendants + grands tour-opérateurs) ET des agences locales basées dans le pays (${criteria?.destination || ''}), y compris les offres uniquement sur devis (isQuoteOnly: true) et les départs à d'autres dates (datesMatch: "exact" | "flexible" | "other_dates", avec datesNote).
   - Indique clairement operatorOrigin ("france" | "local"), operatorCountry, tourFormat, includes, excludes et l'URL officielle vérifiée.
4. RÈGLES ANTI-INVENTION :
   - Laisse rating: "", reviewSnippet: "" et url: "" / websiteUrl: "" si tu n'as pas vérifié l'information en ligne (NE JAMAIS INVENTER).

IMPORTANT : Réponds UNIQUEMENT avec un bloc JSON valide (\`\`\`json ... \`\`\`) respectant EXACTEMENT cette structure :
\`\`\`json
{
  "circuitId": "${circuit?.id || 'classique'}",
  "changeSummary": "Dossier complet généré (étapes, transports et agences) pour ${circuit?.title || 'ce circuit'}",
  "organizedToursComparison": [
    {
      "operatorName": "Nom réel du voyagiste",
      "operatorOrigin": "france | local",
      "operatorCountry": "France (ou pays local)",
      "tourTitle": "Titre réel du circuit ou offre sur mesure",
      "tourFormat": "Privatif / Sur mesure | Petit groupe | Groupe accompagné | Autotour / Liberté | Trek / Aventure",
      "durationDays": ${circuit?.days?.length || criteria?.durationDays || 10},
      "estimatedPricePerPersonEur": 2890,
      "isQuoteOnly": false,
      "datesMatch": "exact | flexible | other_dates",
      "datesNote": "Disponibilités",
      "includes": "Vols, hébergements, transferts, guide",
      "excludes": "Repas libres, assurances",
      "styleNote": "Style du circuit",
      "url": ""
    }
  ],
  "circuitPatch": {
    "flightPlan": {
      "isOpenJaw": false,
      "arrivalAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
      "departureAirport": { "iata": "XXX", "name": "Nom aéroport", "city": "Ville" },
      "airlines": ["Air France"],
      "airlineDetails": [{ "name": "Air France", "url": "https://www.airfrance.fr/" }],
      "domesticFlights": [],
      "transportBreakdown": [
        {
          "mode": "flight",
          "label": "Avion",
          "role": "Vol international A/R",
          "routes": ["CDG → XXX"],
          "operators": [{ "name": "Air France", "url": "https://www.airfrance.fr/" }],
          "estimatedBudgetEur": 800,
          "tips": "Conseil concret."
        }
      ],
      "typicalStops": "Direct ou 1 escale",
      "avgFlightDuration": "8h30 - 11h00",
      "estimatedPricePerPersonEur": { "min": 650, "max": 950 },
      "flightChoiceRationale": "Explication en 2 phrases du choix des aéroports et compagnies.",
      "bookingTip": "Conseil sur les billets d'avion."
    },
    "budgetEstimateEur": {
      "flightsTotal": 1600,
      "accommodationTotal": 1800,
      "localTransportTotal": 650,
      "activitiesAndFoodTotal": 950,
      "grandTotal": 5000
    },
    "days": [
      {
        "dayNumber": 1,
        "locationName": "Ville étape",
        "title": "Titre du jour",
        "summary": "Résumé détaillé",
        "travelTime": "2h00 (140 km)",
        "transferFromPrev": { "mode": "flight | train | car | ferry", "label": "Vol / TGV / Voiture" },
        "coordinates": { "lat": 0.0, "lng": 0.0 },
        "logisticsTip": "Conseil pratique",
        "activities": [
          { "title": "Nom visite", "isPaid": true, "isMajorExpense": false, "estimatedPricePerPersonEur": 20, "providerName": "", "providerUrl": "", "providers": [], "rating": "", "reviewSnippet": "", "photoQuery": "Site" }
        ],
        "toAvoid": [],
        "meals": {
          "lunch": [{ "name": "Restaurant", "cuisine": "Locale", "priceRangeEur": "15–25 €/pers", "url": "", "rating": "", "reviewSnippet": "" }],
          "dinner": [{ "name": "Restaurant", "cuisine": "Locale", "priceRangeEur": "20–35 €/pers", "url": "", "rating": "", "reviewSnippet": "" }]
        },
        "accommodationOptions": [
          { "name": "Nom Hôtel", "type": "Hôtel", "standing": "3★", "roomConfig": "1 chambre double", "estimatedNightEur": 120, "websiteUrl": "", "rating": "", "reviewSnippet": "" }
        ]
      }
    ]
  }
}
\`\`\``;
}

/**
 * Construit un prompt dédié 100 % à la recherche approfondie de voyagistes
 * (agences indépendantes/spécialisées françaises + grands tour-opérateurs + agences locales du pays).
 */
export function buildDeepToursSearchPrompt(criteria, existingTours = [], extraNote = '') {
  const tourFormatLabelsMap = {
    private: 'Privatif / Sur mesure',
    small_group: 'Petit groupe (4–14 pers.)',
    group: 'Groupe accompagné',
    self_drive: 'Autotour / Liberté',
    adventure: 'Trek / Aventure guidée'
  };
  const selectedTourFormats =
    Array.isArray(criteria?.organizedTourFormats) && criteria.organizedTourFormats.length > 0
      ? criteria.organizedTourFormats
      : ['private', 'small_group', 'group', 'self_drive', 'adventure'];
  const organizedFormatsText = selectedTourFormats.map((f) => tourFormatLabelsMap[f] || f).join(', ');
  const existingNames = Array.isArray(existingTours) && existingTours.length > 0
    ? [...new Set(existingTours.map((t) => t.operatorName).filter(Boolean))].join(', ')
    : 'Aucun pour le moment';

  return `Tu es un expert en recherche web de voyagistes et agences de voyages francophones et locales.
Effectue une RECHERCHE WEB TRÈS APPROFONDIE ET EXHAUSTIVE dédiée UNIQUEMENT aux voyages organisés et séjours sur mesure pour :
- Destination : ${criteria?.destination || 'Destination choisie'}
- Durée indicative : ${criteria?.durationDays || 10} jours
- Dates souhaitées : du ${formatDateFr(criteria?.startDate)} au ${formatDateFr(criteria?.endDate)}
- Formules recherchées : ${organizedFormatsText}
${extraNote && String(extraNote).trim() ? `- Demandes / agences spécifiques à tester en priorité : ${String(extraNote).trim()}\n` : ''}
- Voyagistes déjà listés (évite les doublons exacts et cherche EN PRIORITÉ d'autres opérateurs) : ${existingNames}

CONSIGNES DE RECHERCHE :
1. Teste un MAXIMUM de voyagistes (vise 15 à 25+ résultats réels vérifiés, sans limite) :
   - Agences françaises spécialisées et indépendantes (ex : Samsara Voyages, Makila Voyages, Sensations du Monde, Shanti Travel, Continents Insolites, Huwans, La Balaguère, Tirawa, Tamera, Atalante, Chamina Voyages, Voyages Confidentiels, Viventura, Puraventura, Alma Latina, etc. selon la destination) ;
   - Grands voyagistes français (Voyageurs du Monde, Comptoir des Voyages, Terres d'Aventure, Nomade Aventure, Allibert Trekking, Evaneos, Marco Vasco, Kuoni, TUI / Nouvelles Frontières, Salaün Holidays, Arts et Vie, Havas Voyages, Club Aventure…) ;
   - Agences LOCALES / RÉCEPTIVES basées directement dans le pays choisi (${criteria?.destination || 'sur place'}).
2. INCLUS AUSSI les voyagistes qui ne proposent que des voyages **sur devis** ("isQuoteOnly": true, "estimatedPricePerPersonEur": 0) ET les circuits dont les **dates de départ ne correspondent pas exactement** ("datesMatch": "other_dates" ou "flexible", avec "datesNote").
3. Ne mets une URL que si tu l'as vérifiée en ligne sur le site officiel du voyagiste (fiche circuit, page sur-mesure/devis ou page destination du voyagiste — JAMAIS Google/Bing).

IMPORTANT : Réponds UNIQUEMENT avec un bloc de code JSON valide (\`\`\`json ... \`\`\`), sans aucun texte avant ni après :
\`\`\`json
{
  "organizedToursComparison": [
    {
      "operatorName": "Nom réel du voyagiste (ex: Samsara Voyages)",
      "operatorOrigin": "france | local",
      "operatorCountry": "France (ou pays de l'agence locale)",
      "tourTitle": "Titre réel du circuit ou offre sur mesure",
      "tourFormat": "Privatif / Sur mesure | Petit groupe | Groupe accompagné | Autotour / Liberté | Trek / Aventure",
      "durationDays": ${criteria?.durationDays || 10},
      "estimatedPricePerPersonEur": 0,
      "isQuoteOnly": true,
      "datesMatch": "exact | flexible | other_dates",
      "datesNote": "Dates flexibles toute l'année (ou autres dates disponibles)",
      "includes": "Ce qui est inclus",
      "excludes": "Ce qui n'est pas inclus",
      "styleNote": "Courte description du style de voyage",
      "url": "https://www.exemple-voyagiste.com/..."
    }
  ]
}
\`\`\``;
}
