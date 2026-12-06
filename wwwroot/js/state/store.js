/**
 * Store centralisé léger avec persistance localStorage :
 *  - Paramètres locaux (assistant IA web préféré, connecteurs vols temps réel SerpApi / Duffel)
 *  - Voyages sauvegardés localement
 *  - État courant de la session (plan actif, circuit sélectionné, checklist)
 */

import { addDaysToIso } from '../utils/formatters.js';
import { validateAndNormalizePlan } from '../utils/validators.js';

const STORAGE_KEYS = {
  SETTINGS: 'cap_escales_settings_v1',
  SAVED_TRIPS: 'cap_escales_saved_trips_v1',
  SEARCH_HISTORY: 'cap_escales_search_history_v1'
};

const MAX_HISTORY_ITEMS = 30;

export const WEB_AI_ASSISTANTS = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    url: 'https://gemini.google.com/app',
    tagline: 'Gratuit ou Google AI Pro',
    generationStatusGuide: {
      inProgress: "Texte qui s'écrit en direct (ou indicateur « Réflexion… » / « Raisonnement… ») et bouton carré Arrêter la réponse (■) visible à droite de la zone de saisie.",
      done: "Le bouton carré (■) redevient l'icône d'envoi / micro et la barre d'icônes (👍 / 👎 / Copier 📋) apparaît tout en bas du message."
    }
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT (OpenAI)',
    shortName: 'ChatGPT',
    url: 'https://chatgpt.com/',
    tagline: 'Gratuit ou ChatGPT Plus',
    generationStatusGuide: {
      inProgress: "Point qui pulse en bout de texte (ou mention « Réflexion en cours… ») et bouton rond avec carré Arrêter (■) dans la barre d'envoi.",
      done: "Le bouton carré (■) redevient la flèche d'envoi (↑) et l'icône Copier (📋) apparaît sous la réponse."
    }
  },
  {
    id: 'claude',
    name: 'Claude (Anthropic)',
    shortName: 'Claude',
    url: 'https://claude.ai/new',
    tagline: 'Gratuit ou Claude Pro',
    generationStatusGuide: {
      inProgress: "Icône astérisque orange animée, texte qui défile en continu et bouton Arrêter (■) visible à droite du champ de saisie.",
      done: "L'animation s'arrête, le bouton (■) disparaît et les boutons Copier / Réessayer s'affichent en bas du message."
    }
  },
  {
    id: 'mistral',
    name: 'Le Chat (Mistral AI)',
    shortName: 'Le Chat (Mistral)',
    url: 'https://chat.mistral.ai/chat',
    tagline: 'IA française • Gratuit ou Pro',
    generationStatusGuide: {
      inProgress: "Curseur actif en bout de texte qui s'écrit en direct et bouton Arrêter (■) affiché dans la barre de saisie en bas.",
      done: "Le curseur disparaît, le bouton d'envoi redevient disponible et l'icône Copier (📋) s'affiche sous la réponse."
    }
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    shortName: 'Perplexity',
    url: 'https://www.perplexity.ai/',
    tagline: 'Recherche web en direct',
    generationStatusGuide: {
      inProgress: "Indicateur d'étapes animé (« Recherche… », « Rédaction… ») et bouton Arrêter (■) actif dans la barre du bas.",
      done: "Les sources et la barre d'actions (Copier 📋, Partager, Réécrire) apparaissent sous la réponse complète."
    }
  },
  {
    id: 'copilot',
    name: 'Microsoft Copilot',
    shortName: 'Copilot',
    url: 'https://copilot.microsoft.com/',
    tagline: 'Compte Microsoft gratuit',
    generationStatusGuide: {
      inProgress: "Animation de saisie en cours, texte qui apparaît progressivement et bouton Arrêter la réponse (■) visible près de la zone de saisie.",
      done: "Le bouton Arrêter disparaît et les icônes Copier (📋) / J'aime s'affichent en bas de la bulle."
    }
  }
];

export function getWebAiAssistant(id) {
  return WEB_AI_ASSISTANTS.find((a) => a.id === id) || WEB_AI_ASSISTANTS[0];
}

export const PERSONAL_NOTE_CATEGORIES = [
  { id: 'reservation', label: 'Réservation & Billets', icon: '🎫', color: '#0b6e99' },
  { id: 'hebergement', label: 'Hébergement & Accès', icon: '🛏️', color: '#1f8a70' },
  { id: 'transport', label: 'Vols & Transports', icon: '✈️', color: '#0284c7' },
  { id: 'restaurant', label: 'Restauration & Sorties', icon: '🍽️', color: '#d97706' },
  { id: 'visite', label: 'Visites & Activités', icon: '🗺️', color: '#7c3aed' },
  { id: 'contact', label: 'Contacts & Urgences', icon: '📞', color: '#dc2626' },
  { id: 'budget', label: 'Budget & Paiements', icon: '💶', color: '#059669' },
  { id: 'autre', label: 'Mémo / Autre', icon: '📌', color: '#64748b' }
];

export function getPersonalNoteCategory(categoryId) {
  return PERSONAL_NOTE_CATEGORIES.find((c) => c.id === categoryId) || PERSONAL_NOTE_CATEGORIES[PERSONAL_NOTE_CATEGORIES.length - 1];
}

const DEFAULT_SETTINGS = {
  theme: 'system', // 'system' | 'light' | 'dark'
  preferredWebAi: 'gemini', // 'gemini' | 'chatgpt' | 'claude' | 'mistral' | 'perplexity' | 'copilot'
  flightApiProvider: 'serpapi', // 'serpapi' | 'duffel'
  serpApiKey: '',
  duffelToken: '',
  lastSaveDirectory: '',
  defaultBaseDirectory: '',
  firstLaunchFolderPrompted: false,
  headerTopHidden: false,
  headerTopAutoHide: false,
  savePromptAndJsonWithTrip: false
};

export function normalizeTimeInput(val) {
  const raw = String(val || '').trim();
  const match = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function parseTimeToMinutes(hhmm) {
  const norm = normalizeTimeInput(hhmm);
  if (!norm) return null;
  const [h, m] = norm.split(':').map(Number);
  return h * 60 + m;
}

export function extractMinutesFromActivityText(text) {
  const str = String(text || '').trim();
  if (!str) return null;
  const match = str.match(/\b([01]?\d|2[0-3])\s*[hH:]\s*([0-5]\d)?\b/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = match[2] !== undefined ? Number(match[2]) : 0;
  if (!Number.isFinite(h) || h < 0 || h > 23) return null;
  return h * 60 + (Number.isFinite(m) ? m : 0);
}

export function formatTimeFr(hhmm) {
  const norm = normalizeTimeInput(hhmm);
  if (!norm) return '';
  return norm.replace(':', 'h');
}

export function formatBookingTimeLabel(booking) {
  if (!booking || booking.type === 'avoid') return '';
  const start = normalizeTimeInput(booking.startTime);
  const end = normalizeTimeInput(booking.endTime);
  if (booking.type === 'accommodation') {
    return start ? `Arrivée ${formatTimeFr(start)}` : '';
  }
  if (start && end) return `${formatTimeFr(start)} – ${formatTimeFr(end)}`;
  if (start) return formatTimeFr(start);
  if (end) return `Jusqu'à ${formatTimeFr(end)}`;
  return '';
}

export function sanitizeBookingAttachments(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/'))
    .slice(0, 4)
    .map((item, idx) => ({
      id: String(item.id || `att_${Date.now()}_${idx}`),
      name: String(item.name || `Image ${idx + 1}`).trim().slice(0, 80),
      kind: item.kind === 'plan' ? 'plan' : 'photo',
      dataUrl: item.dataUrl
    }));
}

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

class AppStore {
  constructor() {
    const storedSettings = safeReadJson(STORAGE_KEYS.SETTINGS, {});
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...storedSettings
    };

    this.savedTrips = safeReadJson(STORAGE_KEYS.SAVED_TRIPS, []);
    if (!Array.isArray(this.savedTrips)) this.savedTrips = [];
    this.savedTrips.forEach((t) => {
      if (t && (t.plan || t.criteria)) {
        t.title = this.buildGlobalTripTitle(t.plan, t.criteria);
      }
    });

    this.searchHistory = safeReadJson(STORAGE_KEYS.SEARCH_HISTORY, []);
    if (!Array.isArray(this.searchHistory)) this.searchHistory = [];
    // Rétrocompatibilité des anciens historiques enregistrés avec sourceMode='gemini'
    this.searchHistory.forEach((h) => {
      if (h && h.sourceMode === 'gemini') {
        h.sourceMode = 'gemini-web';
      }
    });

    // État de la génération courante
    this.currentTripId = null;
    this.criteria = null;
    this.plan = null;
    this.selectedCircuitId = null;
    this.sourceMode = 'demo'; // 'demo' | 'gemini-web' | 'json-import'
    this.activeTab = 'circuits'; // 'circuits' | 'flights' | 'tours' | 'summary'
    this.activeDayNumber = 1;
    this.expandedDays = new Set([1]);
    this.planningUndoStack = [];
    this.expandAllDays = false;
    this.itineraryViewMode = 'simple'; // 'simple' | 'detailed'
    this.activeTransportSubTab = 'primary';
    this.planningUndoStack = []; // 'primary' | 'secondary'
    this.activeSummaryView = 'exports'; // 'exports' | 'budget' | 'checklist' | 'notes'
    this.activeCustomizeSubTab = 'bookings'; // 'bookings' | 'planning'
    this.planningUndoStack = [];
    this.checklistState = {};
    this.customChecklistItems = [];
    this.personalNotes = [];
    this.customBookings = [];
    this.activeNoteCategoryFilter = 'all';
    this.exportScope = 'current'; // 'current' | 'all'
    this.lastSavedFilePath = '';
    this.forceRoundTripPreview = false;
    this.flightStopsFilter = 'any'; // 'any' | 'direct' | 'one_stop' | 'two_plus_stops'
    this.flightCabinClass = 'economy'; // 'economy' | 'premium_economy' | 'business' | 'first'
    this.activeDepartureIata = null;
    this.organizedBudgetFilters = ['eco', 'mid', 'comfort', 'luxury', 'quote'];
    this.organizedOriginFilter = 'all';
    this.organizedFormatFilter = 'all';
    this.liveFlightsCache = {};
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    // Si un chiffreur DPAPI hôte est enregistré, chiffre les clés API avant écriture dans localStorage
    if (typeof this._dpapiProtectFn === 'function') {
      this._persistSettingsProtectedAsync();
      return;
    }
    safeWriteJson(STORAGE_KEYS.SETTINGS, this.settings);
  }

  /**
   * Initialise le chiffrement DPAPI (Windows CurrentUser) pour les clés API SerpApi / Duffel,
   * déchiffre les valeurs existantes et migre automatiquement les anciennes clés en clair.
   */
  async initHostDpapiAsync(protectFn, unprotectFn) {
    this._dpapiProtectFn = typeof protectFn === 'function' ? protectFn : null;
    this._dpapiUnprotectFn = typeof unprotectFn === 'function' ? unprotectFn : null;
    if (!this._dpapiProtectFn || !this._dpapiUnprotectFn) return;

    let needsMigration = false;
    for (const keyName of ['serpApiKey', 'duffelToken']) {
      const val = String(this.settings[keyName] || '');
      if (!val) continue;
      if (val.startsWith('dpapi:')) {
        try {
          const plain = await this._dpapiUnprotectFn(val);
          if (typeof plain === 'string') {
            this.settings[keyName] = plain;
          }
        } catch {
          // Conserve la valeur brute si le déchiffrement échoue (ex. changement de session)
        }
      } else {
        needsMigration = true;
      }
    }

    if (needsMigration) {
      await this._persistSettingsProtectedAsync();
    }
  }

  async _persistSettingsProtectedAsync() {
    const toStore = { ...this.settings };
    if (typeof this._dpapiProtectFn === 'function') {
      for (const keyName of ['serpApiKey', 'duffelToken']) {
        const val = String(toStore[keyName] || '').trim();
        if (val && !val.startsWith('dpapi:')) {
          try {
            const cipher = await this._dpapiProtectFn(val);
            if (typeof cipher === 'string' && cipher.startsWith('dpapi:')) {
              toStore[keyName] = cipher;
            }
          } catch {
            // Repli silencieux sur l'écriture standard si l'hôte ne répond pas
          }
        }
      }
    }
    safeWriteJson(STORAGE_KEYS.SETTINGS, toStore);
  }

  clearApiKeys() {
    this.settings = {
      ...this.settings,
      serpApiKey: '',
      duffelToken: ''
    };
    safeWriteJson(STORAGE_KEYS.SETTINGS, this.settings);
  }

  setActivePlan({
    criteria,
    plan,
    sourceMode,
    selectedCircuitId = null,
    tripId = null,
    checklistState = {},
    customChecklistItems = [],
    personalNotes = [],
    customBookings = [],
    lastAiPrompt = '',
    lastAiRawJson = ''
  }) {
    this.currentTripId = tripId;
    this.criteria = criteria;
    this.plan = plan;
    this.sourceMode = sourceMode;
    this.selectedCircuitId = selectedCircuitId || plan?.circuits?.[0]?.id || null;
    this.activeDayNumber = 1;
    this.expandedDays = new Set([1]);
    this.planningUndoStack = [];
    this.expandAllDays = false;
    this.activeTransportSubTab = 'primary';
    this.planningUndoStack = [];
    this.checklistState = { ...checklistState };
    this.customChecklistItems = [...customChecklistItems];
    this.personalNotes = Array.isArray(personalNotes) ? structuredClone(personalNotes) : [];
    this.customBookings = Array.isArray(customBookings) ? structuredClone(customBookings) : [];
    this.lastAiPrompt = String(lastAiPrompt || '');
    this.lastAiRawJson = String(lastAiRawJson || '');
    this.activeNoteCategoryFilter = 'all';
    this.exportScope = 'current';
    this.lastSavedFilePath = '';
    this.forceRoundTripPreview = criteria?.returnAirportMode === 'same';
    this.flightStopsFilter = criteria?.flightStopsFilter || 'any';
    this.flightCabinClass = criteria?.flightCabinClass || 'economy';
    this.activeDepartureIata = criteria?.originIata || null;
    this.organizedBudgetFilters =
      Array.isArray(criteria?.organizedBudgetScales) && criteria.organizedBudgetScales.length > 0
        ? [...criteria.organizedBudgetScales]
        : ['eco', 'mid', 'comfort', 'luxury', 'quote'];
    this.organizedOriginFilter = 'all';
    this.organizedFormatFilter = 'all';
    this.liveFlightsCache = {};
    this.syncCustomBookingsToActiveCircuit();
  }

  clearActivePlan() {
    this.currentTripId = null;
    this.criteria = null;
    this.plan = null;
    this.selectedCircuitId = null;
    this.sourceMode = 'demo';
    this.activeTab = 'prepare';
    this.activeDayNumber = 1;
    this.expandedDays = new Set([1]);
    this.planningUndoStack = [];
    this.expandAllDays = false;
    this.activeTransportSubTab = 'primary';
    this.planningUndoStack = [];
    this.checklistState = {};
    this.customChecklistItems = [];
    this.personalNotes = [];
    this.customBookings = [];
    this.lastAiPrompt = '';
    this.lastAiRawJson = '';
    this.activeNoteCategoryFilter = 'all';
    this.exportScope = 'current';
    this.lastSavedFilePath = '';
    this.liveFlightsCache = {};
  }

  getSelectedCircuit() {
    if (!this.plan?.circuits?.length) return null;
    return (
      this.plan.circuits.find((c) => c.id === this.selectedCircuitId) ||
      this.plan.circuits[0]
    );
  }

  getPreferredSaveDirectory() {
    const baseDir = String(this.settings?.defaultBaseDirectory || '').trim();
    if (baseDir) return baseDir;
    return String(this.settings?.lastSaveDirectory || '').trim();
  }

  selectCircuit(circuitId) {
    if (!this.plan?.circuits?.some((c) => c.id === circuitId)) return;
    this.selectedCircuitId = circuitId;
    this.activeDayNumber = 1;
    this.expandedDays = new Set([1]);
    this.planningUndoStack = [];
    this.forceRoundTripPreview = this.criteria?.returnAirportMode === 'same';
    this.syncCustomBookingsToActiveCircuit();
  }

  mergeOrganizedTours(newTours = []) {
    if (!this.plan || !Array.isArray(newTours) || newTours.length === 0) {
      return { addedCount: 0, totalCount: this.plan?.organizedToursComparison?.length || 0 };
    }
    const existing = Array.isArray(this.plan.organizedToursComparison)
      ? [...this.plan.organizedToursComparison]
      : [];
    const seenUrls = new Set(existing.map((t) => String(t.url || '').trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean));
    const seenKeys = new Set(
      existing.map((t) => `${String(t.operatorName || '').trim().toLowerCase()}||${String(t.tourTitle || '').trim().toLowerCase()}`)
    );

    let addedCount = 0;
    newTours.forEach((t) => {
      if (!t || !t.operatorName || !t.tourTitle) return;
      const urlKey = String(t.url || '').trim().replace(/\/+$/, '').toLowerCase();
      const titleKey = `${String(t.operatorName || '').trim().toLowerCase()}||${String(t.tourTitle || '').trim().toLowerCase()}`;
      if ((urlKey && seenUrls.has(urlKey)) || seenKeys.has(titleKey)) return;
      if (urlKey) seenUrls.add(urlKey);
      seenKeys.add(titleKey);
      existing.push(t);
      addedCount += 1;
    });

    this.plan.organizedToursComparison = existing;
    this.syncCurrentTripIfSaved();
    return { addedCount, totalCount: existing.length };
  }

  toggleChecklistItem(itemKey) {
    this.checklistState[itemKey] = !this.checklistState[itemKey];
    this.syncCurrentTripIfSaved();
  }

  addCustomChecklistItem(text) {
    const clean = text.trim();
    if (!clean) return false;
    this.customChecklistItems.push(clean);
    this.syncCurrentTripIfSaved();
    return true;
  }

  updateCustomChecklistItem(customIndex, newText) {
    const clean = String(newText || '').trim();
    if (!clean || customIndex < 0 || customIndex >= this.customChecklistItems.length) return false;
    const genCatCount = (this.plan?.checklist || []).length;
    const oldText = this.customChecklistItems[customIndex];
    const oldKey = `${genCatCount}:${customIndex}:${oldText}`;
    const newKey = `${genCatCount}:${customIndex}:${clean}`;
    if (Object.prototype.hasOwnProperty.call(this.checklistState, oldKey)) {
      const wasChecked = Boolean(this.checklistState[oldKey]);
      delete this.checklistState[oldKey];
      this.checklistState[newKey] = wasChecked;
    }
    this.customChecklistItems[customIndex] = clean;
    this.syncCurrentTripIfSaved();
    return true;
  }

  removeCustomChecklistItem(customIndex) {
    if (customIndex < 0 || customIndex >= this.customChecklistItems.length) return false;
    const genCatCount = (this.plan?.checklist || []).length;
    const prevChecked = this.customChecklistItems.map((text, idx) =>
      Boolean(this.checklistState[`${genCatCount}:${idx}:${text}`])
    );
    Object.keys(this.checklistState).forEach((k) => {
      if (k.startsWith(`${genCatCount}:`)) {
        delete this.checklistState[k];
      }
    });
    this.customChecklistItems.splice(customIndex, 1);
    prevChecked.splice(customIndex, 1);
    this.customChecklistItems.forEach((text, newIdx) => {
      if (prevChecked[newIdx]) {
        this.checklistState[`${genCatCount}:${newIdx}:${text}`] = true;
      }
    });
    this.syncCurrentTripIfSaved();
    return true;
  }

  addPersonalNote(title, detail, category = 'autre') {
    const cleanTitle = String(title || '').trim();
    const cleanDetail = String(detail || '').trim();
    if (!cleanTitle && !cleanDetail) return null;
    const note = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle || 'Note sans titre',
      detail: cleanDetail,
      category: getPersonalNoteCategory(category).id,
      updatedAt: new Date().toISOString()
    };
    this.personalNotes.push(note);
    this.syncCurrentTripIfSaved();
    return note;
  }

  updatePersonalNote(noteId, title, detail, category = null) {
    const idx = this.personalNotes.findIndex((n) => n.id === noteId);
    if (idx < 0) return false;
    const cleanTitle = String(title || '').trim();
    const cleanDetail = String(detail || '').trim();
    if (!cleanTitle && !cleanDetail) return false;
    this.personalNotes[idx] = {
      ...this.personalNotes[idx],
      title: cleanTitle || 'Note sans titre',
      detail: cleanDetail,
      category: getPersonalNoteCategory(category || this.personalNotes[idx].category).id,
      updatedAt: new Date().toISOString()
    };
    this.syncCurrentTripIfSaved();
    return true;
  }

  removePersonalNote(noteId) {
    const prevLen = this.personalNotes.length;
    this.personalNotes = this.personalNotes.filter((n) => n.id !== noteId);
    if (this.personalNotes.length === prevLen) return false;
    this.syncCurrentTripIfSaved();
    return true;
  }

  addCustomBooking({
    type = 'accommodation',
    dayNumber = 1,
    nights = 1,
    mealSlot = 'dinner',
    atAccommodation = false,
    name = '',
    priceEur = 0,
    priceMode = 'total',
    replaceSuggested = true,
    addressOrNote = '',
    url = '',
    startTime = '',
    endTime = '',
    attachments = []
  }) {
    const validTypes = ['accommodation', 'restaurant', 'visit_idea', 'activity', 'avoid'];
    const validType = validTypes.includes(type) ? type : 'accommodation';
    const isAtAccom = validType === 'restaurant' && Boolean(atAccommodation);
    const isAvoid = validType === 'avoid';
    const parsedDay = Math.max(1, Number(dayNumber) || 1);
    let cleanName = String(name || '').trim();
    if (!cleanName && isAtAccom) {
      const matchingAccom = this.customBookings.find(
        (b) =>
          b.type === 'accommodation' &&
          parsedDay >= b.dayNumber &&
          parsedDay < b.dayNumber + Math.max(1, Number(b.nights) || 1)
      );
      cleanName = matchingAccom ? `Repas à l'hébergement (${matchingAccom.name})` : 'Repas pris à l\'hébergement';
    }
    if (!cleanName) return null;
    const cleanStartTime = isAvoid ? '' : normalizeTimeInput(startTime);
    const cleanEndTime = isAvoid || validType === 'accommodation' ? '' : normalizeTimeInput(endTime);
    const booking = {
      id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: validType,
      dayNumber: parsedDay,
      nights: validType === 'accommodation' ? Math.max(1, Math.min(30, Number(nights) || 1)) : 1,
      mealSlot: validType === 'restaurant' ? (mealSlot === 'lunch' ? 'lunch' : 'dinner') : '',
      atAccommodation: isAtAccom,
      name: cleanName,
      priceEur: isAvoid ? 0 : Math.max(0, Number(priceEur) || 0),
      priceMode: validType === 'accommodation' ? 'per_night' : (priceMode === 'per_person' ? 'per_person' : 'total'),
      replaceSuggested: isAvoid ? false : Boolean(replaceSuggested),
      addressOrNote: String(addressOrNote || '').trim(),
      url: String(url || '').trim(),
      startTime: cleanStartTime,
      endTime: cleanEndTime,
      attachments: sanitizeBookingAttachments(attachments),
      updatedAt: new Date().toISOString()
    };
    this.customBookings.push(booking);
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return booking;
  }

  updateCustomBooking(bookingId, patch) {
    const idx = this.customBookings.findIndex((b) => b.id === bookingId);
    if (idx < 0) return false;
    const prev = this.customBookings[idx];
    const validTypes = ['accommodation', 'restaurant', 'visit_idea', 'activity', 'avoid'];
    const nextType = validTypes.includes(patch?.type) ? patch.type : prev.type;
    const isAvoid = nextType === 'avoid';
    const isAtAccom =
      nextType === 'restaurant'
        ? (patch?.atAccommodation !== undefined ? Boolean(patch.atAccommodation) : Boolean(prev.atAccommodation))
        : false;
    const parsedDay = Math.max(1, Number(patch?.dayNumber ?? prev.dayNumber) || 1);
    let cleanName = String(patch?.name !== undefined ? patch.name : prev.name).trim();
    if (!cleanName && isAtAccom) {
      const matchingAccom = this.customBookings.find(
        (b) =>
          b.type === 'accommodation' &&
          parsedDay >= b.dayNumber &&
          parsedDay < b.dayNumber + Math.max(1, Number(b.nights) || 1)
      );
      cleanName = matchingAccom ? `Repas à l'hébergement (${matchingAccom.name})` : 'Repas pris à l\'hébergement';
    }
    if (!cleanName) return false;
    const nextStartTime = isAvoid
      ? ''
      : normalizeTimeInput(patch?.startTime !== undefined ? patch.startTime : prev.startTime);
    const nextEndTime =
      isAvoid || nextType === 'accommodation'
        ? ''
        : normalizeTimeInput(patch?.endTime !== undefined ? patch.endTime : prev.endTime);
    const nextAttachments = sanitizeBookingAttachments(
      patch?.attachments !== undefined ? patch.attachments : prev.attachments
    );
    this.customBookings[idx] = {
      ...prev,
      type: nextType,
      dayNumber: parsedDay,
      nights: nextType === 'accommodation' ? Math.max(1, Math.min(30, Number(patch?.nights ?? prev.nights) || 1)) : 1,
      mealSlot: nextType === 'restaurant' ? ((patch?.mealSlot ?? prev.mealSlot) === 'lunch' ? 'lunch' : 'dinner') : '',
      atAccommodation: isAtAccom,
      name: cleanName,
      priceEur: isAvoid ? 0 : Math.max(0, Number(patch?.priceEur ?? prev.priceEur) || 0),
      priceMode: nextType === 'accommodation' ? 'per_night' : ((patch?.priceMode ?? prev.priceMode) === 'per_person' ? 'per_person' : 'total'),
      replaceSuggested: isAvoid ? false : (patch?.replaceSuggested !== undefined ? Boolean(patch.replaceSuggested) : prev.replaceSuggested),
      addressOrNote: String(patch?.addressOrNote !== undefined ? patch.addressOrNote : prev.addressOrNote).trim(),
      url: String(patch?.url !== undefined ? patch.url : prev.url).trim(),
      startTime: nextStartTime,
      endTime: nextEndTime,
      attachments: nextAttachments,
      updatedAt: new Date().toISOString()
    };
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return true;
  }

  removeCustomBooking(bookingId) {
    const prevLen = this.customBookings.length;
    this.customBookings = this.customBookings.filter((b) => b.id !== bookingId);
    if (this.customBookings.length === prevLen) return false;
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return true;
  }

  getCustomBookingsSummary(circuit = this.getSelectedCircuit()) {
    const totalTravelers = Math.max(1, (this.criteria?.adults || 2) + (this.criteria?.childrenAges?.length || 0));
    let accommodationTotal = 0;
    let restaurantTotal = 0;
    let activityTotal = 0;
    this.customBookings.forEach((bk) => {
      if (bk.type === 'avoid') return;
      if (bk.type === 'accommodation') {
        accommodationTotal += Math.max(0, Number(bk.priceEur) || 0) * Math.max(1, Number(bk.nights) || 1);
      } else {
        const mult = bk.priceMode === 'per_person' ? totalTravelers : 1;
        const cost = Math.max(0, Number(bk.priceEur) || 0) * mult;
        if (bk.type === 'restaurant') restaurantTotal += cost;
        else activityTotal += cost;
      }
    });
    const baseTotal = Number(circuit?._baseBudgetEstimateEur?.grandTotal ?? circuit?.budgetEstimateEur?.grandTotal ?? 0);
    const currentTotal = Number(circuit?.budgetEstimateEur?.grandTotal ?? 0);
    return {
      count: this.customBookings.length,
      accommodationTotal: Math.round(accommodationTotal),
      restaurantTotal: Math.round(restaurantTotal),
      activityTotal: Math.round(activityTotal),
      totalCustomEur: Math.round(accommodationTotal + restaurantTotal + activityTotal),
      deltaVsBaseEur: Math.round(currentTotal - baseTotal)
    };
  }

  syncCustomBookingsToActiveCircuit() {
    const circuit = this.getSelectedCircuit();
    if (!circuit || !Array.isArray(circuit.days)) return;

    if (!circuit._baseBudgetEstimateEur && circuit.budgetEstimateEur) {
      circuit._baseBudgetEstimateEur = structuredClone(circuit.budgetEstimateEur);
    }

    // Sauvegarde réversible des suggestions d'origine et restauration propre avant ré-application
    circuit.days.forEach((day) => {
      if (!Array.isArray(day._baseAccommodationOptions)) {
        day._baseAccommodationOptions = structuredClone(
          (day.accommodationOptions || []).filter((o) => !(o && o.isUserCustom))
        );
      }
      if (!day._baseMeals) {
        day._baseMeals = {
          lunch: structuredClone((day.meals?.lunch || []).filter((m) => !(m && m.isUserCustom))),
          dinner: structuredClone((day.meals?.dinner || []).filter((m) => !(m && m.isUserCustom)))
        };
      }
      if (!Array.isArray(day._baseActivities)) {
        day._baseActivities = structuredClone(
          (day.activities || []).filter((a) => !(a && typeof a === 'object' && a.isUserCustom))
        );
      }
      if (!Array.isArray(day._baseToAvoid)) {
        day._baseToAvoid = structuredClone(
          (day.toAvoid || []).filter((x) => !(x && x.isUserCustom))
        );
      }

      day.accommodationOptions = structuredClone(day._baseAccommodationOptions);
      day.meals = {
        lunch: structuredClone(day._baseMeals.lunch || []),
        dinner: structuredClone(day._baseMeals.dinner || [])
      };
      day.activities = structuredClone(day._baseActivities);
      day.toAvoid = structuredClone(day._baseToAvoid);
    });

    const base = circuit._baseBudgetEstimateEur || circuit.budgetEstimateEur;
    if (!base) return;

    const totalTravelers = Math.max(1, (this.criteria?.adults || 2) + (this.criteria?.childrenAges?.length || 0));
    const totalNights = Math.max(1, circuit.days.length - 1);
    const avgAiNight = (Number(base.accommodationTotal) || 0) / totalNights;
    const avgAiDayActFood = (Number(base.activitiesAndFoodTotal) || 0) / Math.max(1, circuit.days.length);

    let accomDelta = 0;
    let actFoodDelta = 0;
    const replacedAccomDays = new Set();
    const replacedMealSlots = new Set();
    const customActivityQueueByDay = new Map();
    const pushDayActivity = (dayNumber, actItem, sortMinutes) => {
      if (!customActivityQueueByDay.has(dayNumber)) {
        customActivityQueueByDay.set(dayNumber, []);
      }
      customActivityQueueByDay.get(dayNumber).push({ actItem, sortMinutes });
    };

    this.customBookings.forEach((bk) => {
      const timeLabel = formatBookingTimeLabel(bk);
      const attachments = sanitizeBookingAttachments(bk.attachments);
      const startMinutes = parseTimeToMinutes(bk.startTime);

      if (bk.type === 'accommodation') {
        const nights = Math.max(1, Number(bk.nights) || 1);
        const nightPrice = Math.max(0, Number(bk.priceEur) || 0);
        for (let offset = 0; offset < nights; offset += 1) {
          const targetDay = circuit.days.find((d) => d.dayNumber === bk.dayNumber + offset);
          if (targetDay) {
            if (!replacedAccomDays.has(targetDay.dayNumber)) {
              targetDay.accommodationOptions = [];
              replacedAccomDays.add(targetDay.dayNumber);
            }
            targetDay.accommodationOptions.push({
              name: bk.name,
              type: 'Votre hébergement',
              roomConfig: bk.addressOrNote || 'Choix personnel',
              estimatedNightEur: nightPrice,
              websiteUrl: bk.url || '',
              note: 'Ajouté par vous',
              startTime: bk.startTime || '',
              timeLabel: offset === 0 ? timeLabel : '',
              attachments: offset === 0 ? attachments : [],
              isUserCustom: true,
              customBookingId: bk.id
            });
            if (offset === 0 && startMinutes !== null) {
              pushDayActivity(
                targetDay.dayNumber,
                {
                  title: `🛏️ Arrivée hébergement — ${bk.name}`,
                  isPaid: false,
                  isMajorExpense: false,
                  estimatedPricePerPersonEur: 0,
                  providerName: 'Votre hébergement',
                  providerUrl: bk.url || '',
                  note: bk.addressOrNote || '',
                  startTime: bk.startTime || '',
                  endTime: '',
                  timeLabel,
                  attachments,
                  isUserCustom: true,
                  isScheduleMarker: true,
                  markerKind: 'accommodation',
                  customBookingId: bk.id
                },
                startMinutes
              );
            }
          }
        }
        const totalBk = nightPrice * nights;
        accomDelta += bk.replaceSuggested ? (totalBk - avgAiNight * nights) : totalBk;
      } else if (bk.type === 'restaurant') {
        const targetDay = circuit.days.find((d) => d.dayNumber === bk.dayNumber);
        const totalBk = bk.priceMode === 'per_person' ? (Number(bk.priceEur) || 0) * totalTravelers : (Number(bk.priceEur) || 0);
        if (targetDay) {
          if (!targetDay.meals) targetDay.meals = { lunch: [], dinner: [] };
          const slot = bk.mealSlot === 'lunch' ? 'lunch' : 'dinner';
          const slotKey = `${targetDay.dayNumber}:${slot}`;
          if (!replacedMealSlots.has(slotKey)) {
            targetDay.meals[slot] = [];
            replacedMealSlots.add(slotKey);
          }
          const isAtAccom = Boolean(bk.atAccommodation);
          targetDay.meals[slot].push({
            name: bk.name,
            cuisine: isAtAccom
              ? (bk.addressOrNote ? `Repas pris à l'hébergement — ${bk.addressOrNote}` : 'Repas pris à l\'hébergement')
              : (bk.addressOrNote || 'Votre restaurant choisi'),
            priceRangeEur: totalBk > 0 ? `${Math.round(totalBk)} € (groupe)` : (isAtAccom ? 'Inclus / à l\'hébergement' : 'Choix personnel'),
            url: bk.url || '',
            atAccommodation: isAtAccom,
            startTime: bk.startTime || '',
            endTime: bk.endTime || '',
            timeLabel,
            attachments,
            isUserCustom: true,
            customBookingId: bk.id
          });
          if (startMinutes !== null) {
            pushDayActivity(
              targetDay.dayNumber,
              {
                title: `🍽️ ${slot === 'lunch' ? 'Déjeuner' : 'Dîner'} — ${bk.name}`,
                isPaid: false,
                isMajorExpense: false,
                estimatedPricePerPersonEur: 0,
                providerName: isAtAccom ? 'Repas à l\'hébergement' : 'Votre restaurant',
                providerUrl: bk.url || '',
                note: bk.addressOrNote || '',
                startTime: bk.startTime || '',
                endTime: bk.endTime || '',
                timeLabel,
                attachments,
                isUserCustom: true,
                isScheduleMarker: true,
                markerKind: 'restaurant',
                customBookingId: bk.id
              },
              startMinutes
            );
          }
        }
        const estAiMeal = avgAiDayActFood * 0.32;
        actFoodDelta += bk.replaceSuggested ? (totalBk - estAiMeal) : totalBk;
      } else if (bk.type === 'activity' || bk.type === 'visit_idea') {
        const targetDay = circuit.days.find((d) => d.dayNumber === bk.dayNumber);
        const totalBk = bk.priceMode === 'per_person' ? (Number(bk.priceEur) || 0) * totalTravelers : (Number(bk.priceEur) || 0);
        const perPers = totalTravelers > 0 ? Math.round(totalBk / totalTravelers) : Math.round(totalBk);
        const isIdea = bk.type === 'visit_idea';
        if (targetDay) {
          pushDayActivity(
            targetDay.dayNumber,
            {
              title: bk.name,
              isPaid: totalBk > 0,
              isMajorExpense: totalBk >= 150,
              estimatedPricePerPersonEur: perPers,
              providerName: isIdea ? (bk.url ? 'Lien personnel' : 'Votre idée de visite') : 'Votre sortie / réservation',
              providerUrl: bk.url || '',
              note: bk.addressOrNote || (isIdea ? 'Idée de visite ajoutée par vous' : 'Ajouté par vous'),
              startTime: bk.startTime || '',
              endTime: bk.endTime || '',
              timeLabel,
              attachments,
              isUserCustom: true,
              isVisitIdea: isIdea,
              customBookingId: bk.id
            },
            startMinutes
          );
        }
        const estAiAct = avgAiDayActFood * 0.35;
        if (totalBk > 0) {
          actFoodDelta += bk.replaceSuggested ? (totalBk - estAiAct) : totalBk;
        }
      } else if (bk.type === 'avoid') {
        const targetDay = circuit.days.find((d) => d.dayNumber === bk.dayNumber);
        if (targetDay) {
          if (!Array.isArray(targetDay.toAvoid)) targetDay.toAvoid = [];
          targetDay.toAvoid.unshift({
            name: bk.name,
            category: 'visite',
            rating: '',
            reason: bk.addressOrNote || 'Signalé par vous',
            betterAlternative: '',
            attachments,
            isUserCustom: true,
            customBookingId: bk.id
          });
        }
      }
    });

    // Intercalation chronologique dans day.activities si la journée détaillée propose des horaires
    circuit.days.forEach((day) => {
      const queue = customActivityQueueByDay.get(day.dayNumber);
      if (!queue || queue.length === 0) return;
      const baseActs = Array.isArray(day.activities) ? day.activities : [];
      const dayHasScheduleTimes = baseActs.some((a) => {
        const txt = typeof a === 'string' ? a : a?.title;
        return extractMinutesFromActivityText(txt) !== null;
      });

      const untimed = queue
        .filter((q) => q.sortMinutes === null && !q.actItem.isScheduleMarker)
        .map((q) => q.actItem);
      const timed = queue
        .filter((q) => q.sortMinutes !== null)
        .sort((a, b) => a.sortMinutes - b.sortMinutes);

      if (!dayHasScheduleTimes || timed.length === 0) {
        // Sur les journées sans horaires détaillés, on garde les activités/visites perso en tête (sans dupliquer les marqueurs resto/hôtel)
        const nonMarkers = timed.filter((q) => !q.actItem.isScheduleMarker).map((q) => q.actItem);
        day.activities = [...untimed, ...nonMarkers, ...baseActs];
        return;
      }

      const merged = [...untimed, ...baseActs];
      const getItemMinutes = (item) => {
        if (!item) return null;
        if (typeof item === 'object' && item.startTime) {
          const m = parseTimeToMinutes(item.startTime);
          if (m !== null) return m;
        }
        const title = typeof item === 'string' ? item : item.title;
        return extractMinutesFromActivityText(title);
      };

      timed.forEach(({ actItem, sortMinutes }) => {
        let insertIdx = merged.length;
        for (let i = 0; i < merged.length; i += 1) {
          const m = getItemMinutes(merged[i]);
          if (m !== null && m > sortMinutes) {
            insertIdx = i;
            break;
          }
        }
        merged.splice(insertIdx, 0, actItem);
      });
      day.activities = merged;
    });

    const nextAccom = Math.max(0, Math.round((Number(base.accommodationTotal) || 0) + accomDelta));
    const nextActFood = Math.max(0, Math.round((Number(base.activitiesAndFoodTotal) || 0) + actFoodDelta));
    const flightsTot = Number(base.flightsTotal) || 0;
    const localTransTot = Number(base.localTransportTotal) || 0;

    circuit.budgetEstimateEur = {
      ...base,
      flightsTotal: flightsTot,
      accommodationTotal: nextAccom,
      localTransportTotal: localTransTot,
      activitiesAndFoodTotal: nextActFood,
      grandTotal: flightsTot + nextAccom + localTransTot + nextActFood
    };
  }

  /**
   * Construit le titre global du voyage (destination + durée + nombre de solutions, sans figer un seul circuit).
   */
  buildGlobalTripTitle(plan = this.plan, criteria = this.criteria) {
    const dest = String(plan?.destination || criteria?.destination || 'Voyage').trim();
    const days = Number(criteria?.durationDays) || plan?.circuits?.[0]?.days?.length || 0;
    const count = Array.isArray(plan?.circuits) ? plan.circuits.length : 1;
    const meta = [];
    if (days > 0) meta.push(`${days} j`);
    if (count > 1) meta.push(`${count} voyages`);
    return meta.length > 0 ? `${dest} (${meta.join(' • ')})` : dest;
  }

  /**
   * Sauvegarde le voyage courant dans localStorage (crée ou met à jour).
   * Retourne { entry, persisted, sizeWarning, estimatedBytes } pour éviter toute perte silencieuse.
   */
  saveCurrentTrip() {
    if (!this.plan || !this.criteria) {
      return { entry: null, persisted: false, sizeWarning: false, estimatedBytes: 0 };
    }
    const id = this.currentTripId || `trip_${Date.now()}`;

    const entry = {
      id,
      savedAt: new Date().toISOString(),
      title: this.buildGlobalTripTitle(),
      criteria: structuredClone(this.criteria),
      plan: structuredClone(this.plan),
      sourceMode: this.sourceMode,
      selectedCircuitId: this.selectedCircuitId,
      checklistState: { ...this.checklistState },
      customChecklistItems: [...this.customChecklistItems],
      personalNotes: structuredClone(this.personalNotes),
      customBookings: structuredClone(this.customBookings),
      lastAiPrompt: this.lastAiPrompt || '',
      lastAiRawJson: this.lastAiRawJson || ''
    };

    // Mesure la taille sérialisée (les pièces jointes images en data URL peuvent dépasser le quota localStorage)
    const serialized = JSON.stringify(entry);
    const estimatedBytes = serialized.length * 2;
    const sizeWarning = estimatedBytes > 4 * 1024 * 1024;

    const prevSavedTrips = [...this.savedTrips];
    const existingIdx = this.savedTrips.findIndex((t) => t.id === id);
    if (existingIdx >= 0) {
      this.savedTrips[existingIdx] = entry;
    } else {
      this.savedTrips.unshift(entry);
    }

    const persisted = safeWriteJson(STORAGE_KEYS.SAVED_TRIPS, this.savedTrips);
    if (!persisted) {
      // Restaure la liste précédente et ne marque pas le voyage comme sauvegardé
      this.savedTrips = prevSavedTrips;
      return { entry: null, persisted: false, sizeWarning, estimatedBytes };
    }

    this.currentTripId = id;
    return { entry, persisted: true, sizeWarning, estimatedBytes };
  }

  /**
   * Prépare le contenu complet du voyage courant pour l'enregistrement dans un fichier (.capescales).
   */
  buildCurrentTripFilePayload() {
    if (!this.plan || !this.criteria) return null;
    return {
      app: 'Cap & Escales',
      formatVersion: 1,
      savedAt: new Date().toISOString(),
      title: this.buildGlobalTripTitle(),
      criteria: structuredClone(this.criteria),
      plan: structuredClone(this.plan),
      sourceMode: this.sourceMode,
      selectedCircuitId: this.selectedCircuitId,
      checklistState: { ...this.checklistState },
      customChecklistItems: [...this.customChecklistItems],
      personalNotes: structuredClone(this.personalNotes),
      customBookings: structuredClone(this.customBookings),
      lastAiPrompt: this.lastAiPrompt || '',
      lastAiRawJson: this.lastAiRawJson || ''
    };
  }

  /**
   * Analyse et valide un fichier voyage (.capescales ou .json) chargé depuis le disque.
   */
  parseTripFileContent(rawText) {
    let parsed = null;
    try {
      parsed = JSON.parse(String(rawText || ''));
    } catch {
      throw new Error('Ce fichier ne contient pas de voyage Cap & Escales valide.');
    }

    const rawPlan = parsed?.plan && Array.isArray(parsed.plan?.circuits)
      ? parsed.plan
      : (Array.isArray(parsed?.circuits) ? parsed : null);

    if (!rawPlan || !Array.isArray(rawPlan.circuits) || rawPlan.circuits.length === 0) {
      throw new Error('Ce fichier ne contient pas de voyage Cap & Escales valide.');
    }

    // Valide et normalise la structure du plan importé pour rejeter les fichiers corrompus ou incomplets
    let plan;
    try {
      plan = validateAndNormalizePlan(rawPlan);
    } catch {
      throw new Error('Ce fichier ne contient pas de voyage Cap & Escales valide.');
    }

    const selectedId = parsed?.selectedCircuitId || plan.circuits[0]?.id || null;

    return {
      title: parsed?.title || this.buildGlobalTripTitle(plan, parsed?.criteria || null),
      criteria: parsed?.criteria || null,
      plan,
      sourceMode: parsed?.sourceMode || 'json-import',
      selectedCircuitId: selectedId,
      checklistState: parsed?.checklistState && typeof parsed.checklistState === 'object' ? parsed.checklistState : {},
      customChecklistItems: Array.isArray(parsed?.customChecklistItems) ? parsed.customChecklistItems : [],
      personalNotes: Array.isArray(parsed?.personalNotes) ? parsed.personalNotes : [],
      customBookings: Array.isArray(parsed?.customBookings) ? parsed.customBookings : [],
      lastAiPrompt: String(parsed?.lastAiPrompt || ''),
      lastAiRawJson: String(parsed?.lastAiRawJson || '')
    };
  }

  syncCurrentTripIfSaved() {
    if (!this.currentTripId) return true;
    const idx = this.savedTrips.findIndex((t) => t.id === this.currentTripId);
    if (idx < 0) return false;
    const prevEntry = this.savedTrips[idx];
    const updated = { ...prevEntry };
    if (this.criteria) updated.criteria = structuredClone(this.criteria);
    if (this.plan) {
      updated.plan = structuredClone(this.plan);
      updated.title = this.buildGlobalTripTitle();
    }
    updated.checklistState = { ...this.checklistState };
    updated.customChecklistItems = [...this.customChecklistItems];
    updated.personalNotes = structuredClone(this.personalNotes);
    updated.customBookings = structuredClone(this.customBookings);
    updated.selectedCircuitId = this.selectedCircuitId;
    this.savedTrips[idx] = updated;
    const ok = safeWriteJson(STORAGE_KEYS.SAVED_TRIPS, this.savedTrips);
    if (!ok) {
      // Restaure l'entrée précédente en cas de saturation du localStorage
      this.savedTrips[idx] = prevEntry;
    }
    return ok;
  }

  /**
   * Recalcule localement les critères (dates, durée, voyageurs, départ) sans regénérer le JSON complet.
   * Adapte automatiquement les dates, le budget estimé et le nombre de jours des circuits.
   */
  applyLocalCriteriaAdjustment({ startDate, durationDays, adults, childrenAges, originIata, originLabel }) {
    if (!this.criteria || !this.plan) return { seasonShifted: false };

    const prevCriteria = structuredClone(this.criteria);
    const prevTravelers = Math.max(1, (prevCriteria.adults || 1) + (prevCriteria.childrenAges?.length || 0));
    const prevDuration = Math.max(1, Number(prevCriteria.durationDays) || 10);

    const nextStart = startDate || prevCriteria.startDate;
    const nextDuration = Math.max(2, Math.min(45, Number(durationDays) || prevDuration));
    const nextEnd = addDaysToIso(nextStart, nextDuration);
    const nextAdults = Math.max(1, Math.min(10, Number(adults) || prevCriteria.adults || 2));
    const nextChildren = Array.isArray(childrenAges) ? childrenAges : prevCriteria.childrenAges || [];
    const nextTravelers = Math.max(1, nextAdults + nextChildren.length);

    // Détecte si le mois change de plus d'un mois (risque de changement de saisonnalité météo)
    const prevMonth = prevCriteria.startDate ? Number(prevCriteria.startDate.slice(5, 7)) : null;
    const nextMonth = nextStart ? Number(nextStart.slice(5, 7)) : null;
    let monthDiff = 0;
    if (prevMonth && nextMonth) {
      const rawDiff = Math.abs(nextMonth - prevMonth);
      monthDiff = Math.min(rawDiff, 12 - rawDiff);
    }
    const seasonShifted = monthDiff >= 2;

    this.criteria = {
      ...prevCriteria,
      startDate: nextStart,
      endDate: nextEnd,
      durationDays: nextDuration,
      adults: nextAdults,
      childrenAges: nextChildren,
      originIata: originIata ? originIata.toUpperCase() : prevCriteria.originIata,
      originLabel: originLabel !== undefined ? originLabel : prevCriteria.originLabel
    };

    if (originIata) {
      this.activeDepartureIata = originIata.toUpperCase();
    }

    const paxRatio = nextTravelers / prevTravelers;
    const dayRatio = nextDuration / prevDuration;

    // Ajuste les budgets et le nombre de jours de chaque circuit sans regénérer via l'IA
    (this.plan.circuits || []).forEach((circuit) => {
      if (circuit.budgetEstimateEur) {
        const b = circuit._baseBudgetEstimateEur || circuit.budgetEstimateEur;
        b.flightsTotal = Math.round((Number(b.flightsTotal) || 0) * paxRatio);
        b.accommodationTotal = Math.round((Number(b.accommodationTotal) || 0) * dayRatio * Math.max(0.75, Math.sqrt(paxRatio)));
        b.localTransportTotal = Math.round((Number(b.localTransportTotal) || 0) * dayRatio);
        b.activitiesAndFoodTotal = Math.round((Number(b.activitiesAndFoodTotal) || 0) * paxRatio * dayRatio);
        b.grandTotal = b.flightsTotal + b.accommodationTotal + b.localTransportTotal + b.activitiesAndFoodTotal;
        circuit._baseBudgetEstimateEur = structuredClone(b);
        circuit.budgetEstimateEur = structuredClone(b);
      }

      if (Array.isArray(circuit.days) && circuit.days.length > 0 && nextDuration !== circuit.days.length) {
        this._adjustCircuitDaysLength(circuit, nextDuration);
      }
    });

    // Vide le cache temps réel des vols (dates/passagers/départ modifiés)
    this.liveFlightsCache = {};
    this.activeDayNumber = Math.min(this.activeDayNumber, nextDuration);
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();

    return {
      seasonShifted,
      durationChanged: nextDuration !== prevDuration,
      travelersChanged: nextTravelers !== prevTravelers,
      datesChanged: nextStart !== prevCriteria.startDate || nextEnd !== prevCriteria.endDate
    };
  }

  /**
   * Adapte localement la liste des jours d'un circuit à une nouvelle durée cible
   * (en insérant des journées libres sur l'étape avant-dernière ou en condensant les étapes intermédiaires).
   */
  _adjustCircuitDaysLength(circuit, targetDays) {
    const days = circuit.days;
    if (!Array.isArray(days) || days.length === 0) return;

    while (days.length < targetDays) {
      // Insère une journée supplémentaire sur l'avant-dernière étape (ou la dernière si 1 jour)
      const insertAfterIdx = Math.max(0, days.length - 2);
      const base = days[insertAfterIdx];
      const extraDay = {
        dayNumber: insertAfterIdx + 2,
        title: `Journée libre & découverte approfondie — ${base.locationName}`,
        locationName: base.locationName,
        coordinates: base.coordinates ? { ...base.coordinates } : { lat: 0, lng: 0 },
        travelTime: 'Sur place (~0–30 km)',
        activities: [
          {
            title: `Exploration libre autour de ${base.locationName} (balades, détente, marchés ou excursion optionnelle)`,
            isPaid: false,
            isMajorExpense: false,
            estimatedPricePerPersonEur: 0,
            providerName: '',
            providerUrl: '',
            note: 'Journée ajoutée localement sans regénération complète'
          }
        ],
        meals: base.meals ? structuredClone(base.meals) : { lunch: [], dinner: [] },
        logisticsTip: `Nuit supplémentaire sur place à ${base.locationName} : idéal pour ralentir le rythme sans changer d'hébergement.`,
        accommodationOptions: base.accommodationOptions ? structuredClone(base.accommodationOptions) : []
      };
      days.splice(insertAfterIdx + 1, 0, extraDay);
    }

    while (days.length > targetDays && days.length > 2) {
      // Retire l'avant-dernière étape pour préserver le départ (J1) et le retour (dernier jour)
      days.splice(days.length - 2, 1);
    }

    days.forEach((d, i) => {
      d.dayNumber = i + 1;
    });
  }

  /**
   * Ajoute localement +1 nuit sur l'étape du jour sélectionné (circuit actif).
   */
  pushPlanningSnapshot(actionLabel = 'Modification du planning') {
    const circuit = this.getSelectedCircuit();
    if (!circuit || !this.criteria) return;
    this.planningUndoStack.push({
      label: actionLabel,
      circuitId: circuit.id,
      days: structuredClone(circuit.days || []),
      budgetEstimateEur: circuit.budgetEstimateEur ? structuredClone(circuit.budgetEstimateEur) : null,
      baseBudgetEstimateEur: circuit._baseBudgetEstimateEur ? structuredClone(circuit._baseBudgetEstimateEur) : null,
      durationDays: this.criteria.durationDays,
      startDate: this.criteria.startDate,
      endDate: this.criteria.endDate,
      activeDayNumber: this.activeDayNumber
    });
    if (this.planningUndoStack.length > 15) {
      this.planningUndoStack.shift();
    }
  }

  undoLastPlanningChange() {
    if (!Array.isArray(this.planningUndoStack) || this.planningUndoStack.length === 0) return null;
    const snap = this.planningUndoStack.pop();
    const circuit = this.plan?.circuits?.find((c) => c.id === snap.circuitId) || this.getSelectedCircuit();
    if (!circuit || !this.criteria) return null;
    circuit.days = snap.days;
    if (snap.budgetEstimateEur) circuit.budgetEstimateEur = snap.budgetEstimateEur;
    if (snap.baseBudgetEstimateEur) circuit._baseBudgetEstimateEur = snap.baseBudgetEstimateEur;
    this.criteria.durationDays = snap.durationDays;
    this.criteria.startDate = snap.startDate;
    this.criteria.endDate = snap.endDate;
    this.activeDayNumber = snap.activeDayNumber || 1;
    this.liveFlightsCache = {};
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return snap.label;
  }

  duplicateDayOnPlace(dayNumber) {
    const circuit = this.getSelectedCircuit();
    if (!circuit || !Array.isArray(circuit.days) || !this.criteria) return false;
    const idx = circuit.days.findIndex((d) => d.dayNumber === dayNumber);
    if (idx < 0) return false;
    this.pushPlanningSnapshot(`Suppression du Jour ${dayNumber}`);
    this.pushPlanningSnapshot(`+1 nuit après le Jour ${dayNumber}`);

    const base = circuit.days[idx];
    const newDay = {
      dayNumber: dayNumber + 1,
      title: `Journée supplémentaire sur place — ${base.locationName}`,
      locationName: base.locationName,
      coordinates: base.coordinates ? { ...base.coordinates } : { lat: 0, lng: 0 },
      travelTime: 'Sur place (~0–30 km)',
      activities: [
        {
          title: `Temps libre, visites complémentaires ou détente à ${base.locationName}`,
          isPaid: false,
          isMajorExpense: false,
          estimatedPricePerPersonEur: 0,
          providerName: '',
          providerUrl: '',
          note: 'Ajouté en un clic'
        }
      ],
      meals: base.meals ? structuredClone(base.meals) : { lunch: [], dinner: [] },
      logisticsTip: `Même base d'hébergement qu'à l'étape J${dayNumber} (${base.locationName}) : pas de valises à refaire.`,
      accommodationOptions: base.accommodationOptions ? structuredClone(base.accommodationOptions) : []
    };

    circuit.days.splice(idx + 1, 0, newDay);
    circuit.days.forEach((d, i) => {
      d.dayNumber = i + 1;
    });

    const prevDuration = Math.max(1, Number(this.criteria.durationDays) || circuit.days.length - 1);
    const nextDuration = circuit.days.length;
    this.criteria.durationDays = nextDuration;
    if (this.criteria.startDate) {
      this.criteria.endDate = addDaysToIso(this.criteria.startDate, nextDuration);
    }

    if (circuit.budgetEstimateEur) {
      const ratio = nextDuration / prevDuration;
      const baseRef = circuit._baseBudgetEstimateEur || circuit.budgetEstimateEur;
      baseRef.accommodationTotal = Math.round((Number(baseRef.accommodationTotal) || 0) * ratio);
      baseRef.localTransportTotal = Math.round((Number(baseRef.localTransportTotal) || 0) * ratio);
      baseRef.activitiesAndFoodTotal = Math.round((Number(baseRef.activitiesAndFoodTotal) || 0) * ratio);
      baseRef.grandTotal = baseRef.flightsTotal + baseRef.accommodationTotal + baseRef.localTransportTotal + baseRef.activitiesAndFoodTotal;
      circuit._baseBudgetEstimateEur = structuredClone(baseRef);
    }

    this.activeDayNumber = dayNumber + 1;
    this.liveFlightsCache = {};
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return true;
  }

  /**
   * Supprime localement une journée du circuit actif et renumérote l'itinéraire.
   */
  removeDayFromCircuit(dayNumber) {
    const circuit = this.getSelectedCircuit();
    if (!circuit || !Array.isArray(circuit.days) || circuit.days.length <= 2 || !this.criteria) return false;
    const idx = circuit.days.findIndex((d) => d.dayNumber === dayNumber);
    if (idx < 0) return false;
    this.pushPlanningSnapshot(`Suppression du Jour ${dayNumber}`);

    const prevDuration = Math.max(2, Number(this.criteria.durationDays) || circuit.days.length);
    circuit.days.splice(idx, 1);
    circuit.days.forEach((d, i) => {
      d.dayNumber = i + 1;
    });

    const nextDuration = circuit.days.length;
    this.criteria.durationDays = nextDuration;
    if (this.criteria.startDate) {
      this.criteria.endDate = addDaysToIso(this.criteria.startDate, nextDuration);
    }

    if (circuit.budgetEstimateEur) {
      const ratio = nextDuration / prevDuration;
      const baseRef = circuit._baseBudgetEstimateEur || circuit.budgetEstimateEur;
      baseRef.accommodationTotal = Math.round((Number(baseRef.accommodationTotal) || 0) * ratio);
      baseRef.localTransportTotal = Math.round((Number(baseRef.localTransportTotal) || 0) * ratio);
      baseRef.activitiesAndFoodTotal = Math.round((Number(baseRef.activitiesAndFoodTotal) || 0) * ratio);
      baseRef.grandTotal = baseRef.flightsTotal + baseRef.accommodationTotal + baseRef.localTransportTotal + baseRef.activitiesAndFoodTotal;
      circuit._baseBudgetEstimateEur = structuredClone(baseRef);
    }

    this.activeDayNumber = Math.min(dayNumber, nextDuration);
    this.liveFlightsCache = {};
    this.syncCustomBookingsToActiveCircuit();
    this.syncCurrentTripIfSaved();
    return true;
  }

  deleteSavedTrip(tripId) {
    this.savedTrips = this.savedTrips.filter((t) => t.id !== tripId);
    if (this.currentTripId === tripId) {
      this.currentTripId = null;
    }
    safeWriteJson(STORAGE_KEYS.SAVED_TRIPS, this.savedTrips);
  }

  getSavedTrip(tripId) {
    return this.savedTrips.find((t) => t.id === tripId) || null;
  }

  /**
   * Enregistre une recherche (critères, prompt complet et JSON) dans l'historique local.
   */
  addSearchHistoryEntry({ criteria, prompt = '', rawJson = '', plan = null, sourceMode = 'gemini-web' }) {
    const normalizedSource = sourceMode === 'gemini' ? 'gemini-web' : sourceMode;
    const cleanJson = rawJson || (plan ? JSON.stringify(plan, null, 2) : '');
    const entry = {
      id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      destination: plan?.destination || criteria?.destination || 'Voyage importé',
      transportMode: criteria?.transportMode || 'flight',
      sourceMode: normalizedSource,
      criteria: criteria ? structuredClone(criteria) : null,
      prompt: String(prompt || ''),
      rawJson: cleanJson,
      plan: plan ? structuredClone(plan) : null
    };

    this.searchHistory.unshift(entry);
    if (this.searchHistory.length > MAX_HISTORY_ITEMS) {
      this.searchHistory = this.searchHistory.slice(0, MAX_HISTORY_ITEMS);
    }

    // Sauvegarde avec gestion de quota localStorage (réduit l'historique si plein)
    while (!safeWriteJson(STORAGE_KEYS.SEARCH_HISTORY, this.searchHistory) && this.searchHistory.length > 1) {
      this.searchHistory.pop();
    }
    return entry;
  }

  getSearchHistoryEntry(id) {
    return this.searchHistory.find((h) => h.id === id) || null;
  }

  deleteSearchHistoryEntry(id) {
    this.searchHistory = this.searchHistory.filter((h) => h.id !== id);
    safeWriteJson(STORAGE_KEYS.SEARCH_HISTORY, this.searchHistory);
  }

  clearSearchHistory() {
    this.searchHistory = [];
    safeWriteJson(STORAGE_KEYS.SEARCH_HISTORY, this.searchHistory);
  }
}

export const store = new AppStore();
