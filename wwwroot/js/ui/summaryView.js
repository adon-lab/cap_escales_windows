/**
 * Rendu de l'Onglet 4 : Récapitulatif & Export
 *  - Actions : Sauvegarde locale (localStorage), Export Word (.docx), Impression / Export PDF
 *  - Ventilation budgétaire détaillée (Vols, Hébergements, Transport sur place, Activités/Repas)
 *  - Checklist de préparation interactive (cochable + ajout personnalisé)
 */

import { store, PERSONAL_NOTE_CATEGORIES, getPersonalNoteCategory, formatBookingTimeLabel } from '../state/store.js';
import {
  buildMobileRoadbookHtml,
  buildRoadbookFileName,
  buildTripDocxBytes,
  downloadMobileRoadbookHtml,
  downloadWordFile,
  triggerPdfPrint
} from '../services/exporter.js';
import { addDaysToIso, compressImageFileToDataUrl, escapeHtml, formatDateFr, formatEur } from '../utils/formatters.js';

function renderSummaryBookingThumbs(attachments) {
  const list = Array.isArray(attachments)
    ? attachments.filter((a) => a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/'))
    : [];
  if (list.length === 0) return '';
  return `
    <div class="booking-thumbs-strip" style="margin-top:6px;">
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

export function renderSummaryTab(
  container,
  {
    criteria,
    plan,
    circuit,
    onTripSaved,
    onSaveTripFile = null,
    onOpenExportFolder = null,
    onOpenRoadbookShare = null,
    onExportWordFile = null,
    onExportPdfFile = null,
    onBookingsChanged = null,
    onAdaptTripWithBookings = null,
    onPreviewAttachment = null,
    prefillBookingDay = null,
    editingBookingId = null,
    onToast,
    editingChecklistIdx = null,
    editingNoteId = null
  }
) {
  const b = circuit.budgetEstimateEur;
  const totalTravelers = Math.max(1, criteria.adults + criteria.childrenAges.length);
  const perPerson = b.grandTotal / totalTravelers;
  const perDay = b.grandTotal / Math.max(1, criteria.durationDays);

  const mainTransportLabelByMode = {
    flight: 'Vols (estimation groupe)',
    train: 'Billets de train (estimation groupe)',
    car: 'Carburant & péages aller-retour',
    cruise: 'Croisière / Traversées ferry',
    mixed: 'Transport principal (personnalisé)',
    other: 'Transport principal (personnalisé)'
  };
  const mainTransportLabel = mainTransportLabelByMode[criteria.transportMode] || mainTransportLabelByMode.flight;

  const budgetRows = [
    { label: mainTransportLabel, value: b.flightsTotal, barClass: 'fill-ocean' },
    { label: 'Hébergements', value: b.accommodationTotal, barClass: 'fill-lagoon' },
    { label: 'Transport sur place (véhicule / carburant / transferts)', value: b.localTransportTotal, barClass: 'fill-coral' },
    { label: 'Activités payantes & restauration', value: b.activitiesAndFoodTotal, barClass: 'fill-amber' }
  ];

  // Comparaison éventuelle avec le plafond budgétaire saisi par l'utilisateur
  let budgetCapBanner = '';
  if (criteria.budgetCapEur && Number(criteria.budgetCapEur) > 0) {
    const diff = criteria.budgetCapEur - b.grandTotal;
    if (diff >= 0) {
      budgetCapBanner = `<div class="tag tag-lagoon">Dans votre plafond de ${formatEur(criteria.budgetCapEur)} (marge : ${formatEur(diff)})</div>`;
    } else {
      budgetCapBanner = `<div class="tag tag-coral">Dépasse le plafond de ${formatEur(criteria.budgetCapEur)} d'environ ${formatEur(Math.abs(diff))}</div>`;
    }
  }

  // Prépare la checklist (catégories générées + ajouts personnalisés)
  const categories = [...(plan.checklist || [])].map((c) => ({ ...c, isCustom: false }));
  if (store.customChecklistItems.length > 0) {
    categories.push({
      category: 'Ajouts personnels',
      items: store.customChecklistItems,
      isCustom: true
    });
  }
  const notes = Array.isArray(store.personalNotes) ? store.personalNotes : [];
  const bookings = Array.isArray(store.customBookings) ? store.customBookings : [];
  const bookingStats = bookings.length > 0 ? store.getCustomBookingsSummary(circuit) : null;
  const circuitDays = Array.isArray(circuit?.days) ? circuit.days : [];
  const defaultBookingDay = prefillBookingDay || circuitDays[0]?.dayNumber || 1;
  const activeFilter = store.activeNoteCategoryFilter || 'all';
  const countsByCat = {};
  PERSONAL_NOTE_CATEGORIES.forEach((c) => {
    countsByCat[c.id] = 0;
  });
  notes.forEach((n) => {
    const cat = getPersonalNoteCategory(n.category);
    countsByCat[cat.id] = (countsByCat[cat.id] || 0) + 1;
  });
  const filteredNotes =
    activeFilter === 'all'
      ? notes
      : notes.filter((n) => getPersonalNoteCategory(n.category).id === activeFilter);
  const activeFilterCategory = activeFilter === 'all' ? null : getPersonalNoteCategory(activeFilter);
  const defaultNewNoteCategory = activeFilter !== 'all' ? activeFilter : 'reservation';
  const notesCountLabel =
    activeFilter === 'all'
      ? `${notes.length} note${notes.length > 1 ? 's' : ''}`
      : `${filteredNotes.length} / ${notes.length} note${notes.length > 1 ? 's' : ''}`;

  const allCircuits = Array.isArray(plan.circuits) && plan.circuits.length > 0 ? plan.circuits : [circuit];
  const hasMultipleSolutions = allCircuits.length > 1;
  const exportScope = hasMultipleSolutions && store.exportScope === 'all' ? 'all' : 'current';
  const isAllExport = exportScope === 'all';

  let totalItems = 0;
  let checkedItems = 0;
  categories.forEach((cat, cIdx) => {
    cat.items.forEach((item, iIdx) => {
      totalItems += 1;
      const key = `${cIdx}:${iIdx}:${item}`;
      if (store.checklistState[key]) checkedItems += 1;
    });
  });

  const checklistPct = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;
  const activeSummaryView = ['exports', 'budget', 'checklist', 'notes'].includes(store.activeSummaryView)
    ? store.activeSummaryView
    : 'exports';

  // Calcul détaillé des postes budgétaires (nuits, activités payantes, transports, restauration)
  const fp = circuit.flightPlan || {};
  const domFlights = Array.isArray(fp.domesticFlights) ? fp.domesticFlights : [];
  const transportBreakdown = Array.isArray(fp.transportBreakdown) ? fp.transportBreakdown : [];
  const nightRows = [];
  const paidActivityRows = [];

  circuitDays.forEach((d) => {
    const firstAccom = Array.isArray(d.accommodationOptions) && d.accommodationOptions.length > 0 ? d.accommodationOptions[0] : null;
    const nightEur = Number(firstAccom?.estimatedNightEur || 0);
    if (nightEur > 0) {
      nightRows.push({
        dayNumber: d.dayNumber,
        locationName: d.locationName || `Jour ${d.dayNumber}`,
        hotelName: firstAccom?.name || 'Hébergement',
        priceEur: nightEur
      });
    }
    (d.activities || []).forEach((act) => {
      if (act && typeof act === 'object' && act.isPaid) {
        const perPers = Number(act.estimatedPricePerPersonEur || 0);
        const groupEur = Math.round(perPers * totalTravelers);
        paidActivityRows.push({
          dayNumber: d.dayNumber,
          title: act.title || 'Activité payante',
          perPers,
          groupEur
        });
      }
    });
  });

  const nightsCount = Math.max(1, nightRows.length || Math.max(1, criteria.durationDays - 1));
  const avgNightEur = b.accommodationTotal > 0 ? b.accommodationTotal / nightsCount : 0;
  const paidActivitiesGroupTotal = paidActivityRows.reduce((acc, a) => acc + a.groupEur, 0);
  const foodAndMiscTotal = Math.max(0, (b.activitiesAndFoodTotal || 0) - paidActivitiesGroupTotal);
  const foodPerPersPerDay = foodAndMiscTotal / Math.max(1, totalTravelers * Math.max(1, criteria.durationDays));

  container.innerHTML = `
    <div class="summary-workspace" style="display:flex;flex-direction:column;gap:18px;">
      <!-- 1. Barre d'actions sauvegarde & exports -->
      <div class="card summary-toolbar no-print" data-summary-section="exports" ${activeSummaryView !== 'exports' ? 'hidden' : ''}>
        <div>
          <h3>Récapitulatif — ${escapeHtml(isAllExport ? `${plan.destination} (${allCircuits.length} solutions)` : circuit.title)}</h3>
          <p class="field-meta">
            ${
              store.lastSavedFilePath
                ? `📁 Emplacement enregistré : <strong>${escapeHtml(store.lastSavedFilePath)}</strong>`
                : store.currentTripId
                  ? 'Ce voyage est enregistré dans Mes voyages. Vous pouvez aussi le sauvegarder dans un dossier de votre choix.'
                  : 'Choisissez un emplacement sur votre ordinateur pour sauvegarder ce voyage (et l’ajouter à Mes voyages).'
            }
          </p>
          ${
            hasMultipleSolutions
              ? `<div class="export-scope-switch" role="group" aria-label="Contenu à exporter">
                  <button type="button" class="export-scope-btn js-export-scope-btn ${!isAllExport ? 'active' : ''}" data-export-scope="current">
                    Voyage sélectionné (${escapeHtml(circuit.style || 'Option active')})
                  </button>
                  <button type="button" class="export-scope-btn js-export-scope-btn ${isAllExport ? 'active' : ''}" data-export-scope="all">
                    Les ${allCircuits.length} solutions
                  </button>
                </div>`
              : ''
          }
        </div>

        <div class="summary-toolbar-actions">
          <button type="button" id="btnSaveTrip" class="btn btn-secondary" title="Choisir un emplacement sur votre ordinateur pour sauvegarder ce voyage (et l'enregistrer dans Mes voyages)">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>Sauvegarder le voyage…</span>
          </button>

          <button type="button" id="btnOpenDefaultFolder" class="btn btn-outline" title="${escapeHtml(store.getPreferredSaveDirectory() ? `Ouvrir : ${store.getPreferredSaveDirectory()}` : 'Ouvrir le dossier de sauvegarde par défaut (Réglages)')}">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
            <span>Ouvrir le dossier</span>
          </button>

          <button type="button" id="btnExportRoadbookHtml" class="btn btn-coral" title="Exporter pour votre téléphone (Carte Google Maps, étapes, séjour, transports, notes) — enregistrement local, e-mail ou Google Drive">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="7" y="2" width="10" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <span>${isAllExport ? `Road Book Smartphone (${allCircuits.length} solutions)` : 'Road Book Smartphone (.html)'}</span>
          </button>

          <button type="button" id="btnExportWord" class="btn btn-outline">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
            <span>${isAllExport ? `Word ${allCircuits.length} solutions (.docx)` : 'Exporter en Word (.docx)'}</span>
          </button>

          <button type="button" id="btnExportPdf" class="btn btn-primary" title="Générer directement votre carnet de voyage au format PDF et choisir le dossier d'enregistrement">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M9 15h6" />
              <path d="M12 12v6" />
            </svg>
            <span>${isAllExport ? `PDF ${allCircuits.length} solutions (.pdf)` : 'Exporter en PDF (.pdf)'}</span>
          </button>
        </div>
        <label class="summary-save-sidecar-check no-print">
          <input type="checkbox" id="chkSavePromptAndJsonSidecar" ${store.settings.savePromptAndJsonWithTrip ? 'checked' : ''} />
          <span>Enregistrer aussi le prompt (<code>.txt</code>) et le résultat brut (<code>.json</code>) lors de la sauvegarde du voyage</span>
        </label>
      </div>

      <div class="summary-grid summary-grid--single">
        <!-- 2. Budget global détaillé -->
        <div class="summary-col-stack" data-summary-section="budget" ${activeSummaryView !== 'budget' ? 'hidden' : ''}>
        <section class="card budget-card">
          <div>
            <h3>Budget global détaillé — ${escapeHtml(circuit.title)}</h3>
            <p class="field-meta">Base ${totalTravelers} voyageur${totalTravelers > 1 ? 's' : ''} • ${criteria.durationDays} jours • Gamme ${escapeHtml(criteria.budgetLevel)}</p>
          </div>

          <div class="budget-kpi-grid">
            <div class="budget-kpi-box budget-kpi-box--primary">
              <small>TOTAL GROUPE ESTIMÉ</small>
              <strong class="budget-grand-total">${formatEur(b.grandTotal)}</strong>
            </div>
            <div class="budget-kpi-box">
              <small>PAR VOYAGEUR</small>
              <strong>${formatEur(perPerson)}</strong>
            </div>
            <div class="budget-kpi-box">
              <small>PAR JOUR (GROUPE)</small>
              <strong>${formatEur(perDay)}</strong>
            </div>
            <div class="budget-kpi-box">
              <small>MOYENNE / NUITÉE</small>
              <strong>${formatEur(avgNightEur)}</strong>
            </div>
          </div>

          ${budgetCapBanner}

          <div class="budget-bars">
            ${budgetRows
              .map((row) => {
                const pct = b.grandTotal > 0 ? Math.round((row.value / b.grandTotal) * 100) : 0;
                const rowPerPers = row.value / totalTravelers;
                return `
                  <div>
                    <div class="budget-row-top">
                      <span>${escapeHtml(row.label)}</span>
                      <strong>${formatEur(row.value)} <small style="color:var(--text-muted);font-weight:500;">(${pct}% • ${formatEur(rowPerPers)}/pers.)</small></strong>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${row.barClass}" style="width:${pct}%;"></div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <!-- Ventilation détaillée par poste -->
          <div class="budget-details-stack">
            <details class="budget-detail-drawer" open>
              <summary class="budget-detail-summary">
                <span>🚆✈️ Transports principal &amp; sur place</span>
                <strong>${formatEur((b.flightsTotal || 0) + (b.localTransportTotal || 0))}</strong>
              </summary>
              <div class="budget-detail-body">
                <table class="budget-detail-table">
                  <tbody>
                    <tr>
                      <td>${escapeHtml(mainTransportLabel)}</td>
                      <td>${formatEur(b.flightsTotal || 0)}</td>
                    </tr>
                    <tr>
                      <td>Transport sur place (véhicule, carburant, transferts)</td>
                      <td>${formatEur(b.localTransportTotal || 0)}</td>
                    </tr>
                    ${domFlights
                      .map(
                        (df) => `
                        <tr>
                          <td>Vol intérieur J${df.dayNumber} : ${escapeHtml(df.fromCity || df.fromIata)} → ${escapeHtml(df.toCity || df.toIata)}</td>
                          <td>~${formatEur((df.estimatedPricePerPersonEur || 0) * totalTravelers)} (${formatEur(df.estimatedPricePerPersonEur || 0)}/pers.)</td>
                        </tr>
                      `
                      )
                      .join('')}
                    ${transportBreakdown
                      .map(
                        (tb) => `
                        <tr>
                          <td>${escapeHtml(tb.label || tb.mode)}${tb.role ? ` — ${escapeHtml(tb.role)}` : ''}</td>
                          <td>${tb.estimatedBudgetEur > 0 ? formatEur(tb.estimatedBudgetEur) : 'Inclus'}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </details>

            <details class="budget-detail-drawer">
              <summary class="budget-detail-summary">
                <span>🏨 Hébergements nuit par nuit (${nightRows.length} nuit${nightRows.length > 1 ? 's' : ''})</span>
                <strong>${formatEur(b.accommodationTotal || 0)}</strong>
              </summary>
              <div class="budget-detail-body">
                ${
                  nightRows.length > 0
                    ? `<table class="budget-detail-table">
                        <tbody>
                          ${nightRows
                            .map(
                              (nr) => `
                              <tr>
                                <td>J${nr.dayNumber} — ${escapeHtml(nr.locationName)} (${escapeHtml(nr.hotelName)})</td>
                                <td>${formatEur(nr.priceEur)}</td>
                              </tr>
                            `
                            )
                            .join('')}
                        </tbody>
                      </table>`
                    : `<p class="field-meta">Total hébergements estimé : ${formatEur(b.accommodationTotal || 0)} (~${formatEur(avgNightEur)}/nuit).</p>`
                }
              </div>
            </details>

            <details class="budget-detail-drawer">
              <summary class="budget-detail-summary">
                <span>🎟️ Activités &amp; visites payantes (${paidActivityRows.length})</span>
                <strong>${formatEur(paidActivitiesGroupTotal)}</strong>
              </summary>
              <div class="budget-detail-body">
                ${
                  paidActivityRows.length > 0
                    ? `<table class="budget-detail-table">
                        <tbody>
                          ${paidActivityRows
                            .map(
                              (ar) => `
                              <tr>
                                <td>J${ar.dayNumber} — ${escapeHtml(ar.title)}</td>
                                <td>${ar.groupEur > 0 ? `${formatEur(ar.groupEur)} (${formatEur(ar.perPers)}/pers.)` : 'Sur place'}</td>
                              </tr>
                            `
                            )
                            .join('')}
                        </tbody>
                      </table>`
                    : `<p class="field-meta">Aucune activité payante chiffrée individuellement dans l'itinéraire.</p>`
                }
              </div>
            </details>

            <details class="budget-detail-drawer">
              <summary class="budget-detail-summary">
                <span>🍽️ Restauration &amp; dépenses courantes</span>
                <strong>${formatEur(foodAndMiscTotal)}</strong>
              </summary>
              <div class="budget-detail-body">
                <p class="field-meta">
                  Part estimée pour les repas midi &amp; soir et dépenses courantes : <strong>${formatEur(foodAndMiscTotal)}</strong> pour le groupe, soit environ <strong>${formatEur(foodPerPersPerDay)} / personne / jour</strong>.
                </p>
              </div>
            </details>

            ${
              hasMultipleSolutions
                ? `<details class="budget-detail-drawer">
                    <summary class="budget-detail-summary">
                      <span>⚖️ Comparatif des ${allCircuits.length} solutions proposées</span>
                      <strong>${formatEur(Math.min(...allCircuits.map((c) => c.budgetEstimateEur?.grandTotal || b.grandTotal)))} – ${formatEur(Math.max(...allCircuits.map((c) => c.budgetEstimateEur?.grandTotal || b.grandTotal)))}</strong>
                    </summary>
                    <div class="budget-detail-body">
                      <table class="budget-detail-table">
                        <tbody>
                          ${allCircuits
                            .map((c) => {
                              const tot = c.budgetEstimateEur?.grandTotal || 0;
                              const isSel = c.id === circuit.id;
                              return `
                                <tr class="${isSel ? 'is-selected-row' : ''}">
                                  <td>${isSel ? '✓ ' : ''}<strong>${escapeHtml(c.style || c.title)}</strong></td>
                                  <td>${formatEur(tot)} (${formatEur(tot / totalTravelers)}/pers.)</td>
                                </tr>
                              `;
                            })
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  </details>`
                : ''
            }
          </div>

          <p class="field-meta">
            Les montants sont des estimations saisonnières indicatives. Vérifiez les tarifs réels des vols via l'onglet <em>4. Transports</em>.
          </p>
          ${
            bookingStats
              ? `<div class="budget-custom-banner">
                  <strong>✨ Budget adapté avec vos ${bookingStats.count} choix personnel${bookingStats.count > 1 ? 's' : ''}</strong>
                  <span>Total vos réservations : <strong>${formatEur(bookingStats.totalCustomEur)}</strong> • Écart vs estimation initiale : <strong>${bookingStats.deltaVsBaseEur >= 0 ? '+' : ''}${formatEur(bookingStats.deltaVsBaseEur)}</strong></span>
                </div>`
              : ''
          }
        </section>
        </div>

        <!-- 3. Notes personnelles multiples (nom + catégorie + détail) -->
        <div class="summary-col-stack" data-summary-section="notes" ${activeSummaryView !== 'notes' ? 'hidden' : ''}>
        <section class="card personal-notes-card">
          <div class="personal-notes-header">
            <div>
              <h3>📝 Mes notes personnelles</h3>
              <p class="field-meta">Enregistrez vos références de réservation, contacts, adresses ou rappels : ils sont sauvegardés avec le voyage et inclus dans vos exports.</p>
            </div>
            <span class="tag tag-ocean">${notesCountLabel}</span>
          </div>

          <div class="personal-notes-filter-bar no-print" role="tablist" aria-label="Filtrer les notes par catégorie">
            <button type="button" class="note-filter-pill js-note-filter-btn ${activeFilter === 'all' ? 'active' : ''}" data-note-filter="all" role="tab" aria-selected="${activeFilter === 'all'}">
              Toutes <span class="note-filter-count">${notes.length}</span>
            </button>
            ${PERSONAL_NOTE_CATEGORIES.map((cat) => {
              const count = countsByCat[cat.id] || 0;
              const isActive = activeFilter === cat.id;
              return `
                <button
                  type="button"
                  class="note-filter-pill js-note-filter-btn ${isActive ? 'active' : ''} ${count === 0 ? 'is-empty-cat' : ''}"
                  data-note-filter="${escapeHtml(cat.id)}"
                  role="tab"
                  aria-selected="${isActive}"
                  style="--note-cat-color:${cat.color};"
                >
                  <span>${cat.icon} ${escapeHtml(cat.label)}</span>
                  ${count > 0 ? `<span class="note-filter-count">${count}</span>` : ''}
                </button>
              `;
            }).join('')}
          </div>

          <div class="personal-notes-list">
            ${
              notes.length === 0
                ? `<div class="personal-notes-empty">
                    <span class="personal-notes-empty-ico" aria-hidden="true">🗒️</span>
                    <strong>Aucune note personnelle pour le moment</strong>
                    <small>Ajoutez ci-dessous vos numéros de dossier, codes d'accès, contacts utiles ou mémos.</small>
                  </div>`
                : filteredNotes.length === 0
                  ? `<div class="personal-notes-empty">
                      <span class="personal-notes-empty-ico" aria-hidden="true">${activeFilterCategory?.icon || '🔍'}</span>
                      <strong>Aucune note dans la catégorie « ${escapeHtml(activeFilterCategory?.label || '')} »</strong>
                      <small>Ajoutez une note dans cette catégorie ci-dessous ou revenez à l'affichage complet.</small>
                      <button type="button" class="btn btn-outline btn-xs js-reset-note-filter" style="margin-top:6px;">Afficher toutes les notes</button>
                    </div>`
                  : filteredNotes
                      .map((note) => {
                        const cat = getPersonalNoteCategory(note.category);
                        if (editingNoteId === note.id) {
                          return `
                            <form class="personal-note-item personal-note-edit-form no-print" data-note-id="${escapeHtml(note.id)}" style="border-left-color:${cat.color};">
                              <div class="personal-note-composer-row">
                                <div class="personal-note-field">
                                  <label class="personal-note-field-label">Nom de la note</label>
                                  <input type="text" class="js-edit-note-title" value="${escapeHtml(note.title)}" placeholder="Nom de la note" required />
                                </div>
                                <div class="personal-note-field">
                                  <label class="personal-note-field-label">Catégorie</label>
                                  <select class="js-edit-note-category">
                                    ${PERSONAL_NOTE_CATEGORIES.map(
                                      (c) =>
                                        `<option value="${escapeHtml(c.id)}" ${c.id === cat.id ? 'selected' : ''}>${c.icon} ${escapeHtml(c.label)}</option>`
                                    ).join('')}
                                  </select>
                                </div>
                              </div>
                              <label class="personal-note-field-label">Détail</label>
                              <textarea rows="3" class="js-edit-note-detail" placeholder="Détail de la note...">${escapeHtml(note.detail || '')}</textarea>
                              <div class="personal-note-edit-actions">
                                <button type="button" class="btn btn-ghost btn-xs js-cancel-note-edit">Annuler</button>
                                <button type="submit" class="btn btn-primary btn-xs">Enregistrer</button>
                              </div>
                            </form>
                          `;
                        }
                        return `
                          <article class="personal-note-item" style="border-left-color:${cat.color};">
                            <div class="personal-note-head">
                              <div class="personal-note-head-main">
                                <span class="personal-note-cat-badge" style="--note-cat-color:${cat.color};">${cat.icon} ${escapeHtml(cat.label)}</span>
                                <strong>${escapeHtml(note.title)}</strong>
                              </div>
                              <div class="personal-note-actions no-print">
                                <button type="button" class="checklist-icon-btn js-edit-note" data-note-id="${escapeHtml(note.id)}" title="Modifier cette note" aria-label="Modifier">✏️ Modifier</button>
                                <button type="button" class="checklist-icon-btn checklist-icon-btn--danger js-delete-note" data-note-id="${escapeHtml(note.id)}" title="Supprimer cette note" aria-label="Supprimer">🗑️ Supprimer</button>
                              </div>
                            </div>
                            ${note.detail ? `<p class="personal-note-detail">${escapeHtml(note.detail)}</p>` : ''}
                          </article>
                        `;
                      })
                      .join('')
            }
          </div>

          <form id="addPersonalNoteForm" class="personal-note-composer no-print">
            <div class="personal-note-composer-title">Ajouter une nouvelle note</div>
            <div class="personal-note-composer-fields">
              <div class="personal-note-composer-row">
                <div class="personal-note-field">
                  <label for="inputNewNoteTitle" class="personal-note-field-label">Nom de la note</label>
                  <input type="text" id="inputNewNoteTitle" placeholder="Ex : N° de vol &amp; PNR, Code boîte à clés, Contact loueur…" />
                </div>
                <div class="personal-note-field">
                  <label for="selectNewNoteCategory" class="personal-note-field-label">Catégorie</label>
                  <select id="selectNewNoteCategory">
                    ${PERSONAL_NOTE_CATEGORIES.map(
                      (c) =>
                        `<option value="${escapeHtml(c.id)}" ${c.id === defaultNewNoteCategory ? 'selected' : ''}>${c.icon} ${escapeHtml(c.label)}</option>`
                    ).join('')}
                  </select>
                </div>
              </div>
              <div class="personal-note-field">
                <label for="inputNewNoteDetail" class="personal-note-field-label">Détail</label>
                <textarea id="inputNewNoteDetail" rows="3" placeholder="Informations, horaires, adresses, références de réservation…"></textarea>
              </div>
            </div>
            <div class="personal-note-composer-footer">
              <button type="submit" class="btn btn-primary btn-sm">+ Ajouter la note</button>
            </div>
          </form>
        </section>
        </div>

        <!-- 4. Checklist interactive -->
        <div class="summary-col-stack" data-summary-section="checklist" ${activeSummaryView !== 'checklist' ? 'hidden' : ''}>
        <section class="card checklist-card">
          <div>
            <h3>Checklist de préparation — ${escapeHtml(plan.destination)}</h3>
            <div class="checklist-progress-row" style="margin-top:6px;">
              <span>Adaptée à la saison et à votre groupe</span>
              <strong>${checkedItems} / ${totalItems} (${checklistPct}%)</strong>
            </div>
            <div class="progress-track" style="margin-top:6px;">
              <div class="progress-fill fill-lagoon" style="width:${checklistPct}%;"></div>
            </div>
          </div>

          ${categories
            .map(
              (cat, cIdx) => `
              <div class="checklist-category">
                <h4>${escapeHtml(cat.category)}</h4>
                ${cat.items
                  .map((item, iIdx) => {
                    const key = `${cIdx}:${iIdx}:${item}`;
                    const checked = Boolean(store.checklistState[key]);
                    if (cat.isCustom && editingChecklistIdx === iIdx) {
                      return `
                        <div class="checklist-inline-edit no-print">
                          <input type="text" class="js-edit-checklist-input" value="${escapeHtml(item)}" aria-label="Modifier l'élément de checklist" />
                          <button type="button" class="btn btn-primary btn-xs js-save-checklist-edit" data-custom-index="${iIdx}">Enregistrer</button>
                          <button type="button" class="btn btn-ghost btn-xs js-cancel-checklist-edit">Annuler</button>
                        </div>
                      `;
                    }
                    if (cat.isCustom) {
                      return `
                        <div class="checklist-item-row">
                          <label class="checklist-item ${checked ? 'checked' : ''}" style="flex:1;min-width:0;">
                            <input type="checkbox" class="js-checklist-box" data-key="${escapeHtml(key)}" ${checked ? 'checked' : ''} />
                            <span>${escapeHtml(item)}</span>
                          </label>
                          <div class="checklist-item-actions no-print">
                            <button type="button" class="checklist-icon-btn js-edit-custom-item" data-custom-index="${iIdx}" title="Modifier cet élément" aria-label="Modifier">✏️</button>
                            <button type="button" class="checklist-icon-btn checklist-icon-btn--danger js-delete-custom-item" data-custom-index="${iIdx}" title="Supprimer cet élément" aria-label="Supprimer">🗑️</button>
                          </div>
                        </div>
                      `;
                    }
                    return `
                      <label class="checklist-item ${checked ? 'checked' : ''}">
                        <input type="checkbox" class="js-checklist-box" data-key="${escapeHtml(key)}" ${checked ? 'checked' : ''} />
                        <span>${escapeHtml(item)}</span>
                      </label>
                    `;
                  })
                  .join('')}
              </div>
            `
            )
            .join('')}

          <form id="addChecklistForm" class="add-checklist-form no-print">
            <input type="text" id="inputNewChecklistItem" placeholder="Ajouter un élément à votre checklist..." />
            <button type="submit" class="btn btn-secondary btn-sm">Ajouter</button>
          </form>
        </section>
        </div>
      </div>

      <!-- Barre de navigation inférieure de l'onglet Synthèse -->
      <nav id="summaryBottomBar" class="summary-bottom-bar no-print" aria-label="Sections de l'onglet Synthèse">
        <button type="button" class="summary-bottom-tab ${activeSummaryView === 'exports' ? 'active' : ''}" data-summary-view="exports">
          <span class="summary-bottom-ico">📤</span>
          <span class="summary-bottom-lbl">Exports</span>
        </button>
        <button type="button" class="summary-bottom-tab ${activeSummaryView === 'budget' ? 'active' : ''}" data-summary-view="budget">
          <span class="summary-bottom-ico">💶</span>
          <span class="summary-bottom-lbl">Budget</span>
        </button>
        <button type="button" class="summary-bottom-tab ${activeSummaryView === 'checklist' ? 'active' : ''}" data-summary-view="checklist">
          <span class="summary-bottom-ico">✅<span class="summary-bottom-badge">${checkedItems}/${totalItems}</span></span>
          <span class="summary-bottom-lbl">Checklist</span>
        </button>
        <button type="button" class="summary-bottom-tab ${activeSummaryView === 'notes' ? 'active' : ''}" data-summary-view="notes">
          <span class="summary-bottom-ico">📝${notes.length > 0 ? `<span class="summary-bottom-badge">${notes.length}</span>` : ''}</span>
          <span class="summary-bottom-lbl">Notes</span>
        </button>
      </nav>
    </div>
  `;

  // Navigation entre Exports / Budget / Checklist / Notes depuis la barre inférieure
  container.querySelectorAll('#summaryBottomBar [data-summary-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.summaryView || 'exports';
      store.activeSummaryView = targetView;
      container.querySelectorAll('[data-summary-section]').forEach((sec) => {
        sec.hidden = sec.dataset.summarySection !== targetView;
      });
      container.querySelectorAll('#summaryBottomBar [data-summary-view]').forEach((b) => {
        b.classList.toggle('active', b.dataset.summaryView === targetView);
      });
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
  });

  const rerender = (opts = {}) =>
    renderSummaryTab(container, {
      criteria,
      plan,
      circuit,
      onTripSaved,
      onSaveTripFile,
      onOpenExportFolder,
      onOpenRoadbookShare,
      onExportWordFile,
      onExportPdfFile,
      onBookingsChanged,
      onAdaptTripWithBookings,
      onPreviewAttachment,
      prefillBookingDay,
      onToast,
      ...opts
    });

  // Événements checklist
  container.querySelectorAll('.js-checklist-box').forEach((box) => {
    box.addEventListener('change', () => {
      store.toggleChecklistItem(box.dataset.key);
      rerender();
    });
  });

  container.querySelectorAll('.js-edit-custom-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      rerender({ editingChecklistIdx: Number(btn.dataset.customIndex) });
      const inp = container.querySelector('.js-edit-checklist-input');
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  });

  container.querySelectorAll('.js-delete-custom-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.customIndex);
      if (store.removeCustomChecklistItem(idx)) {
        rerender();
        onToast('Élément retiré de la checklist.', 'info');
      }
    });
  });

  const saveEditBtn = container.querySelector('.js-save-checklist-edit');
  if (saveEditBtn) {
    const commitEdit = () => {
      const inp = container.querySelector('.js-edit-checklist-input');
      const idx = Number(saveEditBtn.dataset.customIndex);
      if (inp && store.updateCustomChecklistItem(idx, inp.value)) {
        rerender();
        onToast('Élément de checklist modifié.', 'success');
      }
    };
    saveEditBtn.addEventListener('click', commitEdit);
    const editInp = container.querySelector('.js-edit-checklist-input');
    if (editInp) {
      editInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          rerender();
        }
      });
    }
  }

  const cancelEditBtn = container.querySelector('.js-cancel-checklist-edit');
  if (cancelEditBtn) {
    cancelEditBtn.addEventListener('click', () => rerender());
  }

  const addForm = container.querySelector('#addChecklistForm');
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#inputNewChecklistItem');
    if (store.addCustomChecklistItem(input.value)) {
      rerender();
    }
  });

  // Événements notes personnelles (filtres, ajout, modification, suppression)
  container.querySelectorAll('.js-note-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.activeNoteCategoryFilter = btn.dataset.noteFilter || 'all';
      rerender();
    });
  });

  const resetNoteFilterBtn = container.querySelector('.js-reset-note-filter');
  if (resetNoteFilterBtn) {
    resetNoteFilterBtn.addEventListener('click', () => {
      store.activeNoteCategoryFilter = 'all';
      rerender();
    });
  }

  const addNoteForm = container.querySelector('#addPersonalNoteForm');
  if (addNoteForm) {
    addNoteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const titleInp = container.querySelector('#inputNewNoteTitle');
      const detailInp = container.querySelector('#inputNewNoteDetail');
      const categorySel = container.querySelector('#selectNewNoteCategory');
      const added = store.addPersonalNote(titleInp?.value, detailInp?.value, categorySel?.value);
      if (added) {
        if (store.activeNoteCategoryFilter !== 'all' && store.activeNoteCategoryFilter !== added.category) {
          store.activeNoteCategoryFilter = added.category;
        }
        rerender();
        onToast('Note personnelle ajoutée.', 'success');
      }
    });
  }

  container.querySelectorAll('.js-edit-note').forEach((btn) => {
    btn.addEventListener('click', () => {
      rerender({ editingNoteId: btn.dataset.noteId });
      const inp = container.querySelector('.js-edit-note-title');
      if (inp) inp.focus();
    });
  });

  container.querySelectorAll('.js-delete-note').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (store.removePersonalNote(btn.dataset.noteId)) {
        rerender();
        onToast('Note personnelle supprimée.', 'info');
      }
    });
  });

  const editNoteForm = container.querySelector('.personal-note-edit-form');
  if (editNoteForm) {
    editNoteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const titleInp = editNoteForm.querySelector('.js-edit-note-title');
      const detailInp = editNoteForm.querySelector('.js-edit-note-detail');
      const catSel = editNoteForm.querySelector('.js-edit-note-category');
      if (store.updatePersonalNote(editNoteForm.dataset.noteId, titleInp?.value, detailInp?.value, catSel?.value)) {
        rerender();
        onToast('Note personnelle mise à jour.', 'success');
      }
    });
    const cancelNoteBtn = editNoteForm.querySelector('.js-cancel-note-edit');
    if (cancelNoteBtn) {
      cancelNoteBtn.addEventListener('click', () => rerender());
    }
  }

  // Sélecteur de périmètre d'export (1 voyage ou les 3 solutions)
  container.querySelectorAll('.js-export-scope-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.exportScope = btn.dataset.exportScope === 'all' ? 'all' : 'current';
      rerender();
    });
  });

  // Sauvegarde dans un emplacement choisi + sauvegarde locale Mes voyages
  container.querySelector('#btnSaveTrip').addEventListener('click', async () => {
    if (typeof onSaveTripFile === 'function') {
      await onSaveTripFile();
      rerender();
      return;
    }
    store.saveCurrentTrip();
    onTripSaved();
    rerender();
    onToast('Voyage sauvegardé localement dans Mes voyages.', 'success');
  });

  container.querySelector('#btnOpenDefaultFolder')?.addEventListener('click', () => {
    if (typeof onOpenExportFolder === 'function') {
      onOpenExportFolder();
    }
  });

  container.querySelector('#chkSavePromptAndJsonSidecar')?.addEventListener('change', (e) => {
    store.updateSettings({ savePromptAndJsonWithTrip: Boolean(e.target.checked) });
  });

  // Export Road Book Smartphone HTML (local, e-mail ou Google Drive)
  container.querySelector('#btnExportRoadbookHtml').addEventListener('click', () => {
    try {
      const htmlStr = buildMobileRoadbookHtml({
        criteria,
        plan,
        circuit,
        circuits: isAllExport ? allCircuits : null,
        personalNotes: store.personalNotes,
        customBookings: store.customBookings
      });
      const suggestedFileName = buildRoadbookFileName(
        plan.destination,
        circuit.title,
        isAllExport ? allCircuits.length : 0,
        criteria?.startDate
      );
      if (typeof onOpenRoadbookShare === 'function') {
        onOpenRoadbookShare({
          htmlStr,
          suggestedFileName,
          destination: plan.destination,
          tripTitle: isAllExport
            ? `${plan.destination} (${allCircuits.length} solutions)`
            : `${plan.destination} — ${circuit.title}`,
          periodLabel: plan.seasonSummary?.periodLabel || '',
          isAllExport,
          solutionsCount: isAllExport ? allCircuits.length : 1
        });
        return;
      }
      downloadMobileRoadbookHtml(htmlStr, plan.destination, circuit.title, {
        allCount: isAllExport ? allCircuits.length : 0,
        startDate: criteria?.startDate
      });
      onToast(
        isAllExport
          ? `Road Book Smartphone (${allCircuits.length} solutions) téléchargé !`
          : 'Road Book Smartphone (.html) téléchargé — à ouvrir sur votre téléphone !',
        'success'
      );
    } catch (err) {
      onToast(`Erreur lors de l'export HTML : ${err.message}`, 'error');
    }
  });

  // Export Microsoft Word (.docx) avec choix du dossier d'enregistrement
  container.querySelector('#btnExportWord').addEventListener('click', async () => {
    try {
      const docxBytes = buildTripDocxBytes({
        criteria,
        plan,
        circuit,
        circuits: isAllExport ? allCircuits : null,
        checklistState: store.checklistState,
        customChecklistItems: store.customChecklistItems,
        personalNotes: store.personalNotes
      });
      if (typeof onExportWordFile === 'function') {
        await onExportWordFile({
          docxBytes,
          destination: plan.destination,
          circuitTitle: circuit.title,
          allCount: isAllExport ? allCircuits.length : 0,
          startDate: criteria?.startDate
        });
        return;
      }
      downloadWordFile(docxBytes, plan.destination, circuit.title, {
        allCount: isAllExport ? allCircuits.length : 0,
        startDate: criteria?.startDate
      });
      onToast(
        isAllExport
          ? `Carnet de voyage Word (${allCircuits.length} solutions) téléchargé !`
          : 'Carnet de voyage Word (.docx) téléchargé !',
        'success'
      );
    } catch (err) {
      onToast(`Erreur lors de l'export Word : ${err.message}`, 'error');
    }
  });

  // Génération directe du PDF (.pdf) avec choix du dossier d'enregistrement
  container.querySelector('#btnExportPdf').addEventListener('click', async () => {
    const pdfOptions = {
      criteria,
      plan,
      circuit,
      circuits: allCircuits,
      exportScope,
      checklistState: store.checklistState,
      customChecklistItems: store.customChecklistItems,
      personalNotes: store.personalNotes
    };
    try {
      if (typeof onExportPdfFile === 'function') {
        await onExportPdfFile(pdfOptions);
        return;
      }
      triggerPdfPrint(pdfOptions);
    } catch (err) {
      onToast(`Erreur lors de l'export PDF : ${err.message}`, 'error');
    }
  });
}


/**
 * Rendu de l'Onglet 2 : Personnalisation (entre Préparation et Voyage)
 *  - Sous-onglet 1 : Mes hébergements, restaurants & sorties choisis
 *  - Sous-onglet 2 : Remanier le planning (+1 nuit ici, Retirer ce jour avec Annuler, Adapter cette journée)
 */
export function renderCustomizeTab(
  container,
  {
    criteria,
    plan,
    circuit,
    prefillBookingDay = null,
    editingBookingId = null,
    onSelectCircuit = null,
    onBookingsChanged = null,
    onAdaptTripWithBookings = null,
    onPreviewAttachment = null,
    onDuplicateDay = null,
    onRemoveDay = null,
    onUndoPlanning = null,
    onPatchDay = null,
    onToast = () => {}
  }
) {
  if (!container || !circuit || !plan) return;
  const totalTravelers = Math.max(1, (criteria?.adults || 2) + (criteria?.childrenAges?.length || 0));
  const allCircuits = Array.isArray(plan?.circuits) ? plan.circuits : [];
  const bookings = Array.isArray(store.customBookings) ? store.customBookings : [];
  const circuitDays = Array.isArray(circuit?.days) ? circuit.days : [];
  const defaultBookingDay = prefillBookingDay || circuitDays[0]?.dayNumber || 1;
  const activeView = store.activeCustomizeSubTab === 'planning' ? 'planning' : 'bookings';
  const undoStack = Array.isArray(store.planningUndoStack) ? store.planningUndoStack : [];
  const lastUndo = undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;

  const rerender = (opts = {}) =>
    renderCustomizeTab(container, {
      criteria,
      plan,
      circuit,
      prefillBookingDay,
      onSelectCircuit,
      onBookingsChanged,
      onAdaptTripWithBookings,
      onPreviewAttachment,
      onDuplicateDay,
      onRemoveDay,
      onUndoPlanning,
      onPatchDay,
      onToast,
      ...opts
    });

  container.innerHTML = `
    <div class="customize-workspace" style="display:flex;flex-direction:column;gap:16px;">
      <!-- En-tête explicatif + Sélecteur de voyage -->
      <section class="card customize-intro-card no-print">
        <div class="customize-intro-inner">
          <span class="launchpad-kicker">Personnaliser mon voyage — ${escapeHtml(circuit.title)}</span>
          <h3>Adaptez votre voyage à vos envies</h3>
          <ul class="customize-intro-list">
            <li><strong>Mes choix :</strong> ajoutez vos hôtels, restaurants, sorties ou points à éviter (vos choix remplacent les suggestions automatiques et recalculent le budget).</li>
            <li><strong>Remanier le planning :</strong> ajoutez une nuit, retirez un jour (avec bouton <em>Revenir en arrière</em>) ou adaptez une journée avec l'IA.</li>
          </ul>
          ${
            allCircuits.length > 1
              ? `<div class="customize-circuit-switcher">
                  <span class="customize-circuit-switcher-label">Voyage à personnaliser :</span>
                  <div class="customize-circuit-pills" role="group" aria-label="Choisir le voyage à personnaliser">
                    ${allCircuits
                      .map(
                        (c, idx) => `
                        <button type="button"
                          class="customize-circuit-pill js-customize-select-circuit ${c.id === circuit.id ? 'active' : ''}"
                          data-customize-circuit-id="${escapeHtml(c.id)}"
                          aria-pressed="${c.id === circuit.id ? 'true' : 'false'}">
                          Voyage ${idx + 1} — ${escapeHtml(c.style || c.title)}
                        </button>`
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </div>
      </section>

      <!-- Sous-onglet 1 : Mes choix personnels -->
      <section id="customBookingsSection" class="card custom-bookings-card" data-customize-section="bookings" ${activeView !== 'bookings' ? 'hidden' : ''}>
        <div class="custom-bookings-header">
          <div>
            <h3>✨ Mes hébergements, restaurants &amp; sorties choisis</h3>
            <p class="field-meta">Ajoutez vos propres réservations ou idées (avec leurs tarifs réels) : ils sont aussitôt intégrés aux journées de l'itinéraire et recalculés dans le budget.</p>
          </div>
          <div class="custom-bookings-header-actions no-print">
            <span class="tag tag-lagoon">${bookings.length} ajout${bookings.length > 1 ? 's' : ''}</span>
            ${
              bookings.length > 0
                ? `<button type="button" id="btnAdaptTripWithBookings" class="btn btn-coral btn-sm" title="Demander à l'assistant IA d'adapter les trajets et visites autour de vos choix personnels">🤖 Adapter le voyage à mes choix</button>`
                : ''
            }
          </div>
        </div>

        <div class="custom-bookings-list">
          ${
            bookings.length === 0
              ? `<div class="personal-notes-empty">
                  <span class="personal-notes-empty-ico" aria-hidden="true">🏨</span>
                  <strong>Aucun hébergement, restaurant ou sortie personnel ajouté</strong>
                  <small>Saisissez ci-dessous un hôtel déjà réservé, un restaurant coup de cœur ou une activité prévue pour adapter votre voyage et votre budget.</small>
                </div>`
              : bookings
                  .map((bk) => {
                    const typeMeta =
                      bk.type === 'accommodation'
                        ? { label: '🛏️ Hébergement', color: '#1f8a70' }
                        : bk.type === 'restaurant'
                          ? { label: `🍽️ Restaurant (${bk.mealSlot === 'lunch' ? 'Midi' : 'Soir'})`, color: '#d97706' }
                          : bk.type === 'visit_idea'
                            ? { label: '💡 Idée de visite', color: '#0284c7' }
                            : bk.type === 'avoid'
                              ? { label: '⚠️ À éviter', color: '#c93b3b' }
                              : { label: '🎟️ Sortie / Billet', color: '#0b6e99' };
                    const isAvoid = bk.type === 'avoid';
                    const daySpanLabel =
                      bk.type === 'accommodation' && bk.nights > 1
                        ? `J${bk.dayNumber} → J${bk.dayNumber + bk.nights - 1} (${bk.nights} nuits)`
                        : `Jour ${bk.dayNumber}`;
                    const totalBkCost = isAvoid
                      ? 0
                      : bk.type === 'accommodation'
                        ? Math.round((Number(bk.priceEur) || 0) * Math.max(1, Number(bk.nights) || 1))
                        : Math.round((Number(bk.priceEur) || 0) * (bk.priceMode === 'per_person' ? totalTravelers : 1));
                    const costDetail = isAvoid
                      ? 'Signalé dans les points à éviter'
                      : bk.type === 'accommodation'
                        ? `${formatEur(bk.priceEur || 0)}/nuit × ${bk.nights || 1}`
                        : bk.priceMode === 'per_person'
                          ? `${formatEur(bk.priceEur || 0)}/pers. × ${totalTravelers}`
                          : 'Total groupe';

                    if (editingBookingId === bk.id) {
                      return `
                        <form class="custom-booking-item custom-booking-edit-form no-print" data-booking-id="${escapeHtml(bk.id)}" style="border-left-color:${typeMeta.color};">
                          <div class="custom-booking-rows">
                            <div class="custom-booking-row custom-booking-row--meta">
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Type</label>
                                <select class="js-edit-booking-type">
                                  <option value="accommodation" ${bk.type === 'accommodation' ? 'selected' : ''}>🛏️ Hébergement</option>
                                  <option value="restaurant" ${bk.type === 'restaurant' ? 'selected' : ''}>🍽️ Restaurant</option>
                                  <option value="visit_idea" ${bk.type === 'visit_idea' ? 'selected' : ''}>💡 Idée de visite</option>
                                  <option value="activity" ${bk.type === 'activity' ? 'selected' : ''}>🎟️ Sortie / Billet</option>
                                  <option value="avoid" ${bk.type === 'avoid' ? 'selected' : ''}>⚠️ À éviter</option>
                                </select>
                              </div>
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Jour du circuit</label>
                                <select class="js-edit-booking-day">
                                  ${circuitDays
                                    .map(
                                      (d) =>
                                        `<option value="${d.dayNumber}" ${d.dayNumber === bk.dayNumber ? 'selected' : ''}>J${d.dayNumber} — ${escapeHtml(d.locationName)}</option>`
                                    )
                                    .join('')}
                                </select>
                              </div>
                              <div class="personal-note-field js-edit-nights-wrap" ${bk.type === 'accommodation' ? '' : 'hidden'}>
                                <label class="personal-note-field-label">Nombre de nuits</label>
                                <input type="number" min="1" max="30" class="js-edit-booking-nights" value="${bk.nights || 1}" />
                              </div>
                              <div class="personal-note-field js-edit-slot-wrap" ${bk.type === 'restaurant' ? '' : 'hidden'}>
                                <label class="personal-note-field-label">Repas</label>
                                <select class="js-edit-booking-slot">
                                  <option value="lunch" ${bk.mealSlot === 'lunch' ? 'selected' : ''}>☀️ Midi</option>
                                  <option value="dinner" ${bk.mealSlot !== 'lunch' ? 'selected' : ''}>🌙 Soir</option>
                                </select>
                              </div>
                            </div>

                            <div class="custom-booking-at-accom-row js-edit-at-accom-wrap" ${bk.type === 'restaurant' ? '' : 'hidden'}>
                              <label class="custom-booking-replace-check">
                                <input type="checkbox" class="js-edit-booking-at-accom" ${bk.atAccommodation ? 'checked' : ''} />
                                <span>🛏️ Repas pris avec l'hébergement (demi-pension, dîner sur place, cuisine du gîte…)</span>
                              </label>
                            </div>

                            <div class="custom-booking-row custom-booking-row--main">
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Nom</label>
                                <input type="text" class="js-edit-booking-name" value="${escapeHtml(bk.name)}" ${bk.atAccommodation ? '' : 'required'} />
                              </div>
                              <div class="personal-note-field">
                                <label class="personal-note-field-label js-edit-price-label">${bk.type === 'accommodation' ? 'Prix (€)' : 'Budget optionnel (€)'}</label>
                                <input type="number" min="0" step="1" class="js-edit-booking-price" value="${bk.priceEur || 0}" />
                              </div>
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Base du tarif</label>
                                <select class="js-edit-booking-price-mode">
                                  ${
                                    bk.type === 'accommodation'
                                      ? `<option value="per_night" selected>Par nuit (€)</option>`
                                      : `<option value="total" ${bk.priceMode !== 'per_person' ? 'selected' : ''}>Total groupe (€)</option>
                                         <option value="per_person" ${bk.priceMode === 'per_person' ? 'selected' : ''}>Par personne (€)</option>`
                                  }
                                </select>
                              </div>
                            </div>

                            <div class="custom-booking-row custom-booking-row--meta js-edit-time-row" ${isAvoid ? 'hidden' : ''}>
                              <div class="personal-note-field js-edit-start-time-wrap">
                                <label class="personal-note-field-label js-edit-start-time-label">${bk.type === 'accommodation' ? 'Heure d\'arrivée (optionnel)' : 'Heure de début (optionnel)'}</label>
                                <input type="time" class="js-edit-booking-start-time" value="${escapeHtml(bk.startTime || '')}" />
                              </div>
                              <div class="personal-note-field js-edit-end-time-wrap" ${bk.type === 'accommodation' ? 'hidden' : ''}>
                                <label class="personal-note-field-label">Heure de fin (optionnel)</label>
                                <input type="time" class="js-edit-booking-end-time" value="${escapeHtml(bk.endTime || '')}" />
                              </div>
                            </div>

                            <div class="custom-booking-row custom-booking-row--extra">
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Adresse / note</label>
                                <input type="text" class="js-edit-booking-note" value="${escapeHtml(bk.addressOrNote || '')}" placeholder="Quartier, heure, référence…" />
                              </div>
                              <div class="personal-note-field">
                                <label class="personal-note-field-label">Lien web (optionnel)</label>
                                <input type="url" class="js-edit-booking-url" value="${escapeHtml(bk.url || '')}" placeholder="https://..." />
                              </div>
                            </div>

                            <div class="booking-attach-composer">
                              <div class="booking-attach-toolbar">
                                <span class="personal-note-field-label" style="margin:0;">📷 Photos &amp; plans joints <small style="font-weight:500;color:var(--text-muted);">(max 4)</small></span>
                                <div class="booking-attach-controls">
                                  <select class="js-edit-attach-kind" aria-label="Type d'image">
                                    <option value="photo">📷 Photo</option>
                                    <option value="plan">🗺️ Plan / Carte</option>
                                  </select>
                                  <button type="button" class="btn btn-outline btn-xs js-edit-add-attach">+ Ajouter photo / plan</button>
                                  <input type="file" class="js-edit-attach-input" accept="image/*" multiple hidden />
                                </div>
                              </div>
                              <div class="booking-thumbs-strip js-edit-attach-list" ${(bk.attachments || []).length ? '' : 'hidden'}></div>
                            </div>
                          </div>

                          <div class="custom-booking-footer">
                            <label class="custom-booking-replace-check">
                              <input type="checkbox" class="js-edit-booking-replace" ${bk.replaceSuggested ? 'checked' : ''} />
                              <span>Remplacer l'estimation prévue sur ce jour dans le budget</span>
                            </label>
                            <div class="personal-note-edit-actions">
                              <button type="button" class="btn btn-ghost btn-xs js-cancel-booking-edit">Annuler</button>
                              <button type="submit" class="btn btn-primary btn-xs">Enregistrer</button>
                            </div>
                          </div>
                        </form>
                      `;
                    }

                    const timeLabel = formatBookingTimeLabel(bk);
                    return `
                      <article class="custom-booking-item" style="border-left-color:${typeMeta.color};">
                        <div class="custom-booking-top">
                          <div class="custom-booking-badges">
                            <span class="personal-note-cat-badge" style="--note-cat-color:${typeMeta.color};">${escapeHtml(typeMeta.label)}</span>
                            <span class="tag tag-ocean">${escapeHtml(daySpanLabel)}</span>
                            ${timeLabel ? `<span class="time-pill">🕒 ${escapeHtml(timeLabel)}</span>` : ''}
                            ${bk.atAccommodation ? '<span class="tag tag-lagoon">🛏️ À l\'hébergement</span>' : ''}
                            ${!isAvoid ? `<span class="tag">${bk.replaceSuggested ? 'Remplace les suggestions' : '+ Ajout au budget'}</span>` : ''}
                          </div>
                          <div class="personal-note-actions no-print">
                            <button type="button" class="checklist-icon-btn js-edit-booking" data-booking-id="${escapeHtml(bk.id)}" title="Modifier">✏️ Modifier</button>
                            <button type="button" class="checklist-icon-btn checklist-icon-btn--danger js-delete-booking" data-booking-id="${escapeHtml(bk.id)}" title="Supprimer">🗑️ Supprimer</button>
                          </div>
                        </div>
                        <div class="custom-booking-main">
                          <div>
                            <strong>${escapeHtml(bk.name)}</strong>
                            ${bk.addressOrNote ? `<div class="field-meta">${escapeHtml(bk.addressOrNote)}</div>` : ''}
                            ${renderSummaryBookingThumbs(bk.attachments)}
                          </div>
                          <div class="custom-booking-price-box">
                            <strong>${isAvoid ? 'À éviter' : (totalBkCost > 0 ? formatEur(totalBkCost) : (bk.atAccommodation ? 'Inclus' : formatEur(0)))}</strong>
                            <small>${escapeHtml(costDetail)}</small>
                          </div>
                        </div>
                      </article>
                    `;
                  })
                  .join('')
          }
        </div>

        <form id="addCustomBookingForm" class="personal-note-composer no-print">
          <div class="personal-note-composer-title">Ajouter un hébergement, restaurant, idée de visite, sortie ou point à éviter</div>
          <div class="custom-booking-rows">
            <div class="custom-booking-row custom-booking-row--meta">
              <div class="personal-note-field">
                <label for="selectBookingType" class="personal-note-field-label">Type</label>
                <select id="selectBookingType">
                  <option value="accommodation">🛏️ Hébergement</option>
                  <option value="restaurant">🍽️ Restaurant</option>
                  <option value="visit_idea">💡 Idée de visite</option>
                  <option value="activity">🎟️ Sortie / Billet</option>
                  <option value="avoid">⚠️ À éviter</option>
                </select>
              </div>
              <div class="personal-note-field">
                <label for="selectBookingDay" class="personal-note-field-label">Jour du circuit</label>
                <select id="selectBookingDay">
                  ${circuitDays
                    .map(
                      (d) =>
                        `<option value="${d.dayNumber}" ${d.dayNumber === defaultBookingDay ? 'selected' : ''}>J${d.dayNumber} — ${escapeHtml(d.locationName)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="personal-note-field" id="wrapBookingNights">
                <label for="inputBookingNights" class="personal-note-field-label">Nombre de nuits</label>
                <input type="number" id="inputBookingNights" min="1" max="30" value="1" />
              </div>
              <div class="personal-note-field" id="wrapBookingMealSlot" hidden>
                <label for="selectBookingMealSlot" class="personal-note-field-label">Repas</label>
                <select id="selectBookingMealSlot">
                  <option value="lunch">☀️ Midi</option>
                  <option value="dinner" selected>🌙 Soir</option>
                </select>
              </div>
            </div>

            <div class="custom-booking-at-accom-row" id="wrapBookingAtAccommodation" hidden>
              <label class="custom-booking-replace-check">
                <input type="checkbox" id="chkBookingAtAccommodation" />
                <span>🛏️ Repas pris avec l'hébergement (demi-pension, dîner sur place, cuisine du gîte…)</span>
              </label>
            </div>

            <div class="custom-booking-row custom-booking-row--main">
              <div class="personal-note-field">
                <label for="inputBookingName" class="personal-note-field-label">Nom de l'établissement ou de la sortie</label>
                <input type="text" id="inputBookingName" placeholder="Ex : Hôtel des Fjords, Bistro du Port, Croisière baleines…" required />
              </div>
              <div class="personal-note-field" id="wrapBookingPrice">
                <label for="inputBookingPrice" id="labelBookingPrice" class="personal-note-field-label">Prix (€)</label>
                <input type="number" id="inputBookingPrice" min="0" step="1" placeholder="Ex : 145" />
              </div>
              <div class="personal-note-field" id="wrapBookingPriceMode">
                <label for="selectBookingPriceMode" class="personal-note-field-label">Base du tarif</label>
                <select id="selectBookingPriceMode">
                  <option value="per_night">Par nuit (€)</option>
                </select>
              </div>
            </div>

            <div class="custom-booking-row custom-booking-row--meta" id="wrapBookingTimeRow">
              <div class="personal-note-field" id="wrapBookingStartTime">
                <label for="inputBookingStartTime" id="labelBookingStartTime" class="personal-note-field-label">Heure de début (optionnel)</label>
                <input type="time" id="inputBookingStartTime" />
              </div>
              <div class="personal-note-field" id="wrapBookingEndTime">
                <label for="inputBookingEndTime" class="personal-note-field-label">Heure de fin (optionnel)</label>
                <input type="time" id="inputBookingEndTime" />
              </div>
            </div>

            <div class="custom-booking-row custom-booking-row--extra">
              <div class="personal-note-field">
                <label for="inputBookingNote" class="personal-note-field-label">Adresse, horaire ou note (optionnel)</label>
                <input type="text" id="inputBookingNote" placeholder="Ex : Centre-ville, 19h30, N° dossier…" />
              </div>
              <div class="personal-note-field" id="wrapBookingUrl">
                <label for="inputBookingUrl" class="personal-note-field-label">Lien web (optionnel)</label>
                <input type="url" id="inputBookingUrl" placeholder="https://..." />
              </div>
            </div>

            <div class="booking-attach-composer" id="wrapBookingAttach">
              <div class="booking-attach-toolbar">
                <span class="personal-note-field-label" style="margin:0;">📷 Photos &amp; plans joints <small style="font-weight:500;color:var(--text-muted);">(optionnel, max 4 images)</small></span>
                <div class="booking-attach-controls">
                  <select id="selectBookingAttachKind" aria-label="Type d'image">
                    <option value="photo">📷 Photo</option>
                    <option value="plan">🗺️ Plan / Carte</option>
                  </select>
                  <button type="button" id="btnBookingAddAttach" class="btn btn-outline btn-xs">+ Ajouter photo / plan</button>
                  <input type="file" id="inputBookingAttachFiles" accept="image/*" multiple hidden />
                </div>
              </div>
              <div id="bookingAttachPreviewList" class="booking-thumbs-strip" hidden></div>
            </div>
          </div>

          <div class="custom-booking-footer">
            <label class="custom-booking-replace-check" id="wrapBookingReplace">
              <input type="checkbox" id="chkBookingReplace" checked />
              <span>Remplacer l'estimation prévue sur ce jour dans le budget (décochez pour l'ajouter en plus)</span>
            </label>
            <button type="submit" class="btn btn-primary btn-sm">+ Ajouter et recalculer le voyage</button>
          </div>
        </form>
      </section>

      <!-- Sous-onglet 2 : Remanier la planification -->
      <section class="card customize-planning-card" data-customize-section="planning" ${activeView !== 'planning' ? 'hidden' : ''}>
        <div class="custom-bookings-header">
          <div>
            <h3>🗓️ Remanier la planification jour par jour</h3>
            <p class="field-meta">Ajoutez une nuit sur place, retirez une journée ou demandez à l'assistant IA d'adapter une journée précise.</p>
          </div>
          <span class="tag tag-ocean">${circuitDays.length} jour${circuitDays.length > 1 ? 's' : ''}</span>
        </div>

        ${
          lastUndo
            ? `<div class="planning-undo-bar no-print">
                <div>
                  <strong>Dernière modification :</strong> ${escapeHtml(lastUndo.label)}
                </div>
                <button type="button" id="btnUndoPlanningChange" class="btn btn-secondary btn-sm">
                  ↩️ Revenir en arrière (${undoStack.length})
                </button>
              </div>`
            : ''
        }

        <div class="planning-days-list">
          ${circuitDays
            .map((day) => {
              const dayDate = criteria?.startDate
                ? formatDateFr(addDaysToIso(criteria.startDate, Math.max(0, day.dayNumber - 1)), true)
                : '';
              return `
                <article class="planning-day-row">
                  <div class="planning-day-info">
                    <span class="day-number-badge">J${day.dayNumber}</span>
                    <div>
                      <strong>${escapeHtml(day.title)}</strong>
                      <div class="field-meta">${escapeHtml(day.locationName || '')}${dayDate ? ` • ${escapeHtml(dayDate)}` : ''}</div>
                    </div>
                  </div>
                  <div class="planning-day-actions no-print">
                    <button type="button" class="btn btn-outline btn-xs js-plan-duplicate-day" data-day-number="${day.dayNumber}">
                      + 1 nuit ici
                    </button>
                    ${
                      circuitDays.length > 2
                        ? `<button type="button" class="btn btn-ghost btn-xs btn-danger-text js-plan-remove-day" data-day-number="${day.dayNumber}">Retirer ce jour</button>`
                        : ''
                    }
                    <button type="button" class="btn btn-secondary btn-xs js-plan-patch-day" data-day-number="${day.dayNumber}" data-day-location="${escapeHtml(day.locationName || '')}">
                      Adapter cette journée…
                    </button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      </section>

      <!-- Barre de navigation des 2 sous-onglets de Personnalisation -->
      <nav id="customizeSubTabsBar" class="customize-subtabs-bar no-print" aria-label="Sous-onglets de personnalisation">
        <button type="button" class="customize-subtab-btn ${activeView === 'bookings' ? 'active' : ''}" data-customize-view="bookings">
          <span class="customize-subtab-ico">✨${bookings.length > 0 ? `<span class="customize-subtab-badge">${bookings.length}</span>` : ''}</span>
          <span class="customize-subtab-lbl">Mes choix</span>
        </button>
        <button type="button" class="customize-subtab-btn ${activeView === 'planning' ? 'active' : ''}" data-customize-view="planning">
          <span class="customize-subtab-ico">🗓️<span class="customize-subtab-badge">${circuitDays.length} j</span></span>
          <span class="customize-subtab-lbl">Remanier le planning</span>
        </button>
      </nav>
    </div>
  `;

  // Changement de circuit depuis l'onglet Personnaliser mon voyage
  container.querySelectorAll('.js-customize-select-circuit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.customizeCircuitId;
      if (id && typeof onSelectCircuit === 'function') {
        onSelectCircuit(id);
      }
    });
  });

  // Navigation entre Mes choix / Remanier le planning
  container.querySelectorAll('#customizeSubTabsBar [data-customize-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.customizeView === 'planning' ? 'planning' : 'bookings';
      store.activeCustomizeSubTab = targetView;
      container.querySelectorAll('[data-customize-section]').forEach((sec) => {
        sec.hidden = sec.dataset.customizeSection !== targetView;
      });
      container.querySelectorAll('#customizeSubTabsBar [data-customize-view]').forEach((b) => {
        b.classList.toggle('active', b.dataset.customizeView === targetView);
      });
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
  });

  // Actions Remanier le planning + Revenir en arrière
  container.querySelector('#btnUndoPlanningChange')?.addEventListener('click', () => {
    if (typeof onUndoPlanning === 'function') {
      onUndoPlanning();
    }
  });

  container.querySelectorAll('.js-plan-duplicate-day').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof onDuplicateDay === 'function') {
        onDuplicateDay(Number(btn.dataset.dayNumber));
      }
    });
  });

  container.querySelectorAll('.js-plan-remove-day').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof onRemoveDay === 'function') {
        onRemoveDay(Number(btn.dataset.dayNumber));
      }
    });
  });

  container.querySelectorAll('.js-plan-patch-day').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof onPatchDay === 'function') {
        onPatchDay(Number(btn.dataset.dayNumber), btn.dataset.dayLocation || '');
      }
    });
  });

  // Événements Mes choix (ajout, modification, suppression, photos)
  const addBookingForm = container.querySelector('#addCustomBookingForm');
  if (addBookingForm) {
    const typeSel = addBookingForm.querySelector('#selectBookingType');
    const nightsWrap = addBookingForm.querySelector('#wrapBookingNights');
    const slotWrap = addBookingForm.querySelector('#wrapBookingMealSlot');
    const atAccomWrap = addBookingForm.querySelector('#wrapBookingAtAccommodation');
    const atAccomChk = addBookingForm.querySelector('#chkBookingAtAccommodation');
    const nameInp = addBookingForm.querySelector('#inputBookingName');
    const priceWrap = addBookingForm.querySelector('#wrapBookingPrice');
    const priceLabel = addBookingForm.querySelector('#labelBookingPrice');
    const priceInp = addBookingForm.querySelector('#inputBookingPrice');
    const priceModeWrap = addBookingForm.querySelector('#wrapBookingPriceMode');
    const priceModeSel = addBookingForm.querySelector('#selectBookingPriceMode');
    const noteInp = addBookingForm.querySelector('#inputBookingNote');
    const urlWrap = addBookingForm.querySelector('#wrapBookingUrl');
    const replaceWrap = addBookingForm.querySelector('#wrapBookingReplace');
    const timeRow = addBookingForm.querySelector('#wrapBookingTimeRow');
    const startTimeLabel = addBookingForm.querySelector('#labelBookingStartTime');
    const endTimeWrap = addBookingForm.querySelector('#wrapBookingEndTime');
    const startTimeInp = addBookingForm.querySelector('#inputBookingStartTime');
    const endTimeInp = addBookingForm.querySelector('#inputBookingEndTime');
    const attachKindSel = addBookingForm.querySelector('#selectBookingAttachKind');
    const btnAddAttach = addBookingForm.querySelector('#btnBookingAddAttach');
    const attachInput = addBookingForm.querySelector('#inputBookingAttachFiles');
    const attachPreviewList = addBookingForm.querySelector('#bookingAttachPreviewList');
    let draftAttachments = [];

    const renderDraftAttachments = () => {
      if (!attachPreviewList) return;
      attachPreviewList.hidden = draftAttachments.length === 0;
      attachPreviewList.innerHTML = draftAttachments
        .map(
          (att, idx) => `
          <div class="booking-attach-preview-item">
            <img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name)}" />
            <span>${att.kind === 'plan' ? '🗺️ Plan' : '📷 Photo'}</span>
            <button type="button" class="booking-attach-remove js-remove-draft-attach" data-idx="${idx}" title="Retirer cette image" aria-label="Retirer">&times;</button>
          </div>
        `
        )
        .join('');
      attachPreviewList.querySelectorAll('.js-remove-draft-attach').forEach((btn) => {
        btn.addEventListener('click', () => {
          draftAttachments.splice(Number(btn.dataset.idx), 1);
          renderDraftAttachments();
        });
      });
    };

    btnAddAttach?.addEventListener('click', () => {
      if (draftAttachments.length >= 4) {
        onToast('Maximum 4 photos ou plans par ajout.', 'warning');
        return;
      }
      attachInput?.click();
    });

    attachInput?.addEventListener('change', async () => {
      const files = Array.from(attachInput.files || []);
      const kind = attachKindSel?.value === 'plan' ? 'plan' : 'photo';
      for (const f of files) {
        if (draftAttachments.length >= 4) break;
        try {
          const dataUrl = await compressImageFileToDataUrl(f);
          draftAttachments.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name || 'Image',
            kind,
            dataUrl
          });
        } catch {
          onToast(`Impossible d'importer ${f.name || 'ce fichier'}.`, 'warning');
        }
      }
      attachInput.value = '';
      renderDraftAttachments();
    });

    const syncAtAccomFields = () => {
      const t = typeSel?.value || 'accommodation';
      const isAtAccom = t === 'restaurant' && Boolean(atAccomChk?.checked);
      if (nameInp) {
        nameInp.required = !isAtAccom;
        nameInp.placeholder = isAtAccom
          ? 'Optionnel — ex : Demi-pension, Cuisine du gîte…'
          : t === 'avoid'
            ? 'Ex : Attrape-touristes, Quartier bruyant…'
            : t === 'visit_idea'
              ? 'Ex : Point de vue secret, Musée local…'
              : 'Ex : Hôtel des Fjords, Bistro du Port, Croisière…';
      }
      if (priceInp) {
        priceInp.placeholder = isAtAccom ? 'Optionnel (0 € si inclus)' : t === 'accommodation' ? 'Ex : 145' : 'Optionnel (ex : 60)';
      }
      if (noteInp) {
        noteInp.placeholder = t === 'avoid' ? 'Pourquoi éviter ?' : 'Ex : Centre-ville, 19h30, N° dossier…';
      }
    };

    const syncBookingTypeFields = () => {
      const t = typeSel?.value || 'accommodation';
      const isAvoid = t === 'avoid';
      if (nightsWrap) nightsWrap.hidden = t !== 'accommodation';
      if (slotWrap) slotWrap.hidden = t !== 'restaurant';
      if (atAccomWrap) atAccomWrap.hidden = t !== 'restaurant';
      if (t !== 'restaurant' && atAccomChk) atAccomChk.checked = false;
      if (priceWrap) priceWrap.hidden = isAvoid;
      if (priceModeWrap) priceModeWrap.hidden = isAvoid;
      if (urlWrap) urlWrap.hidden = isAvoid;
      if (replaceWrap) replaceWrap.hidden = isAvoid;
      if (timeRow) timeRow.hidden = isAvoid;
      if (endTimeWrap) endTimeWrap.hidden = t === 'accommodation' || isAvoid;
      if (startTimeLabel) {
        startTimeLabel.textContent = t === 'accommodation' ? 'Heure d\'arrivée (optionnel)' : 'Heure de début (optionnel)';
      }
      if (t === 'accommodation' && endTimeInp) endTimeInp.value = '';
      if (isAvoid) {
        if (startTimeInp) startTimeInp.value = '';
        if (endTimeInp) endTimeInp.value = '';
      }
      if (priceLabel) priceLabel.textContent = t === 'accommodation' ? 'Prix (€)' : 'Budget optionnel (€)';
      if (priceModeSel) {
        priceModeSel.innerHTML =
          t === 'accommodation'
            ? '<option value="per_night">Par nuit (€)</option>'
            : '<option value="total">Total groupe (€)</option><option value="per_person">Par personne (€)</option>';
      }
      syncAtAccomFields();
    };
    typeSel?.addEventListener('change', syncBookingTypeFields);
    atAccomChk?.addEventListener('change', syncAtAccomFields);
    syncBookingTypeFields();

    addBookingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const added = store.addCustomBooking({
        type: typeSel?.value,
        dayNumber: Number(addBookingForm.querySelector('#selectBookingDay')?.value) || 1,
        nights: Number(addBookingForm.querySelector('#inputBookingNights')?.value) || 1,
        mealSlot: addBookingForm.querySelector('#selectBookingMealSlot')?.value || 'dinner',
        atAccommodation: Boolean(atAccomChk?.checked),
        name: nameInp?.value || '',
        priceEur: Number(priceInp?.value) || 0,
        priceMode: priceModeSel?.value || 'total',
        replaceSuggested: Boolean(addBookingForm.querySelector('#chkBookingReplace')?.checked),
        addressOrNote: addBookingForm.querySelector('#inputBookingNote')?.value || '',
        url: addBookingForm.querySelector('#inputBookingUrl')?.value || '',
        startTime: startTimeInp?.value || '',
        endTime: endTimeInp?.value || '',
        attachments: draftAttachments
      });
      if (added) {
        if (typeof onBookingsChanged === 'function') {
          onBookingsChanged();
        } else {
          rerender();
        }
        onToast('Ajout personnel intégré au voyage et au budget !', 'success');
      }
    });
  }

  container.querySelector('#btnAdaptTripWithBookings')?.addEventListener('click', () => {
    if (typeof onAdaptTripWithBookings === 'function') {
      onAdaptTripWithBookings();
    }
  });

  container.querySelectorAll('.js-edit-booking').forEach((btn) => {
    btn.addEventListener('click', () => rerender({ editingBookingId: btn.dataset.bookingId }));
  });

  container.querySelectorAll('.js-delete-booking').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetBk = store.customBookings.find((b) => b.id === btn.dataset.bookingId);
      const restoresSuggestions = targetBk && (targetBk.type === 'accommodation' || targetBk.type === 'restaurant');
      if (store.removeCustomBooking(btn.dataset.bookingId)) {
        if (typeof onBookingsChanged === 'function') {
          onBookingsChanged();
        } else {
          rerender();
        }
        onToast(
          restoresSuggestions
            ? 'Ajout personnel retiré — suggestions d\'origine rétablies et budget recalculé.'
            : 'Ajout personnel retiré et budget recalculé.',
          'info'
        );
      }
    });
  });

  container.querySelectorAll('.js-preview-attachment').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof onPreviewAttachment === 'function') {
        onPreviewAttachment({
          src: btn.dataset.imgSrc,
          name: btn.dataset.imgName,
          kind: btn.dataset.imgKind
        });
      }
    });
  });

  const editBookingForm = container.querySelector('.custom-booking-edit-form');
  if (editBookingForm) {
    const editTypeSel = editBookingForm.querySelector('.js-edit-booking-type');
    const editNightsWrap = editBookingForm.querySelector('.js-edit-nights-wrap');
    const editSlotWrap = editBookingForm.querySelector('.js-edit-slot-wrap');
    const editAtAccomWrap = editBookingForm.querySelector('.js-edit-at-accom-wrap');
    const editAtAccomChk = editBookingForm.querySelector('.js-edit-booking-at-accom');
    const editNameInp = editBookingForm.querySelector('.js-edit-booking-name');
    const editPriceLbl = editBookingForm.querySelector('.js-edit-price-label');
    const editPriceModeSel = editBookingForm.querySelector('.js-edit-booking-price-mode');
    const editTimeRow = editBookingForm.querySelector('.js-edit-time-row');
    const editStartTimeLbl = editBookingForm.querySelector('.js-edit-start-time-label');
    const editEndTimeWrap = editBookingForm.querySelector('.js-edit-end-time-wrap');
    const editStartTimeInp = editBookingForm.querySelector('.js-edit-booking-start-time');
    const editEndTimeInp = editBookingForm.querySelector('.js-edit-booking-end-time');
    const editAttachKind = editBookingForm.querySelector('.js-edit-attach-kind');
    const editAddAttachBtn = editBookingForm.querySelector('.js-edit-add-attach');
    const editAttachInput = editBookingForm.querySelector('.js-edit-attach-input');
    const editAttachList = editBookingForm.querySelector('.js-edit-attach-list');
    const editingBkObj = store.customBookings.find((b) => b.id === editBookingForm.dataset.bookingId);
    let editAttachments = Array.isArray(editingBkObj?.attachments) ? structuredClone(editingBkObj.attachments) : [];

    const renderEditAttachments = () => {
      if (!editAttachList) return;
      editAttachList.hidden = editAttachments.length === 0;
      editAttachList.innerHTML = editAttachments
        .map(
          (att, idx) => `
          <div class="booking-attach-preview-item">
            <img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name)}" />
            <span>${att.kind === 'plan' ? '🗺️ Plan' : '📷 Photo'}</span>
            <button type="button" class="booking-attach-remove js-remove-edit-attach" data-idx="${idx}" title="Retirer cette image" aria-label="Retirer">&times;</button>
          </div>
        `
        )
        .join('');
      editAttachList.querySelectorAll('.js-remove-edit-attach').forEach((btn) => {
        btn.addEventListener('click', () => {
          editAttachments.splice(Number(btn.dataset.idx), 1);
          renderEditAttachments();
        });
      });
    };
    renderEditAttachments();

    editAddAttachBtn?.addEventListener('click', () => {
      if (editAttachments.length >= 4) {
        onToast('Maximum 4 photos ou plans par ajout.', 'warning');
        return;
      }
      editAttachInput?.click();
    });

    editAttachInput?.addEventListener('change', async () => {
      const files = Array.from(editAttachInput.files || []);
      const kind = editAttachKind?.value === 'plan' ? 'plan' : 'photo';
      for (const f of files) {
        if (editAttachments.length >= 4) break;
        try {
          const dataUrl = await compressImageFileToDataUrl(f);
          editAttachments.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name || 'Image',
            kind,
            dataUrl
          });
        } catch {
          onToast(`Impossible d'importer ${f.name || 'ce fichier'}.`, 'warning');
        }
      }
      editAttachInput.value = '';
      renderEditAttachments();
    });

    const syncEditAtAccom = () => {
      const t = editTypeSel?.value || 'accommodation';
      const isAtAccom = t === 'restaurant' && Boolean(editAtAccomChk?.checked);
      if (editNameInp) editNameInp.required = !isAtAccom;
    };

    editTypeSel?.addEventListener('change', () => {
      const t = editTypeSel.value;
      if (editNightsWrap) editNightsWrap.hidden = t !== 'accommodation';
      if (editSlotWrap) editSlotWrap.hidden = t !== 'restaurant';
      if (editAtAccomWrap) editAtAccomWrap.hidden = t !== 'restaurant';
      if (t !== 'restaurant' && editAtAccomChk) editAtAccomChk.checked = false;
      if (editPriceLbl) editPriceLbl.textContent = t === 'accommodation' ? 'Prix (€)' : 'Budget optionnel (€)';
      const isAvoid = t === 'avoid';
      if (editTimeRow) editTimeRow.hidden = isAvoid;
      if (editEndTimeWrap) editEndTimeWrap.hidden = t === 'accommodation' || isAvoid;
      if (editStartTimeLbl) {
        editStartTimeLbl.textContent = t === 'accommodation' ? 'Heure d\'arrivée (optionnel)' : 'Heure de début (optionnel)';
      }
      if (t === 'accommodation' && editEndTimeInp) editEndTimeInp.value = '';
      if (isAvoid) {
        if (editStartTimeInp) editStartTimeInp.value = '';
        if (editEndTimeInp) editEndTimeInp.value = '';
      }
      const editPriceInp = editBookingForm.querySelector('.js-edit-booking-price');
      const editReplaceChk = editBookingForm.querySelector('.js-edit-booking-replace');
      if (editPriceInp?.parentElement) editPriceInp.parentElement.hidden = isAvoid;
      if (editPriceModeSel?.parentElement) editPriceModeSel.parentElement.hidden = isAvoid;
      if (editReplaceChk?.parentElement) editReplaceChk.parentElement.hidden = isAvoid;
      if (editPriceModeSel) {
        editPriceModeSel.innerHTML =
          t === 'accommodation'
            ? '<option value="per_night">Par nuit (€)</option>'
            : '<option value="total">Total groupe (€)</option><option value="per_person">Par personne (€)</option>';
      }
      syncEditAtAccom();
    });
    editAtAccomChk?.addEventListener('change', syncEditAtAccom);

    editBookingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const ok = store.updateCustomBooking(editBookingForm.dataset.bookingId, {
        type: editTypeSel?.value,
        dayNumber: Number(editBookingForm.querySelector('.js-edit-booking-day')?.value) || 1,
        nights: Number(editBookingForm.querySelector('.js-edit-booking-nights')?.value) || 1,
        mealSlot: editBookingForm.querySelector('.js-edit-booking-slot')?.value || 'dinner',
        atAccommodation: Boolean(editAtAccomChk?.checked),
        name: editNameInp?.value || '',
        priceEur: Number(editBookingForm.querySelector('.js-edit-booking-price')?.value) || 0,
        priceMode: editPriceModeSel?.value || 'total',
        replaceSuggested: Boolean(editBookingForm.querySelector('.js-edit-booking-replace')?.checked),
        addressOrNote: editBookingForm.querySelector('.js-edit-booking-note')?.value || '',
        url: editBookingForm.querySelector('.js-edit-booking-url')?.value || '',
        startTime: editStartTimeInp?.value || '',
        endTime: editEndTimeInp?.value || '',
        attachments: editAttachments
      });
      if (ok) {
        if (typeof onBookingsChanged === 'function') {
          onBookingsChanged();
        } else {
          rerender();
        }
        onToast('Ajout personnel mis à jour.', 'success');
      }
    });

    editBookingForm.querySelector('.js-cancel-booking-edit')?.addEventListener('click', () => rerender());
  }
}
