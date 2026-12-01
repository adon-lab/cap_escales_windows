/**
 * Rendu de l'Onglet 4 : Récapitulatif & Export
 *  - Actions : Sauvegarde locale (localStorage), Export Word (.docx), Impression / Export PDF
 *  - Ventilation budgétaire détaillée (Vols, Hébergements, Transport sur place, Activités/Repas)
 *  - Checklist de préparation interactive (cochable + ajout personnalisé)
 */

import { store } from '../state/store.js';
import {
  buildMobileRoadbookHtml,
  buildTripDocxBytes,
  downloadMobileRoadbookHtml,
  downloadWordFile,
  triggerPdfPrint
} from '../services/exporter.js';
import { escapeHtml, formatEur } from '../utils/formatters.js';

export function renderSummaryTab(container, { criteria, plan, circuit, onTripSaved, onToast }) {
  const b = circuit.budgetEstimateEur;
  const totalTravelers = Math.max(1, criteria.adults + criteria.childrenAges.length);
  const perPerson = b.grandTotal / totalTravelers;
  const perDay = b.grandTotal / Math.max(1, criteria.durationDays);

  const mainTransportLabelByMode = {
    flight: 'Vols (estimation groupe)',
    train: 'Billets de train (estimation groupe)',
    car: 'Carburant & péages aller-retour',
    cruise: 'Croisière / Traversées ferry',
    mixed: 'Transport principal (mixte)'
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
  const categories = [...(plan.checklist || [])];
  if (store.customChecklistItems.length > 0) {
    categories.push({
      category: 'Ajouts personnels',
      items: store.customChecklistItems
    });
  }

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
          <h3>Récapitulatif — ${escapeHtml(circuit.title)}</h3>
          <p class="field-meta">
            ${store.currentTripId ? 'Ce voyage est enregistré dans votre sauvegarde locale.' : 'Sauvegardez ce voyage pour retrouver votre itinéraire et votre checklist plus tard.'}
          </p>
        </div>

        <div class="summary-toolbar-actions">
          <button type="button" id="btnSaveTrip" class="btn btn-secondary">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>${store.currentTripId ? 'Mettre à jour la sauvegarde' : 'Sauvegarder localement'}</span>
          </button>

          <button type="button" id="btnExportRoadbookHtml" class="btn btn-coral">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="7" y="2" width="10" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <span>Road Book Smartphone (.html)</span>
          </button>

          <button type="button" id="btnExportWord" class="btn btn-outline">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
            <span>Exporter en Word (.docx)</span>
          </button>

          <button type="button" id="btnExportPdf" class="btn btn-primary">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            <span>Imprimer / Export PDF</span>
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
  `;

  // Événements checklist
  container.querySelectorAll('.js-checklist-box').forEach((box) => {
    box.addEventListener('change', () => {
      store.toggleChecklistItem(box.dataset.key);
      renderSummaryTab(container, { criteria, plan, circuit, onTripSaved, onToast });
    });
  });

  const addForm = container.querySelector('#addChecklistForm');
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#inputNewChecklistItem');
    if (store.addCustomChecklistItem(input.value)) {
      renderSummaryTab(container, { criteria, plan, circuit, onTripSaved, onToast });
    }
  });

  // Sauvegarde locale localStorage
  container.querySelector('#btnSaveTrip').addEventListener('click', () => {
    store.saveCurrentTrip();
    onTripSaved();
    renderSummaryTab(container, { criteria, plan, circuit, onTripSaved, onToast });
    onToast('Voyage sauvegardé localement dans Mes voyages.', 'success');
  });

  // Export Road Book Smartphone HTML
  container.querySelector('#btnExportRoadbookHtml').addEventListener('click', () => {
    try {
      const htmlStr = buildMobileRoadbookHtml({
        criteria,
        plan,
        circuit,
        checklistState: store.checklistState,
        customChecklistItems: store.customChecklistItems
      });
      downloadMobileRoadbookHtml(htmlStr, plan.destination, circuit.title);
      onToast('Road Book Smartphone (.html) téléchargé — à ouvrir sur votre téléphone !', 'success');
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
        checklistState: store.checklistState,
        customChecklistItems: store.customChecklistItems
      });
      downloadWordFile(docxBytes, plan.destination, circuit.title);
      onToast('Carnet de voyage Word (.docx) téléchargé !', 'success');
    } catch (err) {
      onToast(`Erreur lors de l'export Word : ${err.message}`, 'error');
    }
  });

  // Impression / Export PDF
  container.querySelector('#btnExportPdf').addEventListener('click', () => {
    triggerPdfPrint();
  });
}
