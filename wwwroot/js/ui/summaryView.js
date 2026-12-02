/**
 * Rendu de l'Onglet 4 : Récapitulatif & Export
 *  - Actions : Sauvegarde locale (localStorage), Export Word (.docx), Impression / Export PDF
 *  - Ventilation budgétaire détaillée (Vols, Hébergements, Transport sur place, Activités/Repas)
 *  - Checklist de préparation interactive (cochable + ajout personnalisé)
 */

import { store, PERSONAL_NOTE_CATEGORIES, getPersonalNoteCategory } from '../state/store.js';
import {
  buildMobileRoadbookHtml,
  buildTripDocxBytes,
  downloadMobileRoadbookHtml,
  downloadWordFile,
  triggerPdfPrint
} from '../services/exporter.js';
import { escapeHtml, formatEur } from '../utils/formatters.js';

export function renderSummaryTab(
  container,
  { criteria, plan, circuit, onTripSaved, onSaveTripFile = null, onToast, editingChecklistIdx = null, editingNoteId = null }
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

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <!-- Barre d'actions sauvegarde & exports -->
      <div class="card summary-toolbar no-print">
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

          <button type="button" id="btnExportRoadbookHtml" class="btn btn-coral">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="7" y="2" width="10" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <span>${isAllExport ? `Road Book ${allCircuits.length} solutions (.html)` : 'Road Book Smartphone (.html)'}</span>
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

          <button type="button" id="btnExportPdf" class="btn btn-primary">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            <span>${isAllExport ? `Imprimer / PDF (${allCircuits.length} solutions)` : 'Imprimer / Export PDF'}</span>
          </button>
        </div>
      </div>

      <div class="summary-grid">
        <!-- Colonne gauche : Budget global estimé -->
        <section class="card budget-card">
          <div>
            <h3>Budget global estimé</h3>
            <p class="field-meta">Base ${totalTravelers} voyageur${totalTravelers > 1 ? 's' : ''} • ${criteria.durationDays} jours • Gamme ${escapeHtml(criteria.budgetLevel)}</p>
          </div>

          <div class="budget-total-box">
            <div>
              <small style="display:block;font-size:0.78rem;color:var(--text-secondary);font-weight:600;">TOTAL GROUPE ESTIMÉ</small>
              <span class="budget-grand-total">${formatEur(b.grandTotal)}</span>
            </div>
            <div style="text-align:right;font-size:0.84rem;color:var(--text-secondary);">
              <div><strong>${formatEur(perPerson)}</strong> / voyageur</div>
              <div><strong>${formatEur(perDay)}</strong> / jour</div>
            </div>
          </div>

          ${budgetCapBanner}

          <div class="budget-bars">
            ${budgetRows
              .map((row) => {
                const pct = b.grandTotal > 0 ? Math.round((row.value / b.grandTotal) * 100) : 0;
                return `
                  <div>
                    <div class="budget-row-top">
                      <span>${escapeHtml(row.label)}</span>
                      <strong>${formatEur(row.value)} <small style="color:var(--text-muted);font-weight:500;">(${pct}%)</small></strong>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${row.barClass}" style="width:${pct}%;"></div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <p class="field-meta">
            Les montants sont des estimations saisonnières indicatives. Vérifiez les tarifs réels des vols via l'onglet <em>Vols &amp; Liaison aérienne</em>.
          </p>
        </section>

        <!-- Colonne droite : Checklist interactive -->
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

      <!-- Notes personnelles multiples (nom + catégorie + détail) -->
      <section class="card personal-notes-card">
        <div class="personal-notes-header">
          <div>
            <h3>📝 Mes notes personnelles</h3>
            <p class="field-meta">Enregistrez autant de notes que vous le souhaitez (références de réservation, contacts, adresses, rappels…) et classez-les par catégorie. Elles sont sauvegardées avec le voyage et incluses dans vos exports.</p>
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
  `;

  const rerender = (opts = {}) =>
    renderSummaryTab(container, {
      criteria,
      plan,
      circuit,
      onTripSaved,
      onSaveTripFile,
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

  // Export Road Book Smartphone HTML
  container.querySelector('#btnExportRoadbookHtml').addEventListener('click', () => {
    try {
      const htmlStr = buildMobileRoadbookHtml({
        criteria,
        plan,
        circuit,
        circuits: isAllExport ? allCircuits : null,
        checklistState: store.checklistState,
        customChecklistItems: store.customChecklistItems,
        personalNotes: store.personalNotes
      });
      downloadMobileRoadbookHtml(htmlStr, plan.destination, circuit.title, {
        allCount: isAllExport ? allCircuits.length : 0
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

  // Export Microsoft Word (.docx)
  container.querySelector('#btnExportWord').addEventListener('click', () => {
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
      downloadWordFile(docxBytes, plan.destination, circuit.title, {
        allCount: isAllExport ? allCircuits.length : 0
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

  // Impression / Export PDF
  container.querySelector('#btnExportPdf').addEventListener('click', () => {
    triggerPdfPrint({
      criteria,
      plan,
      circuit,
      circuits: allCircuits,
      exportScope,
      checklistState: store.checklistState,
      customChecklistItems: store.customChecklistItems,
      personalNotes: store.personalNotes
    });
  });
}
