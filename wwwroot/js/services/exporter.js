/**
 * Service d'exportation du voyage sélectionné :
 *  - Export Road Book Smartphone (.html) autonome hors-ligne séparant Visites, Logements, Restos, Transports & Infos
 *  - Export Microsoft Word natif (.docx) 100 % hors-ligne (générateur OpenXML + ZIP natif sans dépendance)
 *  - Impression / Export PDF via feuille de style @media print
 */

import { addDaysToIso, escapeHtml, formatDateFr, formatEur, formatTravelersSummary } from '../utils/formatters.js';
import { getAirportParkingInfo } from '../data/airports.js';
import { getPersonalNoteCategory } from '../state/store.js';
import { generateAllFlightLinks, generateOneWayFlightLinks } from './flightLinks.js';
import {
  COMBINABLE_TRANSPORT_META,
  buildAccommodationSearchLinks,
  buildArrivalCarRentalInfo,
  buildCircuitGoogleMapsUrl,
  buildDetailedCarItinerary,
  buildFranceDiplomatieUrl,
  buildLinksForTransportMode,
  buildVerifiedReviewsLinks,
  filterVerifiedOrganizedTours,
  getStepStayDates,
  getTransportModeMeta,
  resolveAirlineUrl,
  resolveProviderUrl,
  resolveRestaurantUrl,
  resolveTourOperatorUrl,
  sanitizeExternalUrl
} from './bookingLinks.js';

const PROFILE_LABELS = {
  couple: 'Couple',
  family: 'Couple avec enfants',
  backpacker_m: 'Backpacker (Homme)',
  backpacker_f: 'Backpacker (Femme)',
  solo: 'Solo classique',
  friends: 'Entre amis'
};

const ADVENTURE_LABELS = {
  serenity: 'Tranquillité & Sérénité',
  balanced: 'Équilibré & Curieux',
  adventurer: 'Aventurier & Explorateur',
  adrenaline: 'Adrénaline & Sensations (danger mesuré)'
};

const HIKING_LABELS = {
  none: 'Aucune (< 2 km)',
  short: 'Courtes (< 5 km)',
  moderate: 'Modérées (5–12 km)',
  long: 'Longues (12–20 km)',
  trek: 'Treks (> 20 km)'
};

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
          const cellContent =
            val && typeof val === 'object' && typeof val.rawXml === 'string'
              ? val.rawXml
              : wRun(val, { bold, color, size: 18 });
          return `<w:tc><w:tcPr><w:tcW w:w="${colWidths[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${bg}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>${cellContent}</w:p></w:tc>`;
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
 * Construit un nom de fichier lisible et compatible Windows préfixé par "Cap et Escales - ".
 */
export function buildExportBaseName(destination, circuitTitle, allCount = 0) {
  const cleanPart = (val) =>
    String(val ?? '')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const dest = cleanPart(destination);
  const title = cleanPart(circuitTitle);

  let coreName = '';
  if (allCount > 1) {
    coreName = `${dest || 'Voyage'} - ${allCount} solutions`;
  } else if (dest && title) {
    coreName = title.toLowerCase().startsWith(dest.toLowerCase()) ? title : `${dest} - ${title}`;
  } else {
    coreName = title || dest || 'Voyage';
  }

  const withPrefix = /^cap\s*(et|&)\s*escales?/i.test(coreName)
    ? coreName
    : `Cap et Escales - ${coreName}`;

  return withPrefix.slice(0, 120).replace(/[\s.]+$/, '') || 'Cap et Escales - Voyage';
}

/**
 * Construit le nom de fichier global pour la sauvegarde du voyage complet (les 3 propositions),
 * en utilisant le nom global du voyage (destination + durée + nombre de voyages) et non un circuit isolé.
 */
export function buildGlobalTripSaveFileName(plan, criteria) {
  const cleanPart = (val) =>
    String(val ?? '')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const dest = cleanPart(plan?.destination || criteria?.destination || 'Voyage');
  const days = Number(criteria?.durationDays) || plan?.circuits?.[0]?.days?.length || 0;
  const count = Array.isArray(plan?.circuits) ? plan.circuits.length : 1;

  const detailsParts = [];
  if (days > 0) detailsParts.push(`${days} j`);
  if (count > 1) detailsParts.push(`${count} voyages`);
  const details = detailsParts.join(' - ');

  const raw = `Cap et Escales - ${dest}${details ? ` (${details})` : ''}`;
  const cleanBase = raw.slice(0, 120).replace(/[\s.]+$/, '') || 'Cap et Escales - Voyage';
  return `${cleanBase}.capescales`;
}

/**
 * Construit un vrai fichier Microsoft Word (.docx) complet avec liens hypertexte cliquables
 * pour le voyage sélectionné ou pour l'ensemble des solutions proposées.
 */
export function buildTripDocxBytes({ criteria, plan, circuit, circuits = null, checklistState = {}, customChecklistItems = [], personalNotes = [] }) {
  const targetCircuits = Array.isArray(circuits) && circuits.length > 0 ? circuits : [circuit];
  const isMulti = targetCircuits.length > 1;
  const primaryCircuit = targetCircuits[0] || circuit;

  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const totalTravelers = Math.max(1, criteria.adults + criteria.childrenAges.length);
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const isFlightMode = (criteria.transportMode || 'flight') === 'flight' || (criteria.transportMode !== 'other' && /^[A-Z]{3}$/.test(criteria.originIata || ''));

  const hyperlinkRels = [];
  const hyperlinkIdByUrl = new Map();
  const registerHyperlink = (rawUrl) => {
    const clean =
      sanitizeExternalUrl(rawUrl) ||
      (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : '');
    if (!clean) return null;
    if (hyperlinkIdByUrl.has(clean)) return hyperlinkIdByUrl.get(clean);
    const rId = `rId${hyperlinkRels.length + 2}`;
    hyperlinkIdByUrl.set(clean, rId);
    hyperlinkRels.push({ id: rId, url: clean });
    return rId;
  };

  const wLink = (label, rawUrl, { bold = false, size = 20, color = '0B6E99' } = {}) => {
    const rId = registerHyperlink(rawUrl);
    if (!rId) return wRun(label, { bold, color, size });
    return `<w:hyperlink r:id="${rId}" w:history="1"><w:r><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:u w:val="single"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(label)}</w:t></w:r></w:hyperlink>`;
  };

  const wRichPara = (runsXml) =>
    `<w:p><w:pPr><w:spacing w:before="30" w:after="80" w:line="264" w:lineRule="auto"/></w:pPr>${runsXml}</w:p>`;

  const wRichBullet = (boldPrefix, runsXml, bulletColor = 'E86A50') =>
    `<w:p><w:pPr><w:ind w:left="380" w:hanging="200"/><w:spacing w:before="20" w:after="60" w:line="252" w:lineRule="auto"/></w:pPr>${wRun('•  ', { bold: true, color: bulletColor, size: 20 })}${boldPrefix ? wRun(boldPrefix, { bold: true, color: '064E70', size: 20 }) : ''}${runsXml}</w:p>`;

  const wPageBreak = () => `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;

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
  const docTitle = isMulti
    ? `${plan.destination} — Comparatif des ${targetCircuits.length} solutions`
    : `${plan.destination} — ${primaryCircuit.title}`;

  // 1. Titre & synthèse
  parts.push(
    wTitle(
      docTitle,
      `${isMulti ? `${targetCircuits.length} propositions personnalisées` : primaryCircuit.style} • Du ${formatDateFr(criteria.startDate)} au ${formatDateFr(criteria.endDate)} (${criteria.durationDays} jours)`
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
  const profileStr = PROFILE_LABELS[criteria.travelerProfile || ''] || '';
  const adventureStr = ADVENTURE_LABELS[criteria.adventureProfile || 'balanced'] || '';
  const comboModesList = Array.isArray(criteria.transportModes) && criteria.transportModes.length > 0
    ? criteria.transportModes.map((m) => COMBINABLE_TRANSPORT_META[m]?.label || m).join(' + ')
    : modeMeta.label;
  const diningStr = Array.isArray(criteria.diningStyles) && criteria.diningStyles.length > 0
    ? ` • Restauration : ${criteria.diningStyles.join(', ')}`
    : '';
  const hikingStr = HIKING_LABELS[criteria.hikingLevel || 'moderate'] || HIKING_LABELS.moderate;

  const summaryLines = [
    `Transports : ${comboModesList} • Départ : ${criteria.originLabel || criteria.originIata}${criteria.transportMode === 'car' && criteria.arrivalCity ? ` → Arrivée : ${criteria.arrivalCity}` : ''}`,
    `Voyageurs : ${travelers}${profileStr ? ` (${profileStr})` : ''} • Tempérament : ${adventureStr} • Randonnées : ${hikingStr}${!isMulti && primaryCircuit ? ` • Rythme : ${primaryCircuit.pace} • Distance : ${primaryCircuit.totalDistanceKm} km` : ''}`,
    `Hébergement : ${(criteria.accommodations || []).join(', ')}${hotelStandingsStr}${diningStr}`,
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
    wRichPara(
      wRun('Source officielle France Diplomatie : ', { bold: true, color: '064E70' }) +
        wLink('Consulter la fiche France Diplomatie', buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))
    )
  );

  if (isMulti) {
    parts.push(wH1(`Comparatif des ${targetCircuits.length} solutions proposées`));
    const compRows = targetCircuits.map((c, idx) => {
      const tot = c.budgetEstimateEur?.grandTotal || 0;
      return [
        `Solution ${idx + 1}`,
        c.style || `Option ${idx + 1}`,
        c.title || '—',
        c.pace || '—',
        `${c.totalDistanceKm || 0} km`,
        formatEur(tot),
        formatEur(tot / totalTravelers)
      ];
    });
    parts.push(
      wTable(
        ['Option', 'Style', 'Itinéraire', 'Rythme', 'Distance', 'Total groupe', 'Par pers.'],
        compRows,
        [900, 1450, 2650, 1050, 950, 1200, 1160]
      )
    );
  }

  const appendCircuitDetails = (curCircuit, solIdx = null) => {
    const fp = curCircuit.flightPlan || {};
    const flightLinks = isFlightMode
      ? generateAllFlightLinks({
          originIata: criteria.originIata,
          arrivalIata: fp.arrivalAirport?.iata,
          departureIata: fp.departureAirport?.iata,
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

    const airlineEntries = (fp.airlineDetails?.length
      ? fp.airlineDetails
      : (fp.airlines || []).map((name) => ({ name, url: '' }))
    ).map((a) => ({ name: a.name, ...resolveAirlineUrl(a.name, a.url) }));

    if (solIdx !== null) {
      parts.push(wPageBreak());
      parts.push(wH1(`Solution ${solIdx + 1}/${targetCircuits.length} — ${curCircuit.style || 'Circuit'} : ${curCircuit.title}`));
      if (curCircuit.tagline) {
        parts.push(wPara(curCircuit.tagline, '', { italic: true, color: '4A5E6D' }));
      }
    }

    // Points forts
    if (Array.isArray(curCircuit.highlights) && curCircuit.highlights.length > 0) {
      parts.push(wH2('Points forts du circuit'));
      curCircuit.highlights.forEach((h) => parts.push(wBullet('', h, '1F8A70')));
    }

    // Transport & Vols
    parts.push(wH1(`${solIdx !== null ? 'Transport & Liaisons' : '2. Transport & Liaisons'} (${modeMeta.label})`));
    if (isFlightMode && fp.arrivalAirport && fp.departureAirport) {
      const sameReturn = fp.arrivalAirport.iata === fp.departureAirport.iata;
      parts.push(
        wCallout(
          sameReturn ? 'Vol retour depuis le même aéroport (Aller-Retour classique)' : 'Vol retour depuis un aéroport différent (Multi-destinations / Open-Jaw)',
          [
            `Trajet recommandé : ${flightLinks.routeLabel}`,
            `Arrivée : ${fp.arrivalAirport.iata} — ${fp.arrivalAirport.name} (${fp.arrivalAirport.city})`,
            `Départ retour : ${fp.departureAirport.iata} — ${fp.departureAirport.name} (${fp.departureAirport.city})`,
            `Durée moyenne : ${fp.avgFlightDuration} • Escales : ${fp.typicalStops}`,
            `Fourchette estimée : ${formatEur(fp.estimatedPricePerPersonEur?.min || 0)} – ${formatEur(fp.estimatedPricePerPersonEur?.max || 0)} / pers.`
          ],
          sameReturn ? 'E7F6F2' : 'FDF0EC',
          sameReturn ? '1F8A70' : 'E86A50'
        )
      );

      if (airlineEntries.length > 0) {
        parts.push(
          wRichPara(
            wRun('Compagnies : ', { bold: true, color: '064E70' }) +
              airlineEntries.map((a) => wLink(a.name, a.url)).join(wRun('  •  '))
          )
        );
      }
      if (fp.bookingTip) {
        parts.push(wPara(fp.bookingTip, 'Conseil réservation : ', { italic: true }));
      }

      if ((fp.domesticFlights || []).length > 0) {
        parts.push(wH2('Vols intérieurs inclus dans le circuit'));
        const domRows = fp.domesticFlights.map((df) => {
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
      pk.official.forEach((p) =>
        parts.push(
          wRichBullet(
            'Officiel : ',
            wLink(p.name, p.url, { bold: true }) + wRun(` (${p.type}) • ~${formatEur(p.estimatedTotalEur)}`)
          )
        )
      );
      pk.nearbyTopRated.forEach((p) =>
        parts.push(
          wRichBullet(
            `Proche (★ ${p.rating.toFixed(1)}/5) : `,
            wLink(p.name, p.url, { bold: true }) + wRun(` (${p.access}) • ~${formatEur(p.estimatedTotalEur)}`),
            '1F8A70'
          )
        )
      );

      const carInfo = buildArrivalCarRentalInfo({
        arrivalIata: fp.arrivalAirport.iata,
        arrivalCity: fp.arrivalAirport.city,
        departureIata: fp.departureAirport.iata,
        departureCity: fp.departureAirport.city,
        destination: plan.destination,
        startDate: criteria.startDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenCount: criteria.childrenAges.length
      });
      parts.push(wH2(`Location de voiture à l'arrivée (${carInfo.arrivalIata}${carInfo.isOneWay ? ` → ${carInfo.departureIata}` : ''})`));
      parts.push(wPara(carInfo.recommendedCategory, 'Catégorie conseillée : '));
      if (carInfo.localRentals.length > 0) {
        parts.push(
          wRichPara(
            wRun('Loueurs locaux recommandés : ', { bold: true, color: '064E70' }) +
              carInfo.localRentals.map((l) => wLink(l.name, l.url)).join(wRun(' • '))
          )
        );
      }
      if (carInfo.internationalRentals.length > 0) {
        parts.push(
          wRichPara(
            wRun('Agences internationales : ', { bold: true, color: '064E70' }) +
              carInfo.internationalRentals.map((rItem) => wLink(rItem.name, rItem.url)).join(wRun(' • '))
          )
        );
      }
    } else {
      parts.push(wPara(`${criteria.originLabel || criteria.originIata} → ${criteria.arrivalCity || plan.destination}`, 'Trajet principal : '));
      if (fp.avgFlightDuration) parts.push(wPara(fp.avgFlightDuration, 'Durée / distance : '));
      if (fp.bookingTip) parts.push(wPara(fp.bookingTip, 'Conseil transport : ', { italic: true }));
    }

    if ((fp.transportBreakdown || []).length > 0) {
      parts.push(wH2('Détail par moyen de transport cumulé'));
      const tbRows = fp.transportBreakdown.map((tb) => [
        tb.label || tb.mode,
        tb.role || '—',
        (tb.routes || []).join(' ; ') || '—',
        tb.estimatedBudgetEur > 0 ? formatEur(tb.estimatedBudgetEur) : 'Inclus'
      ]);
      parts.push(wTable(['Moyen', 'Rôle', 'Trajets', 'Budget estimé'], tbRows, [1600, 2600, 3560, 1600]));
    }

    // Itinéraire jour par jour
    parts.push(wH1(solIdx !== null ? 'Itinéraire détaillé jour par jour' : '3. Itinéraire détaillé jour par jour'));
    (curCircuit.days || []).forEach((day) => {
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
          parts.push(
            wRichBullet(
              majorTag,
              wRun(`${act.title}${priceStr} — `) + wLink(act.providerName || 'Site officiel', prov.url)
            )
          );
          if (Array.isArray(act.providers) && act.providers.length >= 2) {
            act.providers.forEach((p, pIdx) => {
              const pUrl = resolveProviderUrl(p.name, act.title, plan.destination, p.url).url;
              const meta = `${p.rating ? ` (★ ${p.rating})` : ''}${p.estimatedPricePerPersonEur > 0 ? ` • ~${formatEur(p.estimatedPricePerPersonEur)}/pers` : ''}${p.highlight ? ` — ${p.highlight}` : ''}`;
              parts.push(
                wRichBullet(
                  `  Prestataire #${pIdx + 1} : `,
                  wLink(p.name, pUrl, { bold: true }) + wRun(meta),
                  '0B6E99'
                )
              );
            });
          }
        } else {
          parts.push(wBullet('', `${act.title} (accès libre)`, '1F8A70'));
        }
      });

      if (Array.isArray(day.toAvoid) && day.toAvoid.length > 0) {
        day.toAvoid.forEach((item) => {
          if (!item?.name) return;
          const alt = item.betterAlternative ? ` → Mieux vaut : ${item.betterAlternative}` : '';
          parts.push(
            wBullet(
              'À éviter : ',
              `${item.name}${item.rating ? ` (★ ${item.rating})` : ''}${item.reason ? ` — ${item.reason}` : ''}${alt}`,
              'C0392B'
            )
          );
        });
      }

      if (day.logisticsTip) {
        parts.push(wPara(day.logisticsTip, 'Conseil logistique : ', { italic: true, color: '4A5E6D' }));
      }

      const lunch = day.meals?.lunch || [];
      const dinner = day.meals?.dinner || [];
      if (lunch.length > 0 || dinner.length > 0) {
        lunch.forEach((m) => {
          const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
          parts.push(
            wRichBullet('Midi : ', wLink(m.name, l.url, { bold: true }) + wRun(` (${m.cuisine} • ${m.priceRangeEur})`), 'C47D17')
          );
        });
        dinner.forEach((m) => {
          const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
          parts.push(
            wRichBullet('Soir : ', wLink(m.name, l.url, { bold: true }) + wRun(` (${m.cuisine} • ${m.priceRangeEur})`), 'C47D17')
          );
        });
      }

      const accoms = (day.accommodationOptions || []).filter((a) => a && a.estimatedNightEur > 0);
      if (accoms.length > 0) {
        const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
        accoms.forEach((opt) => {
          const site = sanitizeExternalUrl(opt.websiteUrl);
          const nameRun = site ? wLink(opt.name, site, { bold: true }) : wRun(opt.name, { bold: true, color: '166C57' });
          parts.push(
            wRichBullet(
              `Hébergement (${checkIn} → ${checkOut}) : `,
              nameRun + wRun(` (${opt.type} — ${opt.roomConfig}) • ~${formatEur(opt.estimatedNightEur)}/nuit`),
              '166C57'
            )
          );
        });
      }
    });

    // Budget de la solution
    const b = curCircuit.budgetEstimateEur || { flightsTotal: 0, accommodationTotal: 0, localTransportTotal: 0, activitiesAndFoodTotal: 0, grandTotal: 0 };
    parts.push(wH1(solIdx !== null ? `Estimation budgétaire — ${curCircuit.style}` : '5. Estimation budgétaire globale'));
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
  };

  if (isMulti) {
    targetCircuits.forEach((c, idx) => appendCircuitDetails(c, idx));
    parts.push(wPageBreak());
  } else {
    appendCircuitDetails(primaryCircuit, null);
  }

  // Comparatif voyagistes (fiches directes vérifiées uniquement)
  const verifiedTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination);
  if (verifiedTours.length > 0) {
    parts.push(wH1(isMulti ? 'Comparatif avec des circuits organisés existants' : '4. Comparatif avec des circuits organisés existants'));
    const tourRows = verifiedTours.map((t) => {
      const link = resolveTourOperatorUrl(t.operatorName, t.tourTitle, plan.destination, t.url);
      return [
        t.operatorName,
        { rawXml: wLink(t.tourTitle, link.url, { size: 18 }) },
        `${t.durationDays} j`,
        formatEur(t.estimatedPricePerPersonEur),
        t.includes
      ];
    });
    parts.push(wTable(['Voyagiste', 'Circuit', 'Durée', 'Tarif / pers.', 'Inclus'], tourRows, [1500, 2960, 800, 1200, 2900]));
  }

  // Checklist
  parts.push(wH1(isMulti ? 'Checklist de préparation' : '6. Checklist de préparation'));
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

  if (Array.isArray(personalNotes) && personalNotes.length > 0) {
    parts.push(wH1(isMulti ? 'Mes notes personnelles' : '7. Mes notes personnelles'));
    personalNotes.forEach((note) => {
      if (!note?.title && !note?.detail) return;
      const cat = getPersonalNoteCategory(note.category);
      parts.push(wH2(`[${cat.label}] ${note.title || 'Note'}`));
      if (note.detail) {
        parts.push(wPara(note.detail));
      }
    });
  }

  parts.push(
    wPara(
      'Les résultats proposés générés par IA (itinéraires, tarifs, horaires, avis, prestataires et conseils) sont fournis sans garantie, peuvent contenir des erreurs ou anomalies, et ne doivent être considérés que comme une aide à la préparation. Vérifiez toujours les informations auprès des sites officiels avant toute réservation.',
      'Avertissement : ',
      { italic: true, color: 'C47D17' }
    )
  );

  parts.push(
    wPara('Document généré avec Cap & Escales — Assistant de planification de vacances & transports (© 2026 Arnaud Donne).', '', {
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

  const hyperlinkRelsXml = hyperlinkRels
    .map(
      (rel) =>
        `  <Relationship Id="${rel.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEsc(rel.url)}" TargetMode="External"/>`
    )
    .join('\n');

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
${hyperlinkRelsXml}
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
  <dc:title>${xmlEsc(docTitle)}</dc:title>
  <dc:creator>Cap &amp; Escales</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Cap &amp; Escales</Application>
</Properties>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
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
export function downloadWordFile(docxBytes, destination, circuitTitle, { allCount = 0 } = {}) {
  const fileBase = buildExportBaseName(destination, circuitTitle, allCount);

  const blob = new Blob([docxBytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileBase}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Déclenche la boîte de dialogue d'impression / Export PDF (1 solution ou les 3 solutions, avec liens cliquables et nom de fichier du voyage).
 */
export function triggerPdfPrint(options = null) {
  const prevTitle = document.title;
  const isAll = options?.exportScope === 'all' && Array.isArray(options?.circuits) && options.circuits.length > 1;
  if (options?.plan) {
    document.title = buildExportBaseName(
      options.plan.destination,
      options.circuit?.title,
      isAll ? options.circuits.length : 0
    );
  }

  let container = null;
  if (isAll) {
    const { criteria, plan, circuits, checklistState = {}, customChecklistItems = [], personalNotes = [] } = options;
    const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
    const s = plan.seasonSummary || {};
    const r = plan.countryRisks || {};
    const verifiedTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination);
    const allCats = [...(plan.checklist || [])];
    if (customChecklistItems.length > 0) {
      allCats.push({ category: 'Ajouts personnels', items: customChecklistItems });
    }

    const compRowsHtml = circuits
      .map((c, idx) => {
        const tot = c.budgetEstimateEur?.grandTotal || 0;
        return `<tr><td><strong>Solution ${idx + 1}</strong></td><td>${escapeHtml(c.style || '')}</td><td>${escapeHtml(c.title || '')}</td><td>${escapeHtml(c.pace || '—')}</td><td>${c.totalDistanceKm || 0} km</td><td><strong>${formatEur(tot)}</strong></td><td>${formatEur(tot / totalTravelers)}</td></tr>`;
      })
      .join('');

    const solutionsHtml = circuits
      .map((c, idx) => {
        const fp = c.flightPlan || {};
        const airlineEntries = (fp.airlineDetails?.length ? fp.airlineDetails : (fp.airlines || []).map((name) => ({ name, url: '' }))).map(
          (a) => ({ name: a.name, ...resolveAirlineUrl(a.name, a.url) })
        );
        const daysHtml = (c.days || [])
          .map((day) => {
            const acts = (day.activities || [])
              .map((act) => {
                if (typeof act === 'string') return `<li>${escapeHtml(act)}</li>`;
                if (!act.isPaid) return `<li>${escapeHtml(act.title)} (accès libre)</li>`;
                const prov = resolveProviderUrl(act.providerName, act.title, plan.destination, act.providerUrl);
                const price = act.estimatedPricePerPersonEur > 0 ? ` (~${formatEur(act.estimatedPricePerPersonEur)}/pers)` : '';
                return `<li><strong>${escapeHtml(act.title)}</strong>${escapeHtml(price)} — <a href="${escapeHtml(prov.url)}">${escapeHtml(act.providerName || 'Site officiel')}</a></li>`;
              })
              .join('');
            const meals = [...(day.meals?.lunch || []).map((m) => ({ ...m, slot: 'Midi' })), ...(day.meals?.dinner || []).map((m) => ({ ...m, slot: 'Soir' }))]
              .map((m) => {
                const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                return `<li><strong>${m.slot} :</strong> <a href="${escapeHtml(l.url)}">${escapeHtml(m.name)}</a> (${escapeHtml(m.cuisine || '')} • ${escapeHtml(m.priceRangeEur || '')})</li>`;
              })
              .join('');
            const accoms = (day.accommodationOptions || [])
              .filter((a) => a && a.estimatedNightEur > 0)
              .map((opt) => {
                const site = sanitizeExternalUrl(opt.websiteUrl);
                const label = site ? `<a href="${escapeHtml(site)}">${escapeHtml(opt.name)}</a>` : `<strong>${escapeHtml(opt.name)}</strong>`;
                return `<li><strong>Hébergement :</strong> ${label} (${escapeHtml(opt.type || '')}) • ~${formatEur(opt.estimatedNightEur)}/nuit</li>`;
              })
              .join('');
            return `
              <div class="print-sol-day">
                <h4>Jour ${day.dayNumber} — ${escapeHtml(day.title)} <small>(${escapeHtml(day.locationName)} • ${escapeHtml(day.travelTime || '—')})</small></h4>
                ${acts ? `<ul>${acts}</ul>` : ''}
                ${meals ? `<ul>${meals}</ul>` : ''}
                ${accoms ? `<ul>${accoms}</ul>` : ''}
              </div>
            `;
          })
          .join('');
        const b = c.budgetEstimateEur || {};
        return `
          <section class="print-sol-break print-sol-section">
            <h2>Solution ${idx + 1}/${circuits.length} — ${escapeHtml(c.style || '')} : ${escapeHtml(c.title || '')}</h2>
            <p class="print-sol-meta">Rythme : ${escapeHtml(c.pace || '—')} • Distance : ${c.totalDistanceKm || 0} km • Budget total : <strong>${formatEur(b.grandTotal || 0)}</strong> (${formatEur((b.grandTotal || 0) / totalTravelers)}/pers.)</p>
            ${airlineEntries.length > 0 ? `<p class="print-sol-meta"><strong>Compagnies :</strong> ${airlineEntries.map((a) => `<a href="${escapeHtml(a.url)}">${escapeHtml(a.name)}</a>`).join(' • ')}</p>` : ''}
            ${daysHtml}
          </section>
        `;
      })
      .join('');

    const toursHtml =
      verifiedTours.length > 0
        ? `<section class="print-sol-break"><h2>Comparatif circuits organisés</h2><table><thead><tr><th>Voyagiste</th><th>Circuit</th><th>Durée</th><th>Tarif / pers.</th></tr></thead><tbody>${verifiedTours
            .map((t) => {
              const l = resolveTourOperatorUrl(t.operatorName, t.tourTitle, plan.destination, t.url);
              return `<tr><td>${escapeHtml(t.operatorName)}</td><td><a href="${escapeHtml(l.url)}">${escapeHtml(t.tourTitle)}</a></td><td>${t.durationDays} j</td><td>${formatEur(t.estimatedPricePerPersonEur)}</td></tr>`;
            })
            .join('')}</tbody></table></section>`
        : '';

    const notesHtml =
      Array.isArray(personalNotes) && personalNotes.length > 0
        ? `<section><h2>Mes notes personnelles</h2>${personalNotes
            .map((n) => {
              const cat = getPersonalNoteCategory(n.category);
              return `<div class="print-sol-day"><strong>[${escapeHtml(cat.label)}] ${escapeHtml(n.title || 'Note')}</strong>${n.detail ? `<p>${escapeHtml(n.detail)}</p>` : ''}</div>`;
            })
            .join('')}</section>`
        : '';

    const checklistPrintHtml = `<section><h2>Checklist de préparation</h2>${allCats
      .map(
        (cat, cIdx) =>
          `<h4>${escapeHtml(cat.category)}</h4><ul>${(cat.items || [])
            .map((item, iIdx) => {
              const checked = Boolean(checklistState[`${cIdx}:${iIdx}:${item}`]);
              return `<li>${checked ? '☑' : '☐'} ${escapeHtml(item)}</li>`;
            })
            .join('')}</ul>`
      )
      .join('')}</section>`;

    container = document.createElement('div');
    container.id = 'printAllSolutionsContainer';
    container.innerHTML = `
      <header class="print-sol-cover">
        <h1>${escapeHtml(plan.destination)} — Comparatif des ${circuits.length} solutions</h1>
        <p>${escapeHtml(formatDateFr(criteria.startDate))} → ${escapeHtml(formatDateFr(criteria.endDate))} (${criteria.durationDays} jours) • ${escapeHtml(formatTravelersSummary(criteria.adults, criteria.childrenAges))}</p>
      </header>
      <section>
        <h2>Météo &amp; Risques pays</h2>
        <p><strong>${escapeHtml(s.weatherAlertTitle || s.periodLabel || 'Météo')} :</strong> ${escapeHtml(s.weatherAlertDetail || s.weatherSummary || '')}</p>
        <p><strong>Risques pays :</strong> ${escapeHtml(r.summary || '')} — <a href="${escapeHtml(buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))}">Consulter France Diplomatie</a></p>
      </section>
      <section>
        <h2>Tableau comparatif des ${circuits.length} solutions</h2>
        <table><thead><tr><th>Option</th><th>Style</th><th>Itinéraire</th><th>Rythme</th><th>Distance</th><th>Total groupe</th><th>Par pers.</th></tr></thead><tbody>${compRowsHtml}</tbody></table>
      </section>
      ${solutionsHtml}
      ${toursHtml}
      ${checklistPrintHtml}
      ${notesHtml}
    `;
    document.body.appendChild(container);
    document.body.classList.add('print-all-solutions');
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    document.body.classList.remove('print-all-solutions');
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(cleanup, 60000);
  window.print();
}

/* ==========================================================================
   Export Road Book Smartphone HTML autonome (5 onglets tactiles séparés)
   ========================================================================== */
export function buildMobileRoadbookHtml({ criteria, plan, circuit, circuits = null, checklistState = {}, customChecklistItems = [], personalNotes = [] }) {
  const targetCircuits = Array.isArray(circuits) && circuits.length > 0 ? circuits : [circuit];
  const isMulti = targetCircuits.length > 1;
  const primaryCircuit = targetCircuits[0] || circuit;

  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const isFlightMode = (criteria.transportMode || 'flight') === 'flight' || (criteria.transportMode !== 'other' && /^[A-Z]{3}$/.test(criteria.originIata || ''));

  const profileStr = PROFILE_LABELS[criteria.travelerProfile || ''] || 'Voyageurs';
  const adventureStr = ADVENTURE_LABELS[criteria.adventureProfile || 'balanced'] || 'Équilibré';
  const selectedComboModes = Array.isArray(criteria.transportModes) && criteria.transportModes.length > 0
    ? criteria.transportModes
    : [criteria.transportMode === 'cruise' ? 'ferry' : (criteria.transportMode || 'flight')];
  const comboSummary = selectedComboModes.map((m) => COMBINABLE_TRANSPORT_META[m]?.label || m).join(' + ');

  const buildSolutionView = (curCircuit, solIdx) => {
    const fp = curCircuit.flightPlan || {};
    const circuitDays = Array.isArray(curCircuit.days) ? curCircuit.days : [];
    const dayQuickChips = circuitDays
      .map((d) => `<a href="#rb-sol${solIdx}-day-${d.dayNumber}" class="day-chip">J${d.dayNumber}</a>`)
      .join('');

  const visitsHtml = circuitDays
    .map((day) => {
      const dayDate = criteria.startDate
        ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, day.dayNumber - 1)), true)
        : '';
      const hasCoords = Number.isFinite(day.coordinates?.lat) && Number.isFinite(day.coordinates?.lng) && (day.coordinates.lat !== 0 || day.coordinates.lng !== 0);
      const gpsUrl = hasCoords
        ? `https://www.google.com/maps/search/?api=1&query=${day.coordinates.lat},${day.coordinates.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${day.locationName}, ${plan.destination}`)}`;

      const actsHtml = (day.activities || [])
        .map((act) => {
          if (typeof act === 'string') {
            return `<li class="act-item act-free"><div class="act-top"><span>${escapeHtml(act)}</span><span class="badge badge-green">Libre</span></div></li>`;
          }
          if (!act.isPaid) {
            return `<li class="act-item act-free"><div class="act-top"><span>${escapeHtml(act.title)}</span><span class="badge badge-green">Accès libre</span></div></li>`;
          }
          const prov = resolveProviderUrl(act.providerName, act.title, plan.destination, act.providerUrl);
          const rev = buildVerifiedReviewsLinks(act.title, day.locationName, plan.destination, 'activity');
          const pPers = act.estimatedPricePerPersonEur > 0 ? `~${formatEur(act.estimatedPricePerPersonEur)}/pers` : 'Payant';
          const pGrp = act.estimatedPricePerPersonEur > 0 && totalTravelers > 1 ? ` (~${formatEur(act.estimatedPricePerPersonEur * totalTravelers)} groupe)` : '';
          const multiProvHtml =
            Array.isArray(act.providers) && act.providers.length >= 2
              ? act.providers
                  .map((p, pIdx) => {
                    const pLink = resolveProviderUrl(p.name, act.title, plan.destination, p.url);
                    const pRev = buildVerifiedReviewsLinks(p.name, day.locationName, plan.destination, 'provider');
                    return `
                      <div class="act-sub" style="margin-top:6px;padding-top:6px;border-top:1px dashed #d7e2ea;">
                        <span><strong>#${pIdx + 1} ${escapeHtml(p.name)}</strong>${p.rating ? ` • ★ ${escapeHtml(p.rating)}` : ''}${p.highlight ? ` — ${escapeHtml(p.highlight)}` : ''}</span>
                        <div class="btn-row" style="margin-top:0;">
                          <a href="${escapeHtml(pLink.url)}" target="_blank" rel="noopener" class="mini-btn">Réserver ↗</a>
                          <a href="${escapeHtml(pRev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(pRev.primaryLabel)} ↗</a>
                          <a href="${escapeHtml(pRev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(pRev.secondaryLabel)} ↗</a>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
              : `
                <div class="act-sub">
                  <span>Prestataire : ${escapeHtml(act.providerName || 'Site officiel')}</span>
                  <div class="btn-row" style="margin-top:0;">
                    <a href="${escapeHtml(prov.url)}" target="_blank" rel="noopener" class="mini-btn">Réserver ↗</a>
                    <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>
                    <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.secondaryLabel)} ↗</a>
                  </div>
                </div>
              `;
          return `
            <li class="act-item ${act.isMajorExpense ? 'act-major' : 'act-paid'}">
              <div class="act-top">
                <strong>${act.isMajorExpense ? '⚠️ ' : ''}${escapeHtml(act.title)}</strong>
                <span class="badge ${act.isMajorExpense ? 'badge-coral' : 'badge-ocean'}">${escapeHtml(pPers + pGrp)}</span>
              </div>
              ${act.rating || act.reviewSnippet ? `<div class="muted" style="margin-top:4px;">${act.rating ? `<span class="badge badge-amber">★ ${escapeHtml(act.rating)}</span> ` : ''}${escapeHtml(act.reviewSnippet || '')}</div>` : ''}
              ${multiProvHtml}
            </li>
          `;
        })
        .join('');

      const avoidHtml =
        Array.isArray(day.toAvoid) && day.toAvoid.length > 0
          ? `<div class="tip-box" style="border-color:#e86a50;background:rgba(232,106,80,0.08);">
              <strong>⚠️ À éviter sur cette étape :</strong>
              <ul style="margin:6px 0 0;padding-left:16px;">
                ${day.toAvoid
                  .map(
                    (it) =>
                      `<li style="margin-bottom:4px;"><strong>${escapeHtml(it.name)}</strong>${it.rating ? ` (★ ${escapeHtml(it.rating)})` : ''}${it.reason ? ` — ${escapeHtml(it.reason)}` : ''}${it.betterAlternative ? ` <br><span style="color:#166c57;">✅ Mieux vaut : ${escapeHtml(it.betterAlternative)}</span>` : ''}</li>`
                  )
                  .join('')}
              </ul>
            </div>`
          : '';

      return `
        <article id="rb-sol${solIdx}-day-${day.dayNumber}" class="card day-card">
          <div class="day-head">
            <span class="day-badge">J${day.dayNumber}</span>
            <div class="day-head-text">
              <div class="day-meta">${escapeHtml(dayDate ? `${dayDate} • ` : '')}${escapeHtml(day.locationName)} • ⏱️ ${escapeHtml(day.travelTime || 'Sur place')}</div>
              <h3>${escapeHtml(day.title)}</h3>
            </div>
          </div>
          <ul class="act-list">${actsHtml || '<li class="act-item act-free">Journée libre sur place</li>'}</ul>
          ${avoidHtml}
          ${day.logisticsTip ? `<div class="tip-box"><strong>💡 Logistique :</strong> ${escapeHtml(day.logisticsTip)}</div>` : ''}
          <a href="${escapeHtml(gpsUrl)}" target="_blank" rel="noopener" class="tap-btn tap-btn--outline">📍 Ouvrir l'étape dans Google Maps ↗</a>
        </article>
      `;
    })
    .join('');

  // 2. Onglet LOGEMENTS séparé
  const staysHtml = circuitDays
    .map((day) => {
      const accoms = (day.accommodationOptions || []).filter((a) => a && a.estimatedNightEur > 0);
      if (accoms.length === 0) return '';
      const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
      const searchLinks = buildAccommodationSearchLinks({
        queryName: day.locationName,
        locationName: day.locationName,
        destination: plan.destination,
        checkIn,
        checkOut,
        adults: criteria.adults,
        childrenAges: criteria.childrenAges
      });

      const optsHtml = accoms
        .map((opt) => {
          const site = sanitizeExternalUrl(opt.websiteUrl);
          const rev = buildVerifiedReviewsLinks(opt.name, day.locationName, plan.destination, 'hotel');
          const itemLinks = buildAccommodationSearchLinks({
            queryName: opt.name,
            locationName: day.locationName,
            destination: plan.destination,
            checkIn,
            checkOut,
            adults: criteria.adults,
            childrenAges: criteria.childrenAges
          });
          return `
            <div class="sub-card">
              <div class="sub-card-top">
                <strong>${escapeHtml(opt.name)}</strong>
                <span class="badge badge-green">~${formatEur(opt.estimatedNightEur)}/nuit</span>
              </div>
              <div class="muted">${escapeHtml(opt.type)} • ${escapeHtml(opt.roomConfig)}${opt.rating ? ` • ★ ${escapeHtml(opt.rating)}` : ''}</div>
              ${opt.reviewSnippet ? `<div class="muted" style="margin-top:3px;font-style:italic;">« ${escapeHtml(opt.reviewSnippet)} »</div>` : ''}
              ${opt.note ? `<div class="muted" style="margin-top:3px;">${escapeHtml(opt.note)}</div>` : ''}
              <div class="btn-row">
                ${site ? `<a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site officiel ↗</a>` : ''}
                <a href="${escapeHtml(itemLinks.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn">Booking ↗</a>
                <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>
                <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.secondaryLabel)} ↗</a>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <article class="card">
          <div class="stay-head">
            <div>
              <span class="badge badge-ocean">Nuit J${day.dayNumber}</span>
              <h3 style="margin-top:4px;">${escapeHtml(day.locationName)}</h3>
              <div class="muted">${escapeHtml(checkIn)} → ${escapeHtml(checkOut)}</div>
            </div>
          </div>
          ${optsHtml}
          <div class="btn-row" style="margin-top:10px;">
            <a href="${escapeHtml(searchLinks.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Booking.com ↗</a>
            <a href="${escapeHtml(searchLinks.googleHotelsUrl)}" target="_blank" rel="noopener" class="mini-btn">Google Hotels ↗</a>
            <a href="${escapeHtml(searchLinks.airbnbUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--coral">Airbnb ↗</a>
          </div>
        </article>
      `;
    })
    .filter(Boolean)
    .join('') || '<div class="card">Aucun hébergement renseigné.</div>';

  // 3. Onglet RESTAURANTS séparé (Midi & Soir)
  const mealsHtml = circuitDays
    .map((day) => {
      const lunch = day.meals?.lunch || [];
      const dinner = day.meals?.dinner || [];
      if (lunch.length === 0 && dinner.length === 0) return '';
      const renderSlot = (slotTitle, items) =>
        items.length === 0
          ? ''
          : `<div class="meal-group"><div class="meal-kicker">${slotTitle}</div>${items
              .map((m) => {
                const rLink = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                const rev = buildVerifiedReviewsLinks(m.name, day.locationName, plan.destination, 'restaurant');
                return `
                  <div class="sub-card">
                    <div class="sub-card-top">
                      <strong>${escapeHtml(m.name)}</strong>
                      <span class="badge badge-amber">${escapeHtml(m.priceRangeEur || '—')}${m.rating ? ` • ★ ${escapeHtml(m.rating)}` : ''}</span>
                    </div>
                    <div class="muted">${escapeHtml(m.cuisine || '')}</div>
                    ${m.reviewSnippet ? `<div class="muted" style="margin-top:3px;font-style:italic;">« ${escapeHtml(m.reviewSnippet)} »</div>` : ''}
                    <div class="btn-row">
                      <a href="${escapeHtml(rLink.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rLink.label)} ↗</a>
                      <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>
                      <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.secondaryLabel)} ↗</a>
                    </div>
                  </div>
                `;
              })
              .join('')}</div>`;

      return `
        <article class="card">
          <h3>J${day.dayNumber} — ${escapeHtml(day.locationName)}</h3>
          ${renderSlot('☀️ Déjeuner (Midi)', lunch)}
          ${renderSlot('🌙 Dîner (Soir)', dinner)}
        </article>
      `;
    })
    .filter(Boolean)
    .join('') || '<div class="card">Aucune adresse de restaurant renseignée.</div>';

  // 4. Onglet TRANSPORTS séparé
  const breakdownKeys = [...selectedComboModes];
  (fp.transportBreakdown || []).forEach((b) => {
    if (b.mode && !breakdownKeys.includes(b.mode)) breakdownKeys.push(b.mode);
  });

  const breakdownHtml = breakdownKeys
    .map((modeKey) => {
      const meta = COMBINABLE_TRANSPORT_META[modeKey] || { label: modeKey, badge: 'Transport', icon: '🚦' };
      const aiEntry = (fp.transportBreakdown || []).find((b) => b.mode === modeKey) || null;
      const localInfo = buildLinksForTransportMode(modeKey, {
        origin: criteria.originLabel || criteria.originIata,
        destination: criteria.destination,
        arrivalCity: criteria.arrivalCity || '',
        startDate: criteria.startDate || '',
        endDate: criteria.endDate || '',
        majorStops: criteria.majorStops || [],
        days: circuit.days || [],
        firstStopName: circuit.days?.[0]?.locationName || criteria.destination
      });
      const opLinks = (aiEntry?.operators || [])
        .map((op) => ({ name: op.name, url: resolveAirlineUrl(op.name, op.url).url }))
        .concat(localInfo.links)
        .filter((item, idx, arr) => item.name && arr.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase()) === idx)
        .slice(0, 4);

      return `
        <div class="sub-card">
          <div class="sub-card-top">
            <strong>${meta.icon} ${escapeHtml(aiEntry?.label || meta.label)}</strong>
            ${aiEntry?.estimatedBudgetEur > 0 ? `<span class="badge badge-green">~${formatEur(aiEntry.estimatedBudgetEur)}</span>` : `<span class="badge badge-ocean">${escapeHtml(meta.badge)}</span>`}
          </div>
          <div class="muted">${escapeHtml(aiEntry?.role || localInfo.defaultRole)}</div>
          ${(aiEntry?.routes || []).length > 0 ? `<ul class="act-list" style="margin-top:6px;">${aiEntry.routes.map((r) => `<li class="act-item act-free">${escapeHtml(r)}</li>`).join('')}</ul>` : ''}
          ${(aiEntry?.tips || localInfo.defaultTip) ? `<div class="tip-box" style="margin-top:6px;">💡 ${escapeHtml(aiEntry?.tips || localInfo.defaultTip)}</div>` : ''}
          <div class="btn-row">${opLinks.map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(l.name)} ↗</a>`).join('')}</div>
        </div>
      `;
    })
    .join('');

  let flightDetailsHtml = '';
  if (isFlightMode && criteria.originIata && fp.arrivalAirport?.iata) {
    const fLinks = generateAllFlightLinks({
      originIata: criteria.originIata,
      arrivalIata: fp.arrivalAirport.iata,
      departureIata: fp.departureAirport?.iata || fp.arrivalAirport.iata,
      startDate: criteria.startDate,
      endDate: criteria.endDate,
      adults: criteria.adults,
      childrenAges: criteria.childrenAges
    });
    const pk = getAirportParkingInfo(criteria.originIata, criteria.durationDays, criteria.startDate, criteria.endDate);
    const carInfo = buildArrivalCarRentalInfo({
      arrivalIata: fp.arrivalAirport.iata,
      arrivalCity: fp.arrivalAirport.city,
      departureIata: fp.departureAirport?.iata || fp.arrivalAirport.iata,
      departureCity: fp.departureAirport?.city || fp.arrivalAirport.city,
      destination: plan.destination,
      startDate: criteria.startDate,
      endDate: criteria.endDate,
      adults: criteria.adults,
      childrenCount: criteria.childrenAges?.length || 0
    });

    flightDetailsHtml = `
      <article class="card">
        <h3>✈️ Liaison aérienne principale</h3>
        <p class="muted"><strong>${escapeHtml(fLinks.routeLabel)}</strong> • ${escapeHtml(fp.avgFlightDuration || '')} • ${escapeHtml(fp.typicalStops || '')}</p>
        ${fp.bookingTip ? `<div class="tip-box">${escapeHtml(fp.bookingTip)}</div>` : ''}
        <div class="btn-row">${(fLinks.providers || []).map((p) => `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(p.name)} ↗</a>`).join('')}</div>
      </article>
      ${
        (fp.domesticFlights || []).length > 0
          ? `<article class="card"><h3>🛫 Vols intérieurs (${fp.domesticFlights.length})</h3>${fp.domesticFlights
              .map((df) => {
                const lDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '';
                const owLinks = df.fromIata && df.toIata
                  ? generateOneWayFlightLinks({ fromIata: df.fromIata, toIata: df.toIata, date: lDate, adults: criteria.adults, childrenAges: criteria.childrenAges })
                  : null;
                return `<div class="sub-card"><strong>J${df.dayNumber} : ${escapeHtml(df.fromCity)} (${escapeHtml(df.fromIata)}) → ${escapeHtml(df.toCity)} (${escapeHtml(df.toIata)})</strong><div class="muted">${escapeHtml(df.airlineName)} • ${escapeHtml(df.duration)} • ~${formatEur(df.estimatedPricePerPersonEur)}/pers</div>${owLinks ? `<div class="btn-row"><a href="${escapeHtml(owLinks.googleFlights)}" target="_blank" rel="noopener" class="mini-btn">Google Flights ↗</a><a href="${escapeHtml(owLinks.skyscanner)}" target="_blank" rel="noopener" class="mini-btn">Skyscanner ↗</a><a href="${escapeHtml(owLinks.kayak)}" target="_blank" rel="noopener" class="mini-btn">Kayak ↗</a></div>` : ''}</div>`;
              })
              .join('')}</article>`
          : ''
      }
      <article class="card">
        <h3>🅿️ Parkings à ${escapeHtml(pk.airportName)} &amp; 🚗 Voiture sur place</h3>
        <div class="muted"><strong>Catégorie voiture conseillée :</strong> ${escapeHtml(carInfo.recommendedCategory)}</div>
        <div class="btn-row" style="margin-top:8px;">
          ${(pk.official || []).slice(0, 1).map((p) => `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener" class="mini-btn">Parking officiel (~${formatEur(p.estimatedTotalEur)}) ↗</a>`).join('')}
          ${(carInfo.localRentals || []).slice(0, 2).map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(l.name)} ↗</a>`).join('')}
        </div>
      </article>
    `;
  }

  let carRoadbookHtml = '';
  if (criteria.transportMode === 'car' || selectedComboModes.includes('car') || selectedComboModes.includes('van')) {
    const carPlan = buildDetailedCarItinerary({
      origin: criteria.originLabel || criteria.originIata,
      destination: criteria.destination,
      arrivalCity: criteria.arrivalCity || '',
      majorStops: criteria.majorStops || [],
      days: circuitDays,
      startDate: criteria.startDate || '',
      firstStopName: circuitDays[0]?.locationName || criteria.destination
    });
    if (Array.isArray(carPlan?.stages) && carPlan.stages.length >= 2) {
      const chunksHtml = (carPlan.googleMapsChunks || [])
        .map((c) => `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Partie ${c.part} (${escapeHtml(c.dayRange)}) ↗</a>`)
        .join('');
      const legsHtml = (carPlan.legs || [])
        .map((leg) => `<div class="sub-card"><div class="sub-card-top"><strong>${escapeHtml(leg.from.label)} → ${escapeHtml(leg.to.label)}</strong><a href="${escapeHtml(leg.googleMapsUrl)}" target="_blank" rel="noopener" class="mini-btn">Maps ↗</a></div>${leg.to.travelTime ? `<div class="muted">${escapeHtml(leg.to.travelTime)}</div>` : ''}</div>`)
        .join('');

      carRoadbookHtml = `
        <article class="card">
          <h3>🗺️ Itinéraire routier complet (${carPlan.stages.length} étapes)</h3>
          <div class="btn-row">
            <a href="${escapeHtml(carPlan.fullGoogleMapsUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Google Maps — Itinéraire complet ↗</a>
            ${chunksHtml}
            <a href="https://www.viamichelin.fr/" target="_blank" rel="noopener" class="mini-btn">ViaMichelin ↗</a>
          </div>
          ${legsHtml}
        </article>
      `;
    }
  }

    return {
      dayQuickChips,
      visitsHtml,
      staysHtml,
      mealsHtml,
      breakdownHtml,
      flightDetailsHtml,
      carRoadbookHtml,
      circuit: curCircuit
    };
  };

  const solutionViews = targetCircuits.map((c, idx) => buildSolutionView(c, idx));

  // 5. Onglet INFOS (Météo, Risques, Budget, Checklist interactive smartphone)
  const s = plan.seasonSummary || {};
  const r = plan.countryRisks || {};
  const b = primaryCircuit.budgetEstimateEur || {};
  const hikingLabelStr = HIKING_LABELS[criteria.hikingLevel || 'moderate'] || HIKING_LABELS.moderate;
  const allCats = [...(plan.checklist || [])];
  if (customChecklistItems.length > 0) allCats.push({ category: 'Ajouts personnels', items: customChecklistItems });

  const checklistHtml = allCats
    .map(
      (cat, cIdx) => `
      <div class="chk-cat">
        <h4>${escapeHtml(cat?.category || 'Préparation')}</h4>
        ${(cat?.items || [])
          .map((item, iIdx) => {
            const key = `${cIdx}:${iIdx}:${item}`;
            const checked = Boolean(checklistState[key]);
            return `<label class="chk-row"><input type="checkbox" data-chk-key="${escapeHtml(key)}" ${checked ? 'checked' : ''} /><span>${escapeHtml(item)}</span></label>`;
          })
          .join('')}
      </div>
    `
    )
    .join('');

  const storageKey = `capEscalesRoadbook_${(plan.destination + '_' + circuit.title).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)}`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>Road Book — ${escapeHtml(plan.destination)} (${escapeHtml(isMulti ? `${targetCircuits.length} solutions` : primaryCircuit.title)})</title>
  <style>
    :root { --bg:#f4f7f9; --card:#ffffff; --text:#152530; --muted:#566a78; --border:#dce5ec; --ocean:#0b6e99; --ocean-dark:#064e70; --coral:#e86a50; --green:#1f8a70; --amber:#b8700a; }
    [data-theme="dark"] { --bg:#0d1821; --card:#142431; --text:#ecf3f8; --muted:#9fb4c3; --border:#243a4c; --ocean:#38a5d6; --ocean-dark:#76c8ec; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); padding-bottom:84px; -webkit-text-size-adjust:100%; }
    .top-bar { position:sticky; top:0; z-index:20; background:linear-gradient(135deg,#04364d,#0b6e99); color:#fff; padding:12px 16px; display:flex; align-items:center; justify-content:space-between; gap:10px; box-shadow:0 2px 10px rgba(0,0,0,0.14); }
    .top-bar h1 { margin:0; font-size:1.02rem; line-height:1.2; }
    .top-bar small { display:block; opacity:0.86; font-size:0.74rem; margin-top:2px; }
    .theme-toggle { background:rgba(255,255,255,0.18); border:1px solid rgba(255,255,255,0.3); color:#fff; border-radius:999px; padding:6px 10px; font-size:0.78rem; font-weight:600; cursor:pointer; }
    .wrap { max-width:720px; margin:0 auto; padding:12px; display:flex; flex-direction:column; gap:12px; }
    .tab-pane { display:none; flex-direction:column; gap:12px; }
    .tab-pane.active { display:flex; }
    .day-strip { display:flex; gap:6px; overflow-x:auto; padding:4px 2px 6px; scrollbar-width:none; }
    .day-chip { flex:0 0 auto; padding:6px 12px; border-radius:999px; background:var(--card); border:1px solid var(--border); color:var(--ocean-dark); text-decoration:none; font-weight:700; font-size:0.8rem; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:14px; box-shadow:0 1px 4px rgba(0,0,0,0.04); }
    .card h3 { margin:0 0 6px; font-size:1rem; color:var(--ocean-dark); }
    .day-head { display:flex; gap:10px; align-items:flex-start; margin-bottom:10px; }
    .day-badge { min-width:34px; height:34px; border-radius:10px; background:var(--ocean); color:#fff; font-weight:800; font-size:0.85rem; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
    .day-meta { font-size:0.74rem; color:var(--muted); font-weight:600; margin-bottom:2px; }
    .act-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
    .act-item { padding:10px; border-radius:10px; border:1px solid var(--border); font-size:0.86rem; line-height:1.4; }
    .act-paid { border-left:4px solid var(--ocean); }
    .act-major { border-left:4px solid var(--coral); }
    .act-free { border-left:4px solid var(--green); }
    .act-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .act-sub { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:6px; padding-top:6px; border-top:1px dashed var(--border); font-size:0.78rem; color:var(--muted); }
    .badge { padding:2px 8px; border-radius:999px; font-size:0.71rem; font-weight:700; white-space:nowrap; }
    .badge-ocean { background:rgba(11,110,153,0.14); color:var(--ocean-dark); }
    .badge-coral { background:rgba(232,106,80,0.18); color:#c2442a; }
    .badge-green { background:rgba(31,138,112,0.16); color:var(--green); }
    .badge-amber { background:rgba(184,112,10,0.16); color:var(--amber); }
    .tip-box { margin-top:10px; padding:9px 11px; border-radius:9px; background:rgba(11,110,153,0.08); font-size:0.8rem; line-height:1.45; }
    .tap-btn { display:block; text-align:center; margin-top:10px; padding:10px 12px; border-radius:10px; font-weight:700; font-size:0.83rem; text-decoration:none; }
    .tap-btn--outline { border:1px solid var(--ocean); color:var(--ocean-dark); }
    .sub-card { padding:10px 12px; border-radius:10px; border:1px solid var(--border); margin-top:8px; }
    .sub-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .muted { font-size:0.8rem; color:var(--muted); line-height:1.4; }
    .btn-row { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
    .mini-btn { display:inline-flex; align-items:center; padding:6px 10px; border-radius:999px; background:rgba(11,110,153,0.1); color:var(--ocean-dark); text-decoration:none; font-size:0.76rem; font-weight:700; }
    .mini-btn--dark { background:#003580; color:#fff; }
    .mini-btn--coral { background:#e8565d; color:#fff; }
    .meal-group { margin-top:10px; }
    .meal-kicker { font-size:0.78rem; font-weight:800; color:var(--amber); text-transform:uppercase; letter-spacing:0.03em; }
    .chk-cat h4 { margin:10px 0 6px; font-size:0.86rem; color:var(--ocean-dark); }
    .chk-row { display:flex; align-items:center; gap:9px; padding:7px 4px; border-bottom:1px solid var(--border); font-size:0.85rem; cursor:pointer; }
    .chk-row input { width:18px; height:18px; accent-color:var(--green); flex-shrink:0; }
    .chk-row input:checked + span { text-decoration:line-through; opacity:0.65; }
    .bottom-nav { position:fixed; bottom:0; left:0; right:0; z-index:30; background:var(--card); border-top:1px solid var(--border); display:grid; grid-template-columns:repeat(5,1fr); padding:4px 4px calc(4px + env(safe-area-inset-bottom)); box-shadow:0 -2px 12px rgba(0,0,0,0.08); }
    .nav-btn { border:none; background:none; color:var(--muted); padding:6px 2px; display:flex; flex-direction:column; align-items:center; gap:2px; font-size:0.69rem; font-weight:700; cursor:pointer; border-radius:8px; }
    .nav-btn.active { color:var(--ocean); background:rgba(11,110,153,0.1); }
    .nav-ico { font-size:1.15rem; line-height:1; }
    .sol-switcher { display:flex; gap:6px; overflow-x:auto; padding:8px 12px; background:var(--card); border-bottom:1px solid var(--border); }
    .sol-btn { flex:0 0 auto; border:1px solid var(--border); background:var(--bg); color:var(--text); border-radius:999px; padding:6px 12px; font-size:0.78rem; font-weight:700; cursor:pointer; }
    .sol-btn.active { background:var(--ocean); border-color:var(--ocean); color:#fff; }
    .sol-pane[hidden] { display:none !important; }
  </style>
</head>
<body>
  <header class="top-bar">
    <div>
      <h1>${escapeHtml(plan.destination)} — ${escapeHtml(isMulti ? `${targetCircuits.length} solutions` : primaryCircuit.title)}</h1>
      <small>${escapeHtml(formatDateFr(criteria.startDate, true))} → ${escapeHtml(formatDateFr(criteria.endDate, true))} (${criteria.durationDays} j) • ${escapeHtml(profileStr)}</small>
    </div>
    <button type="button" class="theme-toggle" id="rbThemeBtn">☀️ / 🌙</button>
  </header>
  ${
    isMulti
      ? `<div class="sol-switcher" role="tablist" aria-label="Choisir la solution">${solutionViews
          .map(
            (sv, idx) =>
              `<button type="button" class="sol-btn ${idx === 0 ? 'active' : ''}" data-sol-btn="${idx}">Option ${idx + 1} • ${escapeHtml(sv.circuit.style || `Circuit ${idx + 1}`)}</button>`
          )
          .join('')}</div>`
      : ''
  }

  <main class="wrap">
    <!-- 1. VISITES PURES -->
    <section id="pane-visites" class="tab-pane active">
      ${solutionViews
        .map(
          (sv, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}><div class="day-strip">${sv.dayQuickChips}</div>${sv.visitsHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 2. LOGEMENTS -->
    <section id="pane-logements" class="tab-pane">
      ${solutionViews
        .map(
          (sv, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sv.staysHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 3. RESTAURANTS -->
    <section id="pane-restos" class="tab-pane">
      ${solutionViews
        .map(
          (sv, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sv.mealsHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 4. TRANSPORTS -->
    <section id="pane-transports" class="tab-pane">
      <article class="card">
        <h3>🚦 Moyens de transport du voyage</h3>
        <div class="muted">${escapeHtml(comboSummary)} • Départ : ${escapeHtml(criteria.originLabel || criteria.originIata || '—')}</div>
      </article>
      ${solutionViews
        .map(
          (sv, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sv.breakdownHtml ? `<article class="card"><h3>Détail par transport choisi</h3>${sv.breakdownHtml}</article>` : ''}${sv.flightDetailsHtml}${sv.carRoadbookHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 5. INFOS, MÉTÉO, BUDGET & CHECKLIST -->
    <section id="pane-infos" class="tab-pane">
      <article class="card">
        <h3>👤 Profil &amp; Budget</h3>
        <div class="muted"><strong>Voyageurs :</strong> ${escapeHtml(travelers)} (${escapeHtml(profileStr)})</div>
        <div class="muted"><strong>Tempérament :</strong> ${escapeHtml(adventureStr)} • Rythme ${escapeHtml(primaryCircuit.pace)} • Randonnées : ${escapeHtml(hikingLabelStr)}</div>
        ${Array.isArray(criteria.diningStyles) && criteria.diningStyles.length > 0 ? `<div class="muted"><strong>Restauration :</strong> ${escapeHtml(criteria.diningStyles.join(', '))}</div>` : ''}
        ${
          isMulti
            ? solutionViews
                .map(
                  (sv, idx) =>
                    `<div class="muted" style="margin-top:4px;"><strong>Option ${idx + 1} (${escapeHtml(sv.circuit.style || '')}) :</strong> ${formatEur(sv.circuit.budgetEstimateEur?.grandTotal || 0)} (~${formatEur((sv.circuit.budgetEstimateEur?.grandTotal || 0) / totalTravelers)}/pers.)</div>`
                )
                .join('')
            : `<div class="muted" style="margin-top:6px;"><strong>Total estimé groupe :</strong> ${formatEur(b.grandTotal || 0)} (~${formatEur((b.grandTotal || 0) / totalTravelers)}/pers.)</div>`
        }
      </article>

      <article class="card">
        <h3>☀️ Météo &amp; Risques pays</h3>
        <div class="muted"><strong>${escapeHtml(s.weatherAlertTitle || s.periodLabel || '')}</strong> (${escapeHtml(s.avgTempC || '—')})</div>
        <p class="muted">${escapeHtml(s.weatherAlertDetail || s.weatherSummary || '')}</p>
        <p class="muted"><strong>Sécurité :</strong> ${escapeHtml(r.summary || '')}</p>
        <a href="${escapeHtml(buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))}" target="_blank" rel="noopener" class="mini-btn">France Diplomatie ↗</a>
      </article>

      <article class="card" style="border-left:4px solid #c47d17;">
        <h3>ℹ️ Avertissement — Contenus générés par IA</h3>
        <p class="muted">Les résultats proposés générés par IA sont fournis <strong>sans garantie</strong> et peuvent contenir des <strong>erreurs ou anomalies</strong>. Ils ne doivent être considérés que comme une <strong>aide à la préparation</strong> : vérifiez toujours les tarifs, horaires et conditions auprès des prestataires officiels.</p>
      </article>

      <article class="card">
        <h3>✅ Checklist interactive</h3>
        ${checklistHtml}
      </article>

      ${
        Array.isArray(personalNotes) && personalNotes.length > 0
          ? `<article class="card">
              <h3>📝 Mes notes personnelles</h3>
              ${personalNotes
                .map((n) => {
                  const cat = getPersonalNoteCategory(n.category);
                  return `<div class="sub-card" style="border-left:4px solid ${cat.color};padding-left:10px;"><div style="font-size:0.75rem;font-weight:700;color:${cat.color};margin-bottom:2px;">${cat.icon} ${escapeHtml(cat.label)}</div><strong>${escapeHtml(n.title || 'Note')}</strong>${n.detail ? `<div class="muted" style="margin-top:4px;white-space:pre-wrap;">${escapeHtml(n.detail)}</div>` : ''}</div>`;
                })
                .join('')}
            </article>`
          : ''
      }

      <div class="muted" style="text-align:center;padding:8px 0 4px;">Cap &amp; Escales — © 2026 Arnaud Donne</div>
    </section>
  </main>

  <nav class="bottom-nav" role="tablist" aria-label="Sections du Road Book">
    <button type="button" class="nav-btn active" data-pane="pane-visites"><span class="nav-ico">🗺️</span><span>Visites</span></button>
    <button type="button" class="nav-btn" data-pane="pane-logements"><span class="nav-ico">🛏️</span><span>Logements</span></button>
    <button type="button" class="nav-btn" data-pane="pane-restos"><span class="nav-ico">🍽️</span><span>Restos</span></button>
    <button type="button" class="nav-btn" data-pane="pane-transports"><span class="nav-ico">✈️</span><span>Transports</span></button>
    <button type="button" class="nav-btn" data-pane="pane-infos"><span class="nav-ico">📋</span><span>Infos</span></button>
  </nav>

  <script>
    (function(){
      var btns = document.querySelectorAll('.nav-btn');
      var panes = document.querySelectorAll('.tab-pane');
      btns.forEach(function(b){
        b.addEventListener('click', function(){
          var target = b.getAttribute('data-pane');
          btns.forEach(function(x){ x.classList.toggle('active', x === b); });
          panes.forEach(function(p){ p.classList.toggle('active', p.id === target); });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });
      var solBtns = document.querySelectorAll('.sol-btn');
      var solPanes = document.querySelectorAll('.sol-pane');
      solBtns.forEach(function(sb){
        sb.addEventListener('click', function(){
          var idx = sb.getAttribute('data-sol-btn');
          solBtns.forEach(function(x){ x.classList.toggle('active', x === sb); });
          solPanes.forEach(function(sp){ sp.hidden = sp.getAttribute('data-sol-idx') !== idx; });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });
      var themeBtn = document.getElementById('rbThemeBtn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function(){
          var cur = document.documentElement.getAttribute('data-theme');
          document.documentElement.setAttribute('data-theme', cur === 'dark' ? 'light' : 'dark');
        });
      }
      var storeKey = ${JSON.stringify(storageKey)};
      try {
        var saved = JSON.parse(localStorage.getItem(storeKey) || '{}');
        document.querySelectorAll('[data-chk-key]').forEach(function(box){
          var k = box.getAttribute('data-chk-key');
          if (Object.prototype.hasOwnProperty.call(saved, k)) box.checked = !!saved[k];
          box.addEventListener('change', function(){
            saved[k] = box.checked;
            try { localStorage.setItem(storeKey, JSON.stringify(saved)); } catch(e){}
          });
        });
      } catch(e){}
    })();
  <\/script>
</body>
</html>`;
}

/**
 * Déclenche le téléchargement local du Road Book Smartphone (.html).
 */
export function downloadMobileRoadbookHtml(htmlString, destination, circuitTitle, { allCount = 0 } = {}) {
  const fileBase = buildExportBaseName(destination, circuitTitle, allCount);

  const blob = new Blob([htmlString], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileBase} - Road Book.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ==========================================================================
   Export Complet Téléphone (.html autonome : Carte interactive + 6 onglets)
   ========================================================================== */
export function buildCompleteMobileAppHtml({
  criteria,
  plan,
  circuit,
  circuits = null,
  checklistState = {},
  customChecklistItems = [],
  personalNotes = [],
  customBookings = []
}) {
  const targetCircuits = Array.isArray(circuits) && circuits.length > 0 ? circuits : [circuit];
  const isMulti = targetCircuits.length > 1;
  const primaryCircuit = targetCircuits[0] || circuit;

  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const isFlightMode =
    (criteria.transportMode || 'flight') === 'flight' ||
    (criteria.transportMode !== 'other' && /^[A-Z]{3}$/.test(criteria.originIata || ''));
  const profileStr = PROFILE_LABELS[criteria.travelerProfile || ''] || 'Voyageurs';
  const adventureStr = ADVENTURE_LABELS[criteria.adventureProfile || 'balanced'] || 'Équilibré';
  const hikingLabelStr = HIKING_LABELS[criteria.hikingLevel || 'moderate'] || HIKING_LABELS.moderate;
  const selectedComboModes =
    Array.isArray(criteria.transportModes) && criteria.transportModes.length > 0
      ? criteria.transportModes
      : [criteria.transportMode === 'cruise' ? 'ferry' : (criteria.transportMode || 'flight')];
  const comboSummary = selectedComboModes.map((m) => COMBINABLE_TRANSPORT_META[m]?.label || m).join(' + ');

  const DAY_COLORS = [
    '#0b6e99',
    '#e05a47',
    '#1f8a70',
    '#8b5cf6',
    '#d97706',
    '#0284c7',
    '#db2777',
    '#059669',
    '#dc2626',
    '#4f46e5',
    '#0d9488',
    '#ca8a04'
  ];

  const solutionsData = targetCircuits.map((curCircuit, solIdx) => {
    const fp = curCircuit.flightPlan || {};
    const days = Array.isArray(curCircuit.days) ? curCircuit.days : [];
    const gmapsFullUrl = buildCircuitGoogleMapsUrl(curCircuit, plan.destination);

    const mapDays = days
      .map((d, dIdx) => {
        const lat = Number(d.coordinates?.lat);
        const lng = Number(d.coordinates?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
        return {
          dayNumber: d.dayNumber,
          title: d.title || '',
          locationName: d.locationName || '',
          travelTime: d.travelTime || 'Sur place',
          lat,
          lng,
          color: DAY_COLORS[dIdx % DAY_COLORS.length],
          topActs: (d.activities || [])
            .slice(0, 2)
            .map((a) => (typeof a === 'string' ? a : a?.title || ''))
            .filter(Boolean)
        };
      })
      .filter(Boolean);

    const dayJumpChips = days
      .map(
        (d, dIdx) =>
          `<button type="button" class="day-chip js-jump-day" data-day="${d.dayNumber}" style="border-left:4px solid ${DAY_COLORS[dIdx % DAY_COLORS.length]};">J${d.dayNumber}</button>`
      )
      .join('');

    const stepsHtml = days
      .map((day, dIdx) => {
        const dayColor = DAY_COLORS[dIdx % DAY_COLORS.length];
        const dayDate = criteria.startDate
          ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, day.dayNumber - 1)), true)
          : '';
        const hasCoords =
          Number.isFinite(day.coordinates?.lat) &&
          Number.isFinite(day.coordinates?.lng) &&
          (day.coordinates.lat !== 0 || day.coordinates.lng !== 0);
        const gpsUrl = hasCoords
          ? `https://www.google.com/maps/search/?api=1&query=${day.coordinates.lat},${day.coordinates.lng}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${day.locationName}, ${plan.destination}`)}`;

        const actsHtml = (day.activities || [])
          .map((act) => {
            if (typeof act === 'string') {
              return `<li class="act-item act-free"><div class="act-top"><span>${escapeHtml(act)}</span><span class="badge badge-green">Libre</span></div></li>`;
            }
            const customBadge = act.isUserCustom ? '<span class="badge badge-green" style="margin-right:5px;">✓ Votre choix</span>' : '';
            if (!act.isPaid) {
              return `<li class="act-item act-free"><div class="act-top"><span>${customBadge}${escapeHtml(act.title)}</span><span class="badge badge-green">Accès libre</span></div></li>`;
            }
            const prov = resolveProviderUrl(act.providerName, act.title, plan.destination, act.providerUrl);
            const rev = buildVerifiedReviewsLinks(act.title, day.locationName, plan.destination, 'activity');
            const pPers = act.estimatedPricePerPersonEur > 0 ? `~${formatEur(act.estimatedPricePerPersonEur)}/pers` : 'Payant';
            const pGrp = act.estimatedPricePerPersonEur > 0 && totalTravelers > 1 ? ` (~${formatEur(act.estimatedPricePerPersonEur * totalTravelers)} gr.)` : '';
            const provBlock =
              Array.isArray(act.providers) && act.providers.length >= 2
                ? act.providers
                    .map((p, pIdx) => {
                      const pLink = resolveProviderUrl(p.name, act.title, plan.destination, p.url);
                      const pRev = buildVerifiedReviewsLinks(p.name, day.locationName, plan.destination, 'provider');
                      return `<div class="act-sub"><span><strong>#${pIdx + 1} ${escapeHtml(p.name)}</strong>${p.rating ? ` ★ ${escapeHtml(p.rating)}` : ''}</span><div class="btn-row"><a href="${escapeHtml(pLink.url)}" target="_blank" rel="noopener" class="mini-btn">Réserver ↗</a><a href="${escapeHtml(pRev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(pRev.primaryLabel)} ↗</a><a href="${escapeHtml(pRev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(pRev.secondaryLabel)} ↗</a></div></div>`;
                    })
                    .join('')
                : `<div class="act-sub"><span>Prestataire : ${escapeHtml(act.providerName || 'Site officiel')}</span><div class="btn-row"><a href="${escapeHtml(prov.url)}" target="_blank" rel="noopener" class="mini-btn">Réserver ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a><a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.secondaryLabel)} ↗</a></div></div>`;
            return `<li class="act-item ${act.isMajorExpense ? 'act-major' : 'act-paid'}"><div class="act-top"><strong>${customBadge}${act.isMajorExpense ? '⚠️ ' : ''}${escapeHtml(act.title)}</strong><span class="badge ${act.isMajorExpense ? 'badge-coral' : 'badge-ocean'}">${escapeHtml(pPers + pGrp)}</span></div>${provBlock}</li>`;
          })
          .join('');

        const avoidHtml =
          Array.isArray(day.toAvoid) && day.toAvoid.length > 0
            ? `<details class="drawer drawer-avoid"><summary>⚠️ À éviter (${day.toAvoid.length})</summary><div class="drawer-body">${day.toAvoid
                .filter((it) => it && it.name)
                .map(
                  (it) =>
                    `<div class="sub-card"><strong>${escapeHtml(it.name)}</strong>${it.rating ? ` <span class="badge badge-amber">★ ${escapeHtml(it.rating)}</span>` : ''}${it.reason ? `<div class="muted">${escapeHtml(it.reason)}</div>` : ''}${it.betterAlternative ? `<div class="muted" style="color:var(--green);">✅ Mieux vaut : ${escapeHtml(it.betterAlternative)}</div>` : ''}</div>`
                )
                .join('')}</div></details>`
            : '';

        const lunch = day.meals?.lunch || [];
        const dinner = day.meals?.dinner || [];
        const renderMealSlot = (label, list) =>
          list.length === 0
            ? ''
            : `<div class="meal-kicker" style="margin-top:6px;">${label}</div>${list
                .map((m) => {
                  const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                  const rev = buildVerifiedReviewsLinks(m.name, day.locationName, plan.destination, 'restaurant');
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${m.isUserCustom ? '<span class="badge badge-green" style="margin-right:4px;">✓ Votre choix</span>' : ''}${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || '')}</span></div><div class="muted">${escapeHtml(m.cuisine || '')}</div><div class="btn-row"><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">Voir le resto ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a></div></div>`;
                })
                .join('')}`;

        const mealsDrawerHtml =
          lunch.length + dinner.length > 0
            ? `<details class="drawer"><summary>🍽️ Restaurants (${lunch.length + dinner.length})</summary><div class="drawer-body">${renderMealSlot('☀️ Midi', lunch)}${renderMealSlot('🌙 Soir', dinner)}</div></details>`
            : '';

        const accoms = (day.accommodationOptions || []).filter((a) => a && a.estimatedNightEur > 0);
        const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
        const accomsDrawerHtml =
          accoms.length > 0
            ? `<details class="drawer"><summary>🛏️ Hébergements (${accoms.length})</summary><div class="drawer-body">${accoms
                .map((opt) => {
                  const site = sanitizeExternalUrl(opt.websiteUrl);
                  const rev = buildVerifiedReviewsLinks(opt.name, day.locationName, plan.destination, 'hotel');
                  const hSearch = buildAccommodationSearchLinks({
                    queryName: `${opt.name} ${day.locationName}`,
                    locationName: day.locationName,
                    destination: plan.destination,
                    checkIn,
                    checkOut,
                    adults: criteria.adults,
                    childrenAges: criteria.childrenAges
                  });
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${opt.isUserCustom ? '<span class="badge badge-green" style="margin-right:4px;">✓ Votre choix</span>' : ''}${escapeHtml(opt.name)}</strong><span class="badge badge-green">~${formatEur(opt.estimatedNightEur)}/nuit</span></div><div class="muted">${escapeHtml(opt.type || '')} • ${escapeHtml(opt.roomConfig || '')}</div><div class="btn-row"><a href="${escapeHtml(hSearch.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Booking ↗</a><a href="${escapeHtml(hSearch.googleHotelsUrl)}" target="_blank" rel="noopener" class="mini-btn">Google Hotels ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>${site ? `<a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site ↗</a>` : ''}</div></div>`;
                })
                .join('')}</div></details>`
            : '';

        const searchText = [
          day.title,
          day.locationName,
          ...(day.activities || []).map((a) => (typeof a === 'string' ? a : a.title || '')),
          ...lunch.map((m) => m.name),
          ...dinner.map((m) => m.name),
          ...accoms.map((a) => a.name)
        ]
          .join(' ')
          .toLowerCase();

        return `
          <details class="card cm-day-card js-cm-day" data-day="${day.dayNumber}" data-search="${escapeHtml(searchText)}" ${dIdx === 0 ? 'open' : ''}>
            <summary class="cm-day-summary">
              <div class="day-head" style="margin:0;">
                <span class="day-badge" style="background:${dayColor};">J${day.dayNumber}</span>
                <div>
                  <div class="day-meta">${escapeHtml(day.locationName)}${dayDate ? ` • ${escapeHtml(dayDate)}` : ''} • ${escapeHtml(day.travelTime || 'Sur place')}</div>
                  <strong>${escapeHtml(day.title)}</strong>
                </div>
              </div>
              <span class="chev">▾</span>
            </summary>
            <div class="cm-day-body">
              <ul class="act-list">${actsHtml}</ul>
              ${day.logisticsTip ? `<div class="tip-box"><strong>💡 Logistique :</strong> ${escapeHtml(day.logisticsTip)}</div>` : ''}
              ${avoidHtml}${mealsDrawerHtml}${accomsDrawerHtml}
              <a href="${escapeHtml(gpsUrl)}" target="_blank" rel="noopener" class="tap-btn tap-btn--outline">📍 Ouvrir l'étape sur Google Maps ↗</a>
            </div>
          </details>
        `;
      })
      .join('');

    const stayHtml = days
      .map((day) => {
        const accoms = (day.accommodationOptions || []).filter((a) => a && a.estimatedNightEur > 0);
        const lunch = day.meals?.lunch || [];
        const dinner = day.meals?.dinner || [];
        if (accoms.length === 0 && lunch.length === 0 && dinner.length === 0) return '';
        const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
        const stageSearch = buildAccommodationSearchLinks({
          queryName: day.locationName,
          locationName: day.locationName,
          destination: plan.destination,
          checkIn,
          checkOut,
          adults: criteria.adults,
          childrenAges: criteria.childrenAges
        });
        const accomPart =
          accoms.length > 0
            ? `<div class="stay-group" data-stay-kind="accom"><div class="meal-kicker">🛏️ Hébergements (${escapeHtml(checkIn)} → ${escapeHtml(checkOut)})</div><div class="btn-row"><a href="${escapeHtml(stageSearch.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Booking ↗</a><a href="${escapeHtml(stageSearch.googleHotelsUrl)}" target="_blank" rel="noopener" class="mini-btn">Google Hotels ↗</a><a href="${escapeHtml(stageSearch.airbnbUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--coral">Airbnb ↗</a></div>${accoms
                .map((opt) => {
                  const site = sanitizeExternalUrl(opt.websiteUrl);
                  const rev = buildVerifiedReviewsLinks(opt.name, day.locationName, plan.destination, 'hotel');
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${opt.isUserCustom ? '<span class="badge badge-green">✓ Votre choix</span> ' : ''}${escapeHtml(opt.name)}</strong><span class="badge badge-green">~${formatEur(opt.estimatedNightEur)}/nuit</span></div><div class="muted">${escapeHtml(opt.type || '')}</div><div class="btn-row"><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>${site ? `<a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site ↗</a>` : ''}</div></div>`;
                })
                .join('')}</div>`
            : '';
        const mealPart =
          lunch.length + dinner.length > 0
            ? `<div class="stay-group" data-stay-kind="resto" style="margin-top:8px;"><div class="meal-kicker">🍽️ Restaurants</div>${[...lunch.map((m) => ({ ...m, slot: 'Midi' })), ...dinner.map((m) => ({ ...m, slot: 'Soir' }))]
                .map((m) => {
                  const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                  const rev = buildVerifiedReviewsLinks(m.name, day.locationName, plan.destination, 'restaurant');
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${m.isUserCustom ? '<span class="badge badge-green">✓ Votre choix</span> ' : ''}${m.slot} — ${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || '')}</span></div><div class="muted">${escapeHtml(m.cuisine || '')}</div><div class="btn-row"><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">Voir le resto ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a></div></div>`;
                })
                .join('')}</div>`
            : '';
        return `<article class="card"><h3>Jour ${day.dayNumber} — ${escapeHtml(day.locationName)}</h3>${accomPart}${mealPart}</article>`;
      })
      .join('');

    const breakdownHtml = (fp.transportBreakdown || [])
      .map(
        (tb) =>
          `<div class="sub-card"><div class="sub-card-top"><strong>${escapeHtml(tb.label || tb.mode)}</strong><span class="badge badge-ocean">${tb.estimatedBudgetEur > 0 ? formatEur(tb.estimatedBudgetEur) : 'Inclus'}</span></div>${tb.role ? `<div class="muted">${escapeHtml(tb.role)}</div>` : ''}${(tb.routes || []).length > 0 ? `<div class="muted">${escapeHtml(tb.routes.join(' • '))}</div>` : ''}</div>`
      )
      .join('');

    let flightHtml = '';
    if (isFlightMode && fp.arrivalAirport && fp.departureAirport) {
      const fLinks = generateAllFlightLinks({
        originIata: criteria.originIata,
        arrivalIata: fp.arrivalAirport.iata,
        departureIata: fp.departureAirport.iata,
        startDate: criteria.startDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenAges: criteria.childrenAges
      });
      const pk = getAirportParkingInfo(criteria.originIata, criteria.durationDays, criteria.startDate, criteria.endDate);
      const carInfo = buildArrivalCarRentalInfo({
        arrivalIata: fp.arrivalAirport.iata,
        arrivalCity: fp.arrivalAirport.city,
        departureIata: fp.departureAirport.iata,
        departureCity: fp.departureAirport.city,
        destination: plan.destination,
        startDate: criteria.startDate,
        endDate: criteria.endDate,
        adults: criteria.adults,
        childrenCount: criteria.childrenAges.length
      });
      flightHtml = `
        <article class="card">
          <h3>✈️ Liaison aérienne principale</h3>
          <p class="muted"><strong>${escapeHtml(fLinks.routeLabel)}</strong> • ${escapeHtml(fp.avgFlightDuration || '')} • ${escapeHtml(fp.typicalStops || '')}</p>
          ${fp.bookingTip ? `<div class="tip-box">${escapeHtml(fp.bookingTip)}</div>` : ''}
          <div class="btn-row">${(fLinks.providers || []).map((p) => `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(p.name)} ↗</a>`).join('')}</div>
        </article>
        ${
          (fp.domesticFlights || []).length > 0
            ? `<article class="card"><h3>🛫 Vols intérieurs (${fp.domesticFlights.length})</h3>${fp.domesticFlights
                .map((df) => {
                  const lDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '';
                  const ow = df.fromIata && df.toIata
                    ? generateOneWayFlightLinks({ fromIata: df.fromIata, toIata: df.toIata, date: lDate, adults: criteria.adults, childrenAges: criteria.childrenAges })
                    : null;
                  return `<div class="sub-card"><strong>J${df.dayNumber} : ${escapeHtml(df.fromCity)} (${escapeHtml(df.fromIata)}) → ${escapeHtml(df.toCity)} (${escapeHtml(df.toIata)})</strong><div class="muted">${escapeHtml(df.airlineName)} • ${escapeHtml(df.duration)} • ~${formatEur(df.estimatedPricePerPersonEur)}/pers</div>${ow ? `<div class="btn-row"><a href="${escapeHtml(ow.googleFlights)}" target="_blank" rel="noopener" class="mini-btn">Google Flights ↗</a><a href="${escapeHtml(ow.skyscanner)}" target="_blank" rel="noopener" class="mini-btn">Skyscanner ↗</a></div>` : ''}</div>`;
                })
                .join('')}</article>`
            : ''
        }
        <article class="card">
          <h3>🅿️ Parkings (${escapeHtml(pk.airportName)}) &amp; 🚗 Voiture sur place</h3>
          <div class="muted"><strong>Catégorie conseillée :</strong> ${escapeHtml(carInfo.recommendedCategory)}</div>
          <div class="btn-row">
            ${(pk.official || []).slice(0, 1).map((p) => `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener" class="mini-btn">Parking officiel (~${formatEur(p.estimatedTotalEur)}) ↗</a>`).join('')}
            ${(carInfo.localRentals || []).slice(0, 2).map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(l.name)} ↗</a>`).join('')}
            ${(carInfo.internationalRentals || []).slice(0, 2).map((r) => `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(r.name)} ↗</a>`).join('')}
          </div>
        </article>
      `;
    } else {
      const mLinks = buildLinksForTransportMode(criteria.transportMode || 'car', {
        origin: criteria.originLabel || criteria.originIata || '',
        destination: criteria.arrivalCity || plan.destination || '',
        startDate: criteria.startDate || '',
        endDate: criteria.endDate || ''
      });
      flightHtml = `<article class="card"><h3>🚆 Liaison principale</h3><p class="muted">${escapeHtml(criteria.originLabel || criteria.originIata || '—')} → ${escapeHtml(criteria.arrivalCity || plan.destination)}</p><div class="btn-row">${(mLinks || []).map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(l.label || l.name || 'Voir')} ↗</a>`).join('')}</div></article>`;
    }

    let carHtml = '';
    if (criteria.transportMode === 'car' || selectedComboModes.includes('car') || selectedComboModes.includes('van')) {
      const carPlan = buildDetailedCarItinerary({
        origin: criteria.originLabel || criteria.originIata,
        destination: criteria.destination,
        arrivalCity: criteria.arrivalCity || '',
        majorStops: criteria.majorStops || [],
        days,
        startDate: criteria.startDate || '',
        firstStopName: days[0]?.locationName || criteria.destination
      });
      if (Array.isArray(carPlan?.stages) && carPlan.stages.length >= 2) {
        carHtml = `<article class="card"><h3>🗺️ Itinéraire routier (${carPlan.stages.length} étapes)</h3><div class="btn-row"><a href="${escapeHtml(carPlan.fullGoogleMapsUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Google Maps complet ↗</a>${(carPlan.googleMapsChunks || []).map((c) => `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener" class="mini-btn">Partie ${c.part} ↗</a>`).join('')}<a href="https://www.viamichelin.fr/" target="_blank" rel="noopener" class="mini-btn">ViaMichelin ↗</a></div></article>`;
      }
    }

    const b = curCircuit.budgetEstimateEur || { flightsTotal: 0, accommodationTotal: 0, localTransportTotal: 0, activitiesAndFoodTotal: 0, grandTotal: 0 };
    const tot = Math.max(1, b.grandTotal || 0);
    const budgetBars = [
      ['Transport principal', b.flightsTotal || 0, '#0b6e99'],
      ['Hébergements', b.accommodationTotal || 0, '#1f8a70'],
      ['Transport sur place', b.localTransportTotal || 0, '#e86a50'],
      ['Activités & Repas', b.activitiesAndFoodTotal || 0, '#d97706']
    ]
      .map(([lbl, val, col]) => {
        const pct = Math.round((val / tot) * 100);
        return `<div style="margin-top:8px;"><div class="sub-card-top"><span>${lbl}</span><strong>${formatEur(val)} (${pct}%)</strong></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${col};"></div></div></div>`;
      })
      .join('');

    const budgetCardHtml = `
      <article class="card">
        <h3>💶 Budget estimé — ${escapeHtml(curCircuit.style || `Solution ${solIdx + 1}`)}</h3>
        <div class="budget-hero">
          <strong>${formatEur(b.grandTotal || 0)}</strong>
          <span>~${formatEur((b.grandTotal || 0) / totalTravelers)} / pers. • ~${formatEur((b.grandTotal || 0) / Math.max(1, criteria.durationDays || 1))} / jour</span>
        </div>
        ${budgetBars}
      </article>
    `;

    return {
      circuit: curCircuit,
      mapDays,
      gmapsFullUrl,
      dayJumpChips,
      stepsHtml,
      stayHtml,
      transportHtml: `${breakdownHtml ? `<article class="card"><h3>Détail par transport</h3>${breakdownHtml}</article>` : ''}${flightHtml}${carHtml}`,
      budgetCardHtml
    };
  });

  const verifiedTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination);
  const toursHtml =
    verifiedTours.length > 0
      ? verifiedTours
          .map((t) => {
            const l = resolveTourOperatorUrl(t.operatorName, t.tourTitle, plan.destination, t.url);
            return `<article class="card"><div class="sub-card-top"><strong>${escapeHtml(t.operatorName)}</strong><span class="badge badge-ocean">${t.durationDays} j • ${formatEur(t.estimatedPricePerPersonEur)}/pers.</span></div><div style="font-weight:700;margin:4px 0;">${escapeHtml(t.tourTitle)}</div><div class="muted">${escapeHtml(t.includes || '')}</div><div class="btn-row"><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">Voir l'offre chez ${escapeHtml(t.operatorName)} ↗</a></div></article>`;
          })
          .join('')
      : '<article class="card"><p class="muted">Aucun circuit organisé comparatif disponible pour ce voyage.</p></article>';

  const s = plan.seasonSummary || {};
  const r = plan.countryRisks || {};
  const allCats = [...(plan.checklist || [])];
  if (customChecklistItems.length > 0) allCats.push({ category: 'Ajouts personnels', items: customChecklistItems });
  const checklistHtml = allCats
    .map(
      (cat, cIdx) => `<div class="chk-cat"><h4>${escapeHtml(cat?.category || 'Préparation')}</h4>${(cat?.items || [])
        .map((item, iIdx) => {
          const key = `${cIdx}:${iIdx}:${item}`;
          const checked = Boolean(checklistState[key]);
          return `<label class="chk-row"><input type="checkbox" data-chk-key="${escapeHtml(key)}" ${checked ? 'checked' : ''} /><span>${escapeHtml(item)}</span></label>`;
        })
        .join('')}</div>`
    )
    .join('');

  const notesArr = Array.isArray(personalNotes) ? personalNotes : [];
  const usedNoteCats = [];
  notesArr.forEach((n) => {
    const c = getPersonalNoteCategory(n.category);
    if (!usedNoteCats.some((x) => x.id === c.id)) usedNoteCats.push(c);
  });
  const notesFilterHtml =
    usedNoteCats.length > 1
      ? `<div class="day-strip" style="margin-bottom:6px;"><button type="button" class="day-chip active js-cm-note-filter" data-note-cat="all">Toutes (${notesArr.length})</button>${usedNoteCats
          .map((c) => `<button type="button" class="day-chip js-cm-note-filter" data-note-cat="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.label)}</button>`)
          .join('')}</div>`
      : '';
  const notesHtml =
    notesArr.length > 0
      ? `<article class="card"><h3>📝 Mes notes personnelles</h3>${notesFilterHtml}${notesArr
          .map((n) => {
            const cat = getPersonalNoteCategory(n.category);
            return `<div class="sub-card js-cm-note-item" data-note-cat="${escapeHtml(cat.id)}" style="border-left:4px solid ${cat.color};"><div style="font-size:0.74rem;font-weight:700;color:${cat.color};">${cat.icon} ${escapeHtml(cat.label)}</div><strong>${escapeHtml(n.title || 'Note')}</strong>${n.detail ? `<div class="muted" style="white-space:pre-wrap;margin-top:3px;">${escapeHtml(n.detail)}</div>` : ''}</div>`;
          })
          .join('')}</article>`
      : '';

  const bookingsArr = Array.isArray(customBookings) ? customBookings : [];
  const customBookingsHtml =
    bookingsArr.length > 0
      ? `<article class="card"><h3>✨ Vos hébergements, restaurants &amp; sorties choisis</h3>${bookingsArr
          .map(
            (bk) =>
              `<div class="sub-card"><div class="sub-card-top"><strong>J${bk.dayNumber} — ${escapeHtml(bk.name)}</strong><span class="badge badge-green">${formatEur(bk.priceEur || 0)}</span></div>${bk.addressOrNote ? `<div class="muted">${escapeHtml(bk.addressOrNote)}</div>` : ''}</div>`
          )
          .join('')}</article>`
      : '';

  const storageKey = `cap_escales_cm_chk_${(plan.destination || 'voyage').toLowerCase().replace(/[^a-z0-9]/g, '')}_${(primaryCircuit.id || 'c1').replace(/[^a-z0-9]/g, '')}`;
  const mapDataJson = JSON.stringify(
    solutionsData.map((sd) => ({ days: sd.mapDays, gmapsFullUrl: sd.gmapsFullUrl }))
  ).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>Cap et Escales — ${escapeHtml(plan.destination)}</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" crossorigin="" />
  <style>
    :root { --bg:#f4f7f9; --card:#ffffff; --text:#152530; --muted:#566a78; --border:#dce5ec; --ocean:#0b6e99; --ocean-dark:#064e70; --coral:#e86a50; --green:#1f8a70; --amber:#b8700a; }
    [data-theme="dark"] { --bg:#0d1821; --card:#142431; --text:#ecf3f8; --muted:#9fb4c3; --border:#243a4c; --ocean:#38a5d6; --ocean-dark:#76c8ec; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); padding-bottom:84px; -webkit-text-size-adjust:100%; }
    .top-bar { position:sticky; top:0; z-index:40; background:linear-gradient(135deg,#04364d,#0b6e99); color:#fff; padding:11px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; box-shadow:0 2px 10px rgba(0,0,0,0.16); }
    .top-bar h1 { margin:0; font-size:1rem; line-height:1.2; }
    .top-bar small { display:block; opacity:0.86; font-size:0.73rem; margin-top:2px; }
    .theme-toggle { background:rgba(255,255,255,0.18); border:1px solid rgba(255,255,255,0.3); color:#fff; border-radius:999px; padding:6px 10px; font-size:0.78rem; font-weight:700; cursor:pointer; }
    .sol-switcher { display:flex; gap:6px; overflow-x:auto; padding:8px 12px; background:var(--card); border-bottom:1px solid var(--border); position:sticky; top:56px; z-index:35; }
    .sol-btn { flex:0 0 auto; border:1px solid var(--border); background:var(--bg); color:var(--text); border-radius:999px; padding:6px 12px; font-size:0.77rem; font-weight:700; cursor:pointer; }
    .sol-btn.active { background:var(--ocean); border-color:var(--ocean); color:#fff; }
    .wrap { max-width:780px; margin:0 auto; padding:12px; display:flex; flex-direction:column; gap:12px; }
    .tab-pane { display:none; flex-direction:column; gap:12px; }
    .tab-pane.active { display:flex; }
    .sol-pane[hidden] { display:none !important; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:13px; box-shadow:0 1px 4px rgba(0,0,0,0.04); }
    .card h3 { margin:0 0 6px; font-size:0.98rem; color:var(--ocean-dark); }
    .map-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
    .provider-switch { display:inline-flex; padding:3px; border-radius:999px; background:var(--bg); border:1px solid var(--border); gap:2px; }
    .provider-btn { border:none; background:none; color:var(--muted); font-size:0.75rem; font-weight:700; padding:5px 10px; border-radius:999px; cursor:pointer; }
    .provider-btn.active { background:var(--ocean); color:#fff; }
    #cmMapCanvas { width:100%; height:56vh; min-height:330px; max-height:540px; border-radius:12px; border:1px solid var(--border); z-index:1; }
    .day-strip { display:flex; gap:6px; overflow-x:auto; padding:4px 2px; scrollbar-width:none; }
    .day-chip { flex:0 0 auto; padding:6px 11px; border-radius:999px; background:var(--card); border:1px solid var(--border); color:var(--ocean-dark); font-weight:700; font-size:0.78rem; cursor:pointer; }
    .day-chip.active { background:var(--ocean); color:#fff; border-color:var(--ocean); }
    .search-box { width:100%; padding:9px 12px; border-radius:10px; border:1px solid var(--border); background:var(--card); color:var(--text); font-size:0.86rem; }
    .cm-day-card { padding:0; overflow:hidden; }
    .cm-day-summary { list-style:none; cursor:pointer; padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .cm-day-summary::-webkit-details-marker { display:none; }
    .cm-day-card[open] .chev { transform:rotate(180deg); }
    .chev { font-size:0.85rem; color:var(--muted); transition:transform 0.16s ease; }
    .cm-day-body { padding:0 14px 14px; border-top:1px solid var(--border); padding-top:10px; }
    .day-head { display:flex; gap:10px; align-items:center; }
    .day-badge { min-width:34px; height:34px; border-radius:10px; color:#fff; font-weight:800; font-size:0.84rem; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
    .day-meta { font-size:0.73rem; color:var(--muted); font-weight:600; margin-bottom:2px; }
    .act-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
    .act-item { padding:10px; border-radius:10px; border:1px solid var(--border); font-size:0.85rem; }
    .act-paid { border-left:4px solid var(--ocean); }
    .act-major { border-left:4px solid var(--coral); }
    .act-free { border-left:4px solid var(--green); }
    .act-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .act-sub { margin-top:6px; padding-top:6px; border-top:1px dashed var(--border); font-size:0.77rem; color:var(--muted); display:flex; flex-direction:column; gap:4px; }
    .drawer { margin-top:8px; border:1px solid var(--border); border-radius:10px; padding:8px 10px; background:var(--bg); }
    .drawer summary { cursor:pointer; font-weight:700; font-size:0.82rem; color:var(--ocean-dark); }
    .drawer-avoid summary { color:#c0392b; }
    .drawer-body { margin-top:8px; display:flex; flex-direction:column; gap:6px; }
    .badge { padding:2px 8px; border-radius:999px; font-size:0.7rem; font-weight:700; white-space:nowrap; }
    .badge-ocean { background:rgba(11,110,153,0.14); color:var(--ocean-dark); }
    .badge-coral { background:rgba(232,106,80,0.18); color:#c2442a; }
    .badge-green { background:rgba(31,138,112,0.16); color:var(--green); }
    .badge-amber { background:rgba(184,112,10,0.16); color:var(--amber); }
    .tip-box { margin-top:8px; padding:9px 11px; border-radius:9px; background:rgba(11,110,153,0.08); font-size:0.79rem; line-height:1.45; }
    .tap-btn { display:block; text-align:center; margin-top:10px; padding:9px 12px; border-radius:10px; font-weight:700; font-size:0.82rem; text-decoration:none; }
    .tap-btn--outline { border:1px solid var(--ocean); color:var(--ocean-dark); }
    .sub-card { padding:9px 11px; border-radius:10px; border:1px solid var(--border); margin-top:6px; background:var(--card); }
    .sub-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .muted { font-size:0.79rem; color:var(--muted); line-height:1.4; }
    .btn-row { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
    .mini-btn { display:inline-flex; align-items:center; padding:5px 10px; border-radius:999px; background:rgba(11,110,153,0.1); color:var(--ocean-dark); text-decoration:none; font-size:0.75rem; font-weight:700; border:none; cursor:pointer; }
    .mini-btn--dark { background:#003580; color:#fff; }
    .mini-btn--coral { background:#e8565d; color:#fff; }
    .meal-kicker { font-size:0.76rem; font-weight:800; color:var(--amber); text-transform:uppercase; }
    .budget-hero { display:flex; flex-direction:column; gap:2px; padding:10px 12px; border-radius:10px; background:rgba(11,110,153,0.08); }
    .budget-hero strong { font-size:1.35rem; color:var(--ocean-dark); }
    .budget-hero span { font-size:0.78rem; color:var(--muted); }
    .bar-track { height:7px; border-radius:999px; background:var(--border); overflow:hidden; margin-top:4px; }
    .bar-fill { height:100%; border-radius:999px; }
    .chk-cat h4 { margin:10px 0 6px; font-size:0.85rem; color:var(--ocean-dark); }
    .chk-row { display:flex; align-items:center; gap:9px; padding:7px 4px; border-bottom:1px solid var(--border); font-size:0.84rem; cursor:pointer; }
    .chk-row input { width:18px; height:18px; accent-color:var(--green); flex-shrink:0; }
    .chk-row input:checked + span { text-decoration:line-through; opacity:0.65; }
    .cm-pin { width:26px; height:26px; border-radius:50%; color:#fff; border:2px solid #fff; box-shadow:0 2px 6px rgba(0,0,0,0.3); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:11px; }
    .bottom-nav { position:fixed; bottom:0; left:0; right:0; z-index:40; background:var(--card); border-top:1px solid var(--border); display:grid; grid-template-columns:repeat(6,1fr); padding:4px 2px calc(4px + env(safe-area-inset-bottom)); box-shadow:0 -2px 12px rgba(0,0,0,0.08); }
    .nav-btn { border:none; background:none; color:var(--muted); padding:6px 2px; display:flex; flex-direction:column; align-items:center; gap:2px; font-size:0.65rem; font-weight:700; cursor:pointer; border-radius:8px; }
    .nav-btn.active { color:var(--ocean); background:rgba(11,110,153,0.1); }
    .nav-ico { font-size:1.1rem; line-height:1; }
  </style>
</head>
<body>
  <header class="top-bar">
    <div>
      <h1>${escapeHtml(plan.destination)} — ${escapeHtml(isMulti ? `${targetCircuits.length} solutions` : primaryCircuit.title)}</h1>
      <small>${escapeHtml(formatDateFr(criteria.startDate, true))} → ${escapeHtml(formatDateFr(criteria.endDate, true))} (${criteria.durationDays} j) • ${escapeHtml(travelers)} • ${escapeHtml(profileStr)}</small>
    </div>
    <button type="button" class="theme-toggle" id="cmThemeBtn">☀️ / 🌙</button>
  </header>

  ${
    isMulti
      ? `<div class="sol-switcher" role="tablist" aria-label="Choisir la solution">${solutionsData
          .map(
            (sd, idx) =>
              `<button type="button" class="sol-btn ${idx === 0 ? 'active' : ''}" data-sol-btn="${idx}">Option ${idx + 1} • ${escapeHtml(sd.circuit.style || `Circuit ${idx + 1}`)}</button>`
          )
          .join('')}</div>`
      : ''
  }

  <main class="wrap">
    <!-- 1. CARTE INTERACTIVE -->
    <section id="cm-pane-map" class="tab-pane active">
      <article class="card">
        <div class="map-toolbar">
          <div class="provider-switch" role="group" aria-label="Fond de carte">
            <button type="button" class="provider-btn active" data-cm-provider="osm">🗺️ OpenStreetMap</button>
            <button type="button" class="provider-btn" data-cm-provider="google">📍 Google Maps</button>
          </div>
          <div class="btn-row" style="margin:0;">
            <button type="button" id="cmBtnRecenter" class="mini-btn">Recentrer</button>
            <a id="cmBtnGmapsFull" href="${escapeHtml(solutionsData[0]?.gmapsFullUrl || 'https://www.google.com/maps')}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">📍 Google Maps ↗</a>
          </div>
        </div>
        <div id="cmMapCanvas" aria-label="Carte interactive du circuit"></div>
        <div id="cmMapChips" style="margin-top:8px;">
          ${solutionsData
            .map(
              (sd, idx) =>
                `<div class="sol-pane day-strip" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.dayJumpChips}</div>`
            )
            .join('')}
        </div>
      </article>
    </section>

    <!-- 2. ÉTAPES JOUR PAR JOUR -->
    <section id="cm-pane-steps" class="tab-pane">
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="search" id="cmStepSearch" class="search-box" placeholder="Filtrer une étape, visite, restaurant ou hôtel…" />
        <button type="button" id="cmBtnToggleAll" class="mini-btn" style="white-space:nowrap;padding:9px 11px;">Tout déplier</button>
      </div>
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}><div class="day-strip" style="margin-bottom:8px;">${sd.dayJumpChips}</div>${sd.stepsHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 3. HÉBERGEMENTS & RESTAURANTS -->
    <section id="cm-pane-stay" class="tab-pane">
      <div class="day-strip">
        <button type="button" class="day-chip active js-cm-stay-filter" data-stay-filter="all">Tous</button>
        <button type="button" class="day-chip js-cm-stay-filter" data-stay-filter="accom">🛏️ Hébergements</button>
        <button type="button" class="day-chip js-cm-stay-filter" data-stay-filter="resto">🍽️ Restaurants</button>
      </div>
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.stayHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 4. TRANSPORTS -->
    <section id="cm-pane-transport" class="tab-pane">
      <article class="card">
        <h3>🚦 Transports choisis</h3>
        <div class="muted">${escapeHtml(comboSummary)} • Départ : ${escapeHtml(criteria.originLabel || criteria.originIata || '—')}</div>
      </article>
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.transportHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 5. COMPARATIFS VOYAGISTES -->
    <section id="cm-pane-tours" class="tab-pane">
      ${toursHtml}
    </section>

    <!-- 6. SYNTHÈSE, BUDGET, CHECKLIST & NOTES -->
    <section id="cm-pane-summary" class="tab-pane">
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.budgetCardHtml}</div>`
        )
        .join('')}
      ${customBookingsHtml}
      <article class="card">
        <h3>☀️ Météo &amp; Risques pays</h3>
        <div class="muted"><strong>${escapeHtml(s.weatherAlertTitle || s.periodLabel || '')}</strong> (${escapeHtml(s.avgTempC || '—')}) • ${escapeHtml(adventureStr)} • ${escapeHtml(hikingLabelStr)}</div>
        <p class="muted">${escapeHtml(s.weatherAlertDetail || s.weatherSummary || '')}</p>
        <p class="muted"><strong>Sécurité :</strong> ${escapeHtml(r.summary || '')}</p>
        <a href="${escapeHtml(buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))}" target="_blank" rel="noopener" class="mini-btn">France Diplomatie ↗</a>
      </article>
      <article class="card">
        <h3>✅ Checklist interactive</h3>
        ${checklistHtml}
      </article>
      ${notesHtml}
      <div class="muted" style="text-align:center;padding:8px 0 4px;">Cap &amp; Escales — © 2026 Arnaud Donne</div>
    </section>
  </main>

  <nav class="bottom-nav" role="tablist" aria-label="Navigation mobile">
    <button type="button" class="nav-btn active" data-pane="cm-pane-map"><span class="nav-ico">🗺️</span><span>Carte</span></button>
    <button type="button" class="nav-btn" data-pane="cm-pane-steps"><span class="nav-ico">📅</span><span>Étapes</span></button>
    <button type="button" class="nav-btn" data-pane="cm-pane-stay"><span class="nav-ico">🏨</span><span>Séjour</span></button>
    <button type="button" class="nav-btn" data-pane="cm-pane-transport"><span class="nav-ico">✈️</span><span>Transport</span></button>
    <button type="button" class="nav-btn" data-pane="cm-pane-tours"><span class="nav-ico">🧳</span><span>Voyages</span></button>
    <button type="button" class="nav-btn" data-pane="cm-pane-summary"><span class="nav-ico">📋</span><span>Synthèse</span></button>
  </nav>

  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""><\/script>
  <script>
    (function(){
      var mapSolutions = ${mapDataJson};
      var activeSolIdx = 0;
      var activeProvider = 'osm';
      var map = null, osmLayer = null, googleLayer = null, routeGroup = null, markerGroup = null, currentBounds = null;
      var markersByDay = {};

      function switchPane(paneId) {
        document.querySelectorAll('.nav-btn').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-pane') === paneId); });
        document.querySelectorAll('.tab-pane').forEach(function(p){ p.classList.toggle('active', p.id === paneId); });
        if (paneId === 'cm-pane-map' && map) {
          setTimeout(function(){ map.invalidateSize(); }, 80);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      document.querySelectorAll('.nav-btn').forEach(function(b){
        b.addEventListener('click', function(){ switchPane(b.getAttribute('data-pane')); });
      });

      var themeBtn = document.querySelector('#cmThemeBtn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function(){
          var cur = document.documentElement.getAttribute('data-theme');
          document.documentElement.setAttribute('data-theme', cur === 'dark' ? 'light' : 'dark');
        });
      }

      function initMap() {
        var canvas = document.querySelector('#cmMapCanvas');
        if (!canvas || typeof window.L === 'undefined') {
          if (canvas) canvas.innerHTML = '<div style="display:grid;place-items:center;height:100%;padding:20px;text-align:center;color:#566a78;">Carte indisponible hors connexion — tous les autres onglets restent 100 % accessibles.</div>';
          return;
        }
        var L = window.L;
        map = L.map(canvas, { zoomControl: true }).setView([46.5, 2.5], 4);
        osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap', maxZoom: 19 });
        googleLayer = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=fr&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], attribution: '&copy; Google Maps', maxZoom: 20 });
        osmLayer.addTo(map);
        routeGroup = L.layerGroup().addTo(map);
        markerGroup = L.layerGroup().addTo(map);
        renderMapSolution(0);
      }

      function renderMapSolution(solIdx) {
        var sol = mapSolutions[solIdx] || mapSolutions[0];
        var gmapsBtn = document.querySelector('#cmBtnGmapsFull');
        if (gmapsBtn && sol && sol.gmapsFullUrl) gmapsBtn.href = sol.gmapsFullUrl;
        if (!map || !sol) return;
        var L = window.L;
        routeGroup.clearLayers();
        markerGroup.clearLayers();
        markersByDay = {};
        var days = sol.days || [];
        var pts = [];
        days.forEach(function(d){
          var ll = [d.lat, d.lng];
          pts.push(ll);
          var icon = L.divIcon({
            className: '',
            html: '<div class="cm-pin" style="background:' + d.color + ';">' + d.dayNumber + '</div>',
            iconSize: [26, 26],
            iconAnchor: [13, 13]
          });
          var acts = (d.topActs || []).map(function(a){ return '• ' + String(a).replace(/</g,'&lt;'); }).join('<br>');
          var pop = '<div style="min-width:190px;font-family:sans-serif;"><div style="font-size:11px;font-weight:700;color:' + d.color + ';">JOUR ' + d.dayNumber + ' • ' + String(d.locationName).replace(/</g,'&lt;') + '</div><div style="font-weight:700;font-size:13px;margin:2px 0;">' + String(d.title).replace(/</g,'&lt;') + '</div><div style="font-size:11.5px;color:#566a78;">' + String(d.travelTime).replace(/</g,'&lt;') + '</div>' + (acts ? '<div style="font-size:11px;margin-top:4px;">' + acts + '</div>' : '') + '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;"><a href="https://www.google.com/maps/search/?api=1&query=' + d.lat + ',' + d.lng + '" target="_blank" rel="noopener" style="font-size:11px;font-weight:700;color:#0b6e99;">📍 Google Maps ↗</a></div></div>';
          var m = L.marker(ll, { icon: icon }).bindPopup(pop).addTo(markerGroup);
          markersByDay[d.dayNumber] = m;
        });

        for (var i = 0; i < days.length - 1; i++) {
          var a = days[i], b = days[i + 1];
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: '#ffffff', weight: 6, opacity: 0.75 }).addTo(routeGroup);
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: a.color, weight: 3.5, opacity: 0.9, dashArray: '7,6' }).addTo(routeGroup);
        }

        if (pts.length > 0) {
          currentBounds = L.latLngBounds(pts);
          map.invalidateSize();
          map.fitBounds(currentBounds, { padding: [28, 28], maxZoom: 11 });
        }

        // Tracé routier réel OSRM si en ligne
        (async function(){
          for (var j = 0; j < days.length - 1; j++) {
            var d1 = days[j], d2 = days[j + 1];
            var dLat = (d2.lat - d1.lat) * Math.PI / 180;
            var dLon = (d2.lng - d1.lng) * Math.PI / 180;
            var s = Math.sin(dLat/2)*Math.sin(dLat/2) + Math.cos(d1.lat*Math.PI/180)*Math.cos(d2.lat*Math.PI/180)*Math.sin(dLon/2)*Math.sin(dLon/2);
            var km = 2 * 6371 * Math.asin(Math.sqrt(s));
            if (km < 0.3 || km > 1800) continue;
            try {
              var resp = await fetch('https://router.project-osrm.org/route/v1/driving/' + d1.lng + ',' + d1.lat + ';' + d2.lng + ',' + d2.lat + '?overview=full&geometries=geojson');
              if (!resp.ok) continue;
              var json = await resp.json();
              var coords = json && json.routes && json.routes[0] && json.routes[0].geometry && json.routes[0].geometry.coordinates;
              if (coords && coords.length >= 2 && activeSolIdx === solIdx) {
                var latLngs = coords.map(function(c){ return [c[1], c[0]]; });
                L.polyline(latLngs, { color: '#ffffff', weight: 6.5, opacity: 0.8 }).addTo(routeGroup);
                L.polyline(latLngs, { color: d1.color, weight: 3.8, opacity: 0.95 }).addTo(routeGroup);
              }
            } catch(e) {}
          }
        })();
      }

      document.querySelectorAll('[data-cm-provider]').forEach(function(btn){
        btn.addEventListener('click', function(){
          activeProvider = btn.getAttribute('data-cm-provider') || 'osm';
          document.querySelectorAll('[data-cm-provider]').forEach(function(b){ b.classList.toggle('active', b === btn); });
          if (!map) return;
          if (activeProvider === 'google') {
            if (map.hasLayer(osmLayer)) map.removeLayer(osmLayer);
            googleLayer.addTo(map);
          } else {
            if (map.hasLayer(googleLayer)) map.removeLayer(googleLayer);
            osmLayer.addTo(map);
          }
        });
      });

      var recenterBtn = document.querySelector('#cmBtnRecenter');
      if (recenterBtn) {
        recenterBtn.addEventListener('click', function(){
          if (map && currentBounds) { map.invalidateSize(); map.fitBounds(currentBounds, { padding: [28, 28], maxZoom: 11 }); }
        });
      }

      document.querySelectorAll('.sol-btn').forEach(function(sb){
        sb.addEventListener('click', function(){
          activeSolIdx = Number(sb.getAttribute('data-sol-btn')) || 0;
          document.querySelectorAll('.sol-btn').forEach(function(x){ x.classList.toggle('active', x === sb); });
          document.querySelectorAll('.sol-pane').forEach(function(sp){ sp.hidden = Number(sp.getAttribute('data-sol-idx')) !== activeSolIdx; });
          renderMapSolution(activeSolIdx);
        });
      });

      document.querySelectorAll('.js-jump-day').forEach(function(btn){
        btn.addEventListener('click', function(){
          var dayNum = Number(btn.getAttribute('data-day'));
          var inMap = !!btn.closest('#cm-pane-map');
          if (inMap && map && markersByDay[dayNum]) {
            var m = markersByDay[dayNum];
            map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 10), { duration: 0.5 });
            m.openPopup();
          } else {
            var card = document.querySelector('.sol-pane:not([hidden]) .js-cm-day[data-day="' + dayNum + '"]');
            if (card) { card.open = true; card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          }
        });
      });

      var searchInput = document.querySelector('#cmStepSearch');
      if (searchInput) {
        searchInput.addEventListener('input', function(){
          var q = (searchInput.value || '').trim().toLowerCase();
          document.querySelectorAll('.js-cm-day').forEach(function(card){
            var txt = card.getAttribute('data-search') || '';
            card.style.display = (!q || txt.indexOf(q) >= 0) ? '' : 'none';
          });
        });
      }

      var toggleAllBtn = document.querySelector('#cmBtnToggleAll');
      var allExpanded = false;
      if (toggleAllBtn) {
        toggleAllBtn.addEventListener('click', function(){
          allExpanded = !allExpanded;
          toggleAllBtn.textContent = allExpanded ? 'Tout replier' : 'Tout déplier';
          document.querySelectorAll('.sol-pane:not([hidden]) .js-cm-day').forEach(function(d){ d.open = allExpanded; });
        });
      }

      document.querySelectorAll('.js-cm-stay-filter').forEach(function(btn){
        btn.addEventListener('click', function(){
          var f = btn.getAttribute('data-stay-filter');
          document.querySelectorAll('.js-cm-stay-filter').forEach(function(b){ b.classList.toggle('active', b === btn); });
          document.querySelectorAll('.stay-group').forEach(function(g){
            g.style.display = (f === 'all' || g.getAttribute('data-stay-kind') === f) ? '' : 'none';
          });
        });
      });

      document.querySelectorAll('.js-cm-note-filter').forEach(function(btn){
        btn.addEventListener('click', function(){
          var cat = btn.getAttribute('data-note-cat');
          document.querySelectorAll('.js-cm-note-filter').forEach(function(b){ b.classList.toggle('active', b === btn); });
          document.querySelectorAll('.js-cm-note-item').forEach(function(n){
            n.style.display = (cat === 'all' || n.getAttribute('data-note-cat') === cat) ? '' : 'none';
          });
        });
      });

      var storeKey = ${JSON.stringify(storageKey)};
      try {
        var saved = JSON.parse(localStorage.getItem(storeKey) || '{}');
        document.querySelectorAll('[data-chk-key]').forEach(function(box){
          var k = box.getAttribute('data-chk-key');
          if (Object.prototype.hasOwnProperty.call(saved, k)) box.checked = !!saved[k];
          box.addEventListener('change', function(){
            saved[k] = box.checked;
            try { localStorage.setItem(storeKey, JSON.stringify(saved)); } catch(e){}
          });
        });
      } catch(e){}

      initMap();
    })();
  <\/script>
</body>
</html>`;
}

/**
 * Déclenche le téléchargement local de l'export complet interactif pour téléphone (.html).
 */
export function downloadCompleteMobileHtml(htmlString, destination, circuitTitle, { allCount = 0 } = {}) {
  const fileBase = buildExportBaseName(destination, circuitTitle, allCount);
  const blob = new Blob([htmlString], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileBase} - Voyage Complet Telephone.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
