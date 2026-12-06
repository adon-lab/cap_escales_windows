/**
 * Rendu de l'Onglet 1 : Circuits proposés
 *  - Bandeau de synthèse destination & météo/saisonnalité
 *  - Cartes comparatives des 2 à 3 circuits
 *  - Détail jour par jour :
 *      • Activités avec tarifs, frais importants et liens vers les prestataires officiels
 *      • Idées de restaurants pour le Midi et le Soir avec liens
 *      • Propositions réelles d'hôtels / gîtes + recherche directe Booking / Google Hotels / Airbnb
 */

import {
  buildAccommodationSearchLinks,
  buildFranceDiplomatieUrl,
  buildGoogleTouristPhotosUrl,
  buildVerifiedReviewsLinks,
  fetchDayHighlightPhotosAsync,
  filterVerifiedOrganizedTours,
  getStepStayDates,
  getTransportModeMeta,
  inferTourOperatorOrigin,
  resolveProviderUrl,
  resolveRestaurantUrl,
  resolveTourOperatorUrl,
  sanitizeExternalUrl
} from '../services/bookingLinks.js';
import {
  applyCircuitPatchToPlan,
  buildCircuitDetailExpansionPrompt,
  buildDeepToursSearchPrompt,
  parseCircuitPatchJson
} from '../services/geminiApi.js';
import { getWebAiAssistant, store } from '../state/store.js';
import { escapeHtml, formatDateFr, formatEur, formatTravelersSummary } from '../utils/formatters.js';
import { parseDeepToursJson } from '../utils/validators.js';

const STYLE_TAG_CLASSES = ['tag-ocean', 'tag-lagoon', 'tag-coral'];

function isCircuitOverviewOnly(circuit) {
  if (!circuit || !Array.isArray(circuit.days) || circuit.days.length === 0) return false;
  return circuit.days.every((d) => {
    const hasActs = Array.isArray(d.activities) && d.activities.length > 0;
    const accoms = Array.isArray(d.accommodationOptions) ? d.accommodationOptions : [];
    const hasRealAccom = accoms.some(
      (a) =>
        a &&
        (a.isUserCustom ||
          Number(a.estimatedNightEur) > 0 ||
          (a.name && a.name.trim() !== '' && a.name.trim() !== 'Hébergement local recommandé'))
    );
    return !hasActs && !hasRealAccom;
  });
}

const EXTERNAL_LINK_SVG = `<svg class="icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

export function renderOverviewBanner(
  container,
  { criteria, plan, sourceMode, selectedCircuit = null, onSelectCircuit = null, onClearSearch = null }
) {
  const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
  const modeMeta = getTransportModeMeta(criteria.transportMode || 'flight');
  const hasFlightInBanner = Array.isArray(criteria.selectedPrimaryTransports)
    ? criteria.selectedPrimaryTransports.includes('flight')
    : (criteria.transportMode || 'flight') === 'flight';
  const rawOriginLabel = String(criteria.originLabel || '').trim();
  const nonIataOrigin = /^[A-Z]{3}\s*[—-]/i.test(rawOriginLabel) || /^[A-Z]{3}$/.test(rawOriginLabel) ? '' : rawOriginLabel;
  const originDisplay =
    criteria.transportMode === 'other'
      ? ''
      : hasFlightInBanner
        ? (criteria.originLabel || criteria.originIata || '')
        : (criteria.trainDepartureStation || nonIataOrigin || criteria.carRentalCity || criteria.homeCity || '');
  const otherTransportChip =
    criteria.transportMode === 'other' && criteria.otherTransportDescription
      ? `${criteria.otherTransportDescription.slice(0, 38)}${criteria.otherTransportDescription.length > 38 ? '…' : ''}`
      : '';
  const modeLabel =
    sourceMode === 'gemini'
      ? 'Créé par votre assistant IA'
      : sourceMode === 'gemini-web'
        ? 'Créé avec votre assistant IA'
        : sourceMode === 'json-import'
          ? 'Voyage importé'
          : 'Exemple interactif';

  const activeCircuit = selectedCircuit || plan.circuits?.[0] || null;
  const activeIdx = Math.max(0, (plan.circuits || []).findIndex((c) => c.id === activeCircuit?.id));
  const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));

  const comboMap = { flight: 'Avion', train: 'Train', car: 'Voiture', bus: 'Bus', ferry: 'Ferry', van: 'Van', transfer: 'Transferts', bike: 'Vélo' };
  const comboModes = Array.isArray(criteria.transportModes) && criteria.transportModes.length > 1
    ? criteria.transportModes.map((m) => comboMap[m] || m).join(' + ')
    : '';
  const travelerProfileLabels = {
    couple: '💑 En couple',
    family: '👨‍👩‍👧‍👦 En famille',
    backpacker_m: '🧭 Solo',
    backpacker_f: '🧭 Solo',
    solo: '🧭 Solo',
    friends: '👥 Entre amis'
  };
  const profileBadge = travelerProfileLabels[criteria.travelerProfile || ''] || '';

  const switcherHtmlFor = (targetCircuit) =>
    (plan.circuits || []).length > 1
      ? `
      <div class="overview-circuit-switcher no-print">
        <span class="overview-switcher-label">Passer d'un voyage à l'autre :</span>
        <div class="overview-switcher-pills">
          ${(plan.circuits || [])
            .map((c, idx) => {
              const isAct = c.id === targetCircuit?.id;
              const isOv = isCircuitOverviewOnly(c);
              return `
                <button
                  type="button"
                  class="overview-circuit-pill ${isAct ? 'active' : ''}"
                  data-circuit-idx="${idx % 4}"
                  data-switch-circuit="${escapeHtml(c.id)}"
                  title="${escapeHtml(c.title)}${isOv ? ' (aperçu léger)' : ''}"
                >
                  <span class="overview-circuit-dot" aria-hidden="true"></span>
                  <span>${isOv ? '⚡ ' : ''}${escapeHtml(c.style || `Option ${idx + 1}`)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `
      : '';

  const buildOverviewInnerHtml = (targetCircuit, targetIdx) => `
    <div class="overview-main">
      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:6px;">
        <span class="overview-active-type-pill">
          ✦ Voyage ${targetIdx + 1}/${plan.circuits.length} • ${escapeHtml(targetCircuit?.style || 'Circuit sur mesure')}
        </span>
        <span class="overview-meta-pill">${escapeHtml(modeLabel)}</span>
        <span class="overview-meta-pill">${modeMeta.icon} ${escapeHtml(otherTransportChip || comboModes || modeMeta.label)}</span>
        <span class="overview-meta-pill">
          ${escapeHtml(formatDateFr(criteria.startDate, true))} → ${escapeHtml(formatDateFr(criteria.endDate, true))} (${criteria.durationDays} j)
        </span>
        ${profileBadge ? `<span class="overview-meta-pill">${escapeHtml(profileBadge)}</span>` : ''}
        ${
          targetCircuit?.budgetEstimateEur?.grandTotal
            ? `<span class="overview-meta-pill">💶 ~${formatEur(targetCircuit.budgetEstimateEur.grandTotal)} (${formatEur(targetCircuit.budgetEstimateEur.grandTotal / totalTravelers)}/pers.)</span>`
            : ''
        }
        <button
          type="button"
          class="btn-clear-active-search js-clear-active-search no-print"
          title="Effacer cette recherche et retirer le bandeau pour démarrer un nouveau voyage"
        >
          ✕ Effacer cette recherche
        </button>
      </div>
      <h2>${escapeHtml(plan.destination)} — ${escapeHtml(targetCircuit?.title || `${plan.circuits.length} propositions`)}</h2>
      <p class="overview-subtitle">
        ${originDisplay ? `Départ ${escapeHtml(originDisplay)}${criteria.transportMode === 'car' && criteria.arrivalCity ? ` → Arrivée ${escapeHtml(criteria.arrivalCity)}` : ''} • ` : ''}${escapeHtml(travelers)} • Rythme ${escapeHtml(targetCircuit?.pace || criteria.pace)} • ${escapeHtml(criteria.accommodations.join(', '))}
      </p>
    </div>
    ${switcherHtmlFor(targetCircuit)}
  `;

  container.innerHTML = buildOverviewInnerHtml(activeCircuit, activeIdx);

  // Calcule la hauteur maximale parmi les circuits pour garder un bandeau supérieur de taille constante
  if ((plan.circuits || []).length > 1) {
    const measuredWidth =
      container.getBoundingClientRect().width ||
      container.parentElement?.getBoundingClientRect().width ||
      Math.min(window.innerWidth - 48, 1412);
    const probe = document.createElement('div');
    probe.className = container.className;
    probe.style.cssText = `position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;width:${measuredWidth}px;min-height:0;box-sizing:border-box;`;
    document.body.appendChild(probe);

    let maxHeight = 0;
    (plan.circuits || []).forEach((c, idx) => {
      probe.innerHTML = buildOverviewInnerHtml(c, idx);
      const h = probe.getBoundingClientRect().height;
      if (h > maxHeight) maxHeight = h;
    });

    document.body.removeChild(probe);
    if (maxHeight > 0) {
      container.style.minHeight = `${Math.ceil(maxHeight)}px`;
    }
  } else {
    container.style.minHeight = '';
  }

  if (typeof onSelectCircuit === 'function') {
    container.querySelectorAll('[data-switch-circuit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        onSelectCircuit(btn.dataset.switchCircuit);
      });
    });
  }

  if (typeof onClearSearch === 'function') {
    container.querySelectorAll('.js-clear-active-search').forEach((btn) => {
      btn.addEventListener('click', () => onClearSearch());
    });
  }
}

/**
 * Affiche clairement l'alerte météo (période déconseillée / mitigée / favorable)
 * ainsi que les risques inhérents au pays (sécurité, santé, nature/routes, règles locales).
 */
export function renderAdvisoriesBanner(container, { plan }) {
  const s = plan.seasonSummary || {};
  const r = plan.countryRisks || {};

  const verdict = s.weatherVerdict || 'favorable';
  const weatherStyle =
    verdict === 'deconseille'
      ? { cls: 'advisory-weather--danger', badge: '⛔ PÉRIODE DÉCONSEILLÉE (MÉTÉO)', icon: '⚠️' }
      : verdict === 'mitige'
        ? { cls: 'advisory-weather--warning', badge: '⚡ MÉTÉO MITIGÉE / VIGILANCE', icon: '🌦️' }
        : { cls: 'advisory-weather--good', badge: '✅ PÉRIODE MÉTÉO FAVORABLE', icon: '☀️' };

  const riskLevel = r.overallRiskLevel || 'faible';
  const riskMeta =
    riskLevel === 'deconseille'
      ? { tagClass: 'tag-danger', label: 'Zone formellement déconseillée' }
      : riskLevel === 'eleve'
        ? { tagClass: 'tag-danger', label: 'Vigilance renforcée (risque élevé)' }
        : riskLevel === 'modere'
          ? { tagClass: 'tag-amber', label: 'Vigilance modérée' }
          : { tagClass: 'tag-lagoon', label: 'Risque sécuritaire faible' };

  const diplomatieUrl = buildFranceDiplomatieUrl(plan.destination, r.officialAdvisoryUrl);

  const renderRiskCategory = (title, icon, items) => {
    if (!items || items.length === 0) return '';
    return `
      <div class="risk-box">
        <h4>${icon} ${escapeHtml(title)}</h4>
        <ul>
          ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>
    `;
  };

  const hasRiskDetails =
    (r.security?.length || 0) +
      (r.health?.length || 0) +
      (r.naturalAndRoads?.length || 0) +
      (r.practicalRules?.length || 0) >
    0;

  container.innerHTML = `
    <!-- Alerte Météo dédiée (dépliable, repliée par défaut) -->
    <details class="card infos-category-drawer infos-category-drawer--weather ${weatherStyle.cls}" role="status">
      <summary class="infos-category-summary">
        <div class="infos-category-top-row">
          <span class="infos-category-badge infos-category-badge--weather">${weatherStyle.badge}</span>
          <div class="infos-category-summary-right">
            ${s.avgTempC ? `<span class="infos-category-count">${escapeHtml(s.avgTempC)}</span>` : ''}
            <span class="infos-category-chevron" aria-hidden="true">▾</span>
          </div>
        </div>
        <strong class="infos-category-title">${weatherStyle.icon} ${escapeHtml(s.weatherAlertTitle || s.periodLabel || 'Météo & saisonnalité')}</strong>
      </summary>
      <div class="infos-category-body">
        <div class="advisory-weather-top" style="margin-bottom:8px;">
          ${
            s.bestPeriodRecommendation
              ? `<span class="advisory-best-period">Meilleure période : <strong>${escapeHtml(s.bestPeriodRecommendation)}</strong></span>`
              : ''
          }
        </div>
        <div class="advisory-weather-body">
          <p>${escapeHtml(s.weatherAlertDetail || s.weatherSummary)}</p>
          <div class="advisory-weather-metrics">
            ${s.avgTempC ? `<span class="advisory-metric-chip">🌡️ <strong>Météo moyenne :</strong> ${escapeHtml(s.avgTempC)}</span>` : ''}
            ${s.periodLabel ? `<span class="advisory-metric-chip">📅 <strong>Saison :</strong> ${escapeHtml(s.periodLabel)}</span>` : ''}
            ${s.crowdLevel ? `<span class="advisory-metric-chip">👥 <strong>Affluence :</strong> ${escapeHtml(s.crowdLevel)}</span>` : ''}
          </div>
        </div>
      </div>
    </details>

    <!-- Risques inhérents au pays / à la zone (dépliable, replié par défaut) -->
    <details class="card risks-panel infos-category-drawer infos-category-drawer--risks">
      <summary class="infos-category-summary">
        <div class="infos-category-top-row">
          <span class="tag ${riskMeta.tagClass}">${escapeHtml(riskMeta.label)}</span>
          <div class="infos-category-summary-right">
            <span class="infos-category-chevron" aria-hidden="true">▾</span>
          </div>
        </div>
        <strong class="infos-category-title">🛡️ Risques inhérents au pays &amp; conseils de vigilance — ${escapeHtml(plan.destination)}</strong>
      </summary>

      <div class="infos-category-body risks-body">
        <div class="risks-intro-row">
          <p>${escapeHtml(r.summary || '')}</p>
          <a href="${escapeHtml(diplomatieUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm no-print">
            <span>France Diplomatie (officiel)</span>
            ${EXTERNAL_LINK_SVG}
          </a>
        </div>

        ${
          hasRiskDetails
            ? `
            <div class="risks-grid">
              ${renderRiskCategory('Sécurité & zones de vigilance', '🛡️', r.security)}
              ${renderRiskCategory('Santé, vaccins & hygiène', '🩺', r.health)}
              ${renderRiskCategory('Risques naturels & conduite', '🌋', r.naturalAndRoads)}
              ${renderRiskCategory('Formalités, lois & précautions', '📋', r.practicalRules)}
            </div>
          `
            : ''
        }
      </div>
    </details>
  `;
}

function matchesBudgetScale(pricePerPers, scale) {
  if (scale === 'eco') return pricePerPers > 0 && pricePerPers < 2000;
  if (scale === 'mid') return pricePerPers >= 2000 && pricePerPers <= 3500;
  if (scale === 'comfort') return pricePerPers > 3500 && pricePerPers <= 5000;
  if (scale === 'luxury') return pricePerPers > 5000;
  if (scale === 'quote') return !(pricePerPers > 0);
  return true;
}

/**
 * Affiche le comparatif entre le circuit sur mesure sélectionné et tous les circuits organisés trouvés,
 * avec filtres par origine (France / Agence locale), formule et tranches de budget (y compris sur devis).
 */
export function renderOrganizedToursComparison(
  container,
  { plan, criteria, selectedCircuit, onToursMerged = null, onToast = () => {} }
) {
  const rawTours = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination);
  const allTours = rawTours.map((t) => {
    const origin = inferTourOperatorOrigin(t.operatorName, t.url, t.operatorOrigin, plan.destination);
    return {
      ...t,
      _origin: origin,
      _countryLabel: origin === 'france' ? 'France' : (t.operatorCountry || plan.destination || 'Pays choisi')
    };
  });

  const deepToursPanelHtml = `
    <div id="deepToursSearchPanel" class="deep-tours-panel no-print" hidden>
      <div class="deep-tours-panel-head">
        <strong>🔍 Recherche approfondie dédiée aux voyagistes (${escapeHtml(plan.destination)})</strong>
        <p class="field-meta">Lance une recherche ciblée uniquement sur les voyagistes français (y compris agences spécialisées indépendantes) et agences locales du pays, même sur devis ou autres dates, puis ajoute les résultats à votre liste.</p>
      </div>
      <div class="personal-note-field">
        <label class="personal-note-field-label" for="inputDeepToursHint">Agences ou critères particuliers à tester (optionnel)</label>
        <input type="text" id="inputDeepToursHint" placeholder="Ex : Samsara Voyages, agences safari locales francophones, circuits familiaux…" />
      </div>
      <div class="deep-tours-actions-row">
        <button type="button" id="btnLaunchDeepToursAi" class="btn btn-coral btn-sm">🚀 1. Lancer la recherche approfondie dans mon IA</button>
      </div>
      <div id="deepToursStatus" class="field-meta" style="display:none;"></div>
      <div class="personal-note-field" style="margin-top:8px;">
        <label class="personal-note-field-label" for="textareaDeepToursImport">2. Collez ici la réponse de votre assistant IA</label>
        <textarea id="textareaDeepToursImport" rows="4" placeholder="Collez ici toute la réponse générée par votre assistant IA…"></textarea>
      </div>
      <div class="deep-tours-actions-row">
        <button type="button" id="btnPasteDeepTours" class="btn btn-outline btn-sm">📋 Coller</button>
        <button type="button" id="btnImportDeepTours" class="btn btn-primary btn-sm">✅ Ajouter les voyagistes trouvés</button>
      </div>
    </div>
  `;

  const bindDeepToursHandlers = () => {
    const toggleBtn = container.querySelector('#btnToggleDeepToursSearch');
    const panel = container.querySelector('#deepToursSearchPanel');
    const hintInput = container.querySelector('#inputDeepToursHint');
    const launchBtn = container.querySelector('#btnLaunchDeepToursAi');
    const statusEl = container.querySelector('#deepToursStatus');
    const textareaEl = container.querySelector('#textareaDeepToursImport');
    const pasteBtn = container.querySelector('#btnPasteDeepTours');
    const importBtn = container.querySelector('#btnImportDeepTours');

    toggleBtn?.addEventListener('click', () => {
      if (!panel) return;
      panel.hidden = !panel.hidden;
    });

    launchBtn?.addEventListener('click', async () => {
      const promptText = buildDeepToursSearchPrompt(criteria, allTours, hintInput?.value || '');
      const ai = getWebAiAssistant(store.settings?.preferredWebAi || 'gemini');
      try {
        await navigator.clipboard.writeText(promptText);
      } catch {
        // ignore
      }
      window.dispatchEvent(
        new CustomEvent('cap:patch-ai-prompt-ready', {
          detail: { prompt: promptText, providerId: ai.id }
        })
      );
      if (!document.documentElement.classList.contains('is-android-app')) {
        window.open(ai.url, '_blank', 'noopener,noreferrer');
      }
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.textContent = `Demande copiée ! Collez-la dans ${ai.shortName} (Ctrl+V), attendez la réponse, puis collez-la ci-dessous.`;
      }
      onToast(`Recherche approfondie copiée ! ${ai.shortName} ouvert.`, 'success');
    });

    pasteBtn?.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && textareaEl) {
          textareaEl.value = clip;
          onToast('Réponse collée depuis le presse-papiers.', 'info');
        }
      } catch {
        textareaEl?.focus();
      }
    });

    importBtn?.addEventListener('click', () => {
      try {
        const parsed = parseDeepToursJson(
          textareaEl?.value || '',
          plan.destination,
          selectedCircuit?.days?.length || criteria?.durationDays || 10
        );
        const { addedCount, totalCount } = store.mergeOrganizedTours(parsed);
        onToast(
          addedCount > 0
            ? `+${addedCount} nouveau${addedCount > 1 ? 'x' : ''} voyagiste${addedCount > 1 ? 's' : ''} ajouté${addedCount > 1 ? 's' : ''} (${totalCount} au total) !`
            : `Ces voyagistes sont déjà dans votre liste (${totalCount} au total).`,
          addedCount > 0 ? 'success' : 'info'
        );
        if (typeof onToursMerged === 'function') {
          onToursMerged();
        } else {
          renderOrganizedToursComparison(container, { plan, criteria, selectedCircuit, onToursMerged, onToast });
        }
      } catch (err) {
        if (statusEl) {
          statusEl.style.display = 'block';
          statusEl.textContent = err.message;
        }
        onToast(err.message, 'error');
      }
    });
  };

  if (allTours.length === 0) {
    const isQuickMode = criteria?.generationMode === 'two_step' || Boolean(selectedCircuit?.isOverviewOnly);
    const datesRangeLabel =
      criteria?.startDate && criteria?.endDate
        ? `du ${formatDateFr(criteria.startDate, true)} au ${formatDateFr(criteria.endDate, true)}`
        : 'pour vos dates';
    container.innerHTML = `
      <div class="card comparison-card tours-empty-card">
        <span class="tag tag-ocean">Comparatif circuits organisés</span>
        <h3>${isQuickMode ? 'Voyagistes non inclus en recherche rapide' : 'Aucun circuit organisé vérifié disponible pour cette recherche'}</h3>
        <p class="field-meta">
          ${
            isQuickMode
              ? `En mode rapide, la recherche des tour-opérateurs et agences locales est désactivée pour accélérer la génération. Vous pouvez lancer une recherche ciblée ${escapeHtml(datesRangeLabel)} ci-dessous.`
              : `Pour garantir la fiabilité des informations, Cap &amp; Escales n'affiche un voyage organisé que lorsque le lien pointe <strong>vers le site officiel du voyagiste</strong> (fiche circuit, offre sur devis ou page destination).`
          }
        </p>
        <div class="deep-tours-actions-row no-print" style="margin-top:10px;">
          <button type="button" id="btnToggleDeepToursSearch" class="btn btn-primary btn-sm">🔍 Rechercher des voyagistes (${escapeHtml(datesRangeLabel)})</button>
        </div>
        ${deepToursPanelHtml}
      </div>
    `;
    bindDeepToursHandlers();
    return;
  }

  const allKeys = ['eco', 'mid', 'comfort', 'luxury', 'quote'];
  const activeScales =
    Array.isArray(store.organizedBudgetFilters) && store.organizedBudgetFilters.length > 0
      ? store.organizedBudgetFilters
      : allKeys;
  const activeOrigin = store.organizedOriginFilter || 'all';
  const activeFormat = store.organizedFormatFilter || 'all';

  const franceCount = allTours.filter((t) => t._origin === 'france').length;
  const localCount = allTours.filter((t) => t._origin === 'local').length;
  const availableFormats = [...new Set(allTours.map((t) => t.tourFormat).filter(Boolean))];

  const filteredTours = allTours.filter((t) => {
    const okBudget = activeScales.some((scale) => matchesBudgetScale(t.estimatedPricePerPersonEur, scale));
    const okOrigin = activeOrigin === 'all' || t._origin === activeOrigin;
    const okFormat = activeFormat === 'all' || t.tourFormat === activeFormat;
    return okBudget && okOrigin && okFormat;
  });
  const displayedTours = filteredTours.length > 0 ? filteredTours : allTours;
  const fallbackNotice =
    filteredTours.length === 0
      ? '<p class="field-meta" style="color:var(--coral-600);font-weight:600;">Aucun circuit ne correspond exactement à ces filtres — affichage de tous les circuits disponibles ci-dessous.</p>'
      : '';

  const totalTravelers = Math.max(1, (criteria.adults || 2) + (criteria.childrenAges?.length || 0));
  const customTotal = selectedCircuit.budgetEstimateEur.grandTotal;
  const customPerPers = customTotal / totalTravelers;

  const scaleOptions = [
    { id: 'eco', label: 'Économique (< 2 000 €)' },
    { id: 'mid', label: 'Intermédiaire (2 000–3 500 €)' },
    { id: 'comfort', label: 'Confort (3 500–5 000 €)' },
    { id: 'luxury', label: 'Luxe (> 5 000 €)' },
    { id: 'quote', label: 'Sur devis' }
  ];

  container.innerHTML = `
    <div class="card comparison-card">
      <div class="comparison-header">
        <div class="comparison-header-top">
          <div>
            <span class="tag tag-ocean">Comparatif marché — ${displayedTours.length} voyage${displayedTours.length > 1 ? 's' : ''} organisé${displayedTours.length > 1 ? 's' : ''}</span>
            <h3>Comparer avec des voyages organisés (${escapeHtml(plan.destination)})</h3>
            <p class="field-meta">
              Référence actuelle : votre circuit sur mesure <strong>« ${escapeHtml(selectedCircuit.title)} »</strong>
              estimé à <strong>~${formatEur(customPerPers)} / pers.</strong> (${formatEur(customTotal)} pour ${totalTravelers} pers.).
            </p>
          </div>
          <button type="button" id="btnToggleDeepToursSearch" class="btn btn-primary btn-sm no-print">🔍 Approfondir la recherche de voyagistes</button>
        </div>

        ${deepToursPanelHtml}

        <div class="tours-origin-filter-bar no-print" role="group" aria-label="Filtrer par origine du voyagiste">
          <button type="button" class="mini-check-pill js-tour-origin-btn ${activeOrigin === 'all' ? 'active' : ''}" data-origin="all">
            Tous les voyagistes (${allTours.length})
          </button>
          <button type="button" class="mini-check-pill js-tour-origin-btn ${activeOrigin === 'france' ? 'active' : ''}" data-origin="france">
            🇫🇷 Voyagistes français (${franceCount})
          </button>
          <button type="button" class="mini-check-pill js-tour-origin-btn ${activeOrigin === 'local' ? 'active' : ''}" data-origin="local">
            🌍 Agences locales — ${escapeHtml(plan.destination)} (${localCount})
          </button>
        </div>

        ${
          availableFormats.length > 1
            ? `<div class="tours-origin-filter-bar no-print" role="group" aria-label="Filtrer par formule">
                <button type="button" class="mini-check-pill js-tour-format-btn ${activeFormat === 'all' ? 'active' : ''}" data-format="all">
                  Toutes formules
                </button>
                ${availableFormats
                  .map(
                    (fmt) => `
                  <button type="button" class="mini-check-pill js-tour-format-btn ${activeFormat === fmt ? 'active' : ''}" data-format="${escapeHtml(fmt)}">
                    ${escapeHtml(fmt)}
                  </button>`
                  )
                  .join('')}
              </div>`
            : ''
        }

        <div class="budget-filter-bar no-print" role="group" aria-label="Comparer différents budgets de tour-opérateurs">
          <label class="mini-check-pill" style="background:var(--ocean-100);border-color:var(--ocean-700);">
            <input type="checkbox" class="js-tour-all-budgets" ${activeScales.length === allKeys.length ? 'checked' : ''} />
            <span>Tous budgets (${allTours.length})</span>
          </label>
          ${scaleOptions
            .map((opt) => {
              const count = allTours.filter((t) => matchesBudgetScale(t.estimatedPricePerPersonEur, opt.id)).length;
              return `
                <label class="mini-check-pill">
                  <input type="checkbox" class="js-tour-scale-box" value="${opt.id}" ${activeScales.includes(opt.id) ? 'checked' : ''} />
                  <span>${escapeHtml(opt.label)} (${count})</span>
                </label>
              `;
            })
            .join('')}
        </div>
        ${fallbackNotice}
      </div>

      <div class="tours-comparison-grid">
        ${displayedTours
          .map((tour) => {
            const link = resolveTourOperatorUrl(tour.operatorName, tour.tourTitle, plan.destination, tour.url);
            const tourGroupEst = tour.estimatedPricePerPersonEur * totalTravelers;
            const diffGroup = tourGroupEst - customTotal;
            const diffBadge =
              tour.estimatedPricePerPersonEur > 0
                ? diffGroup > 150
                  ? `<span class="tag tag-lagoon">Économie DIY : ~${formatEur(diffGroup)} sur le groupe</span>`
                  : diffGroup < -150
                    ? `<span class="tag tag-amber">Organisé ~${formatEur(Math.abs(diffGroup))} moins cher (vérifier les inclusions)</span>`
                    : `<span class="tag tag-sand">Budget comparable</span>`
                : `<span class="tag tag-sand">Tarif uniquement sur devis</span>`;

            const originBadgeHtml =
              tour._origin === 'france'
                ? `<span class="tour-origin-badge tour-origin-badge--france">🇫🇷 Voyagiste français</span>`
                : `<span class="tour-origin-badge tour-origin-badge--local">🌍 Agence locale (${escapeHtml(tour._countryLabel)})</span>`;

            const formatBadgeHtml = tour.tourFormat
              ? `<span class="pill-muted">${escapeHtml(tour.tourFormat)}</span>`
              : '';

            const datesBadgeText = tour.datesNote
              ? tour.datesNote
              : tour.datesMatch === 'other_dates'
                ? 'Départs à d\'autres dates disponibles'
                : tour.datesMatch === 'exact'
                  ? 'Dates compatibles avec votre recherche'
                  : '';

            return `
              <article class="tour-compare-card">
                <div class="tour-compare-top">
                  <strong class="tour-operator-name">${escapeHtml(tour.operatorName)}</strong>
                  <span class="pill-muted">${tour.durationDays} jours</span>
                </div>
                <div class="tour-meta-badges-row">
                  ${originBadgeHtml}
                  ${formatBadgeHtml}
                </div>
                <h4>${escapeHtml(tour.tourTitle)}</h4>
                <small class="tour-style-note">${escapeHtml(tour.styleNote)}</small>
                ${
                  datesBadgeText
                    ? `<div class="tour-dates-note ${tour.datesMatch === 'other_dates' ? 'tour-dates-note--other' : ''}">📅 ${escapeHtml(datesBadgeText)}</div>`
                    : ''
                }

                <div class="tour-price-box">
                  <div>
                    <small>Tarif indicatif / pers.</small>
                    <strong>${tour.estimatedPricePerPersonEur > 0 ? formatEur(tour.estimatedPricePerPersonEur) : 'Sur devis'}</strong>
                  </div>
                  ${
                    tour.estimatedPricePerPersonEur > 0
                      ? `<div style="text-align:right;"><small>Estim. ${totalTravelers} pers.</small><strong>~${formatEur(tourGroupEst)}</strong></div>`
                      : ''
                  }
                </div>

                ${diffBadge}

                <div class="tour-inc-exc">
                  <div><strong>Inclus :</strong> ${escapeHtml(tour.includes)}</div>
                  <div><strong>Non inclus :</strong> ${escapeHtml(tour.excludes)}</div>
                </div>

                <div class="tour-link-actions no-print">
                  <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm btn-full">
                    <span>Voir ce voyage sur ${escapeHtml(tour.operatorName)}</span>
                    ${EXTERNAL_LINK_SVG}
                  </a>
                  <span class="tour-link-subnote">Page officielle sur ${escapeHtml(link.domain || tour.operatorName)}</span>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('.js-tour-origin-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.organizedOriginFilter = btn.dataset.origin || 'all';
      renderOrganizedToursComparison(container, { plan, criteria, selectedCircuit, onToursMerged, onToast });
    });
  });

  container.querySelectorAll('.js-tour-format-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.organizedFormatFilter = btn.dataset.format || 'all';
      renderOrganizedToursComparison(container, { plan, criteria, selectedCircuit, onToursMerged, onToast });
    });
  });

  const allBox = container.querySelector('.js-tour-all-budgets');
  if (allBox) {
    allBox.addEventListener('change', () => {
      store.organizedBudgetFilters = allBox.checked ? [...allKeys] : ['mid'];
      renderOrganizedToursComparison(container, { plan, criteria, selectedCircuit, onToursMerged, onToast });
    });
  }

  container.querySelectorAll('.js-tour-scale-box').forEach((box) => {
    box.addEventListener('change', () => {
      const checked = Array.from(container.querySelectorAll('.js-tour-scale-box:checked')).map((b) => b.value);
      store.organizedBudgetFilters = checked.length > 0 ? checked : [box.value];
      renderOrganizedToursComparison(container, { plan, criteria, selectedCircuit, onToursMerged, onToast });
    });
  });

  bindDeepToursHandlers();
}

function renderVerifiedReviewBlock(item, placeName, locationName, destination, category = 'activity') {
  const rev = buildVerifiedReviewsLinks(placeName, locationName, destination, category);
  const ratingHtml = item?.rating
    ? `<span class="review-rating-pill" title="Note basée sur des avis de voyageurs validés">★ ${escapeHtml(item.rating)}</span>`
    : `<span class="review-unverified-pill" title="Note non vérifiée automatiquement — consultez les avis réels via les liens à droite">Avis non vérifié</span>`;
  const snippetHtml = item?.reviewSnippet ? `<span class="review-snippet-text">« ${escapeHtml(item.reviewSnippet)} »</span>` : '';
  return `
    <div class="verified-reviews-row">
      ${ratingHtml}
      ${snippetHtml}
      <span class="verified-reviews-links no-print">
        <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(rev.primaryLabel)} ${EXTERNAL_LINK_SVG}</a>
        <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(rev.secondaryLabel)} ${EXTERNAL_LINK_SVG}</a>
      </span>
    </div>
  `;
}

function renderCustomBookingActions(customBookingId) {
  if (!customBookingId) return '';
  return `
    <span class="custom-inline-actions no-print">
      <button type="button" class="checklist-icon-btn js-edit-day-booking" data-booking-id="${escapeHtml(customBookingId)}" title="Modifier cet ajout personnel" aria-label="Modifier">✏️</button>
      <button type="button" class="checklist-icon-btn checklist-icon-btn--danger js-delete-day-booking" data-booking-id="${escapeHtml(customBookingId)}" title="Supprimer (et rétablir les suggestions le cas échéant)" aria-label="Supprimer">🗑️</button>
    </span>
  `;
}

function renderAttachmentThumbs(attachments) {
  const list = Array.isArray(attachments)
    ? attachments.filter((a) => a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/'))
    : [];
  if (list.length === 0) return '';
  return `
    <div class="booking-thumbs-strip">
      ${list
        .map((att) => {
          const kindLabel = att.kind === 'plan' ? '🗺️ Plan' : '📷 Photo';
          return `
            <button
              type="button"
              class="booking-thumb-btn js-preview-attachment"
              data-img-src="${escapeHtml(att.dataUrl)}"
              data-img-name="${escapeHtml(att.name || kindLabel)}"
              data-img-kind="${escapeHtml(att.kind || 'photo')}"
              title="Agrandir : ${escapeHtml(att.name || kindLabel)}"
            >
              <img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name || kindLabel)}" />
              <span>${kindLabel}</span>
            </button>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderActivityRow(act, destination, totalTravelers, locationName = '') {
  const customTagHtml = act.isVisitIdea
    ? '<span class="tag tag-ocean" style="margin-right:6px;">💡 Votre idée de visite</span>'
    : act.isUserCustom
      ? '<span class="tag tag-lagoon" style="margin-right:6px;">✓ Votre choix</span>'
      : '';
  const timeHtml = act.timeLabel
    ? `<span class="time-pill" style="margin-right:6px;">🕒 ${escapeHtml(act.timeLabel)}</span>`
    : '';
  const actionsHtml = act.isUserCustom ? renderCustomBookingActions(act.customBookingId) : '';
  const thumbsHtml = act.isUserCustom ? renderAttachmentThumbs(act.attachments) : '';

  if (!act.isPaid) {
    const showRev = Boolean(act.rating || act.reviewSnippet || act.photoQuery);
    const freeUrl = sanitizeExternalUrl(act.providerUrl);
    return `
      <li class="activity-row ${act.isScheduleMarker ? 'activity-row--schedule-marker' : ''}">
        <div class="activity-main">
          <span>${timeHtml}${customTagHtml}${escapeHtml(act.title)}</span>
          <span class="activity-right-meta">
            <span class="price-pill price-pill--free">${act.isScheduleMarker ? 'Horaire réservé' : act.isVisitIdea ? 'Idée perso' : 'Accès libre'}</span>
            ${actionsHtml}
          </span>
        </div>
        ${act.isUserCustom && act.note ? `<small style="display:block;color:var(--text-secondary);margin-top:4px;">${escapeHtml(act.note)}</small>` : ''}
        ${freeUrl ? `<div class="verified-reviews-links no-print" style="margin-top:4px;"><a href="${escapeHtml(freeUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Voir le lien ${EXTERNAL_LINK_SVG}</a></div>` : ''}
        ${thumbsHtml}
        ${showRev ? renderVerifiedReviewBlock(act, act.photoQuery || act.title, locationName, destination, 'activity') : ''}
      </li>
    `;
  }

  const providerLink = resolveProviderUrl(act.providerName, act.title, destination, act.providerUrl);
  const pricePerPers = act.estimatedPricePerPersonEur;
  const groupEstimate = pricePerPers > 0 && totalTravelers > 1 ? ` (~${formatEur(pricePerPers * totalTravelers)} groupe)` : '';
  const priceLabel = pricePerPers > 0 ? `~${formatEur(pricePerPers)} / pers${groupEstimate}` : 'Payant';
  const providersList = Array.isArray(act.providers) ? act.providers : [];

  const providersHtml =
    providersList.length >= 2
      ? `
        <div class="activity-providers-compare">
          <div class="activity-providers-heading">Prestataires les mieux notés (${providersList.length} options au choix)</div>
          <div class="activity-providers-grid">
            ${providersList
              .map((prov, pIdx) => {
                const pLink = resolveProviderUrl(prov.name, act.title, destination, prov.url);
                const pRev = buildVerifiedReviewsLinks(prov.name, locationName, destination, 'provider');
                const pPrice = prov.estimatedPricePerPersonEur > 0 ? `~${formatEur(prov.estimatedPricePerPersonEur)}/pers` : '';
                return `
                  <div class="activity-provider-card ${pIdx === 0 ? 'activity-provider-card--top' : ''}">
                    <div class="activity-provider-card-top">
                      <span class="tag ${pIdx === 0 ? 'tag-lagoon' : 'tag-ocean'}">${pIdx === 0 ? '#1 Top avis' : `#${pIdx + 1} Très bien noté`}</span>
                      ${prov.rating ? `<span class="review-rating-pill" title="Avis voyageurs validés (> 50 avis)">★ ${escapeHtml(prov.rating)}</span>` : ''}
                    </div>
                    <strong class="activity-provider-name">${escapeHtml(prov.name)}</strong>
                    ${pPrice ? `<span class="activity-provider-price">${escapeHtml(pPrice)}</span>` : ''}
                    ${prov.highlight ? `<small class="activity-provider-highlight">${escapeHtml(prov.highlight)}</small>` : ''}
                    <div class="activity-provider-links no-print">
                      <a href="${escapeHtml(pLink.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">
                        <span>${pLink.isDirect ? 'Site / Réserver' : 'Voir tarifs'}</span>
                        ${EXTERNAL_LINK_SVG}
                      </a>
                      <a href="${escapeHtml(pRev.primaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(pRev.primaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                      <a href="${escapeHtml(pRev.secondaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(pRev.secondaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : `
        <div class="activity-provider-row">
          <span class="provider-label">
            Prestataire : <strong>${escapeHtml(act.providerName || 'Site officiel / Billetterie')}</strong>
            ${act.note ? ` — ${escapeHtml(act.note)}` : ''}
          </span>
          <a href="${escapeHtml(providerLink.url)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">
            <span>${providerLink.isDirect ? 'Site du prestataire' : 'Voir tarifs & site'}</span>
            ${EXTERNAL_LINK_SVG}
          </a>
        </div>
      `;

  return `
    <li class="activity-row ${act.isMajorExpense ? 'activity-row--major' : 'activity-row--paid'}">
      <div class="activity-main">
        <span>${timeHtml}${customTagHtml}${escapeHtml(act.title)}</span>
        <span class="activity-right-meta">
          <span class="price-pill ${act.isMajorExpense ? 'price-pill--major' : 'price-pill--paid'}">
            ${act.isMajorExpense ? 'Frais important • ' : ''}${escapeHtml(priceLabel)}
          </span>
          ${actionsHtml}
        </span>
      </div>
      ${thumbsHtml}
      ${renderVerifiedReviewBlock(act, act.photoQuery || act.title, locationName, destination)}
      ${providersHtml}
    </li>
  `;
}

const AVOID_CATEGORY_LABELS = {
  visite: 'Visite à éviter',
  activite: 'Activité déconseillée',
  prestataire: 'Prestataire mal noté',
  restaurant: 'Resto déconseillé',
  piege: 'Piège à touristes'
};

function renderToAvoidBlock(toAvoid, locationName, destination) {
  const list = Array.isArray(toAvoid) ? toAvoid.filter((x) => x && x.name) : [];
  if (list.length === 0) return '';

  return `
    <div class="day-avoid-block">
      <div class="day-avoid-header">
        <strong>⚠️ À éviter sur cette étape (visites déconseillées &amp; prestataires mal notés — &gt; 50 avis)</strong>
      </div>
      <ul class="day-avoid-list">
        ${list
          .map((item) => {
            const catLabel = AVOID_CATEGORY_LABELS[item.category] || 'À éviter';
            const revCat =
              item.category === 'restaurant'
                ? 'restaurant'
                : item.category === 'prestataire'
                  ? 'avoid'
                  : 'activity';
            const rev = buildVerifiedReviewsLinks(item.name, locationName, destination, revCat);
            return `
              <li class="day-avoid-item">
                <div class="day-avoid-top">
                  <span class="avoid-cat-pill">${escapeHtml(catLabel)}</span>
                  ${item.isUserCustom ? '<span class="tag tag-lagoon">✓ Ajouté par vous</span>' : ''}
                  <strong>${escapeHtml(item.name)}</strong>
                  ${item.rating ? `<span class="avoid-rating-pill" title="Avis voyageurs validés (> 50 avis)">★ ${escapeHtml(item.rating)}</span>` : ''}
                  ${item.isUserCustom ? renderCustomBookingActions(item.customBookingId) : ''}
                </div>
                ${item.reason ? `<p class="day-avoid-reason">${escapeHtml(item.reason)}</p>` : ''}
                ${item.isUserCustom ? renderAttachmentThumbs(item.attachments) : ''}
                <div class="day-avoid-footer">
                  ${item.betterAlternative ? `<span class="avoid-alt-line">✅ <strong>Mieux vaut :</strong> ${escapeHtml(item.betterAlternative)}</span>` : '<span></span>'}
                  <span class="verified-reviews-links no-print">
                    <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" style="font-size:0.73rem;">${escapeHtml(rev.primaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                    <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" style="font-size:0.73rem;">${escapeHtml(rev.secondaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                  </span>
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
    </div>
  `;
}

function renderMealsBlock(meals, locationName, destination) {
  const lunchList = meals?.lunch || [];
  const dinnerList = meals?.dinner || [];
  if (lunchList.length === 0 && dinnerList.length === 0) return '';

  const renderSlot = (title, icon, items) => {
    if (items.length === 0) return '';
    return `
      <div class="meal-slot">
        <div class="meal-slot-title">${icon} ${title}</div>
        ${items
          .map((r) => {
            if (r.atAccommodation) {
              const customUrl = sanitizeExternalUrl(r.url);
              return `
                <div class="meal-item">
                  <div style="min-width:0;flex:1;">
                    <div class="meal-link" style="cursor:default;">
                      ${r.timeLabel ? `<span class="time-pill" style="margin-right:5px;">🕒 ${escapeHtml(r.timeLabel)}</span>` : ''}
                      <span class="tag tag-lagoon" style="margin-right:5px;">✓ Votre choix</span>
                      <span class="tag tag-ocean" style="margin-right:5px;">🛏️ À l'hébergement</span>
                      <strong>${escapeHtml(r.name)}</strong>
                    </div>
                    <small>${escapeHtml(r.cuisine || 'Repas pris à l\'hébergement')}</small>
                    ${customUrl ? `<div class="verified-reviews-links no-print" style="margin-top:2px;"><a href="${escapeHtml(customUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" style="font-size:0.72rem;">Lien ${EXTERNAL_LINK_SVG}</a></div>` : ''}
                    ${renderAttachmentThumbs(r.attachments)}
                  </div>
                  <div class="meal-item-right">
                    <span class="meal-price">${escapeHtml(r.priceRangeEur || 'Inclus')}</span>
                    ${r.isUserCustom ? renderCustomBookingActions(r.customBookingId) : ''}
                  </div>
                </div>
              `;
            }
            const link = resolveRestaurantUrl(r.name, locationName, destination, r.url);
            const rev = buildVerifiedReviewsLinks(r.name, locationName, destination, 'restaurant');
            return `
              <div class="meal-item">
                <div style="min-width:0;flex:1;">
                  <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="meal-link">
                    ${r.timeLabel ? `<span class="time-pill" style="margin-right:5px;">🕒 ${escapeHtml(r.timeLabel)}</span>` : ''}
                    ${r.isUserCustom ? '<span class="tag tag-lagoon" style="margin-right:5px;">✓ Votre choix</span>' : ''}<strong>${escapeHtml(r.name)}</strong> ${EXTERNAL_LINK_SVG}
                  </a>
                  <small>${escapeHtml(r.cuisine)}${r.rating ? ` • <span class="review-rating-pill">★ ${escapeHtml(r.rating)}</span>` : ''}</small>
                  ${r.reviewSnippet ? `<small class="review-snippet-text">« ${escapeHtml(r.reviewSnippet)} »</small>` : ''}
                  <div class="verified-reviews-links no-print" style="margin-top:2px;">
                    <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" style="font-size:0.72rem;">${escapeHtml(rev.primaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                    <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link" style="font-size:0.72rem;">${escapeHtml(rev.secondaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                  </div>
                  ${r.isUserCustom ? renderAttachmentThumbs(r.attachments) : ''}
                </div>
                <div class="meal-item-right">
                  <span class="meal-price">${escapeHtml(r.priceRangeEur)}</span>
                  ${r.isUserCustom ? renderCustomBookingActions(r.customBookingId) : ''}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  return `
    <div class="meals-block">
      <div class="subblock-heading">Idées de restaurants sur l'étape</div>
      <div class="meals-grid">
        ${renderSlot('Midi', '☀️', lunchList)}
        ${renderSlot('Soir', '🌙', dinnerList)}
      </div>
    </div>
  `;
}

function renderAccommodationsBlock(day, criteria, destination) {
  const options = (day.accommodationOptions || []).filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0));
  if (options.length === 0) return '';

  const allCustom = options.every((a) => a.isUserCustom);
  const { checkIn, checkOut } = getStepStayDates(criteria.startDate, day.dayNumber);
  const stageSearch = buildAccommodationSearchLinks({
    queryName: day.locationName,
    locationName: day.locationName,
    destination,
    checkIn,
    checkOut,
    adults: criteria.adults,
    childrenAges: criteria.childrenAges
  });

  const dateLabel = checkIn && checkOut ? `Nuit du ${formatDateFr(checkIn, true)} → ${formatDateFr(checkOut, true)}` : 'Hébergements suggérés';

  return `
    <div class="accom-block">
      <div class="accom-block-header">
        <div>
          <span class="subblock-heading" style="color:var(--lagoon-700);">${allCustom ? '✓ Votre hébergement choisi' : 'Hébergements réels suggérés (Hôtels / Gîtes)'}</span>
          <small style="display:block;color:var(--text-secondary);font-size:0.75rem;">${escapeHtml(dateLabel)}</small>
        </div>
        ${
          allCustom
            ? ''
            : `<div class="accom-search-pills">
                <a href="${escapeHtml(stageSearch.bookingUrl)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--booking">
                  Booking.com ${EXTERNAL_LINK_SVG}
                </a>
                <a href="${escapeHtml(stageSearch.googleHotelsUrl)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--google">
                  Google Hotels ${EXTERNAL_LINK_SVG}
                </a>
                <a href="${escapeHtml(stageSearch.airbnbUrl)}" target="_blank" rel="noopener noreferrer" class="search-pill search-pill--airbnb">
                  Airbnb / Gîtes ${EXTERNAL_LINK_SVG}
                </a>
              </div>`
        }
      </div>

      <div class="accom-options-list">
        ${options
          .map((opt) => {
            const officialUrl = sanitizeExternalUrl(opt.websiteUrl);
            const priceLabel =
              opt.isUserCustom && !(opt.estimatedNightEur > 0)
                ? 'Inclus / déjà réglé'
                : `~${formatEur(opt.estimatedNightEur)} / nuit`;

            if (opt.isUserCustom) {
              return `
                <div class="accom-option-row">
                  <div class="accom-option-info">
                    <strong><span class="tag tag-lagoon" style="margin-right:6px;">✓ Votre choix</span>${opt.timeLabel ? `<span class="time-pill" style="margin-right:6px;">🕒 ${escapeHtml(opt.timeLabel)}</span>` : ''}${escapeHtml(opt.name)}</strong>
                    <small>${escapeHtml(opt.type)} • ${escapeHtml(opt.roomConfig)}${opt.note ? ` — ${escapeHtml(opt.note)}` : ''}</small>
                    ${
                      officialUrl
                        ? `<div class="accom-option-links"><a href="${escapeHtml(officialUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Site officiel ${EXTERNAL_LINK_SVG}</a></div>`
                        : ''
                    }
                    ${renderAttachmentThumbs(opt.attachments)}
                  </div>
                  <div class="accom-option-right">
                    <span class="accom-price">${escapeHtml(priceLabel)}</span>
                    ${renderCustomBookingActions(opt.customBookingId)}
                  </div>
                </div>
              `;
            }

            const rev = buildVerifiedReviewsLinks(opt.name, day.locationName, destination, 'hotel');
            const hotelSearch = buildAccommodationSearchLinks({
              queryName: `${opt.name} ${day.locationName}`,
              locationName: day.locationName,
              destination,
              checkIn,
              checkOut,
              adults: criteria.adults,
              childrenAges: criteria.childrenAges
            });
            return `
              <div class="accom-option-row">
                <div class="accom-option-info">
                  <strong>${escapeHtml(opt.name)}${opt.rating ? ` <span class="review-rating-pill" title="Avis voyageurs validés (> 50 avis)">★ ${escapeHtml(opt.rating)}</span>` : ''}</strong>
                  <small>${escapeHtml(opt.type)} • ${escapeHtml(opt.roomConfig)}${opt.note ? ` — ${escapeHtml(opt.note)}` : ''}</small>
                  ${opt.reviewSnippet ? `<small class="review-snippet-text" style="display:block;margin-top:3px;">« ${escapeHtml(opt.reviewSnippet)} »</small>` : ''}
                  <div class="accom-option-links">
                    <a href="${escapeHtml(hotelSearch.bookingUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Dispo Booking ${EXTERNAL_LINK_SVG}</a>
                    <a href="${escapeHtml(hotelSearch.googleHotelsUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Google Hotels ${EXTERNAL_LINK_SVG}</a>
                    <a href="${escapeHtml(rev.primaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(rev.primaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                    <a href="${escapeHtml(rev.secondaryUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">${escapeHtml(rev.secondaryLabel)} ${EXTERNAL_LINK_SVG}</a>
                    ${
                      officialUrl && /^https?:\/\/[^/]+\/?$/i.test(officialUrl)
                        ? `<a href="${escapeHtml(officialUrl)}" target="_blank" rel="noopener noreferrer" class="inline-ext-link">Site officiel ${EXTERNAL_LINK_SVG}</a>`
                        : ''
                    }
                  </div>
                </div>
                <span class="accom-price">${escapeHtml(priceLabel)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

export function renderCircuitsTab({
  cardsContainer,
  headerContainer,
  stepNavContainer,
  timelineContainer,
  daysCountLabel,
  mapSubtitle,
  plan,
  criteria,
  selectedCircuit,
  onSelectCircuit,
  onFocusDay,
  onDuplicateDay,
  onRemoveDay,
  onPatchDay,
  onOpenCustomBookingForDay,
  onEditCustomBooking,
  onDeleteCustomBooking,
  onPreviewAttachment,
  onCircuitExpanded = null,
  onToast = () => {}
}) {
  const totalTravelers = Math.max(1, criteria.adults + criteria.childrenAges.length);

  // 1. Cartes comparatives des circuits
  cardsContainer.innerHTML = plan.circuits
    .map((circuit, idx) => {
      const isSelected = circuit.id === selectedCircuit.id;
      const tagClass = STYLE_TAG_CLASSES[idx % STYLE_TAG_CLASSES.length];
      const perPerson = circuit.budgetEstimateEur.grandTotal / totalTravelers;
      const cardIsOverview = isCircuitOverviewOnly(circuit);

      return `
        <article class="circuit-card ${isSelected ? 'selected' : ''}" data-circuit-id="${escapeHtml(circuit.id)}" data-circuit-idx="${idx % 4}" tabindex="0" role="button" aria-pressed="${isSelected}">
          <div class="circuit-card-top">
            <span class="tag ${tagClass}">${escapeHtml(circuit.style)}</span>
            ${isSelected ? '<span class="selected-indicator">● Sélectionné</span>' : ''}
          </div>
          <h3>${escapeHtml(circuit.title)}</h3>
          <p class="circuit-tagline">${escapeHtml(circuit.tagline)}</p>
          <ul class="circuit-highlights">
            ${circuit.highlights.slice(0, 3).map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
          <div class="circuit-metrics">
            <div class="metric-box">
              <small>Budget estimé (groupe)</small>
              <strong>${formatEur(circuit.budgetEstimateEur.grandTotal)}</strong>
            </div>
            <div class="metric-box">
              <small>Soit / voyageur</small>
              <strong>~${formatEur(perPerson)}</strong>
            </div>
            <div class="metric-box">
              <small>Distance &amp; rythme</small>
              <strong>${circuit.totalDistanceKm} km • ${escapeHtml(circuit.pace)}</strong>
            </div>
            <div class="metric-box">
              <small>Météo / Vol</small>
              <strong>${escapeHtml(circuit.weatherBadge)}</strong>
            </div>
          </div>
          ${
            cardIsOverview
              ? `
            <div class="circuit-card-expand-wrap no-print">
              <button type="button" class="btn btn-coral btn-sm btn-full js-card-expand-circuit" data-circuit-id="${escapeHtml(circuit.id)}">
                ⚡ Générer le détail
              </button>
            </div>
          `
              : ''
          }
        </article>
      `;
    })
    .join('');

  cardsContainer.querySelectorAll('.circuit-card').forEach((card) => {
    const activate = () => onSelectCircuit(card.dataset.circuitId);
    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });

  cardsContainer.querySelectorAll('.js-card-expand-circuit').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetId = btn.dataset.circuitId;
      if (targetId && targetId !== selectedCircuit.id) {
        onSelectCircuit(targetId);
      }
      requestAnimationFrame(() => {
        const expandEl = document.getElementById('overviewExpandCard');
        if (expandEl) {
          expandEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          expandEl.classList.add('is-highlighted');
          setTimeout(() => expandEl.classList.remove('is-highlighted'), 1400);
        }
      });
    });
  });

  // 2. En-tête du circuit sélectionné (hauteur harmonisée entre les solutions)
  const buildCircuitHeaderHtml = (targetCircuit) => {
    const cFp = targetCircuit.flightPlan;
    const cRouteBadge = cFp.isOpenJaw
      ? `<span class="tag tag-coral">Multi-destinations : ${escapeHtml(cFp.arrivalAirport.iata)} → ${escapeHtml(cFp.departureAirport.iata)}</span>`
      : `<span class="tag tag-ocean">Aller-Retour : ${escapeHtml(cFp.arrivalAirport.iata)}</span>`;
    const isOv = isCircuitOverviewOnly(targetCircuit);

    return `
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="tag tag-lagoon">${escapeHtml(targetCircuit.style)}</span>
          ${cRouteBadge}
          ${
            isOv
              ? `<button type="button" class="btn btn-coral btn-xs js-header-expand-circuit no-print" data-circuit-id="${escapeHtml(targetCircuit.id)}">⚡ Générer le détail</button>`
              : ''
          }
        </div>
        <h3>${escapeHtml(targetCircuit.title)}</h3>
        <p>${escapeHtml(targetCircuit.tagline)}</p>
      </div>
      <div class="detail-header-stats">
        <div class="stat-pill">
          <small>Distance totale</small>
          <strong>${targetCircuit.totalDistanceKm} km</strong>
        </div>
        <div class="stat-pill">
          <small>Durée</small>
          <strong>${targetCircuit.days.length} jours</strong>
        </div>
        <div class="stat-pill">
          <small>Budget global estimé</small>
          <strong>${formatEur(targetCircuit.budgetEstimateEur.grandTotal)}</strong>
        </div>
      </div>
    `;
  };

  headerContainer.innerHTML = buildCircuitHeaderHtml(selectedCircuit);
  headerContainer.querySelectorAll('.js-header-expand-circuit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const expandEl = document.getElementById('overviewExpandCard');
      if (expandEl) {
        expandEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        expandEl.classList.add('is-highlighted');
        setTimeout(() => expandEl.classList.remove('is-highlighted'), 1400);
      }
    });
  });
  if ((plan.circuits || []).length > 1) {
    const measuredW =
      headerContainer.getBoundingClientRect().width ||
      headerContainer.parentElement?.getBoundingClientRect().width ||
      Math.min(window.innerWidth - 56, 1404);
    const probe = document.createElement('div');
    probe.className = headerContainer.className;
    probe.style.cssText = `position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;width:${measuredW}px;min-height:0;box-sizing:border-box;`;
    document.body.appendChild(probe);
    let maxH = 0;
    plan.circuits.forEach((c) => {
      probe.innerHTML = buildCircuitHeaderHtml(c);
      const h = probe.getBoundingClientRect().height;
      if (h > maxH) maxH = h;
    });
    document.body.removeChild(probe);
    if (maxH > 0) {
      headerContainer.style.minHeight = `${Math.ceil(maxH)}px`;
    }
  } else {
    headerContainer.style.minHeight = '';
  }

  daysCountLabel.textContent = `${selectedCircuit.days.length} étapes • cliquez sur un jour pour déplier`;
  mapSubtitle.textContent = `${selectedCircuit.title} — synchronisée avec l'étape sélectionnée`;

  const days = selectedCircuit.days || [];
  if (!days.some((d) => d.dayNumber === store.activeDayNumber)) {
    store.activeDayNumber = days[0]?.dayNumber || 1;
  }

  if (!store.expandedDays) {
    store.expandedDays = new Set([store.activeDayNumber]);
  }

  const isAndroidApp = document.documentElement.classList.contains('is-android-app');
  const scrollDayCardBelowHeader = (dayNum) => {
    const card = timelineContainer.querySelector(`.day-card[data-day-number="${dayNum}"]`);
    if (!card) return;
    const hdr = document.querySelector('.app-header');
    const hdrBottom = hdr ? hdr.getBoundingClientRect().bottom : 0;
    const targetY = Math.max(0, Math.round(window.scrollY + card.getBoundingClientRect().top - hdrBottom - 6));
    window.scrollTo({ top: targetY, behavior: 'auto' });
  };
  const scheduleAndroidDayScroll = (dayNum) => {
    if (!isAndroidApp) return;
    requestAnimationFrame(() => requestAnimationFrame(() => scrollDayCardBelowHeader(dayNum)));
    setTimeout(() => scrollDayCardBelowHeader(dayNum), 120);
  };

  const renderStepsAndNavigator = (scrollToActive = false) => {
    const activeDayNum = store.activeDayNumber;
    const activeIdx = Math.max(0, days.findIndex((d) => d.dayNumber === activeDayNum));
    const currentDay = days[activeIdx] || days[0];

    if (daysCountLabel) {
      daysCountLabel.textContent = `${selectedCircuit.days.length} étapes • cliquez sur un jour pour déplier`;
    }

    // 3a. Barre de navigation rapide J1..Jn + Précédent / Suivant + Tout déplier
    if (stepNavContainer && currentDay) {
      stepNavContainer.innerHTML = `
        <div class="step-nav-top">
          <div style="font-size:0.88rem;">
            <span class="tag tag-ocean" style="margin-right:6px;">Jour ${currentDay.dayNumber} / ${days.length}</span>
            <strong>${escapeHtml(currentDay.title)}</strong>
            <span style="color:var(--text-muted);"> — ${escapeHtml(currentDay.locationName)}</span>
          </div>
          <div class="step-nav-controls">
            <button type="button" class="btn btn-outline btn-xs js-step-prev" ${activeIdx <= 0 ? 'disabled' : ''}>◀ Précédent</button>
            <button type="button" class="btn btn-outline btn-xs js-step-next" ${activeIdx >= days.length - 1 ? 'disabled' : ''}>Suivant ▶</button>
            <button type="button" class="btn btn-secondary btn-xs js-step-toggle-all">
              ${store.expandAllDays ? 'Tout replier' : 'Tout déplier'}
            </button>
          </div>
        </div>
        <div class="step-pills-strip" role="tablist" aria-label="Accès direct par jour">
          ${days
            .map(
              (d) => `
              <button
                type="button"
                class="step-pill-btn ${d.dayNumber === activeDayNum ? 'active' : ''}"
                data-jump-day="${d.dayNumber}"
                title="Jour ${d.dayNumber} : ${escapeHtml(d.title)}"
              >
                <span>J${d.dayNumber}</span>
                <span class="step-pill-city">${escapeHtml(d.locationName)}</span>
              </button>
            `
            )
            .join('')}
        </div>
      `;

      const prevBtn = stepNavContainer.querySelector('.js-step-prev');
      const nextBtn = stepNavContainer.querySelector('.js-step-next');
      const toggleAllBtn = stepNavContainer.querySelector('.js-step-toggle-all');

      if (prevBtn) {
        prevBtn.addEventListener('click', () => {
          if (activeIdx > 0) {
            const targetDay = days[activeIdx - 1].dayNumber;
            store.activeDayNumber = targetDay;
            if (isAndroidApp) {
              store.expandAllDays = false;
              store.expandedDays = new Set([targetDay]);
            } else {
              store.expandedDays.add(targetDay);
            }
            renderStepsAndNavigator(true);
            onFocusDay(targetDay);
          }
        });
      }

      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          if (activeIdx < days.length - 1) {
            const targetDay = days[activeIdx + 1].dayNumber;
            store.activeDayNumber = targetDay;
            if (isAndroidApp) {
              store.expandAllDays = false;
              store.expandedDays = new Set([targetDay]);
            } else {
              store.expandedDays.add(targetDay);
            }
            renderStepsAndNavigator(true);
            onFocusDay(targetDay);
          }
        });
      }

      if (toggleAllBtn) {
        toggleAllBtn.addEventListener('click', () => {
          store.expandAllDays = !store.expandAllDays;
          if (!store.expandAllDays) {
            store.expandedDays = new Set([store.activeDayNumber]);
          }
          renderStepsAndNavigator(false);
        });
      }

      stepNavContainer.querySelectorAll('[data-jump-day]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetDay = Number(btn.dataset.jumpDay);
          store.activeDayNumber = targetDay;
          if (isAndroidApp) {
            store.expandAllDays = false;
            store.expandedDays = new Set([targetDay]);
          } else {
            store.expandedDays.add(targetDay);
          }
          renderStepsAndNavigator(true);
          onFocusDay(targetDay);
        });
      });
    }

    // 3b. Liste d'étapes en accordéon libre (Vue détaillée avec tiroirs escamotables)
    const selectedIsOverview = isCircuitOverviewOnly(selectedCircuit);
    const expandBannerHtml = selectedIsOverview
      ? `
        <div id="overviewExpandCard" class="card overview-expand-card no-print">
          <div class="overview-expand-head">
            <span class="tag tag-ocean">Mode 2 temps — Aperçu léger</span>
            <h4>⚡ Générer le détail complet uniquement pour ce circuit</h4>
            <p class="field-meta">Les 3 circuits ont été générés en version légère pour plus de rapidité. Générez maintenant le détail complet (activités, hôtels, restaurants, transports détaillés et agences/voyagistes) pour <strong>« ${escapeHtml(selectedCircuit.title)} »</strong>.</p>
          </div>
          <div class="deep-tours-actions-row">
            <button type="button" id="btnLaunchExpandCircuit" class="btn btn-coral btn-sm">🚀 1. Générer le détail jour par jour dans mon IA</button>
          </div>
          <div id="expandCircuitStatus" class="field-meta" style="display:none;"></div>
          <div class="personal-note-field" style="margin-top:8px;">
            <label class="personal-note-field-label" for="textareaExpandCircuitImport">2. Collez ici la réponse de votre assistant IA</label>
            <textarea id="textareaExpandCircuitImport" rows="4" placeholder="Collez ici la réponse générée par votre assistant IA pour ce circuit…"></textarea>
          </div>
          <div class="deep-tours-actions-row">
            <button type="button" id="btnPasteExpandCircuit" class="btn btn-outline btn-sm">📋 Coller</button>
            <button type="button" id="btnApplyExpandCircuit" class="btn btn-primary btn-sm">✅ Appliquer le détail au circuit</button>
          </div>
        </div>
      `
      : '';

    timelineContainer.innerHTML =
      expandBannerHtml +
      days
      .map((day) => {
        const isActive = day.dayNumber === activeDayNum;
        const isExpanded = store.expandAllDays || store.expandedDays.has(day.dayNumber);

        const paidCount = (day.activities || []).filter((a) => a.isPaid).length;
        const firstAccom = (day.accommodationOptions || []).find((a) => a && a.estimatedNightEur > 0);
        const quickBits = [];
        if (paidCount > 0) quickBits.push(`${paidCount} visite${paidCount > 1 ? 's' : ''} payante${paidCount > 1 ? 's' : ''}`);
        if (firstAccom) quickBits.push(`~${formatEur(firstAccom.estimatedNightEur)}/nuit`);

        const activitiesHtml = (day.activities || [])
          .map((act) => renderActivityRow(act, plan.destination, totalTravelers, day.locationName))
          .join('');

        const avoidList = Array.isArray(day.toAvoid) ? day.toAvoid.filter((x) => x && x.name) : [];
        const avoidHtml = renderToAvoidBlock(avoidList, day.locationName, plan.destination);
        const tipHtml = day.logisticsTip
          ? `<div class="day-tip"><strong>Conseil logistique :</strong> ${escapeHtml(day.logisticsTip)}</div>`
          : '';

        const lunchCount = day.meals?.lunch?.length || 0;
        const dinnerCount = day.meals?.dinner?.length || 0;
        const mealsCount = lunchCount + dinnerCount;
        const mealsHtml = renderMealsBlock(day.meals, day.locationName, plan.destination);

        const validAccoms = (day.accommodationOptions || []).filter((a) => a && (a.isUserCustom || a.estimatedNightEur > 0));
        const allAccomsCustom = validAccoms.length > 0 && validAccoms.every((a) => a.isUserCustom);
        const minNight = validAccoms.length > 0 ? Math.min(...validAccoms.map((a) => Number(a.estimatedNightEur) || 0)) : 0;
        const accomHtml = renderAccommodationsBlock(day, criteria, plan.destination);

        const avoidDrawer = avoidHtml
          ? `
            <details class="day-detail-drawer day-detail-drawer--avoid">
              <summary>
                <span>⚠️ Points à éviter &amp; pièges</span>
                <span class="drawer-meta-pill">${avoidList.length} signalement${avoidList.length > 1 ? 's' : ''}</span>
              </summary>
              <div class="day-detail-drawer-body">${avoidHtml}</div>
            </details>
          `
          : '';

        const mealsDrawer = mealsHtml
          ? `
            <details class="day-detail-drawer day-detail-drawer--meals">
              <summary>
                <span>🍽️ Restauration — Midi &amp; Soir</span>
                <span class="drawer-meta-pill">${mealsCount} adresse${mealsCount > 1 ? 's' : ''}</span>
              </summary>
              <div class="day-detail-drawer-body">${mealsHtml}</div>
            </details>
          `
          : '';

        const accomDrawer = accomHtml
          ? `
            <details class="day-detail-drawer day-detail-drawer--accom">
              <summary>
                <span>🛏️ ${allAccomsCustom ? 'Votre hébergement choisi' : 'Hébergements suggérés'}</span>
                <span class="drawer-meta-pill">${allAccomsCustom ? (minNight > 0 ? `~${formatEur(minNight)}/nuit` : 'Inclus / déjà réglé') : `${validAccoms.length} option${validAccoms.length > 1 ? 's' : ''} • dès ~${formatEur(minNight)}/nuit`}</span>
              </summary>
              <div class="day-detail-drawer-body">${accomHtml}</div>
            </details>
          `
          : '';

        const detailedDrawersHtml = `
          ${tipHtml}
          ${(avoidDrawer || mealsDrawer || accomDrawer) ? `<div class="day-drawers-stack">${avoidDrawer}${mealsDrawer}${accomDrawer}</div>` : ''}
        `;

        return `
          <article class="day-card ${isActive ? 'active-day' : ''} ${isExpanded ? 'is-expanded' : ''}" data-day-number="${day.dayNumber}">
            <button type="button" class="day-card-summary-btn js-day-toggle" data-day-number="${day.dayNumber}" aria-expanded="${isExpanded}">
              <div class="day-title-wrap">
                <div class="day-number-badge">J${day.dayNumber}</div>
                <div>
                  <h4>${escapeHtml(day.title)}</h4>
                  <div class="day-location">${escapeHtml(day.locationName)}</div>
                  ${!isExpanded && quickBits.length > 0 ? `<div class="day-quick-meta">${escapeHtml(quickBits.join(' • '))}</div>` : ''}
                </div>
              </div>
              <div class="day-summary-right">
                <span class="day-travel-badge">${escapeHtml(day.travelTime)}</span>
                <span class="day-chevron" title="${isExpanded ? 'Réduire cette journée' : 'Agrandir cette journée'}" aria-hidden="true">▾</span>
              </div>
            </button>

            <div class="day-card-body">
              <div class="day-photos-strip no-print" data-photo-day="${day.dayNumber}" hidden></div>
              ${day.summary ? `<p class="day-overview-summary">${escapeHtml(day.summary)}</p>` : ''}
              ${activitiesHtml ? `<ul class="activity-list">${activitiesHtml}</ul>` : ''}
              ${detailedDrawersHtml}
              ${
                selectedIsOverview && !activitiesHtml && !avoidDrawer && !mealsDrawer && !accomDrawer
                  ? `<p class="day-overview-empty-hint no-print">Aperçu léger — cliquez sur <strong>« ⚡ Générer le détail »</strong> ci-dessus pour charger les visites, restaurants, hébergements, transports et agences.</p>`
                  : ''
              }
              <div class="day-quick-edit-bar no-print">
                <button type="button" class="btn btn-outline btn-xs js-add-custom-booking-day" data-day-number="${day.dayNumber}" title="Ajouter directement sur cette journée : hébergement, restaurant, idée de visite, sortie ou chose à éviter">
                  + Ajouter sur ce jour (Hôtel, Resto, Visite, À éviter)
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    // Charge les vraies photos touristiques de la zone pour les journées dépliées
    days
      .filter((day) => store.expandAllDays || store.expandedDays.has(day.dayNumber))
      .forEach((day) => {
        const stripEl = timelineContainer.querySelector(`.day-photos-strip[data-photo-day="${day.dayNumber}"]`);
        if (!stripEl) return;
        fetchDayHighlightPhotosAsync(day, plan.destination).then((photos) => {
          if (!stripEl.isConnected || !Array.isArray(photos) || photos.length === 0) return;
          const moreUrl = buildGoogleTouristPhotosUrl(day.locationName, plan.destination);
          stripEl.innerHTML = `${photos
            .map(
              (p) => `
              <a href="${escapeHtml(p.pageUrl)}" target="_blank" rel="noopener noreferrer" class="day-photo-card" title="${escapeHtml(p.caption)} — ${escapeHtml(p.source)}">
                <img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.caption)}" loading="lazy" />
                <div class="day-photo-caption">
                  <strong>${escapeHtml(p.caption)}</strong>
                  <span>${escapeHtml(p.source)} ↗</span>
                </div>
              </a>
            `
            )
            .join('')}
            <a href="${escapeHtml(moreUrl)}" target="_blank" rel="noopener noreferrer" class="day-photo-more-card" title="Voir plus de photos touristiques de ${escapeHtml(day.locationName)}">
              <span>📷 + de photos</span>
              <small>${escapeHtml(day.locationName)} ↗</small>
            </a>`;
          stripEl.hidden = false;
        });
      });

    timelineContainer.querySelectorAll('.js-day-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clickedDay = Number(btn.dataset.dayNumber);
        const wasExpanded = store.expandAllDays || store.expandedDays.has(clickedDay);

        if (wasExpanded) {
          // Réduire cette journée (même si "Tout déplier" était actif)
          if (store.expandAllDays) {
            store.expandAllDays = false;
            store.expandedDays = new Set(days.map((d) => d.dayNumber).filter((n) => n !== clickedDay));
          } else {
            store.expandedDays.delete(clickedDay);
          }
          renderStepsAndNavigator(false);
        } else {
          // Agrandir cette journée (accordéon exclusif sur Android) et centrer la carte dessus
          if (isAndroidApp) {
            store.expandAllDays = false;
            store.expandedDays = new Set([clickedDay]);
          } else {
            store.expandedDays.add(clickedDay);
          }
          store.activeDayNumber = clickedDay;
          renderStepsAndNavigator(false);
          onFocusDay(clickedDay);
          scheduleAndroidDayScroll(clickedDay);
        }
      });
    });

    timelineContainer.querySelectorAll('.js-duplicate-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onDuplicateDay === 'function') {
          onDuplicateDay(Number(btn.dataset.dayNumber));
        }
      });
    });

    timelineContainer.querySelectorAll('.js-remove-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onRemoveDay === 'function') {
          onRemoveDay(Number(btn.dataset.dayNumber));
        }
      });
    });

    timelineContainer.querySelectorAll('.js-patch-specific-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onPatchDay === 'function') {
          onPatchDay(Number(btn.dataset.dayNumber), btn.dataset.dayLocation || '');
        }
      });
    });

    timelineContainer.querySelectorAll('.js-add-custom-booking-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onOpenCustomBookingForDay === 'function') {
          onOpenCustomBookingForDay(Number(btn.dataset.dayNumber));
        }
      });
    });

    timelineContainer.querySelectorAll('.js-edit-day-booking').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof onEditCustomBooking === 'function') {
          onEditCustomBooking(btn.dataset.bookingId);
        }
      });
    });

    timelineContainer.querySelectorAll('.js-delete-day-booking').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof onDeleteCustomBooking === 'function') {
          onDeleteCustomBooking(btn.dataset.bookingId);
        }
      });
    });

    timelineContainer.querySelectorAll('.js-preview-attachment').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof onPreviewAttachment === 'function') {
          onPreviewAttachment({
            src: btn.dataset.imgSrc,
            name: btn.dataset.imgName,
            kind: btn.dataset.imgKind
          });
        }
      });
    });

    if (scrollToActive) {
      if (isAndroidApp) {
        scheduleAndroidDayScroll(activeDayNum);
      } else {
        const activeEl = timelineContainer.querySelector(`.day-card[data-day-number="${activeDayNum}"]`);
        if (activeEl) {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }

    if (selectedIsOverview) {
      const launchExpBtn = timelineContainer.querySelector('#btnLaunchExpandCircuit');
      const statusExpEl = timelineContainer.querySelector('#expandCircuitStatus');
      const textareaExpEl = timelineContainer.querySelector('#textareaExpandCircuitImport');
      const pasteExpBtn = timelineContainer.querySelector('#btnPasteExpandCircuit');
      const applyExpBtn = timelineContainer.querySelector('#btnApplyExpandCircuit');

      launchExpBtn?.addEventListener('click', async () => {
        const promptText = buildCircuitDetailExpansionPrompt(criteria, selectedCircuit);
        const ai = getWebAiAssistant(store.settings?.preferredWebAi || 'gemini');
        try {
          await navigator.clipboard.writeText(promptText);
        } catch {
          // ignore
        }
        window.dispatchEvent(
          new CustomEvent('cap:patch-ai-prompt-ready', {
            detail: { prompt: promptText, providerId: ai.id }
          })
        );
        if (!document.documentElement.classList.contains('is-android-app')) {
          window.open(ai.url, '_blank', 'noopener,noreferrer');
        }
        if (statusExpEl) {
          statusExpEl.style.display = 'block';
          statusExpEl.textContent = `Demande copiée ! Collez-la dans ${ai.shortName} (Ctrl+V), puis collez la réponse ci-dessous.`;
        }
        onToast(`Demande de détail copiée ! ${ai.shortName} ouvert.`, 'success');
      });

      pasteExpBtn?.addEventListener('click', async () => {
        try {
          const clip = await navigator.clipboard.readText();
          if (clip && textareaExpEl) {
            textareaExpEl.value = clip;
            onToast('Réponse collée depuis le presse-papiers.', 'info');
          }
        } catch {
          textareaExpEl?.focus();
        }
      });

      applyExpBtn?.addEventListener('click', () => {
        try {
          const patchObj = parseCircuitPatchJson(textareaExpEl?.value || '');
          const { plan: updatedPlan } = applyCircuitPatchToPlan(plan, selectedCircuit.id, patchObj);
          onToast('Détail complet appliqué au circuit !', 'success');
          if (typeof onCircuitExpanded === 'function') {
            onCircuitExpanded(updatedPlan);
          }
        } catch (err) {
          if (statusExpEl) {
            statusExpEl.style.display = 'block';
            statusExpEl.textContent = err.message;
          }
          onToast(err.message, 'error');
        }
      });
    }
  };

  renderStepsAndNavigator(false);
}

/**
 * Ouvre et met en évidence la carte du jour lorsqu'un marqueur Leaflet est cliqué.
 */
export function highlightDayCard(timelineContainer, stepNavContainer, dayNumber) {
  store.activeDayNumber = dayNumber;
  if (!store.expandedDays) store.expandedDays = new Set();
  store.expandedDays.add(dayNumber);

  const card = timelineContainer.querySelector(`.day-card[data-day-number="${dayNumber}"]`);
  if (card) {
    if (!card.classList.contains('is-expanded')) {
      const targetBtn = timelineContainer.querySelector(`.js-day-toggle[data-day-number="${dayNumber}"]`);
      if (targetBtn) targetBtn.click();
    } else {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

const EVENT_CATEGORY_META = {
  festival: { emoji: '🎊', label: 'Festival / Carnaval' },
  spectacle: { emoji: '🎭', label: 'Spectacle / Concert' },
  concert: { emoji: '🎵', label: 'Concert / Scène' },
  local: { emoji: '📍', label: 'Événement local' },
  sport: { emoji: '🏆', label: 'Événement sportif' },
  culture: { emoji: '🎨', label: 'Culture & Exposition' }
};

const ADVANCE_BOOKING_CATEGORY_META = {
  musee: { emoji: '🏛️', label: 'Musée / Monument' },
  attraction: { emoji: '🎢', label: 'Attraction / Activité' },
  spectacle: { emoji: '🎭', label: 'Spectacle / Show' },
  nature: { emoji: '🌿', label: 'Parc / Site naturel' },
  autre: { emoji: '📌', label: 'Visite incontournable' }
};

const MAJOR_SEVERITY_META = {
  eleve: { badge: '🔴 Impact élevé — Forte affluence', cls: 'major-severity--high' },
  modere: { badge: '🟠 Impact modéré — Vigilance', cls: 'major-severity--med' },
  info: { badge: 'ℹ️ À noter sur la période', cls: 'major-severity--info' }
};

/**
 * Rendu du sous-onglet 2.2 :
 *   1. Événements, spectacles & fêtes locales (avec réservation)
 *   2. Visites & sites à réserver très longtemps à l'avance
 *   3. Avertissements — Événements majeurs & perturbations possibles
 */
export function renderEventsAndAlertsTab(container, { plan, criteria }) {
  if (!container) return;
  const events = Array.isArray(plan?.eventsAndFestivals) ? plan.eventsAndFestivals : [];
  const advanceBookings = Array.isArray(plan?.advanceBookingAlerts) ? plan.advanceBookingAlerts : [];
  const majors = Array.isArray(plan?.majorDisruptiveEvents) ? plan.majorDisruptiveEvents : [];
  const destLabel = escapeHtml(plan?.destination || criteria?.destination || 'Votre destination');
  const periodLabel =
    criteria?.startDate && criteria?.endDate
      ? `${formatDateFr(criteria.startDate)} → ${formatDateFr(criteria.endDate)}`
      : escapeHtml(plan?.seasonSummary?.periodLabel || 'Période sélectionnée');

  const eventCardsHtml =
    events.length > 0
      ? `<div class="events-grid">
          ${events
            .map((ev) => {
              const cat = EVENT_CATEGORY_META[ev.category] || { emoji: '🎉', label: 'Événement' };
              const safeUrl = sanitizeExternalUrl(ev.bookingUrl || ev.url);
              const ticketSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${ev.name} ${ev.location || plan?.destination || ''} billets réservation`.trim())}`;
              const infoSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${ev.name} ${ev.location || plan?.destination || ''} ${ev.dates || ''}`.trim())}`;
              const reserveHref = safeUrl || ticketSearchUrl;
              const reserveLabel = safeUrl ? '🎟️ Réserver / Billetterie' : '🎟️ Trouver des billets';
              return `
                <article class="card event-card">
                  <div class="event-card-top">
                    <span class="event-cat-pill">${cat.emoji} ${escapeHtml(cat.label)}</span>
                    <div class="event-card-badges">
                      ${ev.isRecurringAnnual ? '<span class="event-recurring-pill">🔁 Annuel</span>' : ''}
                      ${ev.priceEstimate ? `<span class="event-price-pill">💶 ${escapeHtml(ev.priceEstimate)}</span>` : ''}
                    </div>
                  </div>
                  <h4>${escapeHtml(ev.name)}</h4>
                  <div class="event-meta-row">
                    ${ev.dates ? `<span class="event-dates-pill">📅 ${escapeHtml(ev.dates)}</span>` : ''}
                    ${ev.location ? `<span class="event-location-pill">📍 ${escapeHtml(ev.location)}</span>` : ''}
                  </div>
                  ${ev.description ? `<p class="event-desc">${escapeHtml(ev.description)}</p>` : ''}
                  ${
                    ev.bookingTip
                      ? `<div class="event-tip-box"><strong>💡 Conseil &amp; billetterie :</strong> ${escapeHtml(ev.bookingTip)}</div>`
                      : ''
                  }
                  <div class="event-card-actions">
                    <!-- Défense en profondeur : échappement des attributs href issus de données importées -->
                    <a class="btn btn-primary btn-sm" href="${escapeHtml(reserveHref)}" target="_blank" rel="noopener noreferrer">${reserveLabel} ${EXTERNAL_LINK_SVG}</a>
                    <a class="btn btn-ghost btn-sm" href="${escapeHtml(infoSearchUrl)}" target="_blank" rel="noopener noreferrer">🔍 Infos Google ${EXTERNAL_LINK_SVG}</a>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>`
      : `<div class="card events-empty-card">
          <span>🎭</span>
          <div>
            <strong>Aucun événement spécifique répertorié dans ce voyage</strong>
            <p>Ce voyage a été importé ou généré sans rubrique événements détaillée, ou aucun spectacle/festival marquant n'a été identifié sur ces dates. Vous pouvez relancer une préparation pour obtenir les suggestions saisonnières et liens de réservation.</p>
          </div>
        </div>`;

  const advanceCardsHtml =
    advanceBookings.length > 0
      ? `<div class="advance-bookings-grid">
          ${advanceBookings
            .map((ab) => {
              const cat = ADVANCE_BOOKING_CATEGORY_META[ab.category] || ADVANCE_BOOKING_CATEGORY_META.autre;
              const safeUrl = sanitizeExternalUrl(ab.bookingUrl);
              const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${ab.name} ${ab.location || plan?.destination || ''} site officiel billets réservation`.trim())}`;
              const href = safeUrl || searchUrl;
              const btnLabel = safeUrl ? '🎟️ Réserver en avance (site officiel)' : '🎟️ Rechercher la billetterie officielle';
              return `
                <article class="card advance-booking-card">
                  <div class="event-card-top">
                    <span class="event-cat-pill">${cat.emoji} ${escapeHtml(cat.label)}</span>
                    <span class="advance-leadtime-pill">⏰ ${escapeHtml(ab.leadTime || 'Très en avance')}</span>
                  </div>
                  <h4>${escapeHtml(ab.name)}</h4>
                  ${ab.location ? `<p class="event-location">📍 ${escapeHtml(ab.location)}</p>` : ''}
                  ${ab.reason ? `<p class="event-desc">${escapeHtml(ab.reason)}</p>` : ''}
                  ${
                    ab.tip
                      ? `<div class="event-tip-box"><strong>🧭 Conseil :</strong> ${escapeHtml(ab.tip)}</div>`
                      : ''
                  }
                  <div class="event-card-actions">
                    <!-- Défense en profondeur : échappement de href issu de données importées -->
                    <a class="btn btn-secondary btn-sm" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${btnLabel} ${EXTERNAL_LINK_SVG}</a>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>`
      : `<div class="card events-empty-card events-empty-card--ok">
          <span>✅</span>
          <div>
            <strong>Aucune réservation obligatoire très anticipée signalée</strong>
            <p>Aucune visite à quota strict (plusieurs mois à l'avance) n'a été relevée pour cet itinéraire. Pour les sites populaires en haute saison, il reste conseillé de réserver quelques jours à l'avance.</p>
          </div>
        </div>`;

  const majorCardsHtml =
    majors.length > 0
      ? `<div class="major-events-grid">
          ${majors
            .map((m) => {
              const sev = MAJOR_SEVERITY_META[m.severity] || MAJOR_SEVERITY_META.modere;
              return `
                <article class="card major-event-card ${sev.cls}">
                  <div class="major-event-head">
                    <span class="major-severity-pill ${sev.cls}">${sev.badge}</span>
                    ${m.dates ? `<span class="event-dates-pill">📅 ${escapeHtml(m.dates)}</span>` : ''}
                  </div>
                  <h4>${escapeHtml(m.name)}</h4>
                  ${m.affectedArea ? `<p class="event-location">📍 Secteur concerné : <strong>${escapeHtml(m.affectedArea)}</strong></p>` : ''}
                  ${m.impact ? `<p class="event-desc">${escapeHtml(m.impact)}</p>` : ''}
                  ${
                    m.advice
                      ? `<div class="event-tip-box"><strong>💡 Conseil pratique :</strong> ${escapeHtml(m.advice)}</div>`
                      : ''
                  }
                </article>
              `;
            })
            .join('')}
        </div>`
      : `<div class="card events-empty-card events-empty-card--ok">
          <span>✅</span>
          <div>
            <strong>Aucun événement perturbateur majeur détecté</strong>
            <p>Aucun méga-événement mondial (JO, Coupe du monde, grand sommet international…) susceptible de saturer les hébergements ou transports n'a été signalé sur votre période. Vérifiez tout de même les jours fériés locaux avant de réserver.</p>
          </div>
        </div>`;

  container.innerHTML = `
    <div class="card events-header-card">
      <div>
        <span class="launchpad-kicker">Agenda, Billetterie &amp; Vigilance — ${destLabel}</span>
        <h3>Événements, réservations anticipées &amp; alertes (${periodLabel})</h3>
        <p>Suggestions de spectacles, festivals et fêtes locales avec accès billetterie, visites à réserver longtemps à l'avance, puis avertissements en cas d'événement majeur perturbateur.</p>
      </div>
      <div class="events-header-counters">
        <span class="pill-muted">🎉 ${events.length} événement${events.length > 1 ? 's' : ''}</span>
        <span class="pill-muted ${advanceBookings.length > 0 ? 'pill-advance-count' : ''}">⏳ ${advanceBookings.length} réservation${advanceBookings.length > 1 ? 's' : ''} anticipée${advanceBookings.length > 1 ? 's' : ''}</span>
        <span class="pill-muted ${majors.length > 0 ? 'pill-alert-count' : ''}">⚠️ ${majors.length} alerte${majors.length > 1 ? 's' : ''}</span>
      </div>
    </div>

    <details class="card infos-category-drawer infos-category-drawer--events">
      <summary class="infos-category-summary">
        <div class="infos-category-top-row">
          <span class="infos-category-badge infos-category-badge--events">🎉 Événements &amp; Spectacles</span>
          <div class="infos-category-summary-right">
            <span class="infos-category-count">${events.length} suggestion${events.length > 1 ? 's' : ''}</span>
            <span class="infos-category-chevron" aria-hidden="true">▾</span>
          </div>
        </div>
        <strong class="infos-category-title">Événements, spectacles &amp; rendez-vous locaux sur la période</strong>
      </summary>
      <div class="infos-category-body">
        ${eventCardsHtml}
      </div>
    </details>

    <details class="card infos-category-drawer infos-category-drawer--advance">
      <summary class="infos-category-summary">
        <div class="infos-category-top-row">
          <span class="infos-category-badge infos-category-badge--advance">⏳ Réservations anticipées</span>
          <div class="infos-category-summary-right">
            <span class="infos-category-count">${advanceBookings.length} site${advanceBookings.length > 1 ? 's' : ''}</span>
            <span class="infos-category-chevron" aria-hidden="true">▾</span>
          </div>
        </div>
        <strong class="infos-category-title">Visites, musées &amp; sites à réserver très longtemps à l'avance</strong>
      </summary>
      <div class="infos-category-body">
        ${advanceCardsHtml}
      </div>
    </details>

    <details class="card infos-category-drawer infos-category-drawer--alerts">
      <summary class="infos-category-summary">
        <div class="infos-category-top-row">
          <span class="infos-category-badge infos-category-badge--alerts">⚠️ Alertes majeures</span>
          <div class="infos-category-summary-right">
            <span class="infos-category-count">${majors.length} signalement${majors.length > 1 ? 's' : ''}</span>
            <span class="infos-category-chevron" aria-hidden="true">▾</span>
          </div>
        </div>
        <strong class="infos-category-title">Avertissements — Événements majeurs &amp; risques d'affluence</strong>
      </summary>
      <div class="infos-category-body">
        ${majorCardsHtml}
      </div>
    </details>
  `;
}
