/**
 * Service d'exportation du voyage sélectionné :
 *  - Export Road Book Smartphone (.html) autonome hors-ligne séparant Visites, Logements, Restos, Transports & Infos
 *  - Export Microsoft Word natif (.docx) 100 % hors-ligne (générateur OpenXML + ZIP natif sans dépendance)
 *  - Impression / Export PDF via feuille de style @media print
 */

import { addDaysToIso, escapeHtml, formatDateFr, formatEur, formatTravelersSummary } from '../utils/formatters.js';
import { getAirportParkingInfo } from '../data/airports.js';
import { getPersonalNoteCategory, PERSONAL_NOTE_CATEGORIES } from '../state/store.js';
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
  couple: 'En couple',
  family: 'En famille',
  backpacker_m: 'Solo',
  backpacker_f: 'Solo',
  solo: 'Solo',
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
  let s = String(str ?? '');
  // Supprime les caractères interdits en XML 1.0 (contrôle, DEL, FFFE/FFFF) et les surrogates UTF-16 orphelins
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '');
  s = s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeHexColor(val, fallback = '1E2F3B') {
  const s = String(val ?? '').trim().replace(/^#/, '');
  return /^[0-9A-Fa-f]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function wRun(text, { bold = false, italic = false, color = '1E2F3B', size = 20 } = {}) {
  const safeColor = safeHexColor(color, '1E2F3B');
  const safeSize = Math.max(12, Math.round(Number(size) || 20));
  const rPr = `<w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${safeColor}"/><w:sz w:val="${safeSize}"/></w:rPr>`;
  const lines = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const contentXml = lines
    .map((line, idx) => `${idx > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEsc(line)}</w:t>`)
    .join('');
  return `<w:r>${rPr}${contentXml}</w:r>`;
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
  const safeFill = safeHexColor(fillHex, 'E5F3F9');
  const safeBorder = safeHexColor(borderHex, '0B6E99');
  const bodyParas = (Array.isArray(lines) ? lines : [lines])
    .filter((l) => l !== null && l !== undefined && String(l).trim() !== '')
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
          <w:top w:val="single" w:sz="4" w:space="0" w:color="${safeBorder}"/>
          <w:left w:val="single" w:sz="24" w:space="0" w:color="${safeBorder}"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${safeBorder}"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="${safeBorder}"/>
        </w:tblBorders>
        <w:tblCellMar>
          <w:top w:w="100" w:type="dxa"/><w:left w:w="160" w:type="dxa"/>
          <w:bottom w:w="100" w:type="dxa"/><w:right w:w="140" w:type="dxa"/>
        </w:tblCellMar>
      </w:tblPr>
      <w:tblGrid><w:gridCol w:w="9360"/></w:tblGrid>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="9360" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${safeFill}"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:before="0" w:after="40"/></w:pPr>${wRun(title, { bold: true, color: '064E70', size: 20 })}</w:p>
          ${bodyParas}
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="0" w:after="70"/></w:pPr></w:p>
  `;
}

function wTable(headers, rows, colWidths) {
  const safeHeaders = Array.isArray(headers) ? headers : [];
  const colCount = safeHeaders.length;
  if (colCount === 0) return '';
  const safeWidths = safeHeaders.map((_, idx) => Math.max(400, Math.round(Number(colWidths?.[idx]) || 1500)));
  const totalWidth = safeWidths.reduce((a, b) => a + b, 0);
  const gridColsXml = safeWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const headerCells = safeHeaders
    .map(
      (h, idx) =>
        `<w:tc><w:tcPr><w:tcW w:w="${safeWidths[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="064E70"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${wRun(h, { bold: true, color: 'FFFFFF', size: 18 })}</w:p></w:tc>`
    )
    .join('');

  const safeRows = Array.isArray(rows) ? rows : [];
  const bodyRows = safeRows
    .map((row, rIdx) => {
      const fill = rIdx % 2 === 1 ? 'F8F5F0' : 'FFFFFF';
      const isTotal = Boolean(row?._isTotal);
      const rawCells = Array.isArray(row) ? row : (Array.isArray(row?.cells) ? row.cells : []);
      const cellsArr = safeHeaders.map((_, idx) => (idx < rawCells.length ? rawCells[idx] : ''));
      const cells = cellsArr
        .map((val, idx) => {
          const bold = isTotal || idx === 0;
          const color = isTotal ? '064E70' : idx === 0 ? '064E70' : '1E2F3B';
          const bg = isTotal ? 'E5F3F9' : fill;
          const cellContent =
            val && typeof val === 'object' && typeof val.rawXml === 'string'
              ? val.rawXml
              : wRun(val ?? '', { bold, color, size: 18 });
          return `<w:tc><w:tcPr><w:tcW w:w="${safeWidths[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${bg}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>${cellContent}</w:p></w:tc>`;
        })
        .join('');
      return `<w:tr>${cells}</w:tr>`;
    })
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${totalWidth}" w:type="dxa"/>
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
      <w:tblGrid>${gridColsXml}</w:tblGrid>
      <w:tr><w:trPr><w:tblHeader/></w:trPr>${headerCells}</w:tr>
      ${bodyRows}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr></w:p>
  `;
}

function formatFileDate(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Construit un nom de fichier lisible et compatible Windows préfixé par "Cap et Escales - "
 * avec le nom de la destination et la date du voyage.
 */
export function buildExportBaseName(destination, circuitTitle, allCount = 0, startDate = '') {
  const cleanPart = (val) =>
    String(val ?? '')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const dest = cleanPart(destination);
  const title = cleanPart(circuitTitle);
  const datePart = formatFileDate(startDate);

  let coreName = '';
  if (dest) {
    coreName = dest;
  } else if (title) {
    coreName = title;
  } else {
    coreName = 'Voyage';
  }

  if (datePart) {
    coreName = `${coreName} - ${datePart}`;
  } else if (title && dest && !title.toLowerCase().startsWith(dest.toLowerCase())) {
    coreName = `${dest} - ${title}`;
  }

  if (allCount > 1) {
    coreName = `${coreName} - ${allCount} solutions`;
  }

  const withPrefix = /^cap\s*(et|&)\s*escales?/i.test(coreName)
    ? coreName
    : `Cap et Escales - ${coreName}`;

  return withPrefix.slice(0, 120).replace(/[\s.]+$/, '') || 'Cap et Escales - Voyage';
}

/**
 * Construit le nom de fichier global pour la sauvegarde du voyage complet,
 * en incluant le nom du voyage (destination + durée/solutions) et la date du voyage.
 */
export function buildGlobalTripSaveFileName(plan, criteria) {
  const cleanPart = (val) =>
    String(val ?? '')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const dest = cleanPart(plan?.destination || criteria?.destination || 'Voyage');
  const datePart = formatFileDate(criteria?.startDate);
  const days = Number(criteria?.durationDays) || plan?.circuits?.[0]?.days?.length || 0;
  const count = Array.isArray(plan?.circuits) ? plan.circuits.length : 1;

  const detailsParts = [];
  if (days > 0) detailsParts.push(`${days} j`);
  if (count > 1) detailsParts.push(`${count} voyages`);
  const details = detailsParts.join(' - ');

  const nameWithDate = datePart ? `${dest} - ${datePart}` : dest;
  const raw = `Cap et Escales - ${nameWithDate}${details ? ` (${details})` : ''}`;
  const cleanBase = raw.slice(0, 120).replace(/[\s.]+$/, '') || 'Cap et Escales - Voyage';
  return `${cleanBase}.capescales`;
}

/**
 * Construit un vrai fichier Microsoft Word (.docx) complet avec liens hypertexte cliquables
 * pour le voyage sélectionné ou pour l'ensemble des solutions proposées.
 */
export function buildTripDocxBytes({ criteria: rawCriteria, plan: rawPlan, circuit, circuits = null, checklistState = {}, customChecklistItems = [], personalNotes = [] }) {
  const criteria = rawCriteria || {};
  const plan = rawPlan || {};
  const targetCircuits = (Array.isArray(circuits) && circuits.length > 0 ? circuits : [circuit]).filter(Boolean);
  const isMulti = targetCircuits.length > 1;
  const primaryCircuit = targetCircuits[0] || circuit || {};

  const adults = Math.max(1, Number(criteria.adults) || 2);
  const childrenAges = Array.isArray(criteria.childrenAges) ? criteria.childrenAges : [];
  const accommodationsList = Array.isArray(criteria.accommodations) ? criteria.accommodations : [];
  const travelers = formatTravelersSummary(adults, childrenAges);
  const totalTravelers = Math.max(1, adults + childrenAges.length);
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const isFlightMode = (criteria.transportMode || 'flight') === 'flight' || (criteria.transportMode !== 'other' && /^[A-Z]{3}$/.test(criteria.originIata || ''));

  const hyperlinkRels = [];
  const hyperlinkIdByUrl = new Map();
  const registerHyperlink = (rawUrl) => {
    const candidate =
      sanitizeExternalUrl(rawUrl) ||
      (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : '');
    if (!candidate || candidate.length > 2000 || /[\x00-\x1F\x7F]/.test(candidate)) return null;
    let normalized = '';
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      normalized = parsed.href;
    } catch {
      return null;
    }
    if (!normalized || normalized.length > 2000) return null;
    if (hyperlinkIdByUrl.has(normalized)) return hyperlinkIdByUrl.get(normalized);
    const rId = `rId${hyperlinkRels.length + 2}`;
    hyperlinkIdByUrl.set(normalized, rId);
    hyperlinkRels.push({ id: rId, url: normalized });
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
  const destLabel = plan.destination || criteria.destination || 'Voyage';
  const docTitle = isMulti
    ? `${destLabel} — Comparatif des ${targetCircuits.length} solutions`
    : `${destLabel} — ${primaryCircuit.title || 'Itinéraire'}`;

  // 1. Titre & synthèse
  parts.push(
    wTitle(
      docTitle,
      `${isMulti ? `${targetCircuits.length} propositions personnalisées` : (primaryCircuit.style || 'Circuit sur mesure')} • Du ${formatDateFr(criteria.startDate)} au ${formatDateFr(criteria.endDate)} (${criteria.durationDays || primaryCircuit.days?.length || 1} jours)`
    )
  );

  const hotelStandingsStr =
    Array.isArray(criteria.hotelStandings) && criteria.hotelStandings.length > 0
      ? ` • Gamme : ${criteria.hotelStandings.join(', ')}`
      : '';
  const accomOptionsStr =
    Array.isArray(criteria.accommodationOptions) && criteria.accommodationOptions.length > 0
      ? ` • Options : ${criteria.accommodationOptions.join(', ')}`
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
    `Transports : ${comboModesList} • Départ : ${criteria.originLabel || criteria.originIata || '—'}${criteria.transportMode === 'car' && criteria.arrivalCity ? ` → Arrivée : ${criteria.arrivalCity}` : ''}`,
    `Voyageurs : ${travelers}${profileStr ? ` (${profileStr})` : ''} • Tempérament : ${adventureStr} • Randonnées : ${hikingStr}${!isMulti && primaryCircuit ? ` • Rythme : ${primaryCircuit.pace || '—'} • Distance : ${primaryCircuit.totalDistanceKm || 0} km` : ''}`,
    `Hébergement : ${accommodationsList.join(', ') || '—'}${hotelStandingsStr}${accomOptionsStr}${diningStr}`,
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

  // Événements, réservations très anticipées & alertes majeures sur la période
  const evList = Array.isArray(plan.eventsAndFestivals) ? plan.eventsAndFestivals : [];
  const advList = Array.isArray(plan.advanceBookingAlerts) ? plan.advanceBookingAlerts : [];
  const majList = Array.isArray(plan.majorDisruptiveEvents) ? plan.majorDisruptiveEvents : [];
  if (advList.length > 0 || evList.length > 0 || majList.length > 0) {
    parts.push(wH1('Réservations à anticiper, événements & alertes majeures'));
    if (advList.length > 0) {
      parts.push(wH2('⏳ Visites, musées & sites à réserver très longtemps à l\'avance'));
      advList.forEach((ab) => {
        if (!ab) return;
        const abUrl = sanitizeExternalUrl(ab.bookingUrl);
        const baseText = `[Réserver ${ab.leadTime || 'très en avance'}]${ab.location ? ` • ${ab.location}` : ''}${ab.reason ? ` — ${ab.reason}` : ''}${ab.tip ? ` (Conseil : ${ab.tip})` : ''}`;
        if (abUrl) {
          parts.push(wRichBullet(`⏳ ${ab.name || 'Visite à anticiper'} : `, wLink('Billetterie officielle', abUrl) + wRun(` — ${baseText}`), 'C47D17'));
        } else {
          parts.push(wBullet(`⏳ ${ab.name || 'Visite à anticiper'} : `, baseText, 'C47D17'));
        }
      });
    }
    if (evList.length > 0) {
      parts.push(wH2('🎭 Événements, spectacles & festivals sur votre période'));
      evList.forEach((ev) => {
        if (!ev) return;
        const recur = ev.isRecurringAnnual ? ' [Récurrent chaque année]' : '';
        const priceStr = ev.priceEstimate ? ` • Tarif : ${ev.priceEstimate}` : '';
        const evUrl = sanitizeExternalUrl(ev.bookingUrl || ev.url);
        const baseText = `${ev.dates ? `${ev.dates} • ` : ''}${ev.location || ''}${recur}${priceStr}${ev.description ? ` — ${ev.description}` : ''}${ev.bookingTip ? ` (${ev.bookingTip})` : ''}`;
        if (evUrl) {
          parts.push(wRichBullet(`${ev.name || 'Événement'} : `, wLink('Réserver / Infos', evUrl) + wRun(` — ${baseText}`), '0B6E99'));
        } else {
          parts.push(wBullet(`${ev.name || 'Événement'} : `, baseText, '0B6E99'));
        }
      });
    }
    if (majList.length > 0) {
      parts.push(wH2('⚠️ Alertes événements majeurs perturbateurs'));
      majList.forEach((m) => {
        if (!m) return;
        parts.push(
          wCallout(
            `⚠️ Événement majeur (${m.severity || 'info'}) : ${m.name || ''}`,
            [
              `${m.dates || ''} ${m.affectedArea ? `• Zone : ${m.affectedArea}` : ''}`.trim(),
              m.impact || '',
              m.advice ? `Conseil : ${m.advice}` : ''
            ],
            m.severity === 'eleve' ? 'FDEEEE' : 'FEF6E6',
            m.severity === 'eleve' ? 'C93B3B' : 'C47D17'
          )
        );
      });
    }
  }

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
    if (!curCircuit) return;
    const fp = curCircuit.flightPlan || {};
    const flightLinks = isFlightMode
      ? generateAllFlightLinks({
          originIata: criteria.originIata,
          arrivalIata: fp.arrivalAirport?.iata,
          departureIata: fp.departureAirport?.iata,
          startDate: criteria.startDate,
          endDate: criteria.endDate,
          adults,
          childrenAges
        })
      : {
          isOpenJaw: false,
          routeLabel: `${criteria.originLabel || criteria.originIata || 'Départ'} ⇄ ${destLabel}`,
          providers: []
        };

    const airlineEntries = (fp.airlineDetails?.length
      ? fp.airlineDetails
      : (fp.airlines || []).map((name) => ({ name, url: '' }))
    ).map((a) => ({ name: a.name || '', ...resolveAirlineUrl(a.name, a.url) }));

    if (solIdx !== null) {
      parts.push(wPageBreak());
      parts.push(wH1(`Solution ${solIdx + 1}/${targetCircuits.length} — ${curCircuit.style || 'Circuit'} : ${curCircuit.title || ''}`));
    }
    if (curCircuit.tagline) {
      parts.push(wPara(curCircuit.tagline, '', { italic: true, color: '4A5E6D' }));
    }
    if (curCircuit.weatherBadge) {
      parts.push(wPara(curCircuit.weatherBadge, 'Météo / Vol du circuit : ', { color: '064E70' }));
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
      if (fp.flightChoiceRationale) {
        parts.push(wPara(fp.flightChoiceRationale, 'Logique des vols & aéroports : '));
      }
      if (fp.bookingTip) {
        parts.push(wPara(fp.bookingTip, 'Conseil réservation : ', { italic: true }));
      }

      if ((fp.domesticFlights || []).length > 0) {
        parts.push(wH2('Vols intérieurs inclus dans le circuit'));
        const domRows = fp.domesticFlights.map((df) => {
          const fDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, (Number(df.dayNumber) || 1) - 1)) : '—';
          return [
            `Jour ${df.dayNumber || '?'} (${fDate})`,
            `${df.fromCity || ''} (${df.fromIata || ''}) → ${df.toCity || ''} (${df.toIata || ''})${df.reason ? ` — ${df.reason}` : ''}`,
            `${df.airlineName || '—'} (${df.duration || '—'})`,
            `~${formatEur(df.estimatedPricePerPersonEur || 0)} / pers.`
          ];
        });
        parts.push(wTable(['Jour', 'Trajet & motif', 'Compagnie', 'Tarif estimé'], domRows, [1700, 3660, 2300, 1700]));
      }

      const pk = getAirportParkingInfo(criteria.originIata, criteria.durationDays, criteria.startDate, criteria.endDate);
      parts.push(wH2(`Parkings à ${pk.airportName} (${pk.durationDays} jours)`));
      (pk.official || []).forEach((p) =>
        parts.push(
          wRichBullet(
            'Officiel : ',
            wLink(p.name, p.url, { bold: true }) + wRun(` (${p.type || ''}) • ~${formatEur(p.estimatedTotalEur || 0)}`)
          )
        )
      );
      (pk.nearbyTopRated || []).forEach((p) => {
        const ratingStr = typeof p.rating === 'number' ? p.rating.toFixed(1) : String(p.rating || '');
        parts.push(
          wRichBullet(
            `Proche${ratingStr ? ` (★ ${ratingStr}/5)` : ''} : `,
            wLink(p.name, p.url, { bold: true }) + wRun(` (${p.access || ''}) • ~${formatEur(p.estimatedTotalEur || 0)}`),
            '1F8A70'
          )
        );
      });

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
      parts.push(wPara(`${criteria.originLabel || criteria.originIata || 'Départ'} → ${criteria.arrivalCity || destLabel}`, 'Trajet principal : '));
      if (fp.avgFlightDuration) parts.push(wPara(fp.avgFlightDuration, 'Durée / distance : '));
      if (fp.flightChoiceRationale) parts.push(wPara(fp.flightChoiceRationale, 'Logique du trajet : '));
      if (fp.bookingTip) parts.push(wPara(fp.bookingTip, 'Conseil transport : ', { italic: true }));
    }

    const comboModes = Array.isArray(criteria.transportModes) ? criteria.transportModes : [];
    if (criteria.transportMode === 'car' || comboModes.includes('car') || comboModes.includes('van')) {
      const daysArr = Array.isArray(curCircuit.days) ? curCircuit.days : [];
      const carPlan = buildDetailedCarItinerary({
        origin: criteria.originLabel || criteria.originIata || '',
        destination: destLabel,
        arrivalCity: criteria.arrivalCity || '',
        majorStops: criteria.majorStops || [],
        days: daysArr,
        startDate: criteria.startDate || '',
        firstStopName: daysArr[0]?.locationName || destLabel
      });
      if (Array.isArray(carPlan?.stages) && carPlan.stages.length >= 2) {
        parts.push(
          wRichPara(
            wRun(`Itinéraire routier (${carPlan.stages.length} étapes) : `, { bold: true, color: '064E70' }) +
              wLink('Ouvrir le trajet complet dans Google Maps', carPlan.fullGoogleMapsUrl)
          )
        );
      }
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
    const avoidSummaryLines = [];
    const avoidCatLabels = {
      visite: 'Visite à éviter',
      activite: 'Activité déconseillée',
      prestataire: 'Prestataire mal noté',
      restaurant: 'Resto déconseillé',
      piege: 'Piège à touristes'
    };

    parts.push(wH1(solIdx !== null ? 'Itinéraire détaillé jour par jour' : '3. Itinéraire détaillé jour par jour'));
    (curCircuit.days || []).forEach((day) => {
      if (!day) return;
      const dayNum = Number(day.dayNumber) || 1;
      const dayDate = criteria.startDate ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, dayNum - 1)), true) : '';
      parts.push(wH2(`Jour ${dayNum}${dayDate ? ` (${dayDate})` : ''} — ${day.title || ''}`));
      parts.push(wPara(`${day.locationName || '—'} • Trajet : ${day.travelTime || '—'}`, 'Étape : '));
      if (day.transferFromPrev?.label) {
        const stationInfo =
          day.transferFromPrev.fromStation || day.transferFromPrev.toStation
            ? ` (${day.transferFromPrev.fromStation || 'Départ'} → ${day.transferFromPrev.toStation || 'Arrivée'})`
            : '';
        parts.push(wPara(`${day.transferFromPrev.label}${stationInfo}`, 'Liaison depuis l\'étape précédente : '));
      }
      if (day.summary) {
        parts.push(wPara(day.summary));
      }

      (day.activities || []).forEach((act) => {
        if (!act) return;
        if (typeof act === 'string') {
          parts.push(wBullet('', act));
        } else if (act.isPaid) {
          const prov = resolveProviderUrl(act.providerName, act.title, destLabel, act.providerUrl);
          const timeTag = act.timeLabel ? `[${act.timeLabel}] ` : '';
          const customTag = act.isVisitIdea ? '[Idée perso] ' : act.isUserCustom ? '[Votre choix] ' : '';
          const majorTag = act.isMajorExpense ? '[Frais important] ' : '';
          const perPers = Number(act.estimatedPricePerPersonEur) || 0;
          const groupStr = perPers > 0 && totalTravelers > 1 ? ` / ~${formatEur(perPers * totalTravelers)} groupe` : '';
          const priceStr = perPers > 0 ? ` (~${formatEur(perPers)}/pers${groupStr})` : ' (Payant)';
          const revStr = `${act.rating ? ` • ★ ${act.rating}` : ''}${act.reviewSnippet ? ` — « ${act.reviewSnippet} »` : ''}`;
          const noteStr = act.note ? ` — Note : ${act.note}` : '';
          parts.push(
            wRichBullet(
              `${timeTag}${customTag}${majorTag}`,
              wRun(`${act.title || 'Activité'}${priceStr}${revStr}${noteStr} — `) + wLink(act.providerName || 'Site officiel', prov.url)
            )
          );
          if (Array.isArray(act.providers) && act.providers.length >= 2) {
            act.providers.forEach((p, pIdx) => {
              if (!p) return;
              const pUrl = resolveProviderUrl(p.name, act.title, destLabel, p.url).url;
              const meta = `${p.rating ? ` (★ ${p.rating})` : ''}${p.estimatedPricePerPersonEur > 0 ? ` • ~${formatEur(p.estimatedPricePerPersonEur)}/pers` : ''}${p.highlight ? ` — ${p.highlight}` : ''}`;
              parts.push(
                wRichBullet(
                  `  Prestataire #${pIdx + 1} : `,
                  wLink(p.name || 'Prestataire', pUrl, { bold: true }) + wRun(meta),
                  '0B6E99'
                )
              );
            });
          }
        } else {
          const timeTag = act.timeLabel ? `[${act.timeLabel}] ` : '';
          const customTag = act.isVisitIdea ? '[Idée perso] ' : act.isUserCustom ? '[Votre choix] ' : '';
          const statusTag = act.isScheduleMarker ? ' (horaire réservé)' : act.isVisitIdea ? '' : ' (accès libre)';
          const revStr = `${act.rating ? ` • ★ ${act.rating}` : ''}${act.reviewSnippet ? ` — « ${act.reviewSnippet} »` : ''}`;
          const noteStr = act.note ? ` — ${act.note}` : '';
          const freeUrl = sanitizeExternalUrl(act.providerUrl);
          if (freeUrl) {
            parts.push(
              wRichBullet(
                `${timeTag}${customTag}`,
                wRun(`${act.title || ''}${statusTag}${revStr}${noteStr} — `) + wLink('Voir le lien', freeUrl),
                '1F8A70'
              )
            );
          } else {
            parts.push(wBullet(`${timeTag}${customTag}`, `${act.title || ''}${statusTag}${revStr}${noteStr}`, '1F8A70'));
          }
        }
      });

      if (Array.isArray(day.toAvoid) && day.toAvoid.length > 0) {
        const avoidLines = [];
        day.toAvoid.forEach((item) => {
          if (!item?.name) return;
          const catLabel = avoidCatLabels[item.category] || 'À éviter';
          const userTag = item.isUserCustom ? ' [Ajouté par vous]' : '';
          const alt = item.betterAlternative ? ` → Mieux vaut : ${item.betterAlternative}` : '';
          const line = `[${catLabel}]${userTag} ${item.name}${item.rating ? ` (★ ${item.rating})` : ''}${item.reason ? ` — ${item.reason}` : ''}${alt}`;
          avoidLines.push(line);
          avoidSummaryLines.push(`Jour ${dayNum} (${day.locationName || '—'}) — ${line}`);
        });
        if (avoidLines.length > 0) {
          parts.push(wCallout('⚠️ À éviter sur cette étape', avoidLines, 'FDEEEE', 'C0392B'));
        }
      }

      if (day.logisticsTip) {
        parts.push(wPara(day.logisticsTip, 'Conseil logistique : ', { italic: true, color: '4A5E6D' }));
      }

      const lunch = day.meals?.lunch || [];
      const dinner = day.meals?.dinner || [];
      const renderMealBullet = (slotLabel, m) => {
        if (!m) return;
        const tTag = m.timeLabel ? ` (${m.timeLabel})` : '';
        const customTag = m.isUserCustom ? '[Votre choix] ' : '';
        const accomTag = m.atAccommodation ? '[À l\'hébergement] ' : '';
        const meta = `${m.cuisine || ''}${m.priceRangeEur ? ` • ${m.priceRangeEur}` : ''}${m.rating ? ` • ★ ${m.rating}` : ''}${m.reviewSnippet ? ` — « ${m.reviewSnippet} »` : ''}${m.note ? ` (${m.note})` : ''}`;
        if (m.atAccommodation) {
          const customUrl = sanitizeExternalUrl(m.url);
          parts.push(
            wRichBullet(
              `${slotLabel}${tTag} : ${customTag}${accomTag}`,
              (customUrl ? wLink(m.name || 'Repas', customUrl, { bold: true }) : wRun(m.name || 'Repas', { bold: true, color: '064E70' })) +
                wRun(meta ? ` (${meta})` : ''),
              'C47D17'
            )
          );
          return;
        }
        const l = resolveRestaurantUrl(m.name, day.locationName, destLabel, m.url);
        parts.push(
          wRichBullet(
            `${slotLabel}${tTag} : ${customTag}`,
            wLink(m.name || 'Restaurant', l.url, { bold: true }) + wRun(meta ? ` (${meta})` : ''),
            'C47D17'
          )
        );
      };
      if (lunch.length > 0 || dinner.length > 0) {
        lunch.forEach((m) => renderMealBullet('Midi', m));
        dinner.forEach((m) => renderMealBullet('Soir', m));
      }

      const accoms = (day.accommodationOptions || []).filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0));
      if (accoms.length > 0) {
        const { checkIn, checkOut } = getStepStayDates(criteria.startDate, dayNum);
        accoms.forEach((opt) => {
          const site = sanitizeExternalUrl(opt.websiteUrl);
          const nameRun = site ? wLink(opt.name || 'Hébergement', site, { bold: true }) : wRun(opt.name || 'Hébergement', { bold: true, color: '166C57' });
          const tTag = opt.timeLabel ? ` • ${opt.timeLabel}` : '';
          const customTag = opt.isUserCustom ? '[Votre choix] ' : '';
          const standingStr = opt.standing ? ` ${opt.standing}` : '';
          const priceLabel = opt.isUserCustom && !(opt.estimatedNightEur > 0) ? 'Inclus / déjà réglé' : `~${formatEur(opt.estimatedNightEur)}/nuit`;
          const revStr = `${opt.rating ? ` • ★ ${opt.rating}` : ''}${opt.reviewSnippet ? ` — « ${opt.reviewSnippet} »` : ''}`;
          const noteStr = opt.note ? ` — ${opt.note}` : '';
          parts.push(
            wRichBullet(
              `Hébergement (${checkIn} → ${checkOut}${tTag}) : ${customTag}`,
              nameRun + wRun(` (${opt.type || 'Hébergement'}${standingStr} — ${opt.roomConfig || '—'}) • ${priceLabel}${revStr}${noteStr}`),
              '166C57'
            )
          );
        });
      }
    });

    if (avoidSummaryLines.length > 0) {
      parts.push(wCallout('⚠️ Récapitulatif des choses à éviter sur ce circuit', avoidSummaryLines, 'FDEEEE', 'C0392B'));
    }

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
  const verifiedTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], destLabel);
  if (verifiedTours.length > 0) {
    parts.push(wH1(isMulti ? 'Comparatif avec des circuits organisés existants' : '4. Comparatif avec des circuits organisés existants'));
    const tourRows = verifiedTours.map((t) => {
      const link = resolveTourOperatorUrl(t.operatorName, t.tourTitle, destLabel, t.url);
      const incl = Array.isArray(t.includes) ? t.includes.join(', ') : (t.includes || '');
      const extraNotes = [t.styleNote, t.datesNote].filter(Boolean).join(' • ');
      return [
        t.operatorName || '—',
        { rawXml: wLink(t.tourTitle || 'Voir le circuit', link.url, { size: 18 }) },
        `${t.durationDays || '—'} j`,
        formatEur(t.estimatedPricePerPersonEur || 0),
        extraNotes ? `${incl}${incl ? ' — ' : ''}${extraNotes}` : incl
      ];
    });
    parts.push(wTable(['Voyagiste', 'Circuit', 'Durée', 'Tarif / pers.', 'Inclus & détails'], tourRows, [1500, 2960, 800, 1200, 2900]));
  }

  // Checklist
  parts.push(wH1(isMulti ? 'Checklist de préparation' : '6. Checklist de préparation'));
  const allCategories = [...(Array.isArray(plan.checklist) ? plan.checklist : [])];
  if (Array.isArray(customChecklistItems) && customChecklistItems.length > 0) {
    allCategories.push({ category: 'Ajouts personnels', items: customChecklistItems });
  }
  allCategories.forEach((cat, cIdx) => {
    if (!cat) return;
    parts.push(wH2(cat.category || 'Préparation'));
    (Array.isArray(cat.items) ? cat.items : []).forEach((item, iIdx) => {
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
export function buildWordFileName(destination, circuitTitle, allCount = 0, startDate = '') {
  return `${buildExportBaseName(destination, circuitTitle, allCount, startDate)}.docx`;
}

export function buildPdfFileName(destination, circuitTitle, allCount = 0, startDate = '') {
  return `${buildExportBaseName(destination, circuitTitle, allCount, startDate)}.pdf`;
}

/**
 * Déclenche le téléchargement local du document Word (.docx).
 */
export function downloadWordFile(docxBytes, destination, circuitTitle, { allCount = 0, startDate = '' } = {}) {
  const fileName = buildWordFileName(destination, circuitTitle, allCount, startDate);

  const blob = new Blob([docxBytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Prépare le DOM d'impression / PDF (1 ou 3 solutions) et retourne { cleanup, suggestedFileName }.
 */
export function preparePdfPrintDom(options = null) {
  const prevTitle = document.title;
  const plan = options?.plan || null;
  const criteria = options?.criteria || {};
  const circuit = options?.circuit || plan?.circuits?.[0] || null;
  const allCircuits = Array.isArray(options?.circuits) && options.circuits.length > 0
    ? options.circuits
    : (circuit ? [circuit] : []);
  const isAll = options?.exportScope === 'all' && allCircuits.length > 1;
  const targetCircuits = isAll ? allCircuits : (circuit ? [circuit] : []);

  const suggestedFileName = plan
    ? buildPdfFileName(plan.destination, circuit?.title, isAll ? allCircuits.length : 0, criteria?.startDate)
    : 'Cap et Escales - Carnet de voyage.pdf';

  if (plan) {
    document.title = buildExportBaseName(
      plan.destination,
      circuit?.title,
      isAll ? allCircuits.length : 0,
      criteria?.startDate
    );
  }

  let container = null;
  if (plan && targetCircuits.length > 0) {
    const { checklistState = {}, customChecklistItems = [], personalNotes = [] } = options || {};
    const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
    const primaryCircuit = targetCircuits[0] || circuit;
    const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
    const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
    const isFlightMode = (criteria.transportMode || 'flight') === 'flight' || (criteria.transportMode !== 'other' && /^[A-Z]{3}$/.test(criteria.originIata || ''));
    const s = plan.seasonSummary || {};
    const r = plan.countryRisks || {};
    const verifiedTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination);
    const allCats = [...(plan.checklist || [])];
    if (customChecklistItems.length > 0) {
      allCats.push({ category: 'Ajouts personnels', items: customChecklistItems });
    }

    const renderPdfThumbs = (atts) => {
      const list = Array.isArray(atts)
        ? atts.filter((a) => a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/'))
        : [];
      if (list.length === 0) return '';
      return `<div class="pdf-thumbs-row">${list
        .map(
          (a) =>
            `<div class="pdf-thumb-card"><img src="${escapeHtml(a.dataUrl)}" alt="${escapeHtml(a.name || '')}" /><span>${a.kind === 'plan' ? 'Plan' : 'Photo'}</span></div>`
        )
        .join('')}</div>`;
    };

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
    const hotelStandingsStr =
      Array.isArray(criteria.hotelStandings) && criteria.hotelStandings.length > 0
        ? ` • Gamme : ${criteria.hotelStandings.join(', ')}`
        : '';
    const accomOptionsStr =
      Array.isArray(criteria.accommodationOptions) && criteria.accommodationOptions.length > 0
        ? ` • Options : ${criteria.accommodationOptions.join(', ')}`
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

    const ficheLines = [
      `Transports : ${comboModesList} • Départ : ${criteria.originLabel || criteria.originIata || '—'}${criteria.transportMode === 'car' && criteria.arrivalCity ? ` → Arrivée : ${criteria.arrivalCity}` : ''}`,
      `Voyageurs : ${travelers}${profileStr ? ` (${profileStr})` : ''} • Tempérament : ${adventureStr} • Randonnées : ${hikingStr}${!isAll && primaryCircuit ? ` • Rythme : ${primaryCircuit.pace} • Distance : ${primaryCircuit.totalDistanceKm} km` : ''}`,
      `Hébergement : ${(criteria.accommodations || []).join(', ')}${hotelStandingsStr}${accomOptionsStr}${diningStr}`,
      `Planning : ${detailLabels[Number(criteria.planningDetailLevel) || 3]} • Guide : ${guideLabels[criteria.localGuideMode || 'none']}${criteria.ecoResponsible ? ' • Option : Voyage éco-responsable' : ''}`,
      `Attentes parcours : ${magicText}`
    ];
    if (Array.isArray(criteria.majorStops) && criteria.majorStops.length > 0) {
      ficheLines.push(`Étapes imposées : ${criteria.majorStops.map((st) => `${st.city}${st.days ? ` (${st.days} j)` : ''}`).join(' → ')}`);
    }
    if (criteria.wishes) {
      ficheLines.push(`Priorités & envies : ${criteria.wishes}`);
    }

    const weatherBoxCls =
      s.weatherVerdict === 'deconseille'
        ? 'pdf-callout--danger'
        : s.weatherVerdict === 'mitige'
          ? 'pdf-callout--amber'
          : 'pdf-callout--green';
    const weatherPrefix =
      s.weatherVerdict === 'deconseille'
        ? 'PÉRIODE DÉCONSEILLÉE — '
        : s.weatherVerdict === 'mitige'
          ? 'MÉTÉO MITIGÉE — '
          : 'PÉRIODE FAVORABLE — ';

    const riskBullets = [
      ...(r.security || []).map((x) => `<li><strong>Sécurité :</strong> ${escapeHtml(x)}</li>`),
      ...(r.health || []).map((x) => `<li><strong>Santé :</strong> ${escapeHtml(x)}</li>`),
      ...(r.naturalAndRoads || []).map((x) => `<li><strong>Nature &amp; Routes :</strong> ${escapeHtml(x)}</li>`),
      ...(r.practicalRules || []).map((x) => `<li><strong>Règles &amp; Formalités :</strong> ${escapeHtml(x)}</li>`)
    ].join('');

    const multiCompHtml = isAll
      ? `<section class="pdf-section">
          <h2>Comparatif des ${targetCircuits.length} solutions proposées</h2>
          <table class="pdf-table">
            <thead><tr><th>Option</th><th>Style</th><th>Itinéraire</th><th>Rythme</th><th>Distance</th><th>Total groupe</th><th>Par pers.</th></tr></thead>
            <tbody>
              ${targetCircuits
                .map((c, idx) => {
                  const tot = c.budgetEstimateEur?.grandTotal || 0;
                  return `<tr><td><strong>Solution ${idx + 1}</strong></td><td>${escapeHtml(c.style || '')}</td><td>${escapeHtml(c.title || '')}</td><td>${escapeHtml(c.pace || '—')}</td><td>${c.totalDistanceKm || 0} km</td><td><strong>${formatEur(tot)}</strong></td><td>${formatEur(tot / totalTravelers)}</td></tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </section>`
      : '';

    const solutionsHtml = targetCircuits
      .map((c, idx) => {
        const fp = c.flightPlan || {};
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
          : { isOpenJaw: false, routeLabel: `${criteria.originLabel || criteria.originIata || '—'} ⇄ ${plan.destination}` };
        const airlineEntries = (fp.airlineDetails?.length ? fp.airlineDetails : (fp.airlines || []).map((name) => ({ name, url: '' }))).map(
          (a) => ({ name: a.name, ...resolveAirlineUrl(a.name, a.url) })
        );

        let transportHtml = `<h2>${isAll ? 'Transport &amp; Liaisons' : '2. Transport &amp; Liaisons'} (${escapeHtml(modeMeta.label)})</h2>`;
        if (isFlightMode && fp.arrivalAirport && fp.departureAirport) {
          const sameReturn = fp.arrivalAirport.iata === fp.departureAirport.iata;
          transportHtml += `
            <div class="pdf-callout ${sameReturn ? 'pdf-callout--green' : 'pdf-callout--coral'}">
              <strong>${sameReturn ? 'Vol retour depuis le même aéroport (Aller-Retour classique)' : 'Vol retour depuis un aéroport différent (Multi-destinations / Open-Jaw)'}</strong>
              <p>Trajet recommandé : ${escapeHtml(flightLinks.routeLabel)}</p>
              <p>Arrivée : ${escapeHtml(fp.arrivalAirport.iata)} — ${escapeHtml(fp.arrivalAirport.name)} (${escapeHtml(fp.arrivalAirport.city)})</p>
              <p>Départ retour : ${escapeHtml(fp.departureAirport.iata)} — ${escapeHtml(fp.departureAirport.name)} (${escapeHtml(fp.departureAirport.city)})</p>
              <p>Durée moyenne : ${escapeHtml(fp.avgFlightDuration || '—')} • Escales : ${escapeHtml(fp.typicalStops || '—')}</p>
              <p>Fourchette estimée : ${formatEur(fp.estimatedPricePerPersonEur?.min || 0)} – ${formatEur(fp.estimatedPricePerPersonEur?.max || 0)} / pers.</p>
            </div>
          `;
          if (airlineEntries.length > 0) {
            transportHtml += `<p><strong>Compagnies :</strong> ${airlineEntries.map((a) => `<a href="${escapeHtml(a.url)}">${escapeHtml(a.name)}</a>`).join(' • ')}</p>`;
          }
          if (fp.bookingTip) {
            transportHtml += `<p><strong>Conseil réservation :</strong> <em>${escapeHtml(fp.bookingTip)}</em></p>`;
          }
          if ((fp.domesticFlights || []).length > 0) {
            transportHtml += `<h3>Vols intérieurs inclus dans le circuit</h3>
              <table class="pdf-table"><thead><tr><th>Jour</th><th>Trajet</th><th>Compagnie</th><th>Tarif estimé</th></tr></thead><tbody>
              ${fp.domesticFlights
                .map((df) => {
                  const fDate = criteria.startDate ? addDaysToIso(criteria.startDate, Math.max(0, df.dayNumber - 1)) : '—';
                  return `<tr><td>Jour ${df.dayNumber} (${escapeHtml(fDate)})</td><td>${escapeHtml(df.fromCity)} (${escapeHtml(df.fromIata)}) → ${escapeHtml(df.toCity)} (${escapeHtml(df.toIata)})</td><td>${escapeHtml(df.airlineName)} (${escapeHtml(df.duration)})</td><td>~${formatEur(df.estimatedPricePerPersonEur)} / pers.</td></tr>`;
                })
                .join('')}
              </tbody></table>`;
          }
          const pk = getAirportParkingInfo(criteria.originIata, criteria.durationDays, criteria.startDate, criteria.endDate);
          transportHtml += `<h3>Parkings à ${escapeHtml(pk.airportName)} (${pk.durationDays} jours)</h3><ul class="pdf-list">
            ${pk.official.map((p) => `<li><strong>Officiel :</strong> <a href="${escapeHtml(p.url)}">${escapeHtml(p.name)}</a> (${escapeHtml(p.type)}) • ~${formatEur(p.estimatedTotalEur)}</li>`).join('')}
            ${pk.nearbyTopRated.map((p) => `<li><strong>Proche (★ ${p.rating.toFixed(1)}/5) :</strong> <a href="${escapeHtml(p.url)}">${escapeHtml(p.name)}</a> (${escapeHtml(p.access)}) • ~${formatEur(p.estimatedTotalEur)}</li>`).join('')}
          </ul>`;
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
          transportHtml += `<h3>Location de voiture à l'arrivée (${escapeHtml(carInfo.arrivalIata)}${carInfo.isOneWay ? ` → ${escapeHtml(carInfo.departureIata)}` : ''})</h3>
            <p><strong>Catégorie conseillée :</strong> ${escapeHtml(carInfo.recommendedCategory)}</p>
            ${carInfo.localRentals.length > 0 ? `<p><strong>Loueurs locaux recommandés :</strong> ${carInfo.localRentals.map((l) => `<a href="${escapeHtml(l.url)}">${escapeHtml(l.name)}</a>`).join(' • ')}</p>` : ''}
            ${carInfo.internationalRentals.length > 0 ? `<p><strong>Agences internationales :</strong> ${carInfo.internationalRentals.map((ri) => `<a href="${escapeHtml(ri.url)}">${escapeHtml(ri.name)}</a>`).join(' • ')}</p>` : ''}`;
        } else {
          transportHtml += `<p><strong>Trajet principal :</strong> ${escapeHtml(criteria.originLabel || criteria.originIata || '—')} → ${escapeHtml(criteria.arrivalCity || plan.destination)}</p>`;
          if (fp.avgFlightDuration) transportHtml += `<p><strong>Durée / distance :</strong> ${escapeHtml(fp.avgFlightDuration)}</p>`;
          if (fp.bookingTip) transportHtml += `<p><strong>Conseil transport :</strong> <em>${escapeHtml(fp.bookingTip)}</em></p>`;
        }
        if ((fp.transportBreakdown || []).length > 0) {
          transportHtml += `<h3>Détail par moyen de transport cumulé</h3>
            <table class="pdf-table"><thead><tr><th>Moyen</th><th>Rôle</th><th>Trajets</th><th>Budget estimé</th></tr></thead><tbody>
            ${fp.transportBreakdown.map((tb) => `<tr><td>${escapeHtml(tb.label || tb.mode)}</td><td>${escapeHtml(tb.role || '—')}</td><td>${escapeHtml((tb.routes || []).join(' ; ') || '—')}</td><td>${tb.estimatedBudgetEur > 0 ? formatEur(tb.estimatedBudgetEur) : 'Inclus'}</td></tr>`).join('')}
            </tbody></table>`;
        }

        const daysHtml = (c.days || [])
          .map((day) => {
            const dayDate = criteria.startDate ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, day.dayNumber - 1)), true) : '';
            const acts = (day.activities || [])
              .map((act) => {
                if (typeof act === 'string') return `<li>${escapeHtml(act)}</li>`;
                const tBadge = act.timeLabel ? `<span class="pdf-time-badge">${escapeHtml(act.timeLabel)}</span> ` : '';
                const majorTag = act.isMajorExpense ? '<strong>[Frais important]</strong> ' : '';
                const thumbs = act.isUserCustom ? renderPdfThumbs(act.attachments) : '';
                if (!act.isPaid) {
                  return `<li>${tBadge}${escapeHtml(act.title)}${act.isScheduleMarker ? '' : ' <span class="pdf-muted">(accès libre)</span>'}${thumbs}</li>`;
                }
                const prov = resolveProviderUrl(act.providerName, act.title, plan.destination, act.providerUrl);
                const price = act.estimatedPricePerPersonEur > 0 ? ` (~${formatEur(act.estimatedPricePerPersonEur)}/pers)` : ' (Payant)';
                const subProvs = Array.isArray(act.providers) && act.providers.length >= 2
                  ? `<ul class="pdf-list" style="margin-top:2px;">${act.providers.map((p, pIdx) => {
                      const pUrl = resolveProviderUrl(p.name, act.title, plan.destination, p.url).url;
                      return `<li><strong>Prestataire #${pIdx + 1} :</strong> <a href="${escapeHtml(pUrl)}">${escapeHtml(p.name)}</a>${p.rating ? ` (★ ${escapeHtml(p.rating)})` : ''}${p.estimatedPricePerPersonEur > 0 ? ` • ~${formatEur(p.estimatedPricePerPersonEur)}/pers` : ''}${p.highlight ? ` — ${escapeHtml(p.highlight)}` : ''}</li>`;
                    }).join('')}</ul>`
                  : '';
                return `<li>${tBadge}${majorTag}<strong>${escapeHtml(act.title)}</strong>${escapeHtml(price)} — <a href="${escapeHtml(prov.url)}">${escapeHtml(act.providerName || 'Site officiel')}</a>${subProvs}${thumbs}</li>`;
              })
              .join('');

            const meals = [
              ...(day.meals?.lunch || []).map((m) => ({ ...m, slot: 'Midi' })),
              ...(day.meals?.dinner || []).map((m) => ({ ...m, slot: 'Soir' }))
            ]
              .map((m) => {
                const tBadge = m.timeLabel ? `<span class="pdf-time-badge">${escapeHtml(m.timeLabel)}</span> ` : '';
                const thumbs = m.isUserCustom ? renderPdfThumbs(m.attachments) : '';
                if (m.atAccommodation) {
                  return `<li>${tBadge}<strong>${m.slot} (à l'hébergement) :</strong> ${escapeHtml(m.name)} (${escapeHtml(m.priceRangeEur || 'Inclus')})${thumbs}</li>`;
                }
                const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                return `<li>${tBadge}<strong>${m.slot} :</strong> <a href="${escapeHtml(l.url)}">${escapeHtml(m.name)}</a> <span class="pdf-muted">(${escapeHtml(m.cuisine || '')}${m.priceRangeEur ? ` • ${escapeHtml(m.priceRangeEur)}` : ''})</span>${thumbs}</li>`;
              })
              .join('');

            const accoms = (day.accommodationOptions || [])
              .filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0))
              .map((opt) => {
                const tBadge = opt.timeLabel ? `<span class="pdf-time-badge">${escapeHtml(opt.timeLabel)}</span> ` : '';
                const site = sanitizeExternalUrl(opt.websiteUrl);
                const label = site ? `<a href="${escapeHtml(site)}">${escapeHtml(opt.name)}</a>` : `<strong>${escapeHtml(opt.name)}</strong>`;
                const priceStr = opt.isUserCustom && !(opt.estimatedNightEur > 0) ? 'Inclus / déjà réglé' : `~${formatEur(opt.estimatedNightEur)}/nuit`;
                const thumbs = opt.isUserCustom ? renderPdfThumbs(opt.attachments) : '';
                return `<li>${tBadge}<strong>Hébergement :</strong> ${label} <span class="pdf-muted">(${escapeHtml(opt.type || '')}${opt.roomConfig ? ` • ${escapeHtml(opt.roomConfig)}` : ''}) • ${escapeHtml(priceStr)}${opt.note ? ` — ${escapeHtml(opt.note)}` : ''}</span>${thumbs}</li>`;
              })
              .join('');

            const avoids = (day.toAvoid || [])
              .filter((it) => it && it.name)
              .map(
                (it) =>
                  `<li><strong>À éviter :</strong> ${escapeHtml(it.name)}${it.rating ? ` (★ ${escapeHtml(it.rating)})` : ''}${it.reason ? ` — ${escapeHtml(it.reason)}` : ''}${it.betterAlternative ? ` <span class="pdf-muted">(Mieux vaut : ${escapeHtml(it.betterAlternative)})</span>` : ''}${it.isUserCustom ? renderPdfThumbs(it.attachments) : ''}</li>`
              )
              .join('');

            return `
              <article class="pdf-day-card">
                <h3>Jour ${day.dayNumber}${dayDate ? ` (${escapeHtml(dayDate)})` : ''} — ${escapeHtml(day.title)}</h3>
                <p class="pdf-day-sub"><strong>Étape :</strong> ${escapeHtml(day.locationName)} • Trajet : ${escapeHtml(day.travelTime || '—')}</p>
                ${acts ? `<ul class="pdf-list">${acts}</ul>` : ''}
                ${avoids ? `<ul class="pdf-list">${avoids}</ul>` : ''}
                ${day.logisticsTip ? `<div class="pdf-tip"><strong>Conseil logistique :</strong> <em>${escapeHtml(day.logisticsTip)}</em></div>` : ''}
                ${meals ? `<ul class="pdf-list">${meals}</ul>` : ''}
                ${accoms ? `<ul class="pdf-list">${accoms}</ul>` : ''}
              </article>
            `;
          })
          .join('');

        const b = c.budgetEstimateEur || {};
        const grand = Number(b.grandTotal) || 0;
        const perPers = grand / totalTravelers;
        const perDay = grand / Math.max(1, criteria.durationDays || c.days?.length || 1);
        const highlightsHtml = Array.isArray(c.highlights) && c.highlights.length > 0
          ? `<h3>Points forts du circuit</h3><ul class="pdf-list">${c.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
          : '';

        const budgetTableHtml = `
          <h2>${isAll ? 'Budget estimé' : '4. Budget estimé'} (${totalTravelers} voyageur${totalTravelers > 1 ? 's' : ''})</h2>
          <table class="pdf-table">
            <thead><tr><th>Poste de dépense</th><th>Montant groupe</th><th>Part / pers.</th></tr></thead>
            <tbody>
              <tr><td>Transport principal (${escapeHtml(modeMeta.label)})</td><td>${formatEur(b.flightsTotal || 0)}</td><td>${formatEur((b.flightsTotal || 0) / totalTravelers)}</td></tr>
              <tr><td>Hébergements</td><td>${formatEur(b.accommodationTotal || 0)}</td><td>${formatEur((b.accommodationTotal || 0) / totalTravelers)}</td></tr>
              <tr><td>Transport sur place</td><td>${formatEur(b.localTransportTotal || 0)}</td><td>${formatEur((b.localTransportTotal || 0) / totalTravelers)}</td></tr>
              <tr><td>Activités &amp; Restauration</td><td>${formatEur(b.activitiesAndFoodTotal || 0)}</td><td>${formatEur((b.activitiesAndFoodTotal || 0) / totalTravelers)}</td></tr>
              <tr class="pdf-table-total"><td><strong>TOTAL ESTIMÉ</strong></td><td><strong>${formatEur(grand)}</strong></td><td><strong>${formatEur(perPers)} / pers. (~${formatEur(perDay)}/j)</strong></td></tr>
            </tbody>
          </table>
        `;

        return `
          <section class="${idx > 0 ? 'pdf-page-break ' : ''}pdf-section">
            ${isAll ? `<h2>Solution ${idx + 1}/${targetCircuits.length} — ${escapeHtml(c.style || 'Circuit')} : ${escapeHtml(c.title || '')}</h2>` : ''}
            ${isAll && c.tagline ? `<p class="pdf-muted"><em>${escapeHtml(c.tagline)}</em></p>` : ''}
            ${highlightsHtml}
            ${transportHtml}
            <h2>${isAll ? 'Itinéraire détaillé jour par jour' : '3. Itinéraire détaillé jour par jour'}</h2>
            ${daysHtml}
            ${budgetTableHtml}
          </section>
        `;
      })
      .join('');

    const toursHtml =
      verifiedTours.length > 0
        ? `<section class="pdf-section pdf-page-break"><h2>Comparatif circuits organisés</h2><table class="pdf-table"><thead><tr><th>Voyagiste</th><th>Circuit</th><th>Durée</th><th>Tarif / pers.</th><th>Inclus</th></tr></thead><tbody>${verifiedTours
            .map((t) => {
              const l = resolveTourOperatorUrl(t.operatorName, t.tourTitle, plan.destination, t.url);
              return `<tr><td><strong>${escapeHtml(t.operatorName)}</strong></td><td><a href="${escapeHtml(l.url)}">${escapeHtml(t.tourTitle)}</a></td><td>${t.durationDays} j</td><td>${formatEur(t.estimatedPricePerPersonEur)}</td><td>${escapeHtml(t.includes || '—')}</td></tr>`;
            })
            .join('')}</tbody></table></section>`
        : '';

    const notesHtml =
      Array.isArray(personalNotes) && personalNotes.length > 0
        ? `<section class="pdf-section"><h2>Mes notes personnelles</h2><div class="pdf-two-col">${personalNotes
            .map((n) => {
              const cat = getPersonalNoteCategory(n.category);
              return `<div class="pdf-note-box"><strong>[${escapeHtml(cat.label)}] ${escapeHtml(n.title || 'Note')}</strong>${n.detail ? `<p>${escapeHtml(n.detail)}</p>` : ''}</div>`;
            })
            .join('')}</div></section>`
        : '';

    const checklistPrintHtml = `<section class="pdf-section"><h2>Checklist de préparation</h2><div class="pdf-two-col">${allCats
      .map(
        (cat, cIdx) =>
          `<div class="pdf-checklist-cat"><h4>${escapeHtml(cat.category)}</h4><ul class="pdf-list">${(cat.items || [])
            .map((item, iIdx) => {
              const checked = Boolean(checklistState[`${cIdx}:${iIdx}:${item}`]);
              return `<li>${checked ? '☑' : '☐'} ${escapeHtml(item)}</li>`;
            })
            .join('')}</ul></div>`
      )
      .join('')}</div></section>`;

    const pdfEventsList = Array.isArray(plan.eventsAndFestivals) ? plan.eventsAndFestivals : [];
    const pdfAdvanceList = Array.isArray(plan.advanceBookingAlerts) ? plan.advanceBookingAlerts : [];
    const pdfMajorList = Array.isArray(plan.majorDisruptiveEvents) ? plan.majorDisruptiveEvents : [];
    const pdfEventsHtml =
      pdfEventsList.length > 0 || pdfAdvanceList.length > 0 || pdfMajorList.length > 0
        ? `<section class="pdf-section">
            <h2>Événements, réservations anticipées &amp; alertes majeures</h2>
            ${pdfEventsList.length > 0 ? `<ul class="pdf-list" style="margin-bottom:8px;">${pdfEventsList
              .map((ev) => {
                const evUrl = sanitizeExternalUrl(ev.bookingUrl || ev.url);
                return `<li><strong>${escapeHtml(ev.name || '')}</strong>${ev.isRecurringAnnual ? ' <span class="pdf-muted">(Récurrent chaque année)</span>' : ''}${ev.priceEstimate ? ` <span class="pdf-muted">[${escapeHtml(ev.priceEstimate)}]</span>` : ''} — ${escapeHtml(ev.dates || '')}${ev.location ? ` • ${escapeHtml(ev.location)}` : ''}${ev.description ? ` : ${escapeHtml(ev.description)}` : ''}${ev.bookingTip ? ` <em>(${escapeHtml(ev.bookingTip)})</em>` : ''}${evUrl ? ` — <a href="${escapeHtml(evUrl)}">Réserver / Infos</a>` : ''}</li>`;
              })
              .join('')}</ul>` : ''}
            ${pdfAdvanceList.length > 0 ? `<div class="pdf-callout pdf-callout--amber"><strong>⏳ Visites à réserver très longtemps à l'avance</strong><ul class="pdf-list">${pdfAdvanceList
              .map((ab) => `<li><strong>${escapeHtml(ab.name || '')}</strong> (${escapeHtml(ab.leadTime || 'Très en avance')})${ab.location ? ` • ${escapeHtml(ab.location)}` : ''}${ab.reason ? ` — ${escapeHtml(ab.reason)}` : ''}${ab.tip ? ` <em>(${escapeHtml(ab.tip)})</em>` : ''}</li>`)
              .join('')}</ul></div>` : ''}
            ${pdfMajorList
              .map(
                (m) =>
                  `<div class="pdf-callout ${m.severity === 'eleve' ? 'pdf-callout--danger' : 'pdf-callout--amber'}">
                    <strong>⚠️ Événement majeur (${escapeHtml(m.severity || 'info')}) : ${escapeHtml(m.name || '')}</strong>
                    <p>${escapeHtml(m.dates || '')}${m.affectedArea ? ` • Zone : ${escapeHtml(m.affectedArea)}` : ''}</p>
                    <p>${escapeHtml(m.impact || '')}${m.advice ? ` <strong>Conseil :</strong> ${escapeHtml(m.advice)}` : ''}</p>
                  </div>`
              )
              .join('')}
          </section>`
        : '';

    const docTitle = isAll
      ? `${plan.destination} — Comparatif des ${targetCircuits.length} solutions`
      : `${plan.destination} — ${primaryCircuit.title}`;

    container = document.createElement('div');
    container.id = 'printCleanPdfContainer';
    container.innerHTML = `
      <header class="pdf-doc-header">
        <h1>${escapeHtml(docTitle)}</h1>
        <p class="pdf-doc-meta">
          ${isAll ? `${targetCircuits.length} propositions personnalisées` : escapeHtml(primaryCircuit.style || 'Circuit sur mesure')}
          • Du ${escapeHtml(formatDateFr(criteria.startDate))} au ${escapeHtml(formatDateFr(criteria.endDate))} (${criteria.durationDays} jours)
        </p>
      </header>

      <div class="pdf-callout pdf-callout--ocean">
        <strong>Fiche du voyage</strong>
        ${ficheLines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}
      </div>

      <section class="pdf-section">
        <h2>1. Météo, Saisonnalité &amp; Risques pays</h2>
        <div class="pdf-callout ${weatherBoxCls}">
          <strong>${escapeHtml(weatherPrefix)}${escapeHtml(s.weatherAlertTitle || s.periodLabel || 'Météo')}</strong>
          <p>Période : ${escapeHtml(s.periodLabel || '—')} • Températures moyennes : ${escapeHtml(s.avgTempC || '—')} • Affluence : ${escapeHtml(s.crowdLevel || 'Modérée')}</p>
          <p>${escapeHtml(s.weatherAlertDetail || s.weatherSummary || '')}</p>
          ${s.bestPeriodRecommendation ? `<p>Meilleure période recommandée : ${escapeHtml(s.bestPeriodRecommendation)}</p>` : ''}
        </div>
        <p><strong>Risques inhérents au pays (${escapeHtml(r.overallRiskLevel || 'faible')}) :</strong> ${escapeHtml(r.summary || 'Consultez les conseils officiels avant le départ.')}</p>
        ${riskBullets ? `<ul class="pdf-list">${riskBullets}</ul>` : ''}
        <p><strong>Source officielle France Diplomatie :</strong> <a href="${escapeHtml(buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))}">Consulter la fiche France Diplomatie</a></p>
      </section>

      ${pdfEventsHtml}
      ${multiCompHtml}
      ${solutionsHtml}
      ${toursHtml}
      ${notesHtml}
      ${checklistPrintHtml}

      <footer class="pdf-doc-footer">
        Cap &amp; Escales — Document préparé localement • © 2026 Arnaud Donne
      </footer>
    `;
    document.body.appendChild(container);
    document.body.classList.add('print-clean-pdf');
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    document.body.classList.remove('print-clean-pdf');
    document.body.classList.remove('print-clean-pdf-screen');
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  };

  return { cleanup, suggestedFileName };
}

/**
 * Repli navigateur : déclenche la boîte de dialogue d'impression / Export PDF.
 */
export function triggerPdfPrint(options = null) {
  const { cleanup } = preparePdfPrintDom(options);
  const onAfterPrint = () => {
    window.removeEventListener('afterprint', onAfterPrint);
    cleanup();
  };
  window.addEventListener('afterprint', onAfterPrint);
  setTimeout(onAfterPrint, 60000);
  window.print();
}


/* ==========================================================================
   Road Book Smartphone (.html autonome : Carte Google Maps + 6 onglets)
   ========================================================================== */

/**
 * Construit le nom de fichier standardisé pour le Road Book Smartphone.
 */
export function buildRoadbookFileName(destination, circuitTitle, allCount = 0, startDate = '') {
  const fileBase = buildExportBaseName(destination, circuitTitle, allCount, startDate);
  return `${fileBase} - Road Book.html`;
}

/**
 * Construit une URL universelle Google Maps ouvrant l'application native smartphone
 * avec l'itinéraire complet (départ, étapes intermédiaires, arrivée).
 */
function buildGoogleMapsAppRouteUrl(validDays = [], fallbackDestination = '') {
  if (!Array.isArray(validDays) || validDays.length === 0) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackDestination || 'Voyage')}`;
  }
  if (validDays.length === 1) {
    const d = validDays[0];
    return `https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lng}`;
  }
  const origin = `${validDays[0].lat},${validDays[0].lng}`;
  const destination = `${validDays[validDays.length - 1].lat},${validDays[validDays.length - 1].lng}`;
  const middle = validDays.slice(1, -1);
  let sampled = middle;
  if (middle.length > 8) {
    sampled = [];
    for (let i = 0; i < 8; i += 1) {
      const idx = Math.round((i * (middle.length - 1)) / 7);
      const item = middle[idx];
      if (item && !sampled.includes(item)) sampled.push(item);
    }
  }
  const waypoints = sampled.map((d) => `${d.lat},${d.lng}`).join('|');
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving'
  });
  if (waypoints) params.set('waypoints', waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Génère le fichier HTML autonome complet pour smartphone :
 *  - Carte interactive Google Maps uniquement (Plan + Satellite) avec lancement d'itinéraire dans l'appli Google Maps
 *  - Étapes jour par jour, Hébergements & Restaurants, Transports, Notes personnelles autonomes, Budget & Infos
 *  - Sans comparatif voyagistes ni checklist
 */
export function buildMobileRoadbookHtml({
  criteria,
  plan,
  circuit,
  circuits = null,
  personalNotes = [],
  customBookings = []
}) {
  const targetCircuits = Array.isArray(circuits) && circuits.length > 0 ? circuits : [circuit];
  const isMulti = targetCircuits.length > 1;
  const primaryCircuit = targetCircuits[0] || circuit;

  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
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

    mapDays.forEach((md, idx) => {
      if (idx > 0) {
        const prev = mapDays[idx - 1];
        md.legRouteUrl = `https://www.google.com/maps/dir/?api=1&origin=${prev.lat},${prev.lng}&destination=${md.lat},${md.lng}&travelmode=driving`;
        md.prevDayNumber = prev.dayNumber;
      } else {
        md.legRouteUrl = '';
        md.prevDayNumber = null;
      }
    });

    const gmapsFullUrl =
      mapDays.length >= 2
        ? buildGoogleMapsAppRouteUrl(mapDays, plan.destination)
        : buildCircuitGoogleMapsUrl(curCircuit, plan.destination);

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
        const prevDay = dIdx > 0 ? days[dIdx - 1] : null;
        const prevHasCoords =
          prevDay &&
          Number.isFinite(prevDay.coordinates?.lat) &&
          Number.isFinite(prevDay.coordinates?.lng) &&
          (prevDay.coordinates.lat !== 0 || prevDay.coordinates.lng !== 0);

        const gpsUrl = hasCoords
          ? `https://www.google.com/maps/search/?api=1&query=${day.coordinates.lat},${day.coordinates.lng}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${day.locationName}, ${plan.destination}`)}`;

        const legDirectionsUrl =
          hasCoords && prevHasCoords
            ? `https://www.google.com/maps/dir/?api=1&origin=${prevDay.coordinates.lat},${prevDay.coordinates.lng}&destination=${day.coordinates.lat},${day.coordinates.lng}&travelmode=driving`
            : prevDay && day.locationName && prevDay.locationName
              ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${prevDay.locationName}, ${plan.destination}`)}&destination=${encodeURIComponent(`${day.locationName}, ${plan.destination}`)}&travelmode=driving`
              : '';

        const renderRbThumbs = (atts) => {
          const list = Array.isArray(atts) ? atts.filter((a) => a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/')) : [];
          if (list.length === 0) return '';
          return `<div class="rb-thumbs">${list
            .map(
              (a) =>
                `<button type="button" class="rb-thumb-btn js-rb-thumb" data-src="${escapeHtml(a.dataUrl)}" data-name="${escapeHtml(a.name || '')}"><img src="${escapeHtml(a.dataUrl)}" alt="${escapeHtml(a.name || '')}" /><span>${a.kind === 'plan' ? '🗺️ Plan' : '📷 Photo'}</span></button>`
            )
            .join('')}</div>`;
        };

        const actsHtml = (day.activities || [])
          .map((act) => {
            if (typeof act === 'string') {
              return `<li class="act-item act-free"><div class="act-top"><span>${escapeHtml(act)}</span><span class="badge badge-green">Libre</span></div></li>`;
            }
            const timeBadge = act.timeLabel
              ? `<span class="badge badge-time" style="margin-right:5px;">🕒 ${escapeHtml(act.timeLabel)}</span>`
              : '';
            const customBadge = act.isVisitIdea
              ? '<span class="badge badge-ocean" style="margin-right:5px;">💡 Votre idée</span>'
              : act.isUserCustom
                ? '<span class="badge badge-green" style="margin-right:5px;">✓ Votre choix</span>'
                : '';
            const thumbs = act.isUserCustom ? renderRbThumbs(act.attachments) : '';
            if (!act.isPaid) {
              return `<li class="act-item act-free"><div class="act-top"><span>${timeBadge}${customBadge}${escapeHtml(act.title)}</span><span class="badge badge-green">${act.isScheduleMarker ? 'Horaire' : 'Accès libre'}</span></div>${thumbs}</li>`;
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
            return `<li class="act-item ${act.isMajorExpense ? 'act-major' : 'act-paid'}"><div class="act-top"><strong>${timeBadge}${customBadge}${act.isMajorExpense ? '⚠️ ' : ''}${escapeHtml(act.title)}</strong><span class="badge ${act.isMajorExpense ? 'badge-coral' : 'badge-ocean'}">${escapeHtml(pPers + pGrp)}</span></div>${thumbs}${provBlock}</li>`;
          })
          .join('');

        const avoidHtml =
          Array.isArray(day.toAvoid) && day.toAvoid.length > 0
            ? `<details class="drawer drawer-avoid"><summary>⚠️ À éviter (${day.toAvoid.length})</summary><div class="drawer-body">${day.toAvoid
                .filter((it) => it && it.name)
                .map(
                  (it) =>
                    `<div class="sub-card">${it.isUserCustom ? '<span class="badge badge-green" style="margin-right:4px;">✓ Ajouté par vous</span>' : ''}<strong>${escapeHtml(it.name)}</strong>${it.rating ? ` <span class="badge badge-amber">★ ${escapeHtml(it.rating)}</span>` : ''}${it.reason ? `<div class="muted">${escapeHtml(it.reason)}</div>` : ''}${it.betterAlternative ? `<div class="muted" style="color:var(--green);">✅ Mieux vaut : ${escapeHtml(it.betterAlternative)}</div>` : ''}${it.isUserCustom ? renderRbThumbs(it.attachments) : ''}</div>`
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
                  const tBadge = m.timeLabel ? `<span class="badge badge-time" style="margin-right:4px;">🕒 ${escapeHtml(m.timeLabel)}</span>` : '';
                  const thumbs = m.isUserCustom ? renderRbThumbs(m.attachments) : '';
                  if (m.atAccommodation) {
                    const customSite = sanitizeExternalUrl(m.url);
                    return `<div class="sub-card"><div class="sub-card-top"><strong>${tBadge}<span class="badge badge-green" style="margin-right:4px;">✓ Votre choix</span><span class="badge badge-ocean" style="margin-right:4px;">🛏️ À l'hébergement</span>${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || 'Inclus')}</span></div>${m.cuisine ? `<div class="muted">${escapeHtml(m.cuisine)}</div>` : ''}${customSite ? `<div class="btn-row"><a href="${escapeHtml(customSite)}" target="_blank" rel="noopener" class="mini-btn">Lien ↗</a></div>` : ''}${thumbs}</div>`;
                  }
                  const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                  const rev = buildVerifiedReviewsLinks(m.name, day.locationName, plan.destination, 'restaurant');
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${tBadge}${m.isUserCustom ? '<span class="badge badge-green" style="margin-right:4px;">✓ Votre choix</span>' : ''}${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || '')}</span></div><div class="muted">${escapeHtml(m.cuisine || '')}</div><div class="btn-row"><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">Voir le resto ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a></div>${thumbs}</div>`;
                })
                .join('')}`;

        const mealsDrawerHtml =
          lunch.length + dinner.length > 0
            ? `<details class="drawer"><summary>🍽️ Restaurants (${lunch.length + dinner.length})</summary><div class="drawer-body">${renderMealSlot('☀️ Midi', lunch)}${renderMealSlot('🌙 Soir', dinner)}</div></details>`
            : '';

        const accoms = (day.accommodationOptions || []).filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0));
        const allAccomsCustom = accoms.length > 0 && accoms.every((a) => a.isUserCustom);
        const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
        const accomsDrawerHtml =
          accoms.length > 0
            ? `<details class="drawer"><summary>🛏️ ${allAccomsCustom ? 'Votre hébergement choisi' : `Hébergements (${accoms.length})`}</summary><div class="drawer-body">${accoms
                .map((opt) => {
                  const site = sanitizeExternalUrl(opt.websiteUrl);
                  const priceBadge =
                    opt.isUserCustom && !(opt.estimatedNightEur > 0)
                      ? 'Inclus / déjà réglé'
                      : `~${formatEur(opt.estimatedNightEur)}/nuit`;
                  if (opt.isUserCustom) {
                    const tBadge = opt.timeLabel ? `<span class="badge badge-time" style="margin-right:4px;">🕒 ${escapeHtml(opt.timeLabel)}</span>` : '';
                    return `<div class="sub-card"><div class="sub-card-top"><strong>${tBadge}<span class="badge badge-green" style="margin-right:4px;">✓ Votre choix</span>${escapeHtml(opt.name)}</strong><span class="badge badge-green">${escapeHtml(priceBadge)}</span></div><div class="muted">${escapeHtml(opt.type || '')} • ${escapeHtml(opt.roomConfig || '')}</div>${site ? `<div class="btn-row"><a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site officiel ↗</a></div>` : ''}${renderRbThumbs(opt.attachments)}</div>`;
                  }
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
                  return `<div class="sub-card"><div class="sub-card-top"><strong>${escapeHtml(opt.name)}</strong><span class="badge badge-green">${escapeHtml(priceBadge)}</span></div><div class="muted">${escapeHtml(opt.type || '')} • ${escapeHtml(opt.roomConfig || '')}</div><div class="btn-row"><a href="${escapeHtml(hSearch.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Booking ↗</a><a href="${escapeHtml(hSearch.googleHotelsUrl)}" target="_blank" rel="noopener" class="mini-btn">Google Hotels ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>${site ? `<a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site ↗</a>` : ''}</div></div>`;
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

        const mapButtonsHtml = legDirectionsUrl
          ? `<div class="day-map-actions"><a href="${escapeHtml(legDirectionsUrl)}" target="_blank" rel="noopener" class="tap-btn tap-btn--gmaps">🧭 Itinéraire J${prevDay.dayNumber} → J${day.dayNumber} (Appli Google Maps) ↗</a><a href="${escapeHtml(gpsUrl)}" target="_blank" rel="noopener" class="tap-btn tap-btn--outline">📍 Lieu ↗</a></div>`
          : `<a href="${escapeHtml(gpsUrl)}" target="_blank" rel="noopener" class="tap-btn tap-btn--gmaps">📍 Ouvrir J${day.dayNumber} dans Google Maps ↗</a>`;

        return `
          <details class="card rb-day-card js-rb-day" data-day="${day.dayNumber}" data-search="${escapeHtml(searchText)}" ${dIdx === 0 ? 'open' : ''}>
            <summary class="rb-day-summary">
              <div class="day-head" style="margin:0;">
                <span class="day-badge" style="background:${dayColor};">J${day.dayNumber}</span>
                <div>
                  <div class="day-meta">${escapeHtml(day.locationName)}${dayDate ? ` • ${escapeHtml(dayDate)}` : ''} • ${escapeHtml(day.travelTime || 'Sur place')}</div>
                  <strong>${escapeHtml(day.title)}</strong>
                </div>
              </div>
              <span class="chev">▾</span>
            </summary>
            <div class="rb-day-body">
              <ul class="act-list">${actsHtml}</ul>
              ${day.logisticsTip ? `<div class="tip-box"><strong>💡 Logistique :</strong> ${escapeHtml(day.logisticsTip)}</div>` : ''}
              ${avoidHtml}${mealsDrawerHtml}${accomsDrawerHtml}
              ${mapButtonsHtml}
            </div>
          </details>
        `;
      })
      .join('');

    const stayHtml =
      days
        .map((day) => {
          const accoms = (day.accommodationOptions || []).filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0));
          const allAccomsCustom = accoms.length > 0 && accoms.every((a) => a.isUserCustom);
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
              ? `<div class="stay-group" data-stay-kind="accom"><div class="meal-kicker">🛏️ ${allAccomsCustom ? 'Votre hébergement choisi' : 'Hébergements'} (${escapeHtml(checkIn)} → ${escapeHtml(checkOut)})</div>${
                  allAccomsCustom
                    ? ''
                    : `<div class="btn-row"><a href="${escapeHtml(stageSearch.bookingUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--dark">Booking ↗</a><a href="${escapeHtml(stageSearch.googleHotelsUrl)}" target="_blank" rel="noopener" class="mini-btn">Google Hotels ↗</a><a href="${escapeHtml(stageSearch.airbnbUrl)}" target="_blank" rel="noopener" class="mini-btn mini-btn--coral">Airbnb ↗</a></div>`
                }${accoms
                  .map((opt) => {
                    const site = sanitizeExternalUrl(opt.websiteUrl);
                    const priceBadge =
                      opt.isUserCustom && !(opt.estimatedNightEur > 0)
                        ? 'Inclus / déjà réglé'
                        : `~${formatEur(opt.estimatedNightEur)}/nuit`;
                    if (opt.isUserCustom) {
                      return `<div class="sub-card"><div class="sub-card-top"><strong><span class="badge badge-green">✓ Votre choix</span> ${escapeHtml(opt.name)}</strong><span class="badge badge-green">${escapeHtml(priceBadge)}</span></div><div class="muted">${escapeHtml(opt.type || '')}${opt.roomConfig ? ` • ${escapeHtml(opt.roomConfig)}` : ''}</div>${site ? `<div class="btn-row"><a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site officiel ↗</a></div>` : ''}</div>`;
                    }
                    const rev = buildVerifiedReviewsLinks(opt.name, day.locationName, plan.destination, 'hotel');
                    return `<div class="sub-card"><div class="sub-card-top"><strong>${escapeHtml(opt.name)}</strong><span class="badge badge-green">${escapeHtml(priceBadge)}</span></div><div class="muted">${escapeHtml(opt.type || '')}</div><div class="btn-row"><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a>${site ? `<a href="${escapeHtml(site)}" target="_blank" rel="noopener" class="mini-btn">Site ↗</a>` : ''}</div></div>`;
                  })
                  .join('')}</div>`
              : '';
          const mealPart =
            lunch.length + dinner.length > 0
              ? `<div class="stay-group" data-stay-kind="resto" style="margin-top:8px;"><div class="meal-kicker">🍽️ Restaurants</div>${[...lunch.map((m) => ({ ...m, slot: 'Midi' })), ...dinner.map((m) => ({ ...m, slot: 'Soir' }))]
                  .map((m) => {
                    if (m.atAccommodation) {
                      const customSite = sanitizeExternalUrl(m.url);
                      return `<div class="sub-card"><div class="sub-card-top"><strong><span class="badge badge-green">✓ Votre choix</span> <span class="badge badge-ocean">🛏️ À l'hébergement</span> ${m.slot} — ${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || 'Inclus')}</span></div>${m.cuisine ? `<div class="muted">${escapeHtml(m.cuisine)}</div>` : ''}${customSite ? `<div class="btn-row"><a href="${escapeHtml(customSite)}" target="_blank" rel="noopener" class="mini-btn">Lien ↗</a></div>` : ''}</div>`;
                    }
                    const l = resolveRestaurantUrl(m.name, day.locationName, plan.destination, m.url);
                    const rev = buildVerifiedReviewsLinks(m.name, day.locationName, plan.destination, 'restaurant');
                    return `<div class="sub-card"><div class="sub-card-top"><strong>${m.isUserCustom ? '<span class="badge badge-green">✓ Votre choix</span> ' : ''}${m.slot} — ${escapeHtml(m.name)}</strong><span class="badge badge-amber">${escapeHtml(m.priceRangeEur || '')}</span></div><div class="muted">${escapeHtml(m.cuisine || '')}</div><div class="btn-row"><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">Voir le resto ↗</a><a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(rev.primaryLabel)} ↗</a></div></div>`;
                  })
                  .join('')}</div>`
              : '';
          return `<article class="card"><h3>Jour ${day.dayNumber} — ${escapeHtml(day.locationName)}</h3>${accomPart}${mealPart}</article>`;
        })
        .join('') || '<article class="card"><p class="muted">Aucun hébergement ni restaurant renseigné.</p></article>';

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
      const mLinksArr = Array.isArray(mLinks) ? mLinks : (mLinks?.links || []);
      flightHtml = `<article class="card"><h3>🚆 Liaison principale</h3><p class="muted">${escapeHtml(criteria.originLabel || criteria.originIata || '—')} → ${escapeHtml(criteria.arrivalCity || plan.destination)}</p><div class="btn-row">${mLinksArr.map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="mini-btn">${escapeHtml(l.label || l.name || 'Voir')} ↗</a>`).join('')}</div></article>`;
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

  const s = plan.seasonSummary || {};
  const r = plan.countryRisks || {};

  const initialNotes = (Array.isArray(personalNotes) ? personalNotes : []).map((n, idx) => {
    const cat = getPersonalNoteCategory(n.category);
    return {
      id: n.id || `pc_${idx}`,
      title: n.title || 'Note',
      detail: n.detail || '',
      category: cat.id,
      source: 'pc'
    };
  });

  const noteCategoriesList = PERSONAL_NOTE_CATEGORIES.map((c) => ({
    id: c.id,
    label: c.label,
    icon: c.icon,
    color: c.color
  }));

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

  const tripSlug = `${(plan.destination || 'voyage').toLowerCase().replace(/[^a-z0-9]/g, '')}_${(primaryCircuit.id || 'c1').replace(/[^a-z0-9]/g, '')}`;
  const notesStorageKey = `cap_escales_rb_notes_${tripSlug}`;
  const themeStorageKey = `cap_escales_rb_theme_${tripSlug}`;

  const mapDataJson = JSON.stringify(
    solutionsData.map((sd) => ({ days: sd.mapDays, gmapsFullUrl: sd.gmapsFullUrl }))
  ).replace(/</g, '\\u003c');
  const notesDataJson = JSON.stringify(initialNotes).replace(/</g, '\\u003c');
  const noteCatsJson = JSON.stringify(noteCategoriesList).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>Cap et Escales — ${escapeHtml(plan.destination)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css" crossorigin="" />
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
    .gmaps-hero-btn { display:flex; align-items:center; justify-content:center; gap:8px; width:100%; padding:11px 14px; border-radius:12px; background:linear-gradient(135deg,#1a73e8,#0b57d0); color:#fff; font-weight:800; font-size:0.88rem; text-decoration:none; box-shadow:0 3px 10px rgba(26,115,232,0.28); margin-bottom:10px; text-align:center; }
    .map-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
    .provider-switch { display:inline-flex; padding:3px; border-radius:999px; background:var(--bg); border:1px solid var(--border); gap:2px; }
    .provider-btn { border:none; background:none; color:var(--muted); font-size:0.75rem; font-weight:700; padding:5px 10px; border-radius:999px; cursor:pointer; }
    .provider-btn.active { background:var(--ocean); color:#fff; }
    #rbMapCanvas { width:100%; height:52vh; min-height:310px; max-height:520px; border-radius:12px; border:1px solid var(--border); z-index:1; }
    .day-strip { display:flex; gap:6px; overflow-x:auto; padding:4px 2px; scrollbar-width:none; }
    .day-chip { flex:0 0 auto; padding:6px 11px; border-radius:999px; background:var(--card); border:1px solid var(--border); color:var(--ocean-dark); font-weight:700; font-size:0.78rem; cursor:pointer; }
    .day-chip.active { background:var(--ocean); color:#fff; border-color:var(--ocean); }
    .search-box, .note-input, .note-select, .note-textarea { width:100%; padding:9px 12px; border-radius:10px; border:1px solid var(--border); background:var(--card); color:var(--text); font-size:0.86rem; font-family:inherit; }
    .rb-day-card { padding:0; overflow:hidden; }
    .rb-day-summary { list-style:none; cursor:pointer; padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .rb-day-summary::-webkit-details-marker { display:none; }
    .rb-day-card[open] .chev { transform:rotate(180deg); }
    .chev { font-size:0.85rem; color:var(--muted); transition:transform 0.16s ease; }
    .rb-day-body { padding:10px 14px 14px; border-top:1px solid var(--border); }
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
    .day-map-actions { display:flex; gap:8px; margin-top:10px; flex-wrap:wrap; }
    .day-map-actions .tap-btn--gmaps { flex:1 1 200px; margin-top:0; }
    .day-map-actions .tap-btn--outline { flex:0 0 auto; margin-top:0; padding:9px 14px; }
    .tap-btn { display:block; text-align:center; margin-top:10px; padding:9px 12px; border-radius:10px; font-weight:700; font-size:0.82rem; text-decoration:none; }
    .tap-btn--gmaps { background:#1a73e8; color:#fff; border:1px solid #1a73e8; }
    .tap-btn--outline { border:1px solid var(--ocean); color:var(--ocean-dark); }
    .sub-card { padding:9px 11px; border-radius:10px; border:1px solid var(--border); margin-top:6px; background:var(--card); }
    .sub-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .muted { font-size:0.79rem; color:var(--muted); line-height:1.4; }
    .btn-row { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
    .mini-btn { display:inline-flex; align-items:center; padding:5px 10px; border-radius:999px; background:rgba(11,110,153,0.1); color:var(--ocean-dark); text-decoration:none; font-size:0.75rem; font-weight:700; border:none; cursor:pointer; }
    .mini-btn--dark { background:#003580; color:#fff; }
    .mini-btn--coral { background:#e8565d; color:#fff; }
    .mini-btn--primary { background:var(--ocean); color:#fff; padding:8px 14px; font-size:0.8rem; }
    .mini-btn--danger { background:rgba(220,38,38,0.12); color:#c0392b; }
    .meal-kicker { font-size:0.76rem; font-weight:800; color:var(--amber); text-transform:uppercase; }
    .budget-hero { display:flex; flex-direction:column; gap:2px; padding:10px 12px; border-radius:10px; background:rgba(11,110,153,0.08); }
    .budget-hero strong { font-size:1.35rem; color:var(--ocean-dark); }
    .budget-hero span { font-size:0.78rem; color:var(--muted); }
    .bar-track { height:7px; border-radius:999px; background:var(--border); overflow:hidden; margin-top:4px; }
    .bar-fill { height:100%; border-radius:999px; }
    .rb-pin { width:26px; height:26px; border-radius:50%; color:#fff; border:2px solid #fff; box-shadow:0 2px 6px rgba(0,0,0,0.3); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:11px; }
    .note-form-grid { display:flex; flex-direction:column; gap:8px; margin-top:8px; }
    .note-card-head { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .note-empty { text-align:center; padding:18px 10px; color:var(--muted); font-size:0.84rem; }
    .bottom-nav { position:fixed; bottom:0; left:0; right:0; z-index:40; background:var(--card); border-top:1px solid var(--border); display:grid; grid-template-columns:repeat(6,1fr); padding:4px 2px calc(4px + env(safe-area-inset-bottom)); box-shadow:0 -2px 12px rgba(0,0,0,0.08); }
    .nav-btn { border:none; background:none; color:var(--muted); padding:6px 2px; display:flex; flex-direction:column; align-items:center; gap:2px; font-size:0.65rem; font-weight:700; cursor:pointer; border-radius:8px; }
    .nav-btn.active { color:var(--ocean); background:rgba(11,110,153,0.1); }
    .nav-ico { font-size:1.1rem; line-height:1; }
    .badge-time { background:rgba(2,132,199,0.15); color:var(--ocean-dark); }
    .rb-thumbs { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
    .rb-thumb-btn { border:1px solid var(--border); background:var(--card); border-radius:8px; padding:3px; display:inline-flex; flex-direction:column; align-items:center; gap:2px; cursor:pointer; color:var(--muted); font-size:0.65rem; font-weight:700; }
    .rb-thumb-btn img { width:56px; height:42px; object-fit:cover; border-radius:5px; display:block; }
    .rb-lightbox { position:fixed; inset:0; z-index:90; background:rgba(4,16,24,0.85); display:flex; flex-direction:column; align-items:center; justify-content:center; padding:16px; }
    .rb-lightbox[hidden] { display:none; }
    .rb-lightbox img { max-width:94vw; max-height:80vh; border-radius:10px; box-shadow:0 12px 32px rgba(0,0,0,0.45); background:#fff; }
    .rb-lightbox-caption { color:#fff; font-size:0.86rem; font-weight:700; margin-top:10px; text-align:center; }
  </style>
</head>
<body>
  <header class="top-bar">
    <div>
      <h1>${escapeHtml(plan.destination)} — ${escapeHtml(isMulti ? `${targetCircuits.length} solutions` : primaryCircuit.title)}</h1>
      <small>${escapeHtml(formatDateFr(criteria.startDate, true))} → ${escapeHtml(formatDateFr(criteria.endDate, true))} (${criteria.durationDays} j) • ${escapeHtml(travelers)} • ${escapeHtml(profileStr)}</small>
    </div>
    <button type="button" class="theme-toggle" id="rbThemeBtn">☀️ / 🌙</button>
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
    <!-- 1. CARTE GOOGLE MAPS + LANCEMENT APPLI SMARTPHONE -->
    <section id="rb-pane-map" class="tab-pane active">
      <article class="card">
        <a id="rbBtnGmapsFull" href="${escapeHtml(solutionsData[0]?.gmapsFullUrl || 'https://www.google.com/maps')}" target="_blank" rel="noopener" class="gmaps-hero-btn">
          <span>📍 Ouvrir l'itinéraire dans l'appli Google Maps ↗</span>
        </a>
        <div class="map-toolbar">
          <div class="provider-switch" role="group" aria-label="Vue Google Maps">
            <button type="button" class="provider-btn active" data-rb-gmap-layer="m">🗺️ Plan</button>
            <button type="button" class="provider-btn" data-rb-gmap-layer="y">🛰️ Satellite</button>
          </div>
          <button type="button" id="rbBtnRecenter" class="mini-btn">Recentrer la carte</button>
        </div>
        <div id="rbMapCanvas" aria-label="Carte Google Maps du circuit"></div>
        <div id="rbMapChips" style="margin-top:8px;">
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
    <section id="rb-pane-steps" class="tab-pane">
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="search" id="rbStepSearch" class="search-box" placeholder="Filtrer une étape, visite, restaurant ou hôtel…" />
        <button type="button" id="rbBtnToggleAll" class="mini-btn" style="white-space:nowrap;padding:9px 11px;">Tout déplier</button>
      </div>
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}><div class="day-strip" style="margin-bottom:8px;">${sd.dayJumpChips}</div>${sd.stepsHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 3. HÉBERGEMENTS & RESTAURANTS -->
    <section id="rb-pane-stay" class="tab-pane">
      <div class="day-strip">
        <button type="button" class="day-chip active js-rb-stay-filter" data-stay-filter="all">Tous</button>
        <button type="button" class="day-chip js-rb-stay-filter" data-stay-filter="accom">🛏️ Hébergements</button>
        <button type="button" class="day-chip js-rb-stay-filter" data-stay-filter="resto">🍽️ Restaurants</button>
      </div>
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.stayHtml}</div>`
        )
        .join('')}
    </section>

    <!-- 4. TRANSPORTS -->
    <section id="rb-pane-transport" class="tab-pane">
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

    <!-- 5. NOTES PERSONNELLES AUTONOMES -->
    <section id="rb-pane-notes" class="tab-pane">
      <article class="card">
        <div class="sub-card-top" style="align-items:center;">
          <h3>📝 Mes notes personnelles</h3>
          <button type="button" id="rbBtnCopyNotes" class="mini-btn">📋 Copier tout</button>
        </div>
        <p class="muted" style="margin:2px 0 8px;">Toutes vos notes exportées + vos ajouts enregistrés directement sur ce téléphone (hors connexion).</p>
        <div id="rbNotesFilterBar" class="day-strip" style="margin-bottom:8px;"></div>
        <div id="rbNotesList"></div>
      </article>

      <article class="card">
        <h3>➕ Ajouter une note sur le téléphone</h3>
        <form id="rbAddNoteForm" class="note-form-grid">
          <input type="text" id="rbNewNoteTitle" class="note-input" placeholder="Titre (ex : Code boîte à clés, Parking, Contact guide…)" required />
          <select id="rbNewNoteCategory" class="note-select">
            ${PERSONAL_NOTE_CATEGORIES.map((c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.label)}</option>`).join('')}
          </select>
          <textarea id="rbNewNoteDetail" class="note-textarea" rows="3" placeholder="Détail, numéro de réservation, adresse, rappel…"></textarea>
          <div style="display:flex;justify-content:flex-end;">
            <button type="submit" class="mini-btn mini-btn--primary">Enregistrer la note</button>
          </div>
        </form>
      </article>
    </section>

    <!-- 6. INFOS, BUDGET & SÉCURITÉ (sans checklist ni voyagistes) -->
    <section id="rb-pane-infos" class="tab-pane">
      ${solutionsData
        .map(
          (sd, idx) =>
            `<div class="sol-pane" data-sol-idx="${idx}" ${idx === 0 ? '' : 'hidden'}>${sd.budgetCardHtml}</div>`
        )
        .join('')}
      ${customBookingsHtml}
      ${(() => {
        const rbEvs = Array.isArray(plan.eventsAndFestivals) ? plan.eventsAndFestivals : [];
        const rbAdv = Array.isArray(plan.advanceBookingAlerts) ? plan.advanceBookingAlerts : [];
        const rbMaj = Array.isArray(plan.majorDisruptiveEvents) ? plan.majorDisruptiveEvents : [];
        if (rbEvs.length === 0 && rbAdv.length === 0 && rbMaj.length === 0) return '';
        return `<article class="card"><h3>🎉 Événements, Réservations &amp; Alertes</h3>${rbEvs
          .map((ev) => {
            const evUrl = sanitizeExternalUrl(ev.bookingUrl || ev.url);
            return `<div class="sub-card"><strong>${escapeHtml(ev.name || '')}</strong>${ev.priceEstimate ? ` <span class="muted">(${escapeHtml(ev.priceEstimate)})</span>` : ''}<div class="muted">${escapeHtml(ev.dates || '')}${ev.location ? ` • ${escapeHtml(ev.location)}` : ''}${ev.description ? ` — ${escapeHtml(ev.description)}` : ''}</div>${evUrl ? `<div style="margin-top:4px;"><a href="${escapeHtml(evUrl)}" target="_blank" rel="noopener" class="mini-btn">🎟️ Réserver ↗</a></div>` : ''}</div>`;
          })
          .join('')}${rbAdv
          .map((ab) => {
            const abUrl = sanitizeExternalUrl(ab.bookingUrl);
            return `<div class="sub-card" style="border-left:4px solid #c47d17;"><strong>⏳ ${escapeHtml(ab.name || '')} (${escapeHtml(ab.leadTime || 'Très en avance')})</strong><div class="muted">${escapeHtml(ab.location || '')}${ab.reason ? ` — ${escapeHtml(ab.reason)}` : ''}${ab.tip ? ` (${escapeHtml(ab.tip)})` : ''}</div>${abUrl ? `<div style="margin-top:4px;"><a href="${escapeHtml(abUrl)}" target="_blank" rel="noopener" class="mini-btn">🎟️ Billetterie officielle ↗</a></div>` : ''}</div>`;
          })
          .join('')}${rbMaj
          .map((m) => `<div class="sub-card" style="border-left:4px solid #c93b3b;"><strong>⚠️ ${escapeHtml(m.name || '')}</strong><div class="muted">${escapeHtml(m.dates || '')} • ${escapeHtml(m.impact || '')}${m.advice ? ` — ${escapeHtml(m.advice)}` : ''}</div></div>`)
          .join('')}</article>`;
      })()}
      <article class="card">
        <h3>☀️ Météo &amp; Risques pays</h3>
        <div class="muted"><strong>${escapeHtml(s.weatherAlertTitle || s.periodLabel || '')}</strong> (${escapeHtml(s.avgTempC || '—')}) • ${escapeHtml(adventureStr)} • ${escapeHtml(hikingLabelStr)}</div>
        <p class="muted">${escapeHtml(s.weatherAlertDetail || s.weatherSummary || '')}</p>
        <p class="muted"><strong>Sécurité :</strong> ${escapeHtml(r.summary || '')}</p>
        <a href="${escapeHtml(buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl))}" target="_blank" rel="noopener" class="mini-btn">France Diplomatie ↗</a>
      </article>
      <article class="card" style="border-left:4px solid #c47d17;">
        <h3>ℹ️ Avertissement — Contenus générés par IA</h3>
        <p class="muted">Les résultats proposés générés par IA sont fournis <strong>sans garantie</strong> et peuvent contenir des <strong>erreurs ou anomalies</strong>. Ils ne doivent être considérés que comme une <strong>aide à la préparation</strong> : vérifiez toujours les tarifs, horaires et conditions auprès des prestataires officiels.</p>
      </article>
      <div class="muted" style="text-align:center;padding:8px 0 4px;">Cap &amp; Escales — © 2026 Arnaud Donne</div>
    </section>
  </main>

  <nav class="bottom-nav" role="tablist" aria-label="Navigation Road Book">
    <button type="button" class="nav-btn active" data-pane="rb-pane-map"><span class="nav-ico">🗺️</span><span>Carte</span></button>
    <button type="button" class="nav-btn" data-pane="rb-pane-steps"><span class="nav-ico">📅</span><span>Étapes</span></button>
    <button type="button" class="nav-btn" data-pane="rb-pane-stay"><span class="nav-ico">🏨</span><span>Séjour</span></button>
    <button type="button" class="nav-btn" data-pane="rb-pane-transport"><span class="nav-ico">✈️</span><span>Transport</span></button>
    <button type="button" class="nav-btn" data-pane="rb-pane-notes"><span class="nav-ico">📝</span><span>Notes</span></button>
    <button type="button" class="nav-btn" data-pane="rb-pane-infos"><span class="nav-ico">ℹ️</span><span>Infos</span></button>
  </nav>

  <div id="rbLightbox" class="rb-lightbox" hidden>
    <img id="rbLightboxImg" src="" alt="Aperçu" />
    <div id="rbLightboxCaption" class="rb-lightbox-caption"></div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js" crossorigin=""><\/script>
  <script>
    (function(){
      var mapSolutions = ${mapDataJson};
      var pcNotes = ${notesDataJson};
      var noteCats = ${noteCatsJson};
      var notesStorageKey = ${JSON.stringify(notesStorageKey)};
      var themeStorageKey = ${JSON.stringify(themeStorageKey)};

      var activeSolIdx = 0;
      var activeLayerType = 'm';
      var map = null, googlePlanLayer = null, googleSatLayer = null, routeGroup = null, markerGroup = null, currentBounds = null;
      var markersByDay = {};

      function esc(str) {
        return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }

      function switchPane(paneId) {
        document.querySelectorAll('.nav-btn').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-pane') === paneId); });
        document.querySelectorAll('.tab-pane').forEach(function(p){ p.classList.toggle('active', p.id === paneId); });
        if (paneId === 'rb-pane-map' && map) {
          setTimeout(function(){ map.invalidateSize(); }, 80);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      document.querySelectorAll('.nav-btn').forEach(function(b){
        b.addEventListener('click', function(){ switchPane(b.getAttribute('data-pane')); });
      });

      try {
        var savedTheme = localStorage.getItem(themeStorageKey);
        if (savedTheme === 'dark' || savedTheme === 'light') {
          document.documentElement.setAttribute('data-theme', savedTheme);
        }
      } catch(e){}

      var themeBtn = document.querySelector('#rbThemeBtn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function(){
          var cur = document.documentElement.getAttribute('data-theme');
          var next = cur === 'dark' ? 'light' : 'dark';
          document.documentElement.setAttribute('data-theme', next);
          try { localStorage.setItem(themeStorageKey, next); } catch(e){}
        });
      }

      function initMap() {
        var canvas = document.querySelector('#rbMapCanvas');
        if (!canvas || typeof window.L === 'undefined') {
          if (canvas) canvas.innerHTML = '<div style="display:grid;place-items:center;height:100%;padding:20px;text-align:center;color:#566a78;">Carte hors connexion — utilisez le bouton « Ouvrir dans l&#39;appli Google Maps » ci-dessus ou consultez vos étapes, hébergements, transports et notes 100 % hors ligne.</div>';
          return false;
        }
        var L = window.L;
        canvas.innerHTML = '';
        map = L.map(canvas, { zoomControl: true }).setView([46.5, 2.5], 4);
        googlePlanLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19 });
        googleSatLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri', maxZoom: 18 });
        googlePlanLayer.addTo(map);
        routeGroup = L.layerGroup().addTo(map);
        markerGroup = L.layerGroup().addTo(map);
        renderMapSolution(activeSolIdx);
        setTimeout(function(){
          if (map) {
            map.invalidateSize();
            if (currentBounds) map.fitBounds(currentBounds, { padding: [28, 28], maxZoom: 11 });
          }
        }, 250);
        return true;
      }

      function renderMapSolution(solIdx) {
        var sol = mapSolutions[solIdx] || mapSolutions[0];
        var gmapsBtn = document.querySelector('#rbBtnGmapsFull');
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
            html: '<div class="rb-pin" style="background:' + d.color + ';">' + d.dayNumber + '</div>',
            iconSize: [26, 26],
            iconAnchor: [13, 13]
          });
          var acts = (d.topActs || []).map(function(a){ return '• ' + esc(a); }).join('<br>');
          var legLink = d.legRouteUrl
            ? '<a href="' + d.legRouteUrl + '" target="_blank" rel="noopener" style="font-size:11px;font-weight:700;color:#1a73e8;">🧭 Trajet J' + d.prevDayNumber + ' → J' + d.dayNumber + ' ↗</a>'
            : '';
          var pop = '<div style="min-width:200px;font-family:sans-serif;"><div style="font-size:11px;font-weight:700;color:' + d.color + ';">JOUR ' + d.dayNumber + ' • ' + esc(d.locationName) + '</div><div style="font-weight:700;font-size:13px;margin:2px 0;">' + esc(d.title) + '</div><div style="font-size:11.5px;color:#566a78;">' + esc(d.travelTime) + '</div>' + (acts ? '<div style="font-size:11px;margin-top:4px;">' + acts + '</div>' : '') + '<div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;"><a href="https://www.google.com/maps/search/?api=1&query=' + d.lat + ',' + d.lng + '" target="_blank" rel="noopener" style="font-size:11px;font-weight:700;color:#0b6e99;">📍 Voir le lieu ↗</a>' + legLink + '</div></div>';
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

      document.querySelectorAll('[data-rb-gmap-layer]').forEach(function(btn){
        btn.addEventListener('click', function(){
          activeLayerType = btn.getAttribute('data-rb-gmap-layer') || 'm';
          document.querySelectorAll('[data-rb-gmap-layer]').forEach(function(b){ b.classList.toggle('active', b === btn); });
          if (!map) return;
          if (activeLayerType === 'y') {
            if (map.hasLayer(googlePlanLayer)) map.removeLayer(googlePlanLayer);
            googleSatLayer.addTo(map);
          } else {
            if (map.hasLayer(googleSatLayer)) map.removeLayer(googleSatLayer);
            googlePlanLayer.addTo(map);
          }
        });
      });

      var recenterBtn = document.querySelector('#rbBtnRecenter');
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
          var inMap = !!btn.closest('#rb-pane-map');
          if (inMap && map && markersByDay[dayNum]) {
            var m = markersByDay[dayNum];
            map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 10), { duration: 0.5 });
            m.openPopup();
          } else {
            var card = document.querySelector('.sol-pane:not([hidden]) .js-rb-day[data-day="' + dayNum + '"]');
            if (card) { card.open = true; card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          }
        });
      });

      var searchInput = document.querySelector('#rbStepSearch');
      if (searchInput) {
        searchInput.addEventListener('input', function(){
          var q = (searchInput.value || '').trim().toLowerCase();
          document.querySelectorAll('.js-rb-day').forEach(function(card){
            var txt = card.getAttribute('data-search') || '';
            card.style.display = (!q || txt.indexOf(q) >= 0) ? '' : 'none';
          });
        });
      }

      var toggleAllBtn = document.querySelector('#rbBtnToggleAll');
      var allExpanded = false;
      if (toggleAllBtn) {
        toggleAllBtn.addEventListener('click', function(){
          allExpanded = !allExpanded;
          toggleAllBtn.textContent = allExpanded ? 'Tout replier' : 'Tout déplier';
          document.querySelectorAll('.sol-pane:not([hidden]) .js-rb-day').forEach(function(d){ d.open = allExpanded; });
        });
      }

      document.querySelectorAll('.js-rb-stay-filter').forEach(function(btn){
        btn.addEventListener('click', function(){
          var f = btn.getAttribute('data-stay-filter');
          document.querySelectorAll('.js-rb-stay-filter').forEach(function(b){ b.classList.toggle('active', b === btn); });
          document.querySelectorAll('.stay-group').forEach(function(g){
            g.style.display = (f === 'all' || g.getAttribute('data-stay-kind') === f) ? '' : 'none';
          });
        });
      });

      // Onglet Notes personnelles autonome (export PC + ajouts téléphone persistés localStorage)
      var activeNoteCat = 'all';
      function getCatMeta(catId) {
        for (var i = 0; i < noteCats.length; i++) {
          if (noteCats[i].id === catId) return noteCats[i];
        }
        return noteCats[noteCats.length - 1] || { id: 'autre', label: 'Note', icon: '📝', color: '#0b6e99' };
      }

      function loadPhoneNotesState() {
        try {
          var raw = JSON.parse(localStorage.getItem(notesStorageKey) || '{}');
          return {
            added: Array.isArray(raw.added) ? raw.added : [],
            hiddenPcIds: Array.isArray(raw.hiddenPcIds) ? raw.hiddenPcIds : []
          };
        } catch(e) {
          return { added: [], hiddenPcIds: [] };
        }
      }

      function savePhoneNotesState(st) {
        try { localStorage.setItem(notesStorageKey, JSON.stringify(st)); } catch(e){}
      }

      function getAllVisibleNotes() {
        var st = loadPhoneNotesState();
        var base = pcNotes.filter(function(n){ return st.hiddenPcIds.indexOf(n.id) === -1; });
        return st.added.concat(base);
      }

      function renderNotes() {
        var filterBar = document.querySelector('#rbNotesFilterBar');
        var listEl = document.querySelector('#rbNotesList');
        if (!filterBar || !listEl) return;
        var notes = getAllVisibleNotes();
        var counts = {};
        notes.forEach(function(n){
          var c = getCatMeta(n.category).id;
          counts[c] = (counts[c] || 0) + 1;
        });

        var filterBtns = '<button type="button" class="day-chip ' + (activeNoteCat === 'all' ? 'active' : '') + '" data-rb-note-cat="all">Toutes (' + notes.length + ')</button>';
        noteCats.forEach(function(c){
          var cnt = counts[c.id] || 0;
          if (cnt > 0) {
            filterBtns += '<button type="button" class="day-chip ' + (activeNoteCat === c.id ? 'active' : '') + '" data-rb-note-cat="' + esc(c.id) + '">' + c.icon + ' ' + esc(c.label) + ' (' + cnt + ')</button>';
          }
        });
        filterBar.innerHTML = filterBtns;
        filterBar.querySelectorAll('[data-rb-note-cat]').forEach(function(b){
          b.addEventListener('click', function(){
            activeNoteCat = b.getAttribute('data-rb-note-cat') || 'all';
            renderNotes();
          });
        });

        var filtered = activeNoteCat === 'all'
          ? notes
          : notes.filter(function(n){ return getCatMeta(n.category).id === activeNoteCat; });

        if (filtered.length === 0) {
          listEl.innerHTML = '<div class="note-empty">Aucune note dans cette catégorie. Ajoutez-en une ci-dessous !</div>';
          return;
        }

        listEl.innerHTML = filtered.map(function(n){
          var cat = getCatMeta(n.category);
          var phoneTag = n.source === 'phone' ? ' <span class="badge badge-ocean">Téléphone</span>' : '';
          return '<div class="sub-card" style="border-left:4px solid ' + cat.color + ';"><div class="note-card-head"><div><div style="font-size:0.74rem;font-weight:700;color:' + cat.color + ';">' + cat.icon + ' ' + esc(cat.label) + phoneTag + '</div><strong>' + esc(n.title) + '</strong></div><button type="button" class="mini-btn mini-btn--danger js-rb-del-note" data-note-id="' + esc(n.id) + '" data-note-source="' + esc(n.source || 'pc') + '" title="Supprimer">✕</button></div>' + (n.detail ? '<div class="muted" style="white-space:pre-wrap;margin-top:4px;">' + esc(n.detail) + '</div>' : '') + '</div>';
        }).join('');

        listEl.querySelectorAll('.js-rb-del-note').forEach(function(btn){
          btn.addEventListener('click', function(){
            var id = btn.getAttribute('data-note-id');
            var src = btn.getAttribute('data-note-source');
            var st = loadPhoneNotesState();
            if (src === 'phone') {
              st.added = st.added.filter(function(x){ return x.id !== id; });
            } else if (st.hiddenPcIds.indexOf(id) === -1) {
              st.hiddenPcIds.push(id);
            }
            savePhoneNotesState(st);
            renderNotes();
          });
        });
      }

      var addNoteForm = document.querySelector('#rbAddNoteForm');
      if (addNoteForm) {
        addNoteForm.addEventListener('submit', function(e){
          e.preventDefault();
          var titleEl = document.querySelector('#rbNewNoteTitle');
          var catEl = document.querySelector('#rbNewNoteCategory');
          var detailEl = document.querySelector('#rbNewNoteDetail');
          var title = (titleEl && titleEl.value || '').trim();
          if (!title) return;
          var st = loadPhoneNotesState();
          st.added.unshift({
            id: 'ph_' + Date.now(),
            title: title,
            category: (catEl && catEl.value) || 'autre',
            detail: (detailEl && detailEl.value || '').trim(),
            source: 'phone'
          });
          savePhoneNotesState(st);
          if (titleEl) titleEl.value = '';
          if (detailEl) detailEl.value = '';
          activeNoteCat = 'all';
          renderNotes();
        });
      }

      var copyNotesBtn = document.querySelector('#rbBtnCopyNotes');
      if (copyNotesBtn) {
        copyNotesBtn.addEventListener('click', function(){
          var all = getAllVisibleNotes();
          var txt = all.map(function(n){
            var c = getCatMeta(n.category);
            return '[' + c.label + '] ' + n.title + (n.detail ? '\\n' + n.detail : '');
          }).join('\\n\\n');
          if (navigator.clipboard && txt) {
            navigator.clipboard.writeText(txt).then(function(){
              copyNotesBtn.textContent = '✓ Copié !';
              setTimeout(function(){ copyNotesBtn.textContent = '📋 Copier tout'; }, 1600);
            }).catch(function(){});
          }
        });
      }

      try { renderNotes(); } catch(e) {}
      try {
        var rbLightbox = document.querySelector('#rbLightbox');
        var rbLightboxImg = document.querySelector('#rbLightboxImg');
        var rbLightboxCap = document.querySelector('#rbLightboxCaption');
        document.querySelectorAll('.js-rb-thumb').forEach(function(btn){
          btn.addEventListener('click', function(){
            if (!rbLightbox || !rbLightboxImg) return;
            rbLightboxImg.src = btn.getAttribute('data-src') || '';
            if (rbLightboxCap) rbLightboxCap.textContent = btn.getAttribute('data-name') || '';
            rbLightbox.hidden = false;
          });
        });
        if (rbLightbox) {
          rbLightbox.addEventListener('click', function(){ rbLightbox.hidden = true; });
        }
      } catch(e) {}
      try {
        var mapReady = initMap();
        if (!mapReady && typeof window.L === 'undefined') {
          var fallbackScript = document.createElement('script');
          fallbackScript.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
          fallbackScript.onload = function(){ try { initMap(); } catch(err){} };
          document.head.appendChild(fallbackScript);
        }
      } catch(e) {}
    })();
  <\/script>
</body>
</html>`;
}

/**
 * Déclenche le téléchargement local du Road Book Smartphone (.html).
 */
export function downloadMobileRoadbookHtml(htmlString, destination, circuitTitle, { allCount = 0, startDate = '' } = {}) {
  const fileName = buildRoadbookFileName(destination, circuitTitle, allCount, startDate);
  const blob = new Blob([htmlString], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
