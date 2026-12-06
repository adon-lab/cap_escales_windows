/**
 * Validateurs de formulaire et de structure JSON issue de l'API IA ou de Gemini Web.
 * Rétrocompatible avec les anciens voyages sauvegardés en localStorage.
 */

import { isValidDirectTourPageUrl } from '../services/bookingLinks.js';
import { diffDaysIso, toIsoDate } from './formatters.js';

/**
 * Valide les critères saisis dans le formulaire principal.
 */
export function validateTripCriteria(criteria) {
  const errors = [];

  if (!criteria.destination || criteria.destination.trim().length < 2) {
    errors.push('Veuillez saisir une destination (pays ou région).');
  }

  const transportMode = criteria.transportMode || 'flight';
  if (transportMode === 'other') {
    const desc = (criteria.otherTransportDescription || '').trim();
    if (desc.length < 3) {
      errors.push('Veuillez décrire le moyen de transport utilisé dans le champ libre.');
    }
  } else if (transportMode === 'flight') {
    if (!criteria.originIata || !/^[A-Z]{3}$/.test(criteria.originIata)) {
      errors.push('Veuillez indiquer un code aéroport de départ valide (3 lettres IATA, ex : LYS, CDG).');
    }
  } else {
    const originText = (criteria.originLabel || criteria.originIata || '').trim();
    if (originText.length < 2) {
      errors.push('Veuillez indiquer votre ville, gare ou port de départ.');
    }
  }

  if (!criteria.startDate) {
    errors.push('Veuillez sélectionner une date de départ.');
  } else if (!criteria.endDate || !criteria.durationDays || criteria.durationDays < 1) {
    errors.push('Veuillez indiquer la durée du séjour ou une date de retour.');
  } else {
    const todayIso = toIsoDate(new Date());
    if (criteria.startDate < todayIso) {
      errors.push('La date de départ ne peut pas être antérieure à aujourd\'hui.');
    }

    const nights = diffDaysIso(criteria.startDate, criteria.endDate);
    const duration = nights + 1;
    if (nights < 0) {
      errors.push('La date de retour doit être postérieure ou égale à la date de départ.');
    } else if (duration > 46) {
      errors.push('La durée maximale prise en charge est de 46 jours.');
    }
  }

  if (!Number.isInteger(criteria.adults) || criteria.adults < 1 || criteria.adults > 12) {
    errors.push('Le nombre d\'adultes doit être compris entre 1 et 12.');
  }

  if (criteria.childrenAges.length > 8) {
    errors.push('Le nombre maximum d\'enfants est limité à 8.');
  }

  if (!criteria.accommodations || criteria.accommodations.length === 0) {
    errors.push('Sélectionnez au moins un type d\'hébergement.');
  }

  if (criteria.budgetCapEur !== null && criteria.budgetCapEur !== undefined && criteria.budgetCapEur !== '') {
    const cap = Number(criteria.budgetCapEur);
    if (!Number.isFinite(cap) || cap < 200) {
      errors.push('Le plafond budgétaire doit être supérieur ou égal à 200 €.');
    }
  }

  if (Array.isArray(criteria.majorStops) && criteria.majorStops.length > 0 && criteria.durationDays > 0) {
    const assignedDays = criteria.majorStops.reduce((sum, s) => sum + (Number(s.days) || 0), 0);
    if (assignedDays > criteria.durationDays) {
      errors.push(
        `Le cumul des jours demandés sur vos étapes majeures (${assignedDays} j) dépasse la durée totale du voyage (${criteria.durationDays} j).`
      );
    }
  }

  return errors;
}

/**
 * Normalise une activité (chaîne simple ou objet détaillé avec tarif & prestataire).
 */
function normalizeActivityItem(raw) {
  if (typeof raw === 'string') {
    return {
      title: raw,
      isPaid: false,
      isMajorExpense: false,
      estimatedPricePerPersonEur: 0,
      providerName: '',
      providerUrl: '',
      providers: [],
      note: '',
      rating: '',
      reviewSnippet: '',
      photoQuery: ''
    };
  }
  const price = Math.max(0, Number(raw?.estimatedPricePerPersonEur) || 0);
  const isPaid = Boolean(raw?.isPaid) || price > 0;
  const providers = Array.isArray(raw?.providers)
    ? raw.providers
        .filter((p) => p && (typeof p === 'string' || p.name))
        .map((p) =>
          typeof p === 'string'
            ? { name: p.trim(), url: '', rating: '', estimatedPricePerPersonEur: price, highlight: '' }
            : {
                name: String(p.name || '').trim(),
                url: String(p.url || '').trim(),
                rating: String(p.rating || '').trim(),
                estimatedPricePerPersonEur: Math.max(0, Number(p.estimatedPricePerPersonEur) || price),
                highlight: String(p.highlight || '').trim()
              }
        )
        .filter((p) => p.name)
    : [];

  const primaryProviderName = String(raw?.providerName || providers[0]?.name || '').trim();
  const primaryProviderUrl = String(raw?.providerUrl || providers[0]?.url || '').trim();

  return {
    title: raw?.title || 'Activité',
    isPaid,
    isMajorExpense: Boolean(raw?.isMajorExpense) || price >= 80,
    estimatedPricePerPersonEur: price,
    providerName: primaryProviderName,
    providerUrl: primaryProviderUrl,
    providers,
    note: raw?.note || '',
    rating: String(raw?.rating || '').trim(),
    reviewSnippet: String(raw?.reviewSnippet || '').trim(),
    photoQuery: String(raw?.photoQuery || '').trim()
  };
}

/**
 * Normalise la liste des visites / activités / prestataires à éviter sur une étape.
 */
function normalizeToAvoidList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && (typeof item === 'string' || item.name || item.title))
    .map((item) => {
      if (typeof item === 'string') {
        return {
          name: item.trim(),
          category: 'visite',
          rating: '',
          reason: '',
          betterAlternative: ''
        };
      }
      const rawCat = String(item.category || 'visite').toLowerCase();
      const category = rawCat.includes('prest')
        ? 'prestataire'
        : rawCat.includes('activ')
          ? 'activite'
          : rawCat.includes('rest')
            ? 'restaurant'
            : rawCat.includes('pieg') || rawCat.includes('pièg')
              ? 'piege'
              : 'visite';
      return {
        name: String(item.name || item.title || '').trim(),
        category,
        rating: String(item.rating || '').trim(),
        reason: String(item.reason || item.note || '').trim(),
        betterAlternative: String(item.betterAlternative || item.alternative || '').trim()
      };
    })
    .filter((item) => item.name);
}

/**
 * Normalise une suggestion de restaurant (midi ou soir).
 */
function normalizeMealList(rawList) {
  if (!rawList) return [];
  const arr = Array.isArray(rawList) ? rawList : [rawList];
  return arr
    .filter((item) => item && (typeof item === 'string' || item.name))
    .map((item) => {
      if (typeof item === 'string') {
        return { name: item, cuisine: 'Cuisine locale', priceRangeEur: '15–30 €', url: '', rating: '', reviewSnippet: '' };
      }
      return {
        name: item.name || 'Restaurant local',
        cuisine: item.cuisine || 'Cuisine locale',
        priceRangeEur: item.priceRangeEur || '15–30 €',
        url: item.url || '',
        rating: String(item.rating || '').trim(),
        reviewSnippet: String(item.reviewSnippet || '').trim()
      };
    });
}

/**
 * Normalise les propositions d'hébergements (tableau accommodationOptions ou objet unique accommodation).
 */
function normalizeAccommodations(day) {
  const options = Array.isArray(day.accommodationOptions) && day.accommodationOptions.length > 0
    ? day.accommodationOptions
    : day.accommodation
      ? [day.accommodation]
      : [];

  const normalized = options.map((acc) => ({
    name: acc?.name || 'Hébergement local recommandé',
    type: acc?.type || 'Hôtel / Gîte',
    roomConfig: acc?.roomConfig || 'Selon le groupe',
    estimatedNightEur: Math.max(0, Number(acc?.estimatedNightEur) || 0),
    websiteUrl: acc?.websiteUrl || acc?.url || '',
    note: acc?.note || '',
    rating: String(acc?.rating || '').trim(),
    reviewSnippet: String(acc?.reviewSnippet || '').trim()
  }));

  if (normalized.length === 0) {
    normalized.push({
      name: 'Hébergement local recommandé',
      type: 'Hôtel / Gîte',
      roomConfig: 'Selon le groupe',
      estimatedNightEur: 0,
      websiteUrl: '',
      note: ''
    });
  }

  return normalized;
}

function hasRealAccommodation(day) {
  const options = Array.isArray(day?.accommodationOptions) ? day.accommodationOptions : [];
  return options.some(
    (a) =>
      a &&
      (a.isUserCustom ||
        Number(a.estimatedNightEur) > 0 ||
        (a.name && a.name.trim() !== '' && a.name.trim() !== 'Hébergement local recommandé'))
  );
}

/**
 * Normalise la liste des compagnies aériennes (chaînes ou objets {name, url}).
 */
function normalizeAirlines(flightPlan) {
  const rawDetails = Array.isArray(flightPlan?.airlineDetails) ? flightPlan.airlineDetails : [];
  const rawNames = Array.isArray(flightPlan?.airlines) ? flightPlan.airlines : [];

  const byName = new Map();
  rawDetails.forEach((a) => {
    if (a?.name) {
      byName.set(a.name.trim(), { name: a.name.trim(), url: a.url || '' });
    }
  });
  rawNames.forEach((item) => {
    if (typeof item === 'string' && item.trim()) {
      const name = item.trim();
      if (!byName.has(name)) byName.set(name, { name, url: '' });
    } else if (item?.name) {
      byName.set(item.name.trim(), { name: item.name.trim(), url: item.url || '' });
    }
  });

  const airlineDetails = Array.from(byName.values());
  return {
    airlines: airlineDetails.map((a) => a.name),
    airlineDetails
  };
}

/**
 * Vérifie et assainit le JSON retourné par Gemini / Gemini Web pour garantir la conformité UI.
 */
export function validateAndNormalizePlan(rawPlan) {
  if (!rawPlan || typeof rawPlan !== 'object') {
    throw new Error('La réponse générée est vide ou invalide.');
  }

  let sourcePlan = rawPlan;
  const pickCircuitsArray = (obj) => {
    if (!obj || typeof obj !== 'object') return null;
    if (Array.isArray(obj.circuits) && obj.circuits.length > 0) return obj.circuits;
    const aliases = ['itineraries', 'trips', 'propositions', 'voyages', 'options', 'routes'];
    for (const key of aliases) {
      const candidate = obj[key];
      if (
        Array.isArray(candidate) &&
        candidate.length > 0 &&
        candidate.some((c) => c && typeof c === 'object' && (Array.isArray(c.days) || c.title))
      ) {
        return candidate;
      }
    }
    return null;
  };

  let rawCircuits = null;
  if (Array.isArray(rawPlan)) {
    if (rawPlan.some((c) => c && typeof c === 'object' && (Array.isArray(c.days) || c.title))) {
      rawCircuits = rawPlan;
      sourcePlan = { circuits: rawCircuits };
    }
  } else {
    rawCircuits = pickCircuitsArray(sourcePlan);
    if (!rawCircuits) {
      const wrappers = ['plan', 'tripPlan', 'voyage', 'data', 'result', 'response'];
      for (const w of wrappers) {
        const sub = rawPlan[w];
        if (sub && typeof sub === 'object' && !Array.isArray(sub)) {
          const found = pickCircuitsArray(sub);
          if (found) {
            sourcePlan = sub;
            rawCircuits = found;
            break;
          }
        }
      }
    }
  }

  if (!Array.isArray(rawCircuits) || rawCircuits.length === 0) {
    throw new Error('Aucun circuit n\'a été trouvé dans la réponse.');
  }

  rawPlan = sourcePlan;

  const circuits = rawCircuits.map((circuit, index) => {
    const days = Array.isArray(circuit.days) ? circuit.days : [];
    if (days.length === 0) {
      throw new Error(`Le circuit "${circuit.title || index + 1}" ne contient aucune journée détaillée.`);
    }

    const normalizedDays = days.map((day, dIdx) => {
      const accommodationOptions = normalizeAccommodations(day);
      return {
        dayNumber: Number(day.dayNumber) || dIdx + 1,
        title: day.title || `Jour ${dIdx + 1}`,
        locationName: day.locationName || rawPlan.destination || 'Étape',
        summary: String(day.summary || '').trim(),
        coordinates: {
          lat: Number(day.coordinates?.lat) || 0,
          lng: Number(day.coordinates?.lng) || 0
        },
        startLocation:
          day.startLocation &&
          Number.isFinite(Number(day.startLocation.lat)) &&
          Number.isFinite(Number(day.startLocation.lng)) &&
          !(Number(day.startLocation.lat) === 0 && Number(day.startLocation.lng) === 0)
            ? {
                name: String(day.startLocation.name || '').trim(),
                lat: Number(day.startLocation.lat),
                lng: Number(day.startLocation.lng)
              }
            : null,
        travelTime: day.travelTime || 'Sur place',
        transferFromPrev:
          day.transferFromPrev && typeof day.transferFromPrev === 'object'
            ? {
                mode: String(day.transferFromPrev.mode || '').trim().toLowerCase(),
                label: String(day.transferFromPrev.label || '').trim(),
                fromStation: String(day.transferFromPrev.fromStation || '').trim(),
                toStation: String(day.transferFromPrev.toStation || '').trim(),
                fromCoords:
                  day.transferFromPrev.fromCoords &&
                  Number.isFinite(Number(day.transferFromPrev.fromCoords.lat)) &&
                  Number.isFinite(Number(day.transferFromPrev.fromCoords.lng))
                    ? { lat: Number(day.transferFromPrev.fromCoords.lat), lng: Number(day.transferFromPrev.fromCoords.lng) }
                    : null,
                toCoords:
                  day.transferFromPrev.toCoords &&
                  Number.isFinite(Number(day.transferFromPrev.toCoords.lat)) &&
                  Number.isFinite(Number(day.transferFromPrev.toCoords.lng))
                    ? { lat: Number(day.transferFromPrev.toCoords.lat), lng: Number(day.transferFromPrev.toCoords.lng) }
                    : null
              }
            : null,
        routeLegs: Array.isArray(day.routeLegs)
          ? day.routeLegs
              .filter(
                (leg) =>
                  leg &&
                  leg.fromCoords &&
                  leg.toCoords &&
                  Number.isFinite(Number(leg.fromCoords.lat)) &&
                  Number.isFinite(Number(leg.fromCoords.lng)) &&
                  Number.isFinite(Number(leg.toCoords.lat)) &&
                  Number.isFinite(Number(leg.toCoords.lng))
              )
              .map((leg) => ({
                mode: String(leg.mode || 'car').trim().toLowerCase(),
                fromName: String(leg.fromName || '').trim(),
                toName: String(leg.toName || '').trim(),
                fromCoords: { lat: Number(leg.fromCoords.lat), lng: Number(leg.fromCoords.lng) },
                toCoords: { lat: Number(leg.toCoords.lat), lng: Number(leg.toCoords.lng) },
                label: String(leg.label || '').trim()
              }))
          : [],
        activities: Array.isArray(day.activities) ? day.activities.map(normalizeActivityItem) : [],
        toAvoid: normalizeToAvoidList(day.toAvoid || day.avoidList),
        meals: {
          lunch: normalizeMealList(day.meals?.lunch),
          dinner: normalizeMealList(day.meals?.dinner)
        },
        logisticsTip: day.logisticsTip || '',
        accommodation: accommodationOptions[0],
        accommodationOptions
      };
    });

    const arrivalRaw = String(circuit.flightPlan?.arrivalAirport?.iata || '').trim();
    const departureRaw = String(circuit.flightPlan?.departureAirport?.iata || arrivalRaw).trim();
    const arrivalIata = /^[A-Za-z]{3}$/.test(arrivalRaw) ? arrivalRaw.toUpperCase() : (arrivalRaw || 'DEP');
    const departureIata = /^[A-Za-z]{3}$/.test(departureRaw) ? departureRaw.toUpperCase() : (departureRaw || arrivalIata);
    const { airlines, airlineDetails } = normalizeAirlines(circuit.flightPlan);

    const domesticFlights = Array.isArray(circuit.flightPlan?.domesticFlights)
      ? circuit.flightPlan.domesticFlights
          .filter((df) => df && (df.fromIata || df.fromCity) && (df.toIata || df.toCity))
          .map((df) => ({
            dayNumber: Math.max(1, Number(df.dayNumber) || 1),
            fromIata: String(df.fromIata || '').toUpperCase().slice(0, 3),
            fromCity: df.fromCity || df.fromIata || '',
            toIata: String(df.toIata || '').toUpperCase().slice(0, 3),
            toCity: df.toCity || df.toIata || '',
            airlineName: df.airlineName || (Array.isArray(df.airlines) ? df.airlines[0]?.name || df.airlines[0] : '') || 'Compagnie locale',
            airlineUrl: df.airlineUrl || (Array.isArray(df.airlines) ? df.airlines[0]?.url : '') || '',
            duration: df.duration || '1h00',
            estimatedPricePerPersonEur: Math.max(0, Number(df.estimatedPricePerPersonEur) || 0),
            reason: df.reason || ''
          }))
      : [];

    const transportBreakdown = Array.isArray(circuit.flightPlan?.transportBreakdown)
      ? circuit.flightPlan.transportBreakdown
          .filter((tb) => tb && (tb.mode || tb.label))
          .map((tb) => ({
            mode: String(tb.mode || 'other').trim().toLowerCase(),
            label: String(tb.label || tb.mode || 'Transport').trim(),
            role: String(tb.role || '').trim(),
            routes: Array.isArray(tb.routes) ? tb.routes.map((r) => String(r || '').trim()).filter(Boolean) : [],
            operators: Array.isArray(tb.operators)
              ? tb.operators
                  .filter((o) => o && (typeof o === 'string' || o.name))
                  .map((o) => (typeof o === 'string' ? { name: o, url: '' } : { name: o.name, url: o.url || '' }))
              : [],
            estimatedBudgetEur: Math.max(0, Number(tb.estimatedBudgetEur) || 0),
            tips: String(tb.tips || '').trim()
          }))
      : [];

    const budget = circuit.budgetEstimateEur || {};
    const flightsTotal = Math.max(0, Number(budget.flightsTotal) || 0);
    const accommodationTotal = Math.max(0, Number(budget.accommodationTotal) || 0);
    const localTransportTotal = Math.max(0, Number(budget.localTransportTotal) || 0);
    const activitiesAndFoodTotal = Math.max(0, Number(budget.activitiesAndFoodTotal) || 0);
    const computedGrandTotal = flightsTotal + accommodationTotal + localTransportTotal + activitiesAndFoodTotal;

    return {
      id: circuit.id || `circuit-${index + 1}`,
      style: circuit.style || `Option ${index + 1}`,
      title: circuit.title || `Circuit ${index + 1}`,
      tagline: circuit.tagline || '',
      isOverviewOnly:
        normalizedDays.length > 0 &&
        normalizedDays.every((d) => d.activities.length === 0 && !hasRealAccommodation(d)),
      highlights: Array.isArray(circuit.highlights) ? circuit.highlights : [],
      totalDistanceKm: Math.max(0, Number(circuit.totalDistanceKm) || 0),
      pace: circuit.pace || 'Équilibré',
      weatherBadge: circuit.weatherBadge || rawPlan.seasonSummary?.avgTempC || 'Variable',
      flightPlan: {
        isOpenJaw: Boolean(circuit.flightPlan?.isOpenJaw) || arrivalIata !== departureIata,
        arrivalAirport: {
          iata: arrivalIata,
          name: circuit.flightPlan?.arrivalAirport?.name || arrivalIata,
          city: circuit.flightPlan?.arrivalAirport?.city || ''
        },
        departureAirport: {
          iata: departureIata,
          name: circuit.flightPlan?.departureAirport?.name || departureIata,
          city: circuit.flightPlan?.departureAirport?.city || ''
        },
        airlines,
        airlineDetails,
        domesticFlights,
        transportBreakdown,
        typicalStops: circuit.flightPlan?.typicalStops || 'Direct ou 1 escale',
        avgFlightDuration: circuit.flightPlan?.avgFlightDuration || 'Variable',
        estimatedPricePerPersonEur: {
          min: Math.max(0, Number(circuit.flightPlan?.estimatedPricePerPersonEur?.min) || 0),
          max: Math.max(0, Number(circuit.flightPlan?.estimatedPricePerPersonEur?.max) || 0)
        },
        flightChoiceRationale: String(circuit.flightPlan?.flightChoiceRationale || '').trim(),
        bookingTip: circuit.flightPlan?.bookingTip || ''
      },
      budgetEstimateEur: {
        flightsTotal,
        accommodationTotal,
        localTransportTotal,
        activitiesAndFoodTotal,
        grandTotal: Number(budget.grandTotal) > 0 ? Number(budget.grandTotal) : computedGrandTotal
      },
      days: normalizedDays
    };
  });

  const rawSeason = rawPlan.seasonSummary || {};
  const rawVerdict = String(rawSeason.weatherVerdict || rawSeason.recommendationLevel || 'favorable').toLowerCase();
  const weatherVerdict = rawVerdict.includes('decons') || rawVerdict.includes('décons')
    ? 'deconseille'
    : rawVerdict.includes('mitig') || rawVerdict.includes('vigil')
      ? 'mitige'
      : 'favorable';

  const rawRisks = rawPlan.countryRisks || {};
  const rawRiskLvl = String(rawRisks.overallRiskLevel || 'faible').toLowerCase();
  const overallRiskLevel = rawRiskLvl.includes('decons') || rawRiskLvl.includes('décons')
    ? 'deconseille'
    : rawRiskLvl.includes('elev') || rawRiskLvl.includes('élev')
      ? 'eleve'
      : rawRiskLvl.includes('moder') || rawRiskLvl.includes('modér')
        ? 'modere'
        : 'faible';

  const toStringArr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);

  const organizedToursComparison = Array.isArray(rawPlan.organizedToursComparison)
    ? rawPlan.organizedToursComparison
        .filter((t) => t && t.operatorName && t.tourTitle && isValidDirectTourPageUrl(t.url))
        .map((t) => {
          const price = Math.max(0, Number(t.estimatedPricePerPersonEur) || 0);
          const originRaw = String(t.operatorOrigin || '').trim().toLowerCase();
          const operatorOrigin = originRaw === 'france' || originRaw === 'local' ? originRaw : '';
          return {
            operatorName: String(t.operatorName || 'Voyagiste').trim(),
            operatorOrigin,
            operatorCountry: String(t.operatorCountry || '').trim(),
            tourTitle: String(t.tourTitle || `Circuit organisé — ${rawPlan.destination || ''}`).trim(),
            tourFormat: String(t.tourFormat || '').trim(),
            durationDays: Math.max(1, Number(t.durationDays) || circuits[0]?.days?.length || 10),
            estimatedPricePerPersonEur: price,
            isQuoteOnly: Boolean(t.isQuoteOnly) || price === 0,
            datesMatch: ['exact', 'flexible', 'other_dates'].includes(String(t.datesMatch || '').toLowerCase())
              ? String(t.datesMatch).toLowerCase()
              : 'flexible',
            datesNote: String(t.datesNote || '').trim(),
            includes: t.includes || 'Hébergements, transport sur place, encadrement selon formule',
            excludes: t.excludes || 'Dépenses personnelles, assurances',
            styleNote: t.styleNote || 'Circuit organisé',
            url: t.url || ''
          };
        })
    : [];

  return {
    destination: rawPlan.destination || 'Votre destination',
    seasonSummary: {
      periodLabel: rawSeason.periodLabel || 'Saison sélectionnée',
      avgTempC: rawSeason.avgTempC || '—',
      weatherSummary: rawSeason.weatherSummary || '',
      crowdLevel: rawSeason.crowdLevel || 'Modérée',
      weatherVerdict,
      weatherAlertTitle:
        rawSeason.weatherAlertTitle ||
        rawSeason.recommendationHeadline ||
        (weatherVerdict === 'deconseille'
          ? 'Période déconseillée au regard de la météo'
          : weatherVerdict === 'mitige'
            ? 'Météo mitigée ou variable à cette période'
            : 'Période météo favorable'),
      weatherAlertDetail:
        rawSeason.weatherAlertDetail || rawSeason.recommendationReason || rawSeason.weatherSummary || '',
      bestPeriodRecommendation: rawSeason.bestPeriodRecommendation || ''
    },
    countryRisks: {
      overallRiskLevel,
      summary: rawRisks.summary || 'Consultez toujours les dernières recommandations officielles avant le départ.',
      security: toStringArr(rawRisks.security),
      health: toStringArr(rawRisks.health),
      naturalAndRoads: toStringArr(rawRisks.naturalAndRoads),
      practicalRules: toStringArr(rawRisks.practicalRules),
      officialAdvisoryUrl: rawRisks.officialAdvisoryUrl || ''
    },
    organizedToursComparison,
    circuits,
    checklist: Array.isArray(rawPlan.checklist) ? rawPlan.checklist : [],
    eventsAndFestivals: Array.isArray(rawPlan.eventsAndFestivals)
      ? rawPlan.eventsAndFestivals
          .filter((e) => e && (e.name || e.title))
          .map((e) => ({
            name: String(e.name || e.title || '').trim(),
            category: String(e.category || 'festival').toLowerCase(),
            dates: String(e.dates || '').trim(),
            location: String(e.location || '').trim(),
            isRecurringAnnual: Boolean(e.isRecurringAnnual),
            priceEstimate: String(e.priceEstimate || '').trim(),
            description: String(e.description || '').trim(),
            bookingTip: String(e.bookingTip || '').trim(),
            bookingUrl: String(e.bookingUrl || e.url || '').trim(),
            url: String(e.bookingUrl || e.url || '').trim()
          }))
      : [],
    advanceBookingAlerts: Array.isArray(rawPlan.advanceBookingAlerts)
      ? rawPlan.advanceBookingAlerts
          .filter((a) => a && (a.name || a.title))
          .map((a) => ({
            name: String(a.name || a.title || '').trim(),
            category: String(a.category || 'attraction').toLowerCase(),
            leadTime: String(a.leadTime || 'Plusieurs semaines à l\'avance').trim(),
            location: String(a.location || '').trim(),
            reason: String(a.reason || '').trim(),
            tip: String(a.tip || '').trim(),
            bookingUrl: String(a.bookingUrl || a.url || '').trim()
          }))
      : [],
    majorDisruptiveEvents: Array.isArray(rawPlan.majorDisruptiveEvents)
      ? rawPlan.majorDisruptiveEvents
          .filter((m) => m && (m.name || m.title))
          .map((m) => {
            const sev = String(m.severity || 'modere').toLowerCase();
            return {
              name: String(m.name || m.title || '').trim(),
              severity: sev === 'eleve' || sev === 'élevé' ? 'eleve' : sev === 'info' ? 'info' : 'modere',
              dates: String(m.dates || '').trim(),
              affectedArea: String(m.affectedArea || '').trim(),
              impact: String(m.impact || '').trim(),
              advice: String(m.advice || '').trim()
            };
          })
      : []
  };
}

/**
 * Extrait et valide les résultats d'une recherche approfondie de voyagistes (JSON).
 */
export function parseDeepToursJson(rawText, destination = '', defaultDays = 10) {
  const txt = String(rawText || '').trim();
  if (!txt) {
    throw new Error('Collez d’abord la réponse obtenue depuis votre assistant IA.');
  }
  let cleaned = txt;
  const fenceMatch = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (objStart >= 0 && objEnd > objStart) {
      parsed = JSON.parse(cleaned.slice(objStart, objEnd + 1));
    } else if (arrStart >= 0 && arrEnd > arrStart) {
      parsed = JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    } else {
      throw new Error('Réponse non reconnue. Copiez bien tout le bloc de réponse de votre assistant IA.');
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.organizedToursComparison)
      ? parsed.organizedToursComparison
      : Array.isArray(parsed?.tours)
        ? parsed.tours
        : [];

  const valid = list
    .filter((t) => t && t.operatorName && t.tourTitle && isValidDirectTourPageUrl(t.url))
    .map((t) => {
      const price = Math.max(0, Number(t.estimatedPricePerPersonEur) || 0);
      const originRaw = String(t.operatorOrigin || '').trim().toLowerCase();
      const operatorOrigin = originRaw === 'france' || originRaw === 'local' ? originRaw : '';
      return {
        operatorName: String(t.operatorName || 'Voyagiste').trim(),
        operatorOrigin,
        operatorCountry: String(t.operatorCountry || '').trim(),
        tourTitle: String(t.tourTitle || `Circuit organisé — ${destination}`).trim(),
        tourFormat: String(t.tourFormat || '').trim(),
        durationDays: Math.max(1, Number(t.durationDays) || defaultDays || 10),
        estimatedPricePerPersonEur: price,
        isQuoteOnly: Boolean(t.isQuoteOnly) || price === 0,
        datesMatch: ['exact', 'flexible', 'other_dates'].includes(String(t.datesMatch || '').toLowerCase())
          ? String(t.datesMatch).toLowerCase()
          : 'flexible',
        datesNote: String(t.datesNote || '').trim(),
        includes: t.includes || 'Hébergements, transport sur place, encadrement selon formule',
        excludes: t.excludes || 'Dépenses personnelles, assurances',
        styleNote: t.styleNote || 'Circuit organisé',
        url: t.url || ''
      };
    });

  if (valid.length === 0) {
    throw new Error('Aucun voyagiste avec un lien officiel valide n’a été trouvé dans cette réponse.');
  }
  return valid;
}
