/**
 * Utilitaires de formatage (dates FR, devises, distances, sécurité XSS).
 */

const EUR_FORMATTER = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0
});

const DATE_LONG_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});

const DATE_SHORT_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

/**
 * Échappe les caractères spéciaux HTML pour prévenir toute injection XSS lors du rendu DOM.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formate un montant entier en euros (ex: 4 520 €).
 */
export function formatEur(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  return EUR_FORMATTER.format(Math.round(num));
}

/**
 * Formate une date ISO (YYYY-MM-DD) en français lisible.
 */
export function formatDateFr(isoDate, short = false) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return short ? DATE_SHORT_FORMATTER.format(dateObj) : DATE_LONG_FORMATTER.format(dateObj);
}

/**
 * Ajoute N jours à une date ISO (YYYY-MM-DD) et retourne une date ISO.
 */
export function addDaysToIso(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + Number(days));
  return toIsoDate(dt);
}

/**
 * Calcule le nombre de jours entre deux dates ISO.
 */
export function diffDaysIso(startIso, endIso) {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

/**
 * Convertit un objet Date local en chaîne YYYY-MM-DD.
 */
export function toIsoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Résumé lisible du groupe de voyageurs.
 */
export function formatTravelersSummary(adults, childrenAges = []) {
  const parts = [`${adults} adulte${adults > 1 ? 's' : ''}`];
  if (childrenAges.length > 0) {
    const agesLabel = childrenAges.map((a) => `${a} ans`).join(', ');
    parts.push(`${childrenAges.length} enfant${childrenAges.length > 1 ? 's' : ''} (${agesLabel})`);
  }
  return parts.join(' • ');
}

/**
 * Catégorise l'âge d'un enfant selon les règles aériennes standard.
 */
export function getChildFlightCategory(age) {
  if (age < 2) return 'Bébé (< 2 ans)';
  if (age < 12) return 'Enfant (2–11 ans)';
  return 'Ado (12–17 ans)';
}

/**
 * Normalise une chaîne pour les recherches insensibles aux accents/majuscules.
 */
export function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Compresse un fichier image (photo ou plan) en Data URL JPEG redimensionnée
 * pour préserver la fluidité de localStorage et des exports Road Book.
 */
export function compressImageFileToDataUrl(file, maxDim = 1280, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('Fichier image invalide.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) {
        reject(new Error('Image vide.'));
        return;
      }
      if (file.type === 'image/svg+xml') {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 0;
          const h = img.naturalHeight || img.height || 0;
          if (!w || !h) {
            resolve(rawDataUrl);
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed && compressed.startsWith('data:image/') ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
