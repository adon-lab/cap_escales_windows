/**
 * Service d'exportation du voyage sélectionné :
 *  - Export Microsoft Word natif (.docx) 100 % hors-ligne (générateur OpenXML + ZIP natif sans dépendance)
 *  - Impression / Export PDF via feuille de style @media print
 */

import { addDaysToIso, formatDateFr, formatEur, formatTravelersSummary } from '../utils/formatters.js';
import { getAirportParkingInfo } from '../data/airports.js';
import { generateAllFlightLinks, generateOneWayFlightLinks } from './flightLinks.js';
import {
  buildArrivalCarRentalInfo,
  buildFranceDiplomatieUrl,
  getStepStayDates,
  getTransportModeMeta,
  resolveAirlineUrl,
  resolveProviderUrl,
  resolveRestaurantUrl,
  resolveTourOperatorUrl,
  sanitizeExternalUrl
} from './bookingLinks.js';

/* ==========================================================================
   Mini-moteur ZIP natif (PKZIP STORE, CRC32 IEEE 802.3) — zéro dépendance
   ========================================================================== */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipUint8Array(filesMap) {
  const encoder = new TextEncoder();
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

  const entries = Object.entries(filesMap);
  for (const [name, content] of entries) {
    const nameBytes = encoder.encode(name);
    const dataBytes = content instanceof Uint8Array ? content : encoder.encode(String(content));
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression: STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localChunks.push(lh, dataBytes);

    // Central Directory Header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // compression: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralChunks.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((acc, a) => acc + a.length, 0);

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of localChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  out.set(eocd, pos);
  return out;
}

/* ==========================================================================
   Helpers OpenXML WordprocessingML (.docx)
   ========================================================================== */
function xmlEsc(str) {
  return String(str ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wRun(text, { bold = false, italic = false, color = '1E2F3B', size = 20 } = {}) {
  return `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

function wTitle(title, subtitle) {
  return `
    <w:p>
      <w:pPr><w:spacing w:before="120" w:after="80"/></w:pPr>
      ${wRun(title, { bold: true, color: '064E70', size: 42 })}
    </w:p>
    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="200"/><w:pBdr><w:bottom w:val="single" w:sz="16" w:space="8" w:color="E86A50"/></w:pBdr></w:pPr>
      ${wRun(subtitle, { color: '4A5E6D', size: 22 })}
    </w:p>
  `;
}

function wH1(text) {
  return `
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading1"/>
        <w:spacing w:before="280" w:after="100"/>
        <w:keepNext/>
        <w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="0B6E99"/></w:pBdr>
      </w:pPr>
      ${wRun(text, { bold: true, color: '064E70', size: 28 })}
    </w:p>
  `;
}

function wH2(text) {
  return `
    <w:p>
      <w:pPr><w:pStyle w:val="Heading2"/><w:spacing w:before="200" w:after="60"/><w:keepNext/></w:pPr>
      ${wRun(text, { bold: true, color: '0B6E99', size: 23 })}
    </w:p>
  `;
}

function wPara(text, boldPrefix = '', { italic = false, color = '1E2F3B' } = {}) {
  return `
    <w:p>
      <w:pPr><w:spacing w:before="30" w:after="80" w:line="264" w:lineRule="auto"/></w:pPr>
      ${boldPrefix ? wRun(boldPrefix, { bold: true, color: '064E70', size: 20 }) : ''}${wRun(text, { italic, color, size: 20 })}
    </w:p>
  `;
}

function wBullet(boldPrefix, text, bulletColor = 'E86A50') {
  return `
    <w:p>
      <w:pPr><w:ind w:left="380" w:hanging="200"/><w:spacing w:before="20" w:after="60" w:line="252" w:lineRule="auto"/></w:pPr>
      ${wRun('•  ', { bold: true, color: bulletColor, size: 20 })}${boldPrefix ? wRun(boldPrefix, { bold: true, color: '064E70', size: 20 }) : ''}${wRun(text, { color: '1E2F3B', size: 20 })}
    </w:p>
  `;
}

function wCallout(title, lines, fillHex = 'E5F3F9', borderHex = '0B6E99') {
  const bodyParas = (Array.isArray(lines) ? lines : [lines])
    .filter(Boolean)
    .map(
      (line) =>
        `<w:p><w:pPr><w:spacing w:before="20" w:after="40" w:line="252" w:lineRule="auto"/></w:pPr>${wRun(line, { size: 19 })}</w:p>`
    )
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="${borderHex}"/>
          <w:left w:val="single" w:sz="24" w:space="0" w:color="${borderHex}"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${borderHex}"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="${borderHex}"/>
        </w:tblBorders>
        <w:tblCellMar>
          <w:top w:w="100" w:type="dxa"/><w:left w:w="160" w:type="dxa"/>
          <w:bottom w:w="100" w:type="dxa"/><w:right w:w="140" w:type="dxa"/>
        </w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${fillHex}"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:before="0" w:after="40"/></w:pPr>${wRun(title, { bold: true, color: '064E70', size: 20 })}</w:p>
          ${bodyParas}
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="0" w:after="70"/></w:pPr></w:p>
  `;
}

function wTable(headers, rows, colWidths) {
  const headerCells = headers
    .map(
      (h, idx) =>
        `<w:tc><w:tcPr><w:tcW w:w="${colWidths[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="064E70"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${wRun(h, { bold: true, color: 'FFFFFF', size: 18 })}</w:p></w:tc>`
    )
    .join('');

  const bodyRows = rows
    .map((row, rIdx) => {
      const fill = rIdx % 2 === 1 ? 'F8F5F0' : 'FFFFFF';
      const isTotal = Boolean(row._isTotal);
      const cellsArr = Array.isArray(row) ? row : row.cells;
      const cells = cellsArr
        .map((val, idx) => {
          const bold = isTotal || idx === 0;
          const color = isTotal ? '064E70' : idx === 0 ? '064E70' : '1E2F3B';
          const bg = isTotal ? 'E5F3F9' : fill;
          return `<w:tc><w:tcPr><w:tcW w:w="${colWidths[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${bg}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>${wRun(val, { bold, color, size: 18 })}</w:p></w:tc>`;
        })
        .join('');
      return `<w:tr>${cells}</w:tr>`;
    })
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="064E70"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="064E70"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2D9CB"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2D9CB"/>
          <w:left w:val="none"/><w:right w:val="none"/>
        </w:tblBorders>
        <w:tblCellMar>
          <w:top w:w="70" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>
          <w:bottom w:w="70" w:type="dxa"/><w:right w:w="100" w:type="dxa"/>
        </w:tblCellMar>
      </w:tblPr>
      <w:tr><w:trPr><w:tblHeader/></w:trPr>${headerCells}</w:tr>
      ${bodyRows}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr></w:p>
  `;
}

/**
 * Construit un vrai fichier Microsoft Word (.docx) complet et mis en page pour le voyage sélectionné.
 */
export function buildTripDocxBytes({ criteria, plan, circuit, checklistState = {}, customChecklistItems = [] }) {
  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const totalTravelers = Math.max(1, criteria.adults + criteria.childrenAges.length);
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const isFlightMode = (criteria.transportMode || 'flight') === 'flight' || /^[A-Z]{3}$/.test(criteria.originIata || '');

  const flightLinks = isFlightMode
    ? generateAllFlightLinks({
        originIata: criteria.originIata,
        arrivalIata: circuit.flightPlan.arrivalAirport.iata,
        departureIata: circuit.flightPlan.departureAirport.iata,
        startDate: criteria.startDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenAges: criteria.childrenAges
      })
    : {
        isOpenJaw: false,
        routeLabel: `${criteria.originLabel || criteria.originIata} ⇄ ${plan.destination}`,
        providers: []
      };

  const airlineEntries = (circuit.flightPlan.airlineDetails?.length
    ? circuit.flightPlan.airlineDetails
    : (circuit.flightPlan.airlines || []).map((name) => ({ name, url: '' }))
  ).map((a) => ({ name: a.name, ...resolveAirlineUrl(a.name, a.url) }));

  const detailLabels = {
    1: '1/5 — Journée libre',
    2: '2/5 — Souple',
    3: '3/5 — Équilibré',
    4: '4/5 — Bien rempli',
    5: '5/5 — Très détaillé (heure par heure)'
  };
  const guideLabels = {
    none: 'Sans guide (autonomie)',
    optional: 'Guide local sur visites clés',
    dedicated: 'Guide privé dédié sur place'
  };

  const parts = [];

  // 1. Titre & synthèse
  parts.push(
    wTitle(
      `${plan.destination} — ${circuit.title}`,
      `${circuit.style} • Du ${formatDateFr(criteria.startDate)} au ${formatDateFr(criteria.endDate)} (${criteria.durationDays} jours)`
    )
  );

  const hotelStandingsStr =
    Array.isArray(criteria.hotelStandings) && criteria.hotelStandings.length > 0
      ? ` • Gamme hôtels : ${criteria.hotelStandings.join(', ')}`
      : '';
  const expectationsList = Array.isArray(criteria.tripExpectations) ? criteria.tripExpectations.filter(Boolean) : [];
  const magicText =
    criteria.magicOpere !== false && expectationsList.length === 0
      ? 'Laisse la magie opérer (carte blanche IA)'
      : expectationsList.join(', ');

  const summaryLines = [
    `Transport : ${modeMeta.label} • Départ : ${criteria.originLabel || criteria.originIata}${criteria.transportMode === 'car' && criteria.arrivalCity ? ` → Arrivée : ${criteria.arrivalCity}` : ''}`,
    `Voyageurs : ${travelers} • Rythme : ${circuit.pace} • Distance estimée : ${circuit.totalDistanceKm} km`,
    `Hébergement : ${(criteria.accommodations || []).join(', ')}${hotelStandingsStr}`,
    `Planning : ${detailLabels[Number(criteria.planningDetailLevel) || 3]} • Guide : ${guideLabels[criteria.localGuideMode || 'none']}${criteria.ecoResponsible ? ' • Option : Voyage éco-responsable' : ''}`,
    `Attentes parcours : ${magicText}`
  ];
  if (Array.isArray(criteria.majorStops) && criteria.majorStops.length > 0) {
    summaryLines.push(
      `Étapes imposées : ${criteria.majorStops.map((s) => `${s.city}${s.days ? ` (${s.days} j)` : ''}`).join(' → ')}`
    );
  }
  if (criteria.wishes) {
    summaryLines.push(`Priorités & envies : ${criteria.wishes}`);
  }
  parts.push(wCallout('Fiche du voyage', summaryLines, 'E5F3F9', '0B6E99'));

  // 2. Météo & Saisonnalité
  const s = plan.seasonSummary || {};
  const weatherStyle =
    s.weatherVerdict === 'deconseille'
      ? { fill: 'FDEEEE', border: 'C93B3B', prefix: 'PÉRIODE DÉCONSEILLÉE — ' }
      : s.weatherVerdict === 'mitige'
        ? { fill: 'FEF6E6', border: 'C47D17', prefix: 'MÉTÉO MITIGÉE — ' }
        : { fill: 'E7F6F2', border: '1F8A70', prefix: 'PÉRIODE FAVORABLE — ' };

  parts.push(wH1('1. Météo, Saisonnalité & Risques pays'));
  parts.push(
    wCallout(
      `${weatherStyle.prefix}${s.weatherAlertTitle || s.periodLabel || 'Météo'}`,
      [
        `Période : ${s.periodLabel || '—'} • Températures moyennes : ${s.avgTempC || '—'} • Affluence : ${s.crowdLevel || 'Modérée'}`,
        s.weatherAlertDetail || s.weatherSummary || '',
        s.bestPeriodRecommendation ? `Meilleure période recommandée : ${s.bestPeriodRecommendation}` : ''
      ],
      weatherStyle.fill,
      weatherStyle.border
    )
  );

  // Risques pays
  const r = plan.countryRisks || {};
  parts.push(wPara(r.summary || 'Consultez les conseils officiels avant le départ.', `Risques inhérents au pays (${r.overallRiskLevel || 'faible'}) : `));
  (r.security || []).forEach((x) => parts.push(wBullet('Sécurité : ', x)));
  (r.health || []).forEach((x) => parts.push(wBullet('Santé : ', x)));
  (r.naturalAndRoads || []).forEach((x) => parts.push(wBullet('Nature & Routes : ', x)));
  (r.practicalRules || []).forEach((x) => parts.push(wBullet('Règles & Formalités : ', x)));
  parts.push(
    wPara(
      buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl),
      'Source officielle France Diplomatie : ',
      { color: '0B6E99' }
    )
  );

  // Points forts
  if (Array.isArray(circuit.highlights) && circuit.highlights.length > 0) {
    parts.push(wH2('Points forts du circuit'));
    circuit.highlights.forEach((h) => parts.push(wBullet('', h, '1F8A70')));
  }

  // 3. Transport & Vols
  parts.push(wH1(`2. Transport & Liaisons (${modeMeta.label})`));
  if (isFlightMode) {
    const sameReturn = circuit.flightPlan.arrivalAirport.iata === circuit.flightPlan.departureAirport.iata;
    parts.push(
      wCallout(
        sameReturn ? 'Vol retour depuis le même aéroport (Aller-Retour classique)' : 'Vol retour depuis un aéroport différent (Multi-destinations / Open-Jaw)',
        [
          `Trajet recommandé : ${flightLinks.routeLabel}`,
          `Arrivée : ${circuit.flightPlan.arrivalAirport.iata} — ${circuit.flightPlan.arrivalAirport.name} (${circuit.flightPlan.arrivalAirport.city})`,
          `Départ retour : ${circuit.flightPlan.departureAirport.iata} — ${circuit.flightPlan.departureAirport.name} (${circuit.flightPlan.departureAirport.city})`,
          `Durée moyenne : ${circuit.flightPlan.avgFlightDuration} • Escales : ${circuit.flightPlan.typicalStops}`,
          `Fourchette estimée : ${formatEur(circuit.flightPlan.estimatedPricePerPersonEur.min)} – ${formatEur(circuit.flightPlan.estimatedPricePerPersonEur.max)} / pers.`
        ],
        sameReturn ? 'E7F6F2' : 'FDF0EC',
        sameReturn ? '1F8A70' : 'E86A50'
      )
    );

    if (airlineEntries.length > 0) {
      parts.push(wPara(airlineEntries.map((a) => `${a.name} (${a.url})`).join('  •  '), 'Compagnies : '));
    }
    if (circuit.flightPlan.bookingTip) {
      parts.push(wPara(circuit.flightPlan.bookingTip, 'Conseil réservation : ', { italic: true }));
    }

    if ((circuit.flightPlan.domesticFlights || []).length > 0) {
      parts.push(wH2('Vols intérieurs inclus dans le circuit'));
      const domRows = circuit.flightPlan.domesticFlights.map((df) => {
        const fDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '—';
        return [
          `Jour ${df.dayNumber} (${fDate})`,
          `${df.fromCity} (${df.fromIata}) → ${df.toCity} (${df.toIata})`,
          `${df.airlineName} (${df.duration})`,
          `~${formatEur(df.estimatedPricePerPersonEur)} / pers.`
        ];
      });
      parts.push(wTable(['Jour', 'Trajet', 'Compagnie', 'Tarif estimé'], domRows, [1800, 3360, 2400, 1800]));
    }

    const pk = getAirportParkingInfo(criteria.originIata, criteria.durationDays, criteria.startDate, criteria.endDate);
    parts.push(wH2(`Parkings à ${pk.airportName} (${pk.durationDays} jours)`));
    pk.official.forEach((p) => parts.push(wBullet('Officiel : ', `${p.name} (${p.type}) • ~${formatEur(p.estimatedTotalEur)} — ${p.url}`)));
    pk.nearbyTopRated.forEach((p) => parts.push(wBullet(`Proche (★ ${p.rating.toFixed(1)}/5) : `, `${p.name} (${p.access}) • ~${formatEur(p.estimatedTotalEur)} — ${p.url}`, '1F8A70')));

    const carInfo = buildArrivalCarRentalInfo({
      arrivalIata: circuit.flightPlan.arrivalAirport.iata,
      arrivalCity: circuit.flightPlan.arrivalAirport.city,
      departureIata: circuit.flightPlan.departureAirport.iata,
      departureCity: circuit.flightPlan.departureAirport.city,
      destination: plan.destination,
      startDate: criteria.startDate,
      endDate: criteria.endDate,
      adults: criteria.adults,
      childrenCount: criteria.childrenAges.length
    });
    parts.push(wH2(`Location de voiture à l'arrivée (${carInfo.arrivalIata}${carInfo.isOneWay ? ` → ${carInfo.departureIata}` : ''})`));
    parts.push(wPara(carInfo.recommendedCategory, 'Catégorie conseillée : '));
    if (carInfo.localRentals.length > 0) {
      parts.push(wPara(carInfo.localRentals.map((l) => `${l.name} (${l.url})`).join(' • '), 'Loueurs locaux recommandés : '));
    }
    parts.push(wPara(carInfo.internationalRentals.map((rItem) => rItem.name).join(' • '), 'Agences internationales : '));
  } else {
    parts.push(wPara(`${criteria.originLabel || criteria.originIata} → ${criteria.arrivalCity || plan.destination}`, 'Trajet principal : '));
    if (circuit.flightPlan.avgFlightDuration) parts.push(wPara(circuit.flightPlan.avgFlightDuration, 'Durée / distance : '));
    if (circuit.flightPlan.bookingTip) parts.push(wPara(circuit.flightPlan.bookingTip, 'Conseil transport : ', { italic: true }));
  }

  // 4. Itinéraire jour par jour
  parts.push(wH1('3. Itinéraire détaillé jour par jour'));
  circuit.days.forEach((day) => {
    const dayDate = criteria.startDate ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, day.dayNumber - 1)), true) : '';
    parts.push(wH2(`Jour ${day.dayNumber}${dayDate ? ` (${dayDate})` : ''} — ${day.title}`));
    parts.push(wPara(`${day.locationName} • Trajet : ${day.travelTime || '—'}`, 'Étape : '));

    (day.activities || []).forEach((act) => {
      if (typeof act === 'string') {
        parts.push(wBullet('', act));
      } else if (act.isPaid) {
        const prov = resolveProviderUrl(act.providerName, act.title, plan.destination, act.providerUrl);
        const majorTag = act.isMajorExpense ? '[Frais important] ' : '';
        const priceStr = act.estimatedPricePerPersonEur > 0 ? ` (~${formatEur(act.estimatedPricePerPersonEur)}/pers)` : ' (Payant)';
        parts.push(wBullet(majorTag, `${act.title}${priceStr} — ${act.providerName || 'Prestataire'} (${prov.url})`));
      } else {
        parts.push(wBullet('', `${act.title} (accès libre)`, '1F8A70'));
      }
    });

    if (day.logisticsTip) {
      parts.push(wPara(day.logisticsTip, 'Conseil logistique : ', { italic: true, color: '4A5E6D' }));
    }

    const lunch = day.meals?.lunch || [];
    const dinner = day.meals?.dinner || [];
    if (lunch.length > 0 || dinner.length > 0) {
      lunch.forEach((m) => {
        const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
        parts.push(wBullet('Midi : ', `${m.name} (${m.cuisine} • ${m.priceRangeEur}) — ${l.url}`, 'C47D17'));
      });
      dinner.forEach((m) => {
        const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
        parts.push(wBullet('Soir : ', `${m.name} (${m.cuisine} • ${m.priceRangeEur}) — ${l.url}`, 'C47D17'));
      });
    }

    const accoms = (day.accommodationOptions || []).filter((a) => a && a.estimatedNightEur > 0);
    if (accoms.length > 0) {
      const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
      accoms.forEach((opt) => {
        const site = sanitizeExternalUrl(opt.websiteUrl);
        parts.push(
          wBullet(
            `Hébergement (${checkIn} → ${checkOut}) : `,
            `${opt.name} (${opt.type} — ${opt.roomConfig}) • ~${formatEur(opt.estimatedNightEur)}/nuit${site ? ` — ${site}` : ''}`,
            '166C57'
          )
        );
      });
    }
  });

  // 5. Comparatif voyagistes
  if ((plan.organizedToursComparison || []).length > 0) {
    parts.push(wH1('4. Comparatif avec des circuits organisés existants'));
    const tourRows = plan.organizedToursComparison.map((t) => {
      const link = resolveTourOperatorUrl(t.operatorName, t.tourTitle, plan.destination, t.url);
      return [
        t.operatorName,
        `${t.tourTitle} (${link.url})`,
        `${t.durationDays} j`,
        formatEur(t.estimatedPricePerPersonEur),
        t.includes
      ];
    });
    parts.push(wTable(['Voyagiste', 'Circuit', 'Durée', 'Tarif / pers.', 'Inclus'], tourRows, [1500, 2960, 800, 1200, 2900]));
  }

  // 6. Budget global
  const b = circuit.budgetEstimateEur;
  parts.push(wH1('5. Estimation budgétaire globale'));
  parts.push(
    wTable(
      ['Poste de dépense', 'Estimation groupe'],
      [
        [`Transport principal (${flightLinks.routeLabel})`, formatEur(b.flightsTotal)],
        ['Hébergements', formatEur(b.accommodationTotal)],
        ['Transport sur place', formatEur(b.localTransportTotal)],
        ['Activités payantes & Restauration', formatEur(b.activitiesAndFoodTotal)],
        { _isTotal: true, cells: ['TOTAL GROUPE ESTIMÉ', formatEur(b.grandTotal)] }
      ],
      [6560, 2800]
    )
  );
  parts.push(
    wPara(
      `Soit environ ${formatEur(b.grandTotal / totalTravelers)} / voyageur ou ${formatEur(b.grandTotal / Math.max(1, criteria.durationDays))} / jour.`,
      'Répartition : ',
      { italic: true }
    )
  );

  // 7. Checklist
  parts.push(wH1('6. Checklist de préparation'));
  const allCategories = [...(plan.checklist || [])];
  if (customChecklistItems.length > 0) {
    allCategories.push({ category: 'Ajouts personnels', items: customChecklistItems });
  }
  allCategories.forEach((cat, cIdx) => {
    parts.push(wH2(cat.category));
    cat.items.forEach((item, iIdx) => {
      const key = `${cIdx}:${iIdx}:${item}`;
      const checked = Boolean(checklistState[key]);
      parts.push(wBullet(checked ? '☑  ' : '☐  ', item, checked ? '1F8A70' : '708391'));
    });
  });

  parts.push(
    wPara('Document généré avec Cap & Escales — Assistant de planification de vacances & transports (© 2026 Arnaud).', '', {
      italic: true,
      color: '708391'
    })
  );

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/><w:color w:val="1E2F3B"/><w:sz w:val="20"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr></w:style>
</w:styles>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEsc(`${plan.destination} — ${circuit.title}`)}</dc:title>
  <dc:creator>Cap &amp; Escales</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Cap &amp; Escales</Application>
</Properties>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZipUint8Array({
    '[Content_Types].xml': contentTypesXml,
    '_rels/.rels': relsXml,
    'word/_rels/document.xml.rels': docRelsXml,
    'word/styles.xml': stylesXml,
    'word/document.xml': documentXml,
    'docProps/core.xml': coreXml,
    'docProps/app.xml': appXml
  });
}

/**
 * Déclenche le téléchargement local du carnet de voyage au format Microsoft Word (.docx).
 */
export function downloadWordFile(docxBytes, destination, circuitTitle) {
  const slug = `${destination}-${circuitTitle}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);

  const blob = new Blob([docxBytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `voyage-${slug || 'itineraire'}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Déclenche la boîte de dialogue d'impression / Export PDF.
 */
export function triggerPdfPrint() {
  window.print();
}
