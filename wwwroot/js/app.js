/**
 * Point d'entrée principal de l'application Cap & Escales.
 * Orchestre le store, le formulaire, les appels IA / Mode Démo, la carte Leaflet et les 3 onglets.
 */

import { store } from './state/store.js';
import { validateTripCriteria } from './utils/validators.js';
import { addDaysToIso, compressImageFileToDataUrl, escapeHtml, toIsoDate } from './utils/formatters.js';
import { getDemoPlanForCriteria } from './data/demoData.js';
import { buildGeminiWebPrompt } from './services/geminiApi.js';
import { getTransportIconSvg, getTransportModeMeta, filterVerifiedOrganizedTours, buildCircuitGoogleMapsUrl } from './services/bookingLinks.js';
import { FormController } from './ui/formController.js';
import { MapController } from './ui/mapController.js';
import { ModalController } from './ui/modalController.js';
import {
  renderOverviewBanner,
  renderAdvisoriesBanner,
  renderOrganizedToursComparison,
  renderCircuitsTab,
  renderEventsAndAlertsTab,
  highlightDayCard
} from './ui/circuitsView.js';
import { renderFlightsTab } from './ui/flightsView.js';
import { renderCustomizeTab, renderSummaryTab } from './ui/summaryView.js';
import {
  buildGlobalTripSaveFileName,
  buildWordFileName,
  downloadWordFile,
  preparePdfPrintDom,
  triggerPdfPrint
} from './services/exporter.js';

// Code IATA de repli unique utilisé lorsque l'utilisateur n'a pas encore choisi d'aéroport
const DEFAULT_ORIGIN_IATA = 'LYS';

class VacancesApp {
  constructor() {
    this.els = {
      tabPrepare: document.getElementById('tabPrepare'),
      resultsArea: document.getElementById('resultsArea'),
      activeTripJumpBar: document.getElementById('activeTripJumpBar'),
      activeTripJumpTitle: document.getElementById('activeTripJumpTitle'),
      btnReturnToActiveTrip: document.getElementById('btnReturnToActiveTrip'),
      btnBackToPrepare: document.getElementById('btnBackToPrepare'),
      btnAdjustTrip: document.getElementById('btnAdjustTrip'),
      prepStepper: document.getElementById('prepStepper'),
      emptyState: document.getElementById('emptyState'),
      loadingState: document.getElementById('loadingState'),
      loadingTitle: document.getElementById('loadingTitle'),
      loadingSubtitle: document.getElementById('loadingSubtitle'),
      errorState: document.getElementById('errorState'),
      errorStateTitle: document.getElementById('errorStateTitle'),
      errorStateMessage: document.getElementById('errorStateMessage'),
      resultsContainer: document.getElementById('resultsContainer'),
      headerTripStrip: document.getElementById('headerTripStrip'),
      tripOverviewBanner: document.getElementById('tripOverviewBanner'),
      advisoriesBanner: document.getElementById('advisoriesBanner'),
      organizedToursSection: document.getElementById('organizedToursSection'),
      tabButtons: document.querySelectorAll('.tab-btn'),
      tabCustomize: document.getElementById('tabCustomize'),
      tabCircuits: document.getElementById('tabCircuits'),
      tabFlights: document.getElementById('tabFlights'),
      tabTours: document.getElementById('tabTours'),
      tabSummary: document.getElementById('tabSummary'),
      customizeContent: document.getElementById('customizeContent'),
      toursTabCount: document.getElementById('toursTabCount'),
      circuitsCardsGrid: document.getElementById('circuitsCardsGrid'),
      selectedCircuitHeader: document.getElementById('selectedCircuitHeader'),
      stepNavigatorBar: document.getElementById('stepNavigatorBar'),
      daysTimeline: document.getElementById('daysTimeline'),
      daysCountLabel: document.getElementById('daysCountLabel'),
      mapCardContainer: document.getElementById('mapCardContainer'),
      mapSubtitle: document.getElementById('mapSubtitle'),
      mapProviderSwitch: document.getElementById('mapProviderSwitch'),
      btnRecenterMap: document.getElementById('btnRecenterMap'),
      btnMapFullscreen: document.getElementById('btnMapFullscreen'),
      btnMapOpenTab: document.getElementById('btnMapOpenTab'),
      btnMapGoogleMaps: document.getElementById('btnMapGoogleMaps'),
      flightsContent: document.getElementById('flightsContent'),
      summaryContent: document.getElementById('summaryContent'),
      btnModifyFromForm: document.getElementById('btnModifyFromForm'),
      btnResetTripForm: document.getElementById('btnResetTripForm'),
      btnCircuitSubTabItinerary: document.getElementById('btnCircuitSubTabItinerary'),
      btnCircuitSubTabEvents: document.getElementById('btnCircuitSubTabEvents'),
      circuitEventsCountBadge: document.getElementById('circuitEventsCountBadge'),
      circuitSubTabItineraryPanel: document.getElementById('circuitSubTabItineraryPanel'),
      circuitSubTabEventsPanel: document.getElementById('circuitSubTabEventsPanel'),
      circuitEventsContent: document.getElementById('circuitEventsContent')
    };

    this.mapController = new MapController('itineraryMap');
    this.formController = new FormController((criteria) => this.handleGenerate(criteria));
    this.modalController = new ModalController({
      onSettingsSaved: () => {
        if (typeof this._syncHeaderVisibilityFromSettings === 'function') {
          this._syncHeaderVisibilityFromSettings();
        }
        if (store.plan) {
          this.renderCurrentResults();
        }
      },
      onLoadSavedTrip: (trip) => this.loadSavedTrip(trip),
      onImportGeminiWebPlan: (criteria, plan, promptText, rawJson) => {
        const clonedCriteria = structuredClone(criteria);
        this.formController.applyCriteria(clonedCriteria);
        store.addSearchHistoryEntry({
          criteria: clonedCriteria,
          prompt: promptText,
          rawJson,
          plan,
          sourceMode: 'gemini-web'
        });
        this.modalController.refreshHeaderIndicators();
        store.setActivePlan({
          criteria: clonedCriteria,
          plan,
          sourceMode: 'gemini-web',
          lastAiPrompt: promptText || '',
          lastAiRawJson: rawJson || ''
        });
        this.showViewState('results');
        this.switchTab('circuits');
        this.renderCurrentResults();
        this.scrollToPageTop();
        this.modalController.showToast(
          `${plan.circuits.length} circuits importés pour ${plan.destination} !`,
          'success'
        );
      },
      onLoadHistoryEntry: (entry) => this.loadHistoryEntry(entry),
      onDirectJsonImport: (plan, rawJson) => this.handleDirectJsonImport(plan, rawJson),
      onLocalAdjustApplied: () => {
        if (store.criteria) {
          this.formController.applyCriteria(store.criteria);
        }
        this.renderCurrentResults();
      },
      onAiPatchApplied: (changeSummary) => {
        if (store.criteria) {
          this.formController.applyCriteria(store.criteria);
        }
        this.renderCurrentResults();
        this.modalController.showToast(`Voyage mis à jour : ${changeSummary}`, 'success');
      },
      onEditAllParameters: () => {
        if (store.criteria) {
          this.formController.applyCriteria(store.criteria);
        }
        this.switchTab('prepare');
      },
      onDemoDateRegenerate: (datesInfo) => {
        if (!store.criteria) return;
        const updatedCriteria = {
          ...store.criteria,
          startDate: datesInfo.startDate,
          endDate: datesInfo.endDate,
          durationDays: datesInfo.durationDays
        };
        this.formController.applyCriteria(updatedCriteria);
        const demoResult = getDemoPlanForCriteria(updatedCriteria);
        store.setActivePlan({
          criteria: updatedCriteria,
          plan: demoResult.plan,
          sourceMode: 'demo',
          selectedCircuitId: store.selectedCircuitId,
          tripId: store.currentTripId,
          checklistState: store.checklistState,
          customChecklistItems: store.customChecklistItems,
          personalNotes: store.personalNotes
        });
        this.renderCurrentResults();
        this.modalController.showToast('Dates, météo et exemple mis à jour !', 'success');
      },
      onPickDefaultFolder: (initialDir) => this.pickFolderAsync(initialDir)
    });

    this.lastAttemptedCriteria = null;
    this.loadingTimer = null;
    this.splashInterval = null;
    this.pendingBookingDay = null;
    this.editingQuickBookingId = null;
    this.quickBookingAttachments = [];
    this.pendingRoadbookExport = null;
    this.pendingHostFileRequests = new Map();
    this.hostCapabilities = { ready: false, fileDialogs: false, htmlSave: false, binarySave: false, pdfExport: false, folderPicker: false, manualPath: '' };
    this.hostCapabilityResolvers = [];

    this.initThemeManager();
    this.initSplashScreen();
    this.bindGlobalEvents();
    this.bindHostLifecycleBridge();
    this.bindStickyHeaderHeightObserver();
    this.initHeaderVisibilityManager();
    this.bindRightClickContextHint();
    this.bindQuickDayBookingModal();
    this.syncTripTabsAvailability();
    this.switchTab('prepare', { scrollTop: false });
    this.notifyHostTripState();
    this.latestUpdateInfo = null;
    this.urlCheckCache = new Map();
    window.__capCheckAppUpdate = () => this.checkAppUpdate(false);
    setTimeout(() => this.checkAppUpdate(true), 3500);
  }

  bindStickyHeaderHeightObserver() {
    const header = document.querySelector('header.app-header');
    if (!header) return;
    const syncHeight = () => {
      const h = Math.floor(header.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--sticky-header-height', `${h}px`);
      }
    };
    this._syncStickyHeaderHeight = syncHeight;
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => syncHeight());
      ro.observe(header);
    }
    header.addEventListener('transitionend', syncHeight);
    window.addEventListener('resize', syncHeight);
  }

  initHeaderVisibilityManager() {
    const header = document.querySelector('header.app-header');
    const btnAuto = document.getElementById('btnHeaderAutoHide');
    const btnHide = document.getElementById('btnHeaderCollapseManual');
    const btnRestore = document.getElementById('btnHeaderRestoreTop');
    if (!header) return;

    let autoCollapsed = false;
    let lastScrollY = window.scrollY || 0;
    let lockUntil = 0;

    const applyHeaderCollapseState = (collapsed) => {
      header.classList.toggle('is-top-collapsed', Boolean(collapsed));
      if (btnRestore) btnRestore.hidden = !collapsed;
      if (btnAuto) {
        const autoOn = Boolean(store.settings.headerTopAutoHide);
        btnAuto.classList.toggle('active', autoOn);
        btnAuto.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
      }
      if (typeof this._syncStickyHeaderHeight === 'function') {
        requestAnimationFrame(() => this._syncStickyHeaderHeight());
      }
    };

    const syncFromSettings = () => {
      if (store.settings.headerTopHidden) {
        applyHeaderCollapseState(true);
      } else {
        autoCollapsed = false;
        applyHeaderCollapseState(false);
      }
    };
    this._syncHeaderVisibilityFromSettings = syncFromSettings;
    syncFromSettings();

    this._applyHeaderCollapseState = applyHeaderCollapseState;

    const btnAppFs = document.getElementById('btnToggleAppFullscreen');
    const syncFullscreenUi = (isFs) => {
      document.body.classList.toggle('is-app-fullscreen', Boolean(isFs));
      if (btnAppFs) {
        btnAppFs.setAttribute('aria-pressed', isFs ? 'true' : 'false');
        btnAppFs.classList.toggle('active', Boolean(isFs));
        const span = btnAppFs.querySelector('span');
        if (span) span.textContent = isFs ? '🗗 Quitter plein écran' : '⛶ Plein écran';
      }
      if (isFs) {
        applyHeaderCollapseState(true);
      } else {
        syncFromSettings();
      }
    };
    this._syncAppFullscreenUi = syncFullscreenUi;

    const toggleAppFullscreen = () => {
      if (window.chrome?.webview?.postMessage) {
        window.chrome.webview.postMessage({ type: 'toggle_app_fullscreen' });
      } else if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().then(() => syncFullscreenUi(true)).catch(() => {});
      } else {
        document.exitFullscreen?.().then(() => syncFullscreenUi(false)).catch(() => {});
      }
    };
    btnAppFs?.addEventListener('click', toggleAppFullscreen);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        toggleAppFullscreen();
        return;
      }
      if (e.key === 'Escape' && document.body.classList.contains('is-app-fullscreen')) {
        const hasOpenOverlay =
          Boolean(document.querySelector('.modal-overlay:not([hidden]), .modal:not([hidden])')) ||
          document.body.classList.contains('map-fullscreen-open');
        if (!hasOpenOverlay) {
          e.preventDefault();
          if (window.chrome?.webview?.postMessage) {
            window.chrome.webview.postMessage({ type: 'toggle_app_fullscreen', enable: false });
          } else if (document.fullscreenElement) {
            document.exitFullscreen?.().then(() => syncFullscreenUi(false)).catch(() => {});
          } else {
            syncFullscreenUi(false);
          }
        }
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (!window.chrome?.webview?.postMessage) {
        syncFullscreenUi(Boolean(document.fullscreenElement));
      }
    });

    btnHide?.addEventListener('click', () => {
      store.updateSettings({ headerTopHidden: true });
      syncFromSettings();
    });

    btnRestore?.addEventListener('click', () => {
      autoCollapsed = false;
      lockUntil = Date.now() + 400;
      store.updateSettings({ headerTopHidden: false });
      syncFromSettings();
    });

    btnAuto?.addEventListener('click', () => {
      const next = !store.settings.headerTopAutoHide;
      store.updateSettings({ headerTopAutoHide: next });
      if (!next && !store.settings.headerTopHidden) {
        autoCollapsed = false;
      }
      applyHeaderCollapseState(Boolean(store.settings.headerTopHidden || (next && autoCollapsed)));
      this.modalController.showToast(
        next
          ? 'Masquage automatique de la barre supérieure activé au défilement.'
          : 'Masquage automatique de la barre supérieure désactivé.',
        'info'
      );
    });

    window.addEventListener(
      'scroll',
      () => {
        if (!store.settings.headerTopAutoHide || store.settings.headerTopHidden) return;
        const now = Date.now();
        if (now < lockUntil) {
          lastScrollY = window.scrollY || 0;
          return;
        }
        const y = window.scrollY || 0;
        const delta = y - lastScrollY;
        if (!autoCollapsed && y > 120 && delta > 8) {
          autoCollapsed = true;
          lockUntil = now + 320;
          applyHeaderCollapseState(true);
        } else if (autoCollapsed && (y < 40 || delta < -70)) {
          autoCollapsed = false;
          lockUntil = now + 320;
          applyHeaderCollapseState(false);
        }
        lastScrollY = y;
      },
      { passive: true }
    );

    document.addEventListener(
      'mousemove',
      (e) => {
        if (!store.settings.headerTopAutoHide || store.settings.headerTopHidden || !autoCollapsed) return;
        if (e.clientY <= 10) {
          autoCollapsed = false;
          lockUntil = Date.now() + 350;
          applyHeaderCollapseState(false);
        }
      },
      { passive: true }
    );
  }

  bindRightClickContextHint() {
    document.addEventListener('contextmenu', (e) => {
      if (!window.chrome?.webview?.postMessage) return;
      const sel = window.getSelection?.()?.toString()?.trim();
      if (sel) return;
      const target = e.target?.closest?.(
        '.activity-main, .meal-link, .accom-option-info strong, .day-avoid-item strong, .day-title-wrap h4, .day-location, .tour-compare-card h4, h3, h4, strong, a'
      );
      const rawText = target ? target.textContent : '';
      const clean = String(rawText || '')
        .replace(/✓\s*Votre choix/gi, '')
        .replace(/💡\s*Votre idée de visite/gi, '')
        .replace(/✓\s*Ajouté par vous/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      if (!clean) return;
      try {
        window.chrome.webview.postMessage({ type: 'context_hint', text: clean });
      } catch {
        // ignore
      }
    });
  }

  bindQuickDayBookingModal() {
    const form = document.getElementById('quickDayBookingForm');
    if (!form) return;
    const typeSel = document.getElementById('qbkType');
    const nightsWrap = document.getElementById('qbkNightsWrap');
    const slotWrap = document.getElementById('qbkSlotWrap');
    const atAccomWrap = document.getElementById('qbkAtAccomWrap');
    const atAccomChk = document.getElementById('qbkAtAccom');
    const nameInp = document.getElementById('qbkName');
    const priceWrap = document.getElementById('qbkPriceWrap');
    const priceLabel = document.getElementById('qbkPriceLabel');
    const priceInp = document.getElementById('qbkPrice');
    const priceModeWrap = document.getElementById('qbkPriceModeWrap');
    const priceModeSel = document.getElementById('qbkPriceMode');
    const noteInp = document.getElementById('qbkNote');
    const urlWrap = document.getElementById('qbkUrlWrap');
    const replaceWrap = document.getElementById('qbkReplaceWrap');
    const timeRow = document.getElementById('qbkTimeRow');
    const startTimeLabel = document.getElementById('qbkStartTimeLabel');
    const startTimeInp = document.getElementById('qbkStartTime');
    const endTimeWrap = document.getElementById('qbkEndTimeWrap');
    const endTimeInp = document.getElementById('qbkEndTime');
    const attachKindSel = document.getElementById('qbkAttachKind');
    const btnAddAttach = document.getElementById('btnQbkAddAttach');
    const attachInput = document.getElementById('qbkAttachInput');
    const attachPreviewList = document.getElementById('qbkAttachPreviewList');
    const btnDelete = document.getElementById('btnQbkDelete');

    this._renderQuickBookingAttachments = () => {
      if (!attachPreviewList) return;
      const list = Array.isArray(this.quickBookingAttachments) ? this.quickBookingAttachments : [];
      attachPreviewList.hidden = list.length === 0;
      attachPreviewList.innerHTML = list
        .map(
          (att, idx) => `
          <div class="booking-attach-preview-item">
            <img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name)}" />
            <span>${att.kind === 'plan' ? '🗺️ Plan' : '📷 Photo'}</span>
            <button type="button" class="booking-attach-remove js-remove-qbk-attach" data-idx="${idx}" title="Retirer cette image" aria-label="Retirer">&times;</button>
          </div>
        `
        )
        .join('');
      attachPreviewList.querySelectorAll('.js-remove-qbk-attach').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.quickBookingAttachments.splice(Number(btn.dataset.idx), 1);
          this._renderQuickBookingAttachments();
        });
      });
    };

    btnAddAttach?.addEventListener('click', () => {
      if ((this.quickBookingAttachments || []).length >= 4) {
        this.modalController.showToast('Maximum 4 photos ou plans par ajout.', 'warning');
        return;
      }
      attachInput?.click();
    });

    attachInput?.addEventListener('change', async () => {
      const files = Array.from(attachInput.files || []);
      const kind = attachKindSel?.value === 'plan' ? 'plan' : 'photo';
      for (const f of files) {
        if ((this.quickBookingAttachments || []).length >= 4) break;
        try {
          const dataUrl = await compressImageFileToDataUrl(f);
          this.quickBookingAttachments.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name || 'Image',
            kind,
            dataUrl
          });
        } catch {
          this.modalController.showToast(`Impossible d'importer ${f.name || 'ce fichier'}.`, 'warning');
        }
      }
      attachInput.value = '';
      this._renderQuickBookingAttachments();
    });

    const syncQuickFields = () => {
      const t = typeSel?.value || 'accommodation';
      const isAvoid = t === 'avoid';
      const isAtAccom = t === 'restaurant' && Boolean(atAccomChk?.checked);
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
        const prevMode = priceModeSel.value;
        priceModeSel.innerHTML =
          t === 'accommodation'
            ? '<option value="per_night">Par nuit (€)</option>'
            : '<option value="total">Total groupe (€)</option><option value="per_person">Par personne (€)</option>';
        if (prevMode && Array.from(priceModeSel.options).some((o) => o.value === prevMode)) {
          priceModeSel.value = prevMode;
        }
      }
      if (nameInp) {
        nameInp.required = !isAtAccom;
        nameInp.placeholder = isAtAccom
          ? 'Optionnel — ex : Demi-pension, Cuisine du gîte…'
          : t === 'avoid'
            ? 'Ex : Attrape-touristes, Quartier bruyant, Prestataire…'
            : t === 'visit_idea'
              ? 'Ex : Point de vue secret, Musée local, Cascade…'
              : 'Ex : Hôtel des Fjords, Bistro du Port, Croisière…';
      }
      if (priceInp) {
        priceInp.placeholder = isAtAccom ? 'Optionnel (0 € si inclus)' : t === 'accommodation' ? 'Ex : 145' : 'Optionnel (ex : 60)';
      }
      if (noteInp) {
        noteInp.placeholder = isAvoid
          ? 'Pourquoi éviter ? (ex : trop cher, bondé…)'
          : 'Ex : Centre-ville, N° dossier…';
      }
    };

    typeSel?.addEventListener('change', syncQuickFields);
    atAccomChk?.addEventListener('change', syncQuickFields);
    this._syncQuickDayBookingFields = syncQuickFields;
    syncQuickFields();

    btnDelete?.addEventListener('click', () => {
      if (!this.editingQuickBookingId) return;
      const targetBk = store.customBookings.find((b) => b.id === this.editingQuickBookingId);
      const targetDay = targetBk?.dayNumber || Number(document.getElementById('qbkDay')?.value) || 1;
      const restoresSuggestions = targetBk && (targetBk.type === 'accommodation' || targetBk.type === 'restaurant');
      if (store.removeCustomBooking(this.editingQuickBookingId)) {
        this.editingQuickBookingId = null;
        this.modalController.closeModal('quickDayBookingModal');
        store.activeDayNumber = targetDay;
        this.renderCurrentResults();
        requestAnimationFrame(() => {
          highlightDayCard(this.els.daysTimeline, this.els.stepNavigatorBar, targetDay);
        });
        this.modalController.showToast(
          restoresSuggestions
            ? `Supprimé du Jour ${targetDay} — suggestions d'origine rétablies !`
            : `Supprimé du Jour ${targetDay}.`,
          'info'
        );
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const targetDay = Number(document.getElementById('qbkDay')?.value) || 1;
      const payload = {
        type: typeSel?.value,
        dayNumber: targetDay,
        nights: Number(document.getElementById('qbkNights')?.value) || 1,
        mealSlot: document.getElementById('qbkSlot')?.value || 'dinner',
        atAccommodation: Boolean(atAccomChk?.checked),
        name: nameInp?.value || '',
        priceEur: Number(priceInp?.value) || 0,
        priceMode: priceModeSel?.value || 'total',
        replaceSuggested: Boolean(document.getElementById('qbkReplace')?.checked),
        addressOrNote: noteInp?.value || '',
        url: document.getElementById('qbkUrl')?.value || '',
        startTime: startTimeInp?.value || '',
        endTime: endTimeInp?.value || '',
        attachments: this.quickBookingAttachments || []
      };

      let saved = false;
      const wasEdit = Boolean(this.editingQuickBookingId);
      if (wasEdit) {
        saved = store.updateCustomBooking(this.editingQuickBookingId, payload);
      } else {
        saved = Boolean(store.addCustomBooking(payload));
      }

      if (saved) {
        this.editingQuickBookingId = null;
        this.modalController.closeModal('quickDayBookingModal');
        store.activeDayNumber = targetDay;
        this.renderCurrentResults();
        requestAnimationFrame(() => {
          highlightDayCard(this.els.daysTimeline, this.els.stepNavigatorBar, targetDay);
        });
        this.modalController.showToast(
          wasEdit
            ? `Modification enregistrée sur le Jour ${targetDay} !`
            : `Ajouté sur le Jour ${targetDay} sans quitter votre itinéraire !`,
          'success'
        );
      }
    });
  }

  openQuickDayBookingModal(dayNumber, editingBookingId = null) {
    const circuit = store.getSelectedCircuit();
    if (!circuit || !Array.isArray(circuit.days)) return;
    const existing = editingBookingId
      ? store.customBookings.find((b) => b.id === editingBookingId)
      : null;
    this.editingQuickBookingId = existing ? existing.id : null;
    const resolvedDay = existing ? existing.dayNumber : (dayNumber || circuit.days[0]?.dayNumber || 1);

    const daySel = document.getElementById('qbkDay');
    if (daySel) {
      // Construction via DOM + textContent pour éviter toute injection HTML depuis locationName/title importés
      daySel.textContent = '';
      circuit.days.forEach((d) => {
        const opt = document.createElement('option');
        opt.value = String(d.dayNumber);
        opt.textContent = `J${d.dayNumber} — ${d.locationName || d.title || ''}`;
        daySel.appendChild(opt);
      });
      daySel.value = String(resolvedDay);
    }

    const typeSel = document.getElementById('qbkType');
    const nightsInp = document.getElementById('qbkNights');
    const slotSel = document.getElementById('qbkSlot');
    const atAccom = document.getElementById('qbkAtAccom');
    const nameInp = document.getElementById('qbkName');
    const priceInp = document.getElementById('qbkPrice');
    const priceModeSel = document.getElementById('qbkPriceMode');
    const noteInp = document.getElementById('qbkNote');
    const urlInp = document.getElementById('qbkUrl');
    const startTimeInp = document.getElementById('qbkStartTime');
    const endTimeInp = document.getElementById('qbkEndTime');
    const replaceChk = document.getElementById('qbkReplace');
    const btnDelete = document.getElementById('btnQbkDelete');
    const btnSubmit = document.getElementById('btnQbkSubmit');

    if (existing) {
      if (typeSel) typeSel.value = existing.type || 'accommodation';
      if (atAccom) atAccom.checked = Boolean(existing.atAccommodation);
      if (typeof this._syncQuickDayBookingFields === 'function') {
        this._syncQuickDayBookingFields();
      }
      if (nightsInp) nightsInp.value = String(existing.nights || 1);
      if (slotSel) slotSel.value = existing.mealSlot === 'lunch' ? 'lunch' : 'dinner';
      if (nameInp) nameInp.value = existing.name || '';
      if (priceInp) priceInp.value = existing.priceEur ? String(existing.priceEur) : '';
      if (priceModeSel && existing.priceMode) priceModeSel.value = existing.priceMode;
      if (noteInp) noteInp.value = existing.addressOrNote || '';
      if (urlInp) urlInp.value = existing.url || '';
      if (startTimeInp) startTimeInp.value = existing.startTime || '';
      if (endTimeInp) endTimeInp.value = existing.endTime || '';
      if (replaceChk) replaceChk.checked = Boolean(existing.replaceSuggested);
      this.quickBookingAttachments = Array.isArray(existing.attachments) ? structuredClone(existing.attachments) : [];
      if (btnDelete) btnDelete.hidden = false;
      if (btnSubmit) btnSubmit.textContent = 'Enregistrer les modifications';
    } else {
      if (typeSel) typeSel.value = 'accommodation';
      if (atAccom) atAccom.checked = false;
      if (typeof this._syncQuickDayBookingFields === 'function') {
        this._syncQuickDayBookingFields();
      }
      if (nightsInp) nightsInp.value = '1';
      if (slotSel) slotSel.value = 'dinner';
      ['qbkName', 'qbkPrice', 'qbkNote', 'qbkUrl', 'qbkStartTime', 'qbkEndTime'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      if (replaceChk) replaceChk.checked = true;
      this.quickBookingAttachments = [];
      if (btnDelete) btnDelete.hidden = true;
      if (btnSubmit) btnSubmit.textContent = '+ Ajouter sur cette journée';
    }

    if (typeof this._renderQuickBookingAttachments === 'function') {
      this._renderQuickBookingAttachments();
    }

    const dayObj = circuit.days.find((d) => d.dayNumber === Number(resolvedDay));
    const titleEl = document.getElementById('quickDayBookingTitle');
    if (titleEl) {
      if (existing) {
        titleEl.textContent = `✏️ Modifier — ${existing.name}`;
      } else {
        titleEl.textContent = dayObj
          ? `➕ Ajouter sur le Jour ${dayObj.dayNumber} — ${dayObj.locationName || dayObj.title}`
          : '➕ Ajouter sur cette journée';
      }
    }

    this.modalController.openModal('quickDayBookingModal');
    nameInp?.focus();
  }

  /**
   * Synchronise l'état du voyage actif avec l'hôte Windows (.NET WebView2) pour l'avertissement de fermeture.
   */
  notifyHostTripState() {
    const hasActiveTrip = Boolean(store.plan);
    const selected = hasActiveTrip ? store.getSelectedCircuit() : null;
    const tripLabel = hasActiveTrip
      ? [store.plan.destination, selected?.title].filter(Boolean).join(' — ')
      : '';
    try {
      window.chrome?.webview?.postMessage({
        type: 'trip_state',
        hasActiveTrip,
        isTripSaved: Boolean(store.currentTripId),
        tripLabel
      });
    } catch {
      // hors WebView2
    }
  }

  bindHostLifecycleBridge() {
    if (window.chrome?.webview?.addEventListener) {
      window.chrome.webview.addEventListener('message', (event) => {
        const msg = event?.data;
        if (!msg) return;
        if (msg.type === 'app_fullscreen_state') {
          this._syncAppFullscreenUi?.(Boolean(msg.isFullscreen));
          return;
        }
        if (msg.type === 'host_capabilities') {
          this.hostCapabilities = {
            ready: true,
            fileDialogs: Boolean(msg.fileDialogs),
            htmlSave: Boolean(msg.htmlSave),
            binarySave: Boolean(msg.binarySave),
            pdfExport: Boolean(msg.pdfExport),
            folderPicker: Boolean(msg.folderPicker),
            manualPath: String(msg.manualPath || '')
          };
          this.modalController.updateManualPathDisplay(this.hostCapabilities.manualPath);
          const resolvers = this.hostCapabilityResolvers.splice(0);
          resolvers.forEach((fn) => fn(this.hostCapabilities));
          // Initialise le chiffrement DPAPI pour les clés API dès que l'hôte WebView2 est prêt
          if (msg.dpapiAvailable && !this._dpapiInitialized) {
            this._dpapiInitialized = true;
            store.initHostDpapiAsync(
              async (plainText) => {
                const res = await this.requestHostFileAction({ type: 'dpapi_protect', value: plainText }, 10_000);
                return res?.ok ? res.value : plainText;
              },
              async (cipherText) => {
                const res = await this.requestHostFileAction({ type: 'dpapi_unprotect', value: cipherText }, 10_000);
                return res?.ok ? res.value : cipherText;
              }
            );
          }
          return;
        }
        if (msg.type === 'save_and_close') {
          let saveOk = true;
          if (store.plan) {
            const saveRes = store.saveCurrentTrip();
            saveOk = Boolean(saveRes?.persisted);
            this.modalController.refreshHeaderIndicators();
          }
          this.notifyHostTripState();
          if (!saveOk) {
            // Annule la fermeture et propose l'export fichier si le localStorage est plein
            try {
              window.chrome.webview.postMessage({ type: 'close_aborted' });
            } catch {
              // ignore
            }
            this.modalController.showToast(
              'Espace de stockage plein : exportez le voyage en fichier .capescales',
              'error'
            );
            this.saveCurrentTripToFileAsync();
            return;
          }
          try {
            window.chrome.webview.postMessage({ type: 'close_confirmed' });
          } catch {
            // ignore
          }
          return;
        }

        if (
          (msg.type === 'save_trip_file_result' ||
            msg.type === 'load_trip_file_result' ||
            msg.type === 'save_html_file_result' ||
            msg.type === 'open_file_action_result' ||
            msg.type === 'save_binary_file_result' ||
            msg.type === 'save_pdf_file_result' ||
            msg.type === 'pick_folder_result' ||
            msg.type === 'open_folder_result' ||
            msg.type === 'open_user_manual_result' ||
            msg.type === 'check_app_update_result' ||
            msg.type === 'install_app_update_result' ||
            msg.type === 'check_urls_batch_result' ||
            msg.type === 'dpapi_protect_result' ||
            msg.type === 'dpapi_unprotect_result') &&
          msg.requestId
        ) {
          const pending = this.pendingHostFileRequests.get(msg.requestId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingHostFileRequests.delete(msg.requestId);
            pending.resolve(msg);
          }
        }
      });
      try {
        window.chrome.webview.postMessage({ type: 'host_ping' });
      } catch {
        // ignore
      }
    } else {
      window.addEventListener('beforeunload', (e) => {
        if (store.plan && !store.currentTripId) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
    }
  }

  ensureHostCapabilities(timeoutMs = 1500) {
    if (!window.chrome?.webview?.postMessage) {
      return Promise.resolve({ ready: true, fileDialogs: false, htmlSave: false });
    }
    if (this.hostCapabilities.ready) {
      return Promise.resolve(this.hostCapabilities);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (caps) => {
        if (settled) return;
        settled = true;
        resolve(caps);
      };
      this.hostCapabilityResolvers.push(done);
      try {
        window.chrome.webview.postMessage({ type: 'host_ping' });
      } catch {
        done({ ready: true, fileDialogs: false, htmlSave: false });
        return;
      }
      setTimeout(() => {
        done({ ready: true, fileDialogs: false, htmlSave: false });
      }, timeoutMs);
    });
  }

  async checkAppUpdate(silent = false) {
    const statusEl = document.getElementById('appUpdateStatus');
    const bannerEl = document.getElementById('appUpdateBanner');
    const bannerMsgEl = document.getElementById('appUpdateBannerMsg');
    const headerDotEl = document.getElementById('headerUpdateDot');
    if (!silent) {
      if (statusEl) statusEl.textContent = 'Recherche de mise à jour en cours…';
      this.modalController.showToast('Recherche de mise à jour en cours…', 'info');
    }
    if (!window.chrome?.webview?.postMessage) {
      if (!silent && statusEl) {
        statusEl.textContent = 'Vérification disponible uniquement dans l’application installée.';
      }
      return;
    }
    const res = await this.requestHostFileAction({ type: 'check_app_update' });
    if (!res || !res.ok) {
      if (!silent) {
        const errTxt = `Impossible de vérifier les mises à jour (${res?.error || 'hors ligne'}).`;
        if (statusEl) {
          statusEl.textContent = '';
          const span = document.createElement('span');
          span.textContent = `${errTxt} `;
          statusEl.appendChild(span);
          const relLink = document.createElement('a');
          relLink.href = 'https://github.com/adon-lab/cap_escales_windows/releases';
          relLink.target = '_blank';
          relLink.rel = 'noopener noreferrer';
          relLink.className = 'btn btn-outline btn-xs';
          relLink.textContent = '📦 Ouvrir les releases GitHub ↗';
          statusEl.appendChild(relLink);
        }
        this.modalController.showToast(errTxt, 'warning');
      }
      return;
    }
    if (res.updateAvailable) {
      this.latestUpdateInfo = res;
      const msg = `La version v${res.latestVersion} est disponible (actuelle : v${res.currentVersion}).`;
      if (bannerMsgEl) bannerMsgEl.textContent = msg;
      if (bannerEl) bannerEl.hidden = false;
      if (headerDotEl) headerDotEl.hidden = false;
      if (statusEl) {
        // Création DOM sûre (textContent) pour éviter toute injection HTML via le numéro de version distant
        statusEl.textContent = '';
        const span = document.createElement('span');
        span.appendChild(document.createTextNode('✨ '));
        const strong = document.createElement('strong');
        strong.textContent = `v${res.latestVersion}`;
        span.appendChild(strong);
        span.appendChild(document.createTextNode(' disponible !'));
        statusEl.appendChild(span);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-xs';
        btn.textContent = '⬇️ Mettre à jour';
        btn.addEventListener('click', () => this.installAppUpdate(res));
        statusEl.appendChild(btn);
      }
      if (!silent) {
        this.modalController.showToast(msg, 'info');
      }
    } else if (!silent) {
      const upToDateMsg = `✅ Vous utilisez la dernière version (v${res.currentVersion}).`;
      if (statusEl) statusEl.textContent = upToDateMsg;
      this.modalController.showToast(upToDateMsg, 'success');
    }
  }

  async installAppUpdate(info) {
    if (!info) return;
    const statusEl = document.getElementById('appUpdateStatus');
    if (statusEl) {
      statusEl.textContent = 'Téléchargement de la mise à jour en cours…';
    }
    this.modalController.showToast('Téléchargement de la mise à jour en cours…', 'info');
    const res = await this.requestHostFileAction({
      type: 'install_app_update',
      downloadUrl: info.downloadUrl || '',
      releaseUrl: info.releaseUrl || ''
    });
    if (!res || !res.ok) {
      const errTxt = `Échec de la mise à jour : ${res?.error || 'erreur inconnue'}`;
      const releasesHref = info.releaseUrl || 'https://github.com/adon-lab/cap_escales_windows/releases';
      const bannerReleasesBtn = document.getElementById('btnBannerOpenReleases');
      if (bannerReleasesBtn) {
        bannerReleasesBtn.href = releasesHref;
        bannerReleasesBtn.hidden = false;
      }
      if (statusEl) {
        statusEl.textContent = '';
        const errSpan = document.createElement('span');
        errSpan.textContent = `${errTxt} `;
        statusEl.appendChild(errSpan);
        const relLink = document.createElement('a');
        relLink.href = releasesHref;
        relLink.target = '_blank';
        relLink.rel = 'noopener noreferrer';
        relLink.className = 'btn btn-outline btn-xs';
        relLink.textContent = '📦 Ouvrir les releases GitHub ↗';
        statusEl.appendChild(relLink);
      }
      this.modalController.showToast(errTxt, 'error');
      return;
    }
    if (res.restarting) {
      this.modalController.showToast('Mise à jour prête — redémarrage en cours…', 'success');
    } else if (res.openedBrowser) {
      const msg = res.readOnlyDir
        ? 'Dossier d’installation protégé : téléchargez et lancez l’installeur depuis la page GitHub ouverte.'
        : 'Page de téléchargement ouverte dans votre navigateur.';
      if (statusEl) statusEl.textContent = msg;
      this.modalController.showToast(msg, 'info');
    }
  }

  requestHostFileAction(payload, timeoutMs = null) {
    // Délai d'expiration adapté selon l'action pour éviter une promesse bloquée indéfiniment
    const resolvedTimeoutMs =
      Number.isFinite(timeoutMs) && timeoutMs > 0
        ? timeoutMs
        : payload?.type === 'check_app_update'
          ? 20_000
          : payload?.type === 'install_app_update'
            ? 600_000
            : 120_000;

    return new Promise((resolve) => {
      const requestId = `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        if (this.pendingHostFileRequests.has(requestId)) {
          this.pendingHostFileRequests.delete(requestId);
          resolve({ ok: false, canceled: false, error: 'Délai dépassé' });
        }
      }, resolvedTimeoutMs);

      this.pendingHostFileRequests.set(requestId, { resolve, timer });
      try {
        window.chrome.webview.postMessage({ ...payload, requestId });
      } catch (err) {
        clearTimeout(timer);
        this.pendingHostFileRequests.delete(requestId);
        resolve({ ok: false, canceled: false, error: err?.message || 'Erreur de communication.' });
      }
    });
  }

  async saveCurrentTripToFileAsync() {
    if (!store.plan || !store.criteria) return false;
    try {
      const saveRes = store.saveCurrentTrip();
      if (!saveRes?.persisted) {
        this.modalController.showToast('Espace de stockage plein : exportation en fichier .capescales recommandée.', 'warning');
      } else if (saveRes.sizeWarning) {
        this.modalController.showToast('Voyage volumineux (> 4 Mo avec images) : pensez à conserver ce fichier .capescales.', 'warning');
      }
      this.modalController.refreshHeaderIndicators();

      const filePayload = store.buildCurrentTripFilePayload();
      const content = JSON.stringify(filePayload, null, 2);
      const suggestedFileName = buildGlobalTripSaveFileName(store.plan, store.criteria);
      const caps = await this.ensureHostCapabilities();

      if (caps.fileDialogs || window.chrome?.webview?.postMessage) {
        const includeSidecars = Boolean(store.settings.savePromptAndJsonWithTrip);
        const promptContent = includeSidecars
          ? (store.lastAiPrompt || (store.criteria ? buildGeminiWebPrompt(store.criteria) : ''))
          : '';
        const rawJsonContent = includeSidecars
          ? (store.lastAiRawJson || JSON.stringify(store.plan, null, 2))
          : '';
        const res = await this.requestHostFileAction({
          type: 'save_trip_file',
          suggestedFileName,
          content,
          lastDirectory: store.getPreferredSaveDirectory(),
          promptContent,
          rawJsonContent
        });
        if (res?.ok) {
          if (res.directory) {
            store.updateSettings({ lastSaveDirectory: res.directory });
          }
          store.lastSavedFilePath = res.filePath || '';
          this.notifyHostTripState();
          const sidecarNote =
            Array.isArray(res.sidecarFiles) && res.sidecarFiles.length > 0
              ? ` (+ ${res.sidecarFiles.join(' & ')})`
              : '';
          this.modalController.showToast(`Voyage sauvegardé dans : ${res.filePath}${sidecarNote}`, 'success');
          return true;
        }
        if (res?.canceled) {
          this.modalController.showToast('Enregistrement dans un fichier annulé (voyage conservé dans Mes voyages).', 'info');
          return false;
        }
        this.modalController.showToast(`Impossible d'enregistrer le fichier : ${res?.error || 'erreur inconnue'}`, 'error');
        return false;
      }

      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = suggestedFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      store.lastSavedFilePath = suggestedFileName;
      this.notifyHostTripState();
      this.modalController.showToast(`Fichier « ${suggestedFileName} » téléchargé et sauvegardé.`, 'success');
      return true;
    } catch (err) {
      this.modalController.showToast(`Erreur lors de la sauvegarde : ${err?.message || 'erreur inconnue'}`, 'error');
      return false;
    }
  }

  openRoadbookShareModal(payload) {
    if (!payload) return;
    this.pendingRoadbookExport = {
      ...payload,
      savedFilePath: ''
    };
    const subEl = document.getElementById('roadbookShareSubtitle');
    if (subEl) {
      subEl.textContent = `${payload.tripTitle || payload.destination || 'Votre voyage'} • ${payload.suggestedFileName}`;
    }
    const savedBox = document.getElementById('roadbookShareSavedBox');
    const savedPathEl = document.getElementById('roadbookShareSavedPath');
    if (savedBox) savedBox.hidden = true;
    if (savedPathEl) savedPathEl.textContent = '';
    this.modalController.openModal('roadbookShareModal');
  }

  buildRoadbookGmailUrl(payload, fileName) {
    const tripName = payload.tripTitle || payload.destination || 'Mon voyage';
    const subject = `Road Book Smartphone — ${tripName}`;
    const bodyLines = [
      `Bonjour,`,
      ``,
      `Voici le Road Book Smartphone autonome pour le voyage : ${tripName}.`,
      `Glissez-déposez le fichier « ${fileName} » (enregistré dans vos Téléchargements) dans ce message pour l'envoyer vers votre téléphone.`,
      ``,
      `Comment l'utiliser sur votre téléphone :`,
      `1. Téléchargez la pièce jointe (${fileName}) sur votre smartphone.`,
      `2. Ouvrez le fichier dans votre navigateur (Chrome / Safari) : il fonctionne même hors connexion pour vos étapes, hébergements, transports et notes personnelles, et lance vos itinéraires directement dans l'application Google Maps.`,
      ``,
      `Bon voyage avec Cap & Escales !`
    ];
    return `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
  }

  async executeRoadbookShareAction(mode) {
    const payload = this.pendingRoadbookExport;
    if (!payload) return;

    const fileName = payload.suggestedFileName || 'Cap et Escales - Road Book.html';
    let postActionUrl = '';
    if (mode === 'gmail') postActionUrl = this.buildRoadbookGmailUrl(payload, fileName);
    else if (mode === 'drive') postActionUrl = 'https://drive.google.com/drive/my-drive';

    const showSavedBox = (filePath) => {
      const savedBox = document.getElementById('roadbookShareSavedBox');
      const savedPathEl = document.getElementById('roadbookShareSavedPath');
      if (savedBox && savedPathEl && filePath) {
        savedPathEl.textContent = filePath;
        savedBox.hidden = false;
      }
    };

    const caps = await this.ensureHostCapabilities();
    if (caps.htmlSave || window.chrome?.webview?.postMessage) {
      if (mode !== 'local' && payload.savedFilePath) {
        await this.requestHostFileAction({
          type: 'open_file_action',
          filePath: payload.savedFilePath,
          revealInExplorer: true,
          openUrl: postActionUrl
        });
        if (mode === 'drive') {
          this.modalController.showToast('Google Drive ouvert dans votre navigateur — glissez le fichier sélectionné depuis le dossier !', 'success');
        } else {
          this.modalController.showToast('Gmail ouvert dans votre navigateur — glissez le fichier sélectionné dans le message !', 'success');
        }
        return;
      }

      const res = await this.requestHostFileAction({
        type: 'save_html_file',
        suggestedFileName: fileName,
        content: payload.htmlStr,
        lastDirectory: store.getPreferredSaveDirectory(),
        autoSave: mode !== 'local',
        revealInExplorer: mode !== 'local',
        postActionUrl,
        dialogTitle: 'Enregistrer le Road Book Smartphone — Cap & Escales'
      });

      if (res?.canceled) {
        this.modalController.showToast('Enregistrement annulé.', 'info');
        return;
      }
      if (!res?.ok) {
        this.modalController.showToast(`Impossible d'enregistrer le Road Book : ${res?.error || 'erreur inconnue'}`, 'error');
        return;
      }

      if (mode === 'local' && res.directory) {
        store.updateSettings({ lastSaveDirectory: res.directory });
      }
      payload.savedFilePath = res.filePath || '';
      showSavedBox(payload.savedFilePath);

      if (mode === 'local') {
        this.modalController.showToast(`Road Book enregistré : ${res.filePath}`, 'success');
      } else if (mode === 'drive') {
        this.modalController.showToast('Google Drive ouvert dans votre navigateur ! Glissez-y le fichier depuis le dossier ouvert.', 'success');
      } else {
        this.modalController.showToast('Gmail ouvert dans votre navigateur ! Glissez-y le fichier depuis le dossier ouvert.', 'success');
      }
      return;
    }

    // Repli hors WebView2 (navigateur web standard)
    const blob = new Blob([payload.htmlStr], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showSavedBox(fileName);

    if (postActionUrl) {
      window.open(postActionUrl, '_blank', 'noopener,noreferrer');
    }
    this.modalController.showToast(`Road Book « ${fileName} » téléchargé !`, 'success');
  }

  uint8ArrayToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  async saveWordDocxToFileAsync({ docxBytes, destination, circuitTitle, allCount = 0, startDate = '' }) {
    const suggestedFileName = buildWordFileName(destination, circuitTitle, allCount, startDate);
    const caps = await this.ensureHostCapabilities();
    if (caps.binarySave || window.chrome?.webview?.postMessage) {
      const res = await this.requestHostFileAction({
        type: 'save_binary_file',
        suggestedFileName,
        base64Content: this.uint8ArrayToBase64(docxBytes),
        lastDirectory: store.getPreferredSaveDirectory(),
        filter: 'Document Microsoft Word (*.docx)|*.docx|Tous les fichiers (*.*)|*.*',
        defaultExt: 'docx',
        dialogTitle: 'Enregistrer le carnet de voyage Word — Cap & Escales'
      });
      if (res?.canceled) {
        this.modalController.showToast('Enregistrement du document Word annulé.', 'info');
        return;
      }
      if (!res?.ok) {
        this.modalController.showToast(`Impossible d'enregistrer le document Word : ${res?.error || 'erreur inconnue'}`, 'error');
        return;
      }
      if (res.directory) {
        store.updateSettings({ lastSaveDirectory: res.directory });
      }
      this.modalController.showToast(`Carnet Word enregistré : ${res.filePath}`, 'success');
      return;
    }

    downloadWordFile(docxBytes, destination, circuitTitle, { allCount, startDate });
    this.modalController.showToast(
      allCount > 1
        ? `Carnet de voyage Word (${allCount} solutions) téléchargé !`
        : 'Carnet de voyage Word (.docx) téléchargé !',
      'success'
    );
  }

  async exportPdfDirectToFileAsync(pdfOptions) {
    const caps = await this.ensureHostCapabilities();
    if (caps.pdfExport || window.chrome?.webview?.postMessage) {
      const { cleanup, suggestedFileName } = preparePdfPrintDom(pdfOptions);
      const isAndroid = document.documentElement.classList.contains('is-android-app');
      try {
        if (isAndroid) {
          document.body.classList.add('print-clean-pdf-screen');
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (isAndroid) {
          await new Promise((resolve) => setTimeout(resolve, 160));
        }
        const pdfEl = document.getElementById('printCleanPdfContainer');
        const contentHeightPx = pdfEl ? Math.ceil(pdfEl.scrollHeight) : 0;
        const res = await this.requestHostFileAction({
          type: 'save_pdf_file',
          suggestedFileName,
          contentHeightPx,
          lastDirectory: store.getPreferredSaveDirectory(),
          dialogTitle: 'Enregistrer le carnet de voyage en PDF — Cap & Escales'
        });
        if (res?.canceled) {
          this.modalController.showToast('Export PDF annulé.', 'info');
          return;
        }
        if (!res?.ok) {
          this.modalController.showToast(`Impossible de générer le PDF : ${res?.error || 'erreur inconnue'}`, 'error');
          return;
        }
        if (res.directory) {
          store.updateSettings({ lastSaveDirectory: res.directory });
        }
        this.modalController.showToast(`Document PDF enregistré : ${res.filePath}`, 'success');
      } finally {
        cleanup();
      }
      return;
    }

    triggerPdfPrint(pdfOptions);
  }

  applyLoadedTripFileContent(rawContent, fileName = '', filePath = '', directory = '') {
    try {
      const loaded = store.parseTripFileContent(rawContent);
      if (directory) {
        store.updateSettings({ lastSaveDirectory: directory });
      }
      const criteria = loaded.criteria ? structuredClone(loaded.criteria) : this.buildFallbackCriteriaFromPlan(loaded.plan);
      this.formController.applyCriteria(criteria);
      store.setActivePlan({
        criteria,
        plan: loaded.plan,
        sourceMode: loaded.sourceMode || 'json-import',
        selectedCircuitId: loaded.selectedCircuitId,
        checklistState: loaded.checklistState,
        customChecklistItems: loaded.customChecklistItems,
        personalNotes: loaded.personalNotes,
        customBookings: loaded.customBookings || [],
        lastAiPrompt: loaded.lastAiPrompt || '',
        lastAiRawJson: loaded.lastAiRawJson || ''
      });
      store.lastSavedFilePath = filePath || fileName || '';
      this.showViewState('results');
      this.switchTab('circuits');
      this.renderCurrentResults();
      this.modalController.closeModal('savedTripsModal');
      this.modalController.showToast(
        `Voyage « ${loaded.title} » chargé${fileName ? ` depuis ${fileName}` : ''}.`,
        'success'
      );
    } catch (err) {
      this.modalController.showToast(err?.message || 'Impossible de charger ce fichier voyage.', 'error');
    }
  }

  async loadTripFromFileAsync() {
    const caps = await this.ensureHostCapabilities();
    if (caps.fileDialogs) {
      const res = await this.requestHostFileAction({
        type: 'load_trip_file',
        lastDirectory: store.getPreferredSaveDirectory()
      });
      if (res?.canceled) return;
      if (!res?.ok) {
        this.modalController.showToast(`Impossible d'ouvrir le fichier : ${res?.error || 'erreur inconnue'}`, 'error');
        return;
      }
      this.applyLoadedTripFileContent(res.content, res.fileName, res.filePath, res.directory);
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.capescales,.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      document.body.removeChild(input);
      if (!file) return;
      try {
        const text = await file.text();
        this.applyLoadedTripFileContent(text, file.name, file.name, '');
      } catch {
        this.modalController.showToast('Impossible de lire le fichier sélectionné.', 'error');
      }
    });
    input.click();
  }

  /**
   * Efface complètement la recherche active, retire le bandeau supérieur et revient à l'onglet 1.
   */
  clearActiveSearch(resetForm = false) {
    store.clearActivePlan();
    if (this.els.tripOverviewBanner) {
      this.els.tripOverviewBanner.innerHTML = '';
      this.els.tripOverviewBanner.style.minHeight = '';
    }
    if (this.els.advisoriesBanner) this.els.advisoriesBanner.innerHTML = '';
    if (this.els.circuitsCardsGrid) this.els.circuitsCardsGrid.innerHTML = '';
    if (this.els.selectedCircuitHeader) this.els.selectedCircuitHeader.innerHTML = '';
    if (this.els.stepNavigatorBar) this.els.stepNavigatorBar.innerHTML = '';
    if (this.els.daysTimeline) this.els.daysTimeline.innerHTML = '';
    if (this.els.flightsContent) this.els.flightsContent.innerHTML = '';
    if (this.els.summaryContent) this.els.summaryContent.innerHTML = '';
    if (this.els.customizeContent) this.els.customizeContent.innerHTML = '';
    if (this.els.organizedToursSection) this.els.organizedToursSection.innerHTML = '';
    if (this.els.circuitEventsContent) this.els.circuitEventsContent.innerHTML = '';
    if (this.els.circuitEventsCountBadge) this.els.circuitEventsCountBadge.hidden = true;
    if (this.els.toursTabCount) this.els.toursTabCount.hidden = true;
    this.switchCircuitSubTab('itinerary');
    if (resetForm) {
      this.formController.resetCriteria();
    }
    this.syncTripTabsAvailability();
    this.applyCircuitTheme();
    this.switchTab('prepare');
    this.notifyHostTripState();
    this.modalController.showToast(
      resetForm
        ? 'Recherche effacée et critères de préparation réinitialisés.'
        : 'Recherche effacée — vous pouvez préparer un nouveau voyage.',
      'info'
    );
  }

  /**
   * Gère le thème Clair / Sombre / Système avec persistance localStorage et suivi temps réel Windows.
   */
  initThemeManager() {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const switcher = document.getElementById('themeSwitcher');

    const applyTheme = (choice) => {
      const effective = choice === 'system' ? (mediaQuery.matches ? 'dark' : 'light') : choice;
      document.documentElement.setAttribute('data-theme', effective);
      if (switcher) {
        switcher.querySelectorAll('[data-theme-choice]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.themeChoice === choice);
        });
      }
    };

    applyTheme(store.settings.theme || 'system');

    mediaQuery.addEventListener('change', () => {
      if ((store.settings.theme || 'system') === 'system') {
        applyTheme('system');
      }
    });

    if (switcher) {
      switcher.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-theme-choice]');
        if (!btn) return;
        const choice = btn.dataset.themeChoice;
        store.updateSettings({ theme: choice });
        applyTheme(choice);
      });
    }
  }

  /**
   * Gère la modale À propos / Mentions légales (désactivée au démarrage, ouverte uniquement via l'en-tête).
   */
  async pickFolderAsync(initialDirectory = '') {
    const caps = await this.ensureHostCapabilities();
    if (!caps?.folderPicker || !window.chrome?.webview?.postMessage) {
      this.modalController.showToast('La sélection de dossier est disponible dans l\'application Windows Cap & Escales.', 'info');
      return '';
    }
    const res = await this.requestHostFileAction({
      type: 'pick_folder',
      initialDirectory: initialDirectory || store.getPreferredSaveDirectory()
    });
    if (res?.ok && res.directory) {
      return res.directory;
    }
    return '';
  }

  async openDefaultExportFolderAsync() {
    if (!window.chrome?.webview?.postMessage) {
      this.modalController.showToast('L\'ouverture directe du dossier est disponible dans l\'application Windows Cap & Escales.', 'info');
      return;
    }
    const dir = store.getPreferredSaveDirectory();
    const res = await this.requestHostFileAction({
      type: 'open_folder',
      directory: dir
    });
    if (!res?.ok && res?.error) {
      this.modalController.showToast(`Impossible d'ouvrir le dossier : ${res.error}`, 'warning');
    }
  }

  async openUserManualAsync(revealOnly = false) {
    const caps = await this.ensureHostCapabilities();
    if (!window.chrome?.webview?.postMessage) {
      this.modalController.showToast('Le fichier Manuel_Utilisateur_Cap_et_Escales.docx est disponible à la racine du dossier de l\'application.', 'info');
      return;
    }
    const res = await this.requestHostFileAction({
      type: 'open_user_manual',
      revealOnly: Boolean(revealOnly)
    });
    if (res?.ok) {
      if (res.filePath) {
        this.modalController.updateManualPathDisplay(res.filePath);
      }
      if (!revealOnly) {
        this.modalController.showToast('Ouverture du manuel utilisateur (.docx)…', 'success');
      }
    } else if (res?.error) {
      this.modalController.showToast(res.error, 'warning');
    }
  }

  initSplashScreen() {
    const splash = document.getElementById('splashScreen');
    const progressWrap = document.getElementById('splashProgressWrap');
    const btnDismiss = document.getElementById('btnDismissSplash');
    const btnPause = document.getElementById('btnSplashPause');

    const maybePromptFirstLaunchFolder = () => {
      if (store.settings.firstLaunchFolderPrompted) return;
      const modal = document.getElementById('firstLaunchFolderModal');
      const pathInp = document.getElementById('firstLaunchFolderPath');
      if (!modal) return;
      if (pathInp) {
        pathInp.value = store.settings.defaultBaseDirectory || '';
      }
      modal.hidden = false;
    };

    if (!splash) {
      setTimeout(maybePromptFirstLaunchFolder, 250);
      return;
    }

    if (splash.hidden) {
      setTimeout(maybePromptFirstLaunchFolder, 350);
    }

    const dismissSplash = () => {
      splash.classList.add('splash-hiding');
      setTimeout(() => {
        splash.hidden = true;
        maybePromptFirstLaunchFolder();
      }, 250);
    };

    if (btnDismiss) btnDismiss.addEventListener('click', dismissSplash);

    document.addEventListener('keydown', (e) => {
      if (!splash.hidden && (e.key === 'Escape' || e.key === 'Enter')) {
        dismissSplash();
      }
    });
  }

  bindGlobalEvents() {
    // Boutons d'en-tête
    document.getElementById('btnOpenSettings').addEventListener('click', () => {
      this.modalController.openSettingsModal();
    });

    document.getElementById('btnModeBadge').addEventListener('click', () => {
      this.modalController.openSettingsModal();
    });

    document.getElementById('btnSavedTrips').addEventListener('click', () => {
      this.modalController.openSavedTripsModal();
    });

    const btnLoadTripFile = document.getElementById('btnLoadTripFile');
    if (btnLoadTripFile) {
      btnLoadTripFile.addEventListener('click', () => {
        this.loadTripFromFileAsync();
      });
    }

    const btnLoadTripFileFromModal = document.getElementById('btnLoadTripFileFromModal');
    if (btnLoadTripFileFromModal) {
      btnLoadTripFileFromModal.addEventListener('click', () => {
        this.loadTripFromFileAsync();
      });
    }

    document.getElementById('btnOpenHistory').addEventListener('click', () => {
      this.modalController.openHistoryModal('list');
    });

    document.getElementById('btnOpenHelp').addEventListener('click', () => {
      this.modalController.openHelpModal('start');
    });

    document.getElementById('btnCheckAppUpdate')?.addEventListener('click', () => {
      this.checkAppUpdate(false);
    });

    document.getElementById('btnBannerInstallUpdate')?.addEventListener('click', () => {
      if (this.latestUpdateInfo) {
        this.installAppUpdate(this.latestUpdateInfo);
      }
    });

    document.getElementById('btnBannerDismissUpdate')?.addEventListener('click', () => {
      const banner = document.getElementById('appUpdateBanner');
      if (banner) banner.hidden = true;
    });

    document.getElementById('btnOpenUserManualDocx')?.addEventListener('click', () => {
      this.openUserManualAsync(false);
    });

    document.getElementById('btnRevealUserManualDocx')?.addEventListener('click', () => {
      this.openUserManualAsync(true);
    });

    document.getElementById('btnFirstLaunchPickFolder')?.addEventListener('click', async () => {
      const pathInp = document.getElementById('firstLaunchFolderPath');
      const picked = await this.pickFolderAsync(pathInp?.value || '');
      if (picked && pathInp) {
        pathInp.value = picked;
      }
    });

    document.getElementById('btnFirstLaunchConfirm')?.addEventListener('click', () => {
      const pathInp = document.getElementById('firstLaunchFolderPath');
      const chosen = String(pathInp?.value || '').trim();
      store.updateSettings({
        defaultBaseDirectory: chosen,
        firstLaunchFolderPrompted: true
      });
      this.modalController.closeModal('firstLaunchFolderModal');
      this.modalController.showToast(
        chosen
          ? `Dossier par défaut défini : ${chosen}`
          : 'Dossier Documents utilisé par défaut (modifiable dans Réglages).',
        'success'
      );
    });

    document.getElementById('btnFirstLaunchSkip')?.addEventListener('click', () => {
      store.updateSettings({ firstLaunchFolderPrompted: true });
      this.modalController.closeModal('firstLaunchFolderModal');
    });

    const btnHeaderPasteAiTrip = document.getElementById('btnHeaderPasteAiTrip');
    if (btnHeaderPasteAiTrip) {
      btnHeaderPasteAiTrip.addEventListener('click', () => {
        this.modalController.openHistoryModal('import');
      });
    }

    if (this.els.btnModifyFromForm) {
      this.els.btnModifyFromForm.addEventListener('click', () => {
        this.handleModifyTripFromForm();
      });
    }

    if (this.els.btnResetTripForm) {
      this.els.btnResetTripForm.addEventListener('click', () => {
        this.formController.resetCriteria();
        this.modalController.showToast('Tous les critères de préparation ont été réinitialisés.', 'info');
      });
    }

    document.getElementById('btnClearSearchKeepCriteria')?.addEventListener('click', () => {
      this.modalController.closeModal('clearSearchConfirmModal');
      this.clearActiveSearch(false);
    });

    document.getElementById('btnClearSearchAndReset')?.addEventListener('click', () => {
      this.modalController.closeModal('clearSearchConfirmModal');
      this.clearActiveSearch(true);
    });

    if (this.els.btnCircuitSubTabItinerary) {
      this.els.btnCircuitSubTabItinerary.addEventListener('click', () => {
        this.switchCircuitSubTab('itinerary');
      });
    }

    if (this.els.btnCircuitSubTabEvents) {
      this.els.btnCircuitSubTabEvents.addEventListener('click', () => {
        this.switchCircuitSubTab('events');
      });
    }

    document.getElementById('btnAdjustTrip').addEventListener('click', () => {
      this.modalController.openAdjustTripModal('ai');
    });

    // Ouverture de la fenêtre Assistant IA Web (multi-IA gratuit)
    const openWebAiFlow = () => {
      const criteria = this.formController.getCriteria();
      const errors = validateTripCriteria(criteria);
      if (errors.length > 0) {
        this.formController.showErrors(errors);
        return;
      }
      this.formController.clearErrors();
      this.modalController.openGeminiWebModal(criteria);
    };

    document.getElementById('btnErrorUseGeminiWeb').addEventListener('click', openWebAiFlow);

    // Raccourcis Mode Démo (optionnels si présents)
    document.getElementById('btnQuickDemoIceland')?.addEventListener('click', () => {
      this.launchDemoExample('islande');
    });

    document.getElementById('btnQuickDemoCostaRica')?.addEventListener('click', () => {
      this.launchDemoExample('costa_rica');
    });

    document.querySelectorAll('.js-launch-demo').forEach((btn) => {
      btn.addEventListener('click', () => this.launchDemoExample(btn.dataset.demoKey));
    });

    // Navigation entre les 5 onglets principaux
    this.els.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.switchTab(btn.dataset.tab);
      });
    });

    if (this.els.btnBackToPrepare) {
      this.els.btnBackToPrepare.addEventListener('click', () => {
        this.switchTab('prepare');
      });
    }

    if (this.els.btnReturnToActiveTrip) {
      this.els.btnReturnToActiveTrip.addEventListener('click', () => {
        this.switchTab('circuits');
      });
    }

    // Fil d'Ariane des 5 étapes de préparation (défilement fluide + état actif)
    if (this.els.prepStepper) {
      this.els.prepStepper.addEventListener('click', (e) => {
        const link = e.target.closest('.prep-stepper-item');
        if (!link) return;
        e.preventDefault();
        const targetId = link.dataset.stepTarget;
        const section = targetId ? document.getElementById(targetId) : null;
        this.els.prepStepper.querySelectorAll('.prep-stepper-item').forEach((item) => {
          item.classList.toggle('active', item === link);
        });
        if (section) {
          section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    // Recentrer la carte Leaflet
    this.els.btnRecenterMap.addEventListener('click', () => {
      this.mapController.recenter();
    });

    // Switch OpenStreetMap ↔ Google Maps sur la carte globale
    const syncMapProviderButtons = (provider) => {
      this.els.mapProviderSwitch?.querySelectorAll('[data-map-provider]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mapProvider === provider);
      });
    };
    this.mapController.onProviderChange = syncMapProviderButtons;
    if (this.els.mapProviderSwitch) {
      this.els.mapProviderSwitch.querySelectorAll('[data-map-provider]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.mapController.setBaseProvider(btn.dataset.mapProvider || 'osm');
        });
      });
    }

    // Mode Plein écran pour la carte Leaflet
    const toggleMapFullscreen = (forceState = null) => {
      const card = this.els.mapCardContainer;
      const btn = this.els.btnMapFullscreen;
      if (!card || !btn) return;
      const nextState = forceState === null ? !card.classList.contains('map-card--fullscreen') : Boolean(forceState);
      card.classList.toggle('map-card--fullscreen', nextState);
      document.body.classList.toggle('map-fullscreen-open', nextState);
      btn.textContent = nextState ? '✕ Quitter plein écran' : '⛶ Plein écran';
      this.mapController.setFullscreenMode(nextState);
      setTimeout(() => {
        this.mapController.refreshSize(true);
      }, 120);
    };

    if (this.els.btnMapFullscreen) {
      this.els.btnMapFullscreen.addEventListener('click', () => toggleMapFullscreen());
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.els.mapCardContainer?.classList.contains('map-card--fullscreen')) {
          toggleMapFullscreen(false);
        }
      });
    }

    // Ouvrir la carte dans un onglet / fenêtre séparée autonome
    if (this.els.btnMapOpenTab) {
      this.els.btnMapOpenTab.addEventListener('click', () => {
        this.openDetachedMapWindow(null);
      });
    }

    // Actions sur l'écran d'erreur globale
    document.getElementById('btnErrorRetry').addEventListener('click', () => {
      if (this.lastAttemptedCriteria) {
        this.handleGenerate(this.lastAttemptedCriteria);
      }
    });

    // Actions de la modale Export & Partage du Road Book Smartphone
    document.getElementById('btnRoadbookSaveLocal')?.addEventListener('click', () => {
      this.executeRoadbookShareAction('local');
    });
    document.getElementById('btnRoadbookSendGmail')?.addEventListener('click', () => {
      this.executeRoadbookShareAction('gmail');
    });
    document.getElementById('btnRoadbookSaveDrive')?.addEventListener('click', () => {
      this.executeRoadbookShareAction('drive');
    });
    document.getElementById('btnRoadbookRevealFile')?.addEventListener('click', () => {
      const fp = this.pendingRoadbookExport?.savedFilePath;
      if (fp && window.chrome?.webview?.postMessage) {
        this.requestHostFileAction({
          type: 'open_file_action',
          filePath: fp,
          revealInExplorer: true
        });
      }
    });

    document.getElementById('btnErrorOpenSettings')?.addEventListener('click', () => {
      this.modalController.openSettingsModal();
    });

    document.getElementById('btnErrorFallbackDemo')?.addEventListener('click', () => {
      this.launchDemoExample('islande');
    });
  }

  /**
   * Lance immédiatement un des 2 exemples complets du Mode Démonstration.
   */
  launchDemoExample(demoKey) {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 50);
    const startIso = toIsoDate(start);

    const preset =
      demoKey === 'costa_rica'
        ? {
            destination: 'Costa Rica',
            originIata: DEFAULT_ORIGIN_IATA,
            startDate: startIso,
            endDate: addDaysToIso(startIso, 12),
            durationDays: 12,
            adults: 2,
            childrenAges: [8, 12],
            accommodations: ['Hôtel', 'Gîte / Appartement'],
            pace: 'Équilibré',
            budgetLevel: 'Moyen',
            budgetCapEur: null
          }
        : {
            destination: 'Islande',
            originIata: DEFAULT_ORIGIN_IATA,
            startDate: startIso,
            endDate: addDaysToIso(startIso, 10),
            durationDays: 10,
            adults: 2,
            childrenAges: [],
            accommodations: ['Hôtel confort / charme', 'Gîte / Appartement'],
            pace: 'Équilibré',
            budgetLevel: 'Moyen',
            budgetCapEur: null
          };

    this.formController.applyCriteria(preset);
    const demoResult = getDemoPlanForCriteria(preset, demoKey);

    store.setActivePlan({
      criteria: preset,
      plan: demoResult.plan,
      sourceMode: 'demo'
    });

    this.showViewState('results');
    this.switchTab('circuits');
    this.renderCurrentResults();
    this.scrollToPageTop();
    this.modalController.showToast(`Exemple "${demoResult.plan.destination}" chargé en Mode Démo.`, 'success');
  }

  /**
   * Valide le formulaire et ouvre directement l'assistant multi-IA choisi par l'utilisateur.
   */
  handleGenerate(criteria) {
    const errors = validateTripCriteria(criteria);
    if (errors.length > 0) {
      this.formController.showErrors(errors);
      return;
    }

    this.formController.clearErrors();
    this.lastAttemptedCriteria = criteria;
    this.modalController.openGeminiWebModal(criteria);
  }

  /**
   * Charge un voyage sauvegardé depuis localStorage.
   */
  loadSavedTrip(trip) {
    const criteria = trip.criteria ? structuredClone(trip.criteria) : this.buildFallbackCriteriaFromPlan(trip.plan);
    this.formController.applyCriteria(criteria);
    store.setActivePlan({
      criteria,
      plan: trip.plan,
      sourceMode: trip.sourceMode || 'demo',
      selectedCircuitId: trip.selectedCircuitId,
      tripId: trip.id,
      checklistState: trip.checklistState || {},
      customChecklistItems: trip.customChecklistItems || [],
      personalNotes: trip.personalNotes || [],
      customBookings: trip.customBookings || [],
      lastAiPrompt: trip.lastAiPrompt || '',
      lastAiRawJson: trip.lastAiRawJson || ''
    });

    this.showViewState('results');
    this.switchTab('circuits');
    this.renderCurrentResults();
    this.scrollToPageTop();
    const displayTitle = store.buildGlobalTripTitle(trip.plan, trip.criteria);
    this.modalController.showToast(`Voyage "${displayTitle}" rechargé.`, 'success');
  }

  /**
   * Relance / recharge une entrée de l'historique des recherches.
   */
  loadHistoryEntry(entry) {
    const criteria = entry.criteria ? structuredClone(entry.criteria) : this.buildFallbackCriteriaFromPlan(entry.plan);
    this.formController.applyCriteria(criteria);
    store.setActivePlan({
      criteria,
      plan: entry.plan,
      sourceMode: entry.sourceMode === 'gemini' ? 'gemini-web' : (entry.sourceMode || 'gemini-web'),
      lastAiPrompt: entry.prompt || '',
      lastAiRawJson: entry.rawJson || ''
    });
    this.showViewState('results');
    this.switchTab('circuits');
    this.renderCurrentResults();
    this.scrollToPageTop();
    this.modalController.showToast(`Recherche "${entry.destination}" rouverte depuis l'historique.`, 'success');
  }

  /**
   * Charge directement un JSON collé par l'utilisateur sans passer par le prompt.
   */
  handleDirectJsonImport(plan, rawJson) {
    const formCriteria = this.formController.getCriteria();
    const durationDays = plan.circuits?.[0]?.days?.length || formCriteria.durationDays || 10;
    const startDate = formCriteria.startDate || toIsoDate(new Date(Date.now() + 45 * 86400_000));
    const hasFlight = Array.isArray(formCriteria.selectedPrimaryTransports)
      ? formCriteria.selectedPrimaryTransports.includes('flight')
      : (formCriteria.transportMode || 'flight') === 'flight';
    const criteria = {
      ...formCriteria,
      destination: plan.destination || formCriteria.destination || 'Voyage importé',
      originIata: hasFlight ? (formCriteria.originIata || DEFAULT_ORIGIN_IATA) : '',
      originLabel: hasFlight
        ? (formCriteria.originLabel || 'LYS — Lyon-Saint Exupéry')
        : (formCriteria.originLabel || formCriteria.trainDepartureStation || formCriteria.carRentalCity || formCriteria.homeCity || ''),
      startDate,
      endDate: addDaysToIso(startDate, durationDays),
      durationDays
    };

    this.formController.applyCriteria(criteria);
    store.addSearchHistoryEntry({
      criteria,
      prompt: '',
      rawJson,
      plan,
      sourceMode: 'json-import'
    });
    this.modalController.refreshHeaderIndicators();

    store.setActivePlan({
      criteria,
      plan,
      sourceMode: 'json-import',
      lastAiPrompt: '',
      lastAiRawJson: rawJson || ''
    });

    this.showViewState('results');
    this.switchTab('circuits');
    this.renderCurrentResults();
    this.scrollToPageTop();
    this.modalController.showToast(`JSON importé avec succès pour ${plan.destination} !`, 'success');
  }

  buildFallbackCriteriaFromPlan(plan) {
    const formCriteria = this.formController.getCriteria();
    const durationDays = plan?.circuits?.[0]?.days?.length || formCriteria.durationDays || 10;
    const startDate = formCriteria.startDate || toIsoDate(new Date(Date.now() + 45 * 86400_000));
    const hasFlight = Array.isArray(formCriteria.selectedPrimaryTransports)
      ? formCriteria.selectedPrimaryTransports.includes('flight')
      : (formCriteria.transportMode || 'flight') === 'flight';
    return {
      ...formCriteria,
      destination: plan?.destination || formCriteria.destination || 'Voyage',
      originIata: hasFlight ? (formCriteria.originIata || DEFAULT_ORIGIN_IATA) : '',
      originLabel: hasFlight
        ? (formCriteria.originLabel || 'LYS — Lyon-Saint Exupéry')
        : (formCriteria.originLabel || formCriteria.trainDepartureStation || formCriteria.carRentalCity || formCriteria.homeCity || ''),
      startDate,
      endDate: addDaysToIso(startDate, durationDays),
      durationDays
    };
  }

  /**
   * Affiche l'un des 4 états principaux de la zone de résultats.
   */
  showViewState(state) {
    this.els.emptyState.hidden = state !== 'empty';
    this.els.loadingState.hidden = state !== 'loading';
    this.els.errorState.hidden = state !== 'error';
    this.els.resultsContainer.hidden = state !== 'results';
  }

  startLoadingStepMessages(destination) {
    const steps = [
      {
        title: `Analyse de la saisonnalité pour ${destination}...`,
        subtitle: 'Prise en compte du climat, des durées de trajet et du profil de votre groupe.'
      },
      {
        title: 'Conception des 3 circuits personnalisés...',
        subtitle: 'Itinéraires Classique, Hors des sentiers battus et Détente & Culture jour par jour.'
      },
      {
        title: 'Optimisation des vols & estimations budgétaires...',
        subtitle: 'Sélection des aéroports pertinents (aller-retour ou multi-destinations) et hébergements.'
      }
    ];

    const startedAt = Date.now();
    this.stopLoadingStepMessages();

    const updateText = () => {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const stepIdx = Math.floor(elapsedSec / 4) % steps.length;
      this.els.loadingTitle.textContent = `${steps[stepIdx].title} (${elapsedSec}s)`;
      this.els.loadingSubtitle.textContent = `${steps[stepIdx].subtitle} — Modèle : ${store.settings.geminiModel}`;
    };

    updateText();
    this.loadingTimer = setInterval(updateText, 1000);
  }

  stopLoadingStepMessages() {
    if (this.loadingTimer) {
      clearInterval(this.loadingTimer);
      this.loadingTimer = null;
    }
  }

  /**
   * Met à jour le voyage en cours depuis l'onglet 1 lorsqu'un ou plusieurs critères ont été modifiés.
   */
  handleModifyTripFromForm() {
    if (!store.plan || !store.criteria) {
      this.modalController.showToast('Créez ou chargez d\'abord un voyage pour le modifier.', 'warning');
      return;
    }

    const prev = store.criteria;
    const next = this.formController.getCriteria();

    const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const changes = [];
    if ((prev.destination || '') !== (next.destination || '')) changes.push(`Destination : ${prev.destination || '—'} → ${next.destination || '—'}`);
    if (prev.startDate !== next.startDate || Number(prev.durationDays) !== Number(next.durationDays)) {
      changes.push(`Dates / durée : ${prev.startDate || '—'} (${prev.durationDays} j) → ${next.startDate || '—'} (${next.durationDays} j)`);
    }
    if (Number(prev.adults) !== Number(next.adults) || !sameJson(prev.childrenAges || [], next.childrenAges || [])) {
      changes.push(`Voyageurs : ${prev.adults} adulte(s) → ${next.adults} adulte(s)${next.childrenAges?.length ? ` + ${next.childrenAges.length} enfant(s)` : ''}`);
    }
    if ((prev.originLabel || prev.originIata || '') !== (next.originLabel || next.originIata || '')) {
      changes.push(`Départ : ${prev.originLabel || prev.originIata || '—'} → ${next.originLabel || next.originIata || '—'}`);
    }
    if ((prev.transportMode || '') !== (next.transportMode || '') || !sameJson(prev.transportModes || [], next.transportModes || [])) {
      changes.push(`Moyen(s) de transport : ${(next.transportModes || [next.transportMode]).join(' + ')}`);
    }
    if ((prev.otherTransportDescription || '') !== (next.otherTransportDescription || '') && next.otherTransportDescription) {
      changes.push(`Transport précisé : ${next.otherTransportDescription}`);
    }
    if ((prev.arrivalCity || '') !== (next.arrivalCity || '')) changes.push(`Ville d'arrivée : ${next.arrivalCity || '—'}`);
    if ((prev.pace || '') !== (next.pace || '')) changes.push(`Rythme : ${next.pace}`);
    if ((prev.budgetLevel || '') !== (next.budgetLevel || '') || Number(prev.budgetCapEur || 0) !== Number(next.budgetCapEur || 0)) {
      changes.push(`Budget : ${next.budgetLevel}${next.budgetCapEur ? ` (plafond ${next.budgetCapEur} €)` : ''}`);
    }
    if (!sameJson(prev.accommodations || [], next.accommodations || []) || !sameJson(prev.hotelStandings || [], next.hotelStandings || []) || !sameJson(prev.accommodationOptions || [], next.accommodationOptions || [])) {
      changes.push(`Hébergements : ${(next.accommodations || []).join(', ')}${next.hotelStandings?.length ? ` (${next.hotelStandings.join(', ')})` : ''}${next.accommodationOptions?.length ? ` [${next.accommodationOptions.join(', ')}]` : ''}`);
    }
    if (!sameJson(prev.diningStyles || [], next.diningStyles || [])) changes.push(`Restauration : ${(next.diningStyles || []).join(', ')}`);
    if ((prev.hikingLevel || '') !== (next.hikingLevel || '')) changes.push(`Randonnées : ${next.hikingLevel}`);
    if ((prev.travelerProfile || '') !== (next.travelerProfile || '') || (prev.adventureProfile || '') !== (next.adventureProfile || '')) {
      changes.push(`Profil / tempérament : ${next.travelerProfile || '—'} / ${next.adventureProfile || '—'}`);
    }
    if (Number(prev.planningDetailLevel || 3) !== Number(next.planningDetailLevel || 3) || (prev.localGuideMode || 'none') !== (next.localGuideMode || 'none') || Boolean(prev.ecoResponsible) !== Boolean(next.ecoResponsible)) {
      changes.push('Options de planning / guide / éco-responsable modifiées');
    }
    if (!sameJson(prev.majorStops || [], next.majorStops || [])) {
      changes.push(`Étapes imposées : ${next.majorStops?.length ? next.majorStops.map((s) => s.city).join(' → ') : 'Aucune'}`);
    }
    if ((prev.wishes || '') !== (next.wishes || '')) changes.push(`Envies : ${next.wishes || '—'}`);

    const onlyLocalFieldsChanged =
      changes.length > 0 &&
      (prev.destination || '') === (next.destination || '') &&
      prev.startDate === next.startDate &&
      Number(prev.durationDays) === Number(next.durationDays) &&
      (prev.transportMode || '') === (next.transportMode || '') &&
      sameJson(prev.transportModes || [], next.transportModes || []) &&
      (prev.pace || '') === (next.pace || '') &&
      (prev.budgetLevel || '') === (next.budgetLevel || '') &&
      Number(prev.budgetCapEur || 0) === Number(next.budgetCapEur || 0) &&
      sameJson(prev.accommodations || [], next.accommodations || []) &&
      sameJson(prev.hotelStandings || [], next.hotelStandings || []) &&
      sameJson(prev.accommodationOptions || [], next.accommodationOptions || []) &&
      sameJson(prev.diningStyles || [], next.diningStyles || []) &&
      (prev.hikingLevel || '') === (next.hikingLevel || '') &&
      !sameJson(prev.majorStops || [], next.majorStops || []) === false &&
      (prev.wishes || '') === (next.wishes || '') &&
      Boolean(prev.ecoResponsible) === Boolean(next.ecoResponsible);

    if (onlyLocalFieldsChanged) {
      store.applyLocalCriteriaAdjustment({
        startDate: prev.startDate,
        durationDays: prev.durationDays,
        adults: next.adults,
        childrenAges: next.childrenAges,
        originIata: next.originIata,
        originLabel: next.originLabel
      });
      store.criteria = { ...next, startDate: prev.startDate, endDate: prev.endDate, durationDays: prev.durationDays };
      store.syncCustomBookingsToActiveCircuit();
      store.syncCurrentTripIfSaved();
      this.showViewState('results');
      this.switchTab('circuits');
      this.renderCurrentResults();
      this.modalController.showToast('Voyage mis à jour instantanément avec vos nouveaux critères !', 'success');
      return;
    }

    const diffInstruction =
      changes.length > 0
        ? `Adapte ce voyage aux nouveaux critères choisis :\n- ${changes.join('\n- ')}`
        : '';

    store.criteria = {
      ...next,
      startDate: prev.startDate,
      endDate: prev.endDate,
      durationDays: prev.durationDays
    };
    this.modalController.openAdjustTripModal('ai', diffInstruction, {
      startDate: next.startDate,
      durationDays: next.durationDays
    });
  }

  /**
   * Synchronise l'état visuel des onglets 2 à 5 selon qu'un voyage actif est chargé ou non.
   */
  syncTripTabsAvailability() {
    const hasTrip = Boolean(store.plan);
    this.els.tabButtons.forEach((btn) => {
      if (btn.classList.contains('tab-btn--needs-trip')) {
        btn.classList.toggle('is-locked', !hasTrip);
      }
    });
    if (this.els.btnAdjustTrip) {
      this.els.btnAdjustTrip.hidden = !hasTrip;
    }
    if (this.els.btnModifyFromForm) {
      this.els.btnModifyFromForm.hidden = !hasTrip;
    }
    if (this.els.headerTripStrip) {
      this.els.headerTripStrip.hidden = !hasTrip;
    }
    if (this.els.tripOverviewBanner) {
      this.els.tripOverviewBanner.hidden = !hasTrip;
    }
    if (this.els.activeTripJumpBar) {
      this.els.activeTripJumpBar.hidden = true;
    }
  }

  scrollToPageTop() {
    const doScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    doScroll();
    requestAnimationFrame(doScroll);
    setTimeout(doScroll, 60);
  }

  /**
   * Change l'onglet actif (prepare / circuits / tours / flights / summary) et recalcule la carte si besoin.
   */
  switchTab(tabName, { scrollTop = true } = {}) {
    store.activeTab = tabName;

    this.els.tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const isPrepare = tabName === 'prepare';
    if (this.els.tabPrepare) {
      this.els.tabPrepare.hidden = !isPrepare;
    }
    if (this.els.resultsArea) {
      this.els.resultsArea.hidden = isPrepare;
    }

    if (!isPrepare) {
      if (!store.plan) {
        this.showViewState('empty');
      } else {
        this.showViewState('results');
        this.applyCircuitTheme();
        if (this.els.tabCustomize) this.els.tabCustomize.hidden = tabName !== 'customize';
        this.els.tabCircuits.hidden = tabName !== 'circuits';
        this.els.tabTours.hidden = tabName !== 'tours';
        this.els.tabFlights.hidden = tabName !== 'flights';
        this.els.tabSummary.hidden = tabName !== 'summary';

        if (tabName === 'circuits') {
          this.mapController.invalidateSize();
        }
      }
    } else {
      this.applyCircuitTheme();
    }

    if (scrollTop) {
      this.scrollToPageTop();
    }
  }

  /**
   * Applique une dominante pastel distincte sur l'interface selon le voyage sélectionné.
   */
  applyCircuitTheme() {
    if (!store.plan) {
      document.documentElement.removeAttribute('data-circuit-theme');
      return;
    }
    const selected = store.getSelectedCircuit();
    const idx = Math.max(0, (store.plan.circuits || []).findIndex((c) => c.id === selected?.id));
    document.documentElement.setAttribute('data-circuit-theme', String(idx % 4));
  }

  openDetachedMapWindow(focusDayNumber = null) {
    const circuit = store.getSelectedCircuit();
    if (!store.plan || !circuit) return;
    try {
      const payload = {
        destination: store.plan.destination || '',
        circuit,
        criteria: store.criteria || {},
        theme: document.documentElement.getAttribute('data-theme') || 'light',
        focusDayNumber: focusDayNumber ? Number(focusDayNumber) : null,
        mapProvider: this.mapController.activeProvider || 'osm'
      };
      localStorage.setItem('cap_escales_detached_map_v1', JSON.stringify(payload));
      const win = window.open('map.html', '_blank', 'width=1360,height=880,resizable=yes');
      if (!win) {
        this.modalController.showToast('La fenêtre séparée a été bloquée : utilisez « Plein écran » ou autorisez l\'ouverture.', 'info');
      }
    } catch {
      this.modalController.showToast('Impossible d\'ouvrir la carte dans un onglet séparé.', 'error');
    }
  }

  switchCircuitSubTab(subTab = 'itinerary') {
    const isEvents = subTab === 'events';
    if (this.els.btnCircuitSubTabItinerary) {
      this.els.btnCircuitSubTabItinerary.classList.toggle('active', !isEvents);
      this.els.btnCircuitSubTabItinerary.setAttribute('aria-selected', String(!isEvents));
    }
    if (this.els.btnCircuitSubTabEvents) {
      this.els.btnCircuitSubTabEvents.classList.toggle('active', isEvents);
      this.els.btnCircuitSubTabEvents.setAttribute('aria-selected', String(isEvents));
    }
    if (this.els.circuitSubTabItineraryPanel) {
      this.els.circuitSubTabItineraryPanel.hidden = isEvents;
    }
    if (this.els.circuitSubTabEventsPanel) {
      this.els.circuitSubTabEventsPanel.hidden = !isEvents;
    }
    if (!isEvents) {
      setTimeout(() => {
        this.mapController.invalidateSize();
      }, 60);
    }
    this.scrollToPageTop();
  }

  /**
   * Met à jour le rendu complet des onglets de résultats et de la carte Leaflet pour le plan actif.
   */
  renderCurrentResults() {
    const { criteria, plan, sourceMode } = store;
    const selectedCircuit = store.getSelectedCircuit();
    if (!criteria || !plan || !selectedCircuit) return;

    this.syncTripTabsAvailability();
    this.applyCircuitTheme();

    // Met à jour le libellé et l'icône SVG de l'onglet 4 selon les moyens de transport choisis
    const mode = criteria.transportMode || 'flight';
    const comboModes = Array.isArray(criteria.transportModes) ? criteria.transportModes.filter(Boolean) : [];
    const comboTabNames = {
      flight: 'Vols',
      train: 'Train',
      car: 'Voiture',
      bus: 'Bus',
      ferry: 'Ferry',
      van: 'Van',
      transfer: 'Transferts',
      bike: 'Vélo'
    };
    const tabTransportLabel = document.getElementById('tabTransportLabel');
    const tabTransportIcon = document.getElementById('tabTransportIcon');
    if (tabTransportLabel) {
      if (mode === 'other') {
        tabTransportLabel.textContent = getTransportModeMeta('other').tabLabel.replace(/^[45]\./, '4.');
      } else if (comboModes.length > 1) {
        tabTransportLabel.textContent =
          comboModes.length <= 3
            ? `4. ${comboModes.map((m) => comboTabNames[m] || m).join(' + ')}`
            : `4. Transports (${comboModes.length} modes)`;
      } else {
        tabTransportLabel.textContent = getTransportModeMeta(mode).tabLabel.replace(/^[45]\./, '4.');
      }
    }
    if (tabTransportIcon) {
      tabTransportIcon.innerHTML = getTransportIconSvg(mode === 'other' ? 'other' : (comboModes.length > 1 ? 'mixed' : mode), 'icon');
    }

    // Met à jour le badge compteur de l'onglet 3 (Comparatif Voyagistes vérifiés)
    const toursCount = filterVerifiedOrganizedTours(plan.organizedToursComparison || [], plan.destination).length;
    if (this.els.toursTabCount) {
      this.els.toursTabCount.textContent = String(toursCount);
      this.els.toursTabCount.hidden = toursCount === 0;
    }

    // Bandeau permanent du voyage actif + Alertes Météo & Risques Pays (onglet 2 uniquement)
    renderOverviewBanner(this.els.tripOverviewBanner, {
      criteria,
      plan,
      sourceMode,
      selectedCircuit,
      onSelectCircuit: (circuitId) => {
        store.selectCircuit(circuitId);
        store.syncCurrentTripIfSaved();
        this.renderCurrentResults();
        this.scrollToPageTop();
      },
      onClearSearch: () => {
        const modal = document.getElementById('clearSearchConfirmModal');
        if (modal) {
          modal.hidden = false;
        } else {
          this.clearActiveSearch(false);
        }
      }
    });
    renderAdvisoriesBanner(this.els.advisoriesBanner, { plan });
    renderEventsAndAlertsTab(this.els.circuitEventsContent, { plan, criteria });
    if (this.els.circuitEventsCountBadge) {
      const evTotal =
        (plan.eventsAndFestivals?.length || 0) +
        (plan.advanceBookingAlerts?.length || 0) +
        (plan.majorDisruptiveEvents?.length || 0);
      this.els.circuitEventsCountBadge.textContent = String(evTotal);
      this.els.circuitEventsCountBadge.hidden = evTotal === 0;
    }

    if (this.els.btnMapGoogleMaps) {
      this.els.btnMapGoogleMaps.href = buildCircuitGoogleMapsUrl(selectedCircuit, plan.destination);
    }

    // Onglet 1 : Circuits + Navigation rapide par étapes + Accordéon + Carte
    renderCircuitsTab({
      cardsContainer: this.els.circuitsCardsGrid,
      headerContainer: this.els.selectedCircuitHeader,
      stepNavContainer: this.els.stepNavigatorBar,
      timelineContainer: this.els.daysTimeline,
      daysCountLabel: this.els.daysCountLabel,
      mapSubtitle: this.els.mapSubtitle,
      plan,
      criteria,
      selectedCircuit,
      onSelectCircuit: (circuitId) => {
        store.selectCircuit(circuitId);
        store.syncCurrentTripIfSaved();
        this.renderCurrentResults();
        this.scrollToPageTop();
      },
      onFocusDay: (dayNumber) => {
        this.mapController.focusDay(dayNumber);
      },
      onDuplicateDay: (dayNumber) => {
        if (store.duplicateDayOnPlace(dayNumber)) {
          this.formController.applyCriteria(store.criteria);
          this.renderCurrentResults();
          this.modalController.showToast(`+1 nuit ajoutée après le Jour ${dayNumber} (dates, liens et budgets mis à jour).`, 'success');
        }
      },
      onRemoveDay: (dayNumber) => {
        if (store.removeDayFromCircuit(dayNumber)) {
          this.formController.applyCriteria(store.criteria);
          this.renderCurrentResults();
          this.modalController.showToast(`Jour ${dayNumber} retiré et itinéraire renuméroté.`, 'warning');
        }
      },
      onPatchDay: (dayNumber, locationName) => {
        this.modalController.openAdjustTripModal(
          'ai',
          `Modifie uniquement le Jour ${dayNumber}${locationName ? ` (${locationName})` : ''} : `
        );
      },
      onOpenCustomBookingForDay: (dayNumber) => {
        this.openQuickDayBookingModal(dayNumber);
      },
      onEditCustomBooking: (bookingId) => {
        const bk = store.customBookings.find((b) => b.id === bookingId);
        this.openQuickDayBookingModal(bk?.dayNumber || store.activeDayNumber || 1, bookingId);
      },
      onDeleteCustomBooking: (bookingId) => {
        const targetBk = store.customBookings.find((b) => b.id === bookingId);
        const targetDay = targetBk?.dayNumber || store.activeDayNumber || 1;
        const restoresSuggestions = targetBk && (targetBk.type === 'accommodation' || targetBk.type === 'restaurant');
        if (store.removeCustomBooking(bookingId)) {
          store.activeDayNumber = targetDay;
          this.renderCurrentResults();
          requestAnimationFrame(() => {
            highlightDayCard(this.els.daysTimeline, this.els.stepNavigatorBar, targetDay);
          });
          this.modalController.showToast(
            restoresSuggestions
              ? `Supprimé du Jour ${targetDay} — suggestions d'origine rétablies !`
              : `Ajout personnel supprimé du Jour ${targetDay}.`,
            'info'
          );
        }
      },
      onPreviewAttachment: (att) => {
        this.modalController.openImagePreviewModal(att);
      },
      onCircuitExpanded: (updatedPlan) => {
        store.plan = updatedPlan;
        store.syncCurrentTripIfSaved();
        this.renderCurrentResults();
      },
      onToast: (msg, variant) => this.modalController.showToast(msg, variant)
    });

    // Onglet 3 : Comparatif circuits organisés (6+ tour-opérateurs)
    renderOrganizedToursComparison(this.els.organizedToursSection, {
      plan,
      criteria,
      selectedCircuit,
      onToursMerged: () => this.renderCurrentResults(),
      onToast: (msg, variant) => this.modalController.showToast(msg, variant)
    });

    // Mise à jour carte Leaflet (différée d'une frame pour garantir la visibilité du conteneur)
    requestAnimationFrame(() => {
      this.mapController.renderCircuit(selectedCircuit, (dayNumber) => {
        highlightDayCard(this.els.daysTimeline, this.els.stepNavigatorBar, dayNumber);
      }, store.criteria);
    });

    // Onglet 2 : Vols & Liaison aérienne
    renderFlightsTab(this.els.flightsContent, {
      criteria,
      circuit: selectedCircuit,
      onOpenSettings: (expandLiveFlights) => {
        this.modalController.openSettingsModal();
        if (expandLiveFlights) {
          const details = document.getElementById('liveFlightsSettingsDetails');
          if (details) details.open = true;
        }
      },
      onToast: (msg, variant) => this.modalController.showToast(msg, variant)
    });

    // Onglet Personnalisation (Mes choix & Remanier le planning)
    const prefillDay = this.pendingBookingDay;
    this.pendingBookingDay = null;
    if (this.els.customizeContent) {
      renderCustomizeTab(this.els.customizeContent, {
        criteria,
        plan,
        circuit: selectedCircuit,
        prefillBookingDay: prefillDay,
        onSelectCircuit: (circuitId) => {
          store.selectCircuit(circuitId);
          store.syncCurrentTripIfSaved();
          this.renderCurrentResults();
        },
        onBookingsChanged: () => {
          this.renderCurrentResults();
        },
        onPreviewAttachment: (att) => {
          this.modalController.openImagePreviewModal(att);
        },
        onAdaptTripWithBookings: () => {
          const listLines = (store.customBookings || []).map((bk) => {
            if (bk.type === 'accommodation') {
              return `J${bk.dayNumber} (${bk.nights || 1} nuit${(bk.nights || 1) > 1 ? 's' : ''}) — Hébergement imposé : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
            }
            if (bk.type === 'restaurant') {
              return `J${bk.dayNumber} (${bk.mealSlot === 'lunch' ? 'Midi' : 'Soir'}) — Restaurant imposé : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
            }
            return `J${bk.dayNumber} — Sortie / Visite imposée : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
          });
          const instruction = `Intègre mes hébergements, restaurants et sorties choisis personnellement et adapte les trajets et visites des journées concernées autour de ces emplacements :\n- ${listLines.join('\n- ')}`;
          this.modalController.openAdjustTripModal('ai', instruction);
        },
        onDuplicateDay: (dayNumber) => {
          if (store.duplicateDayOnPlace(dayNumber)) {
            this.formController.applyCriteria(store.criteria);
            this.renderCurrentResults();
            this.modalController.showToast(`+1 nuit ajoutée après le Jour ${dayNumber} (dates, liens et budgets mis à jour).`, 'success');
          }
        },
        onRemoveDay: (dayNumber) => {
          if (store.removeDayFromCircuit(dayNumber)) {
            this.formController.applyCriteria(store.criteria);
            this.renderCurrentResults();
            this.modalController.showToast(`Jour ${dayNumber} retiré et itinéraire renuméroté.`, 'warning');
          }
        },
        onUndoPlanning: () => {
          const undone = store.undoLastPlanningChange();
          if (undone) {
            this.formController.applyCriteria(store.criteria);
            this.renderCurrentResults();
            this.modalController.showToast(`Annulé : ${undone}`, 'info');
          }
        },
        onPatchDay: (dayNumber, locationName) => {
          this.modalController.openAdjustTripModal(
            'ai',
            `Modifie uniquement le Jour ${dayNumber}${locationName ? ` (${locationName})` : ''} : `
          );
        },
        onToast: (msg, variant) => this.modalController.showToast(msg, variant)
      });
    }

    // Onglet Récapitulatif, Budget, Checklist & Exports
    renderSummaryTab(this.els.summaryContent, {
      criteria,
      plan,
      circuit: selectedCircuit,
      prefillBookingDay: prefillDay,
      onTripSaved: () => {
        this.modalController.refreshHeaderIndicators();
        this.notifyHostTripState();
      },
      onSaveTripFile: () => this.saveCurrentTripToFileAsync(),
      onOpenExportFolder: () => this.openDefaultExportFolderAsync(),
      onOpenRoadbookShare: (payload) => this.openRoadbookShareModal(payload),
      onExportWordFile: (payload) => this.saveWordDocxToFileAsync(payload),
      onExportPdfFile: (payload) => this.exportPdfDirectToFileAsync(payload),
      onBookingsChanged: () => {
        this.renderCurrentResults();
      },
      onPreviewAttachment: (att) => {
        this.modalController.openImagePreviewModal(att);
      },
      onAdaptTripWithBookings: () => {
        const listLines = (store.customBookings || []).map((bk) => {
          if (bk.type === 'accommodation') {
            return `J${bk.dayNumber} (${bk.nights || 1} nuit${(bk.nights || 1) > 1 ? 's' : ''}) — Hébergement imposé : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
          }
          if (bk.type === 'restaurant') {
            return `J${bk.dayNumber} (${bk.mealSlot === 'lunch' ? 'Midi' : 'Soir'}) — Restaurant imposé : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
          }
          return `J${bk.dayNumber} — Sortie / Visite imposée : ${bk.name}${bk.addressOrNote ? ` (${bk.addressOrNote})` : ''}`;
        });
        const instruction = `Intègre mes hébergements, restaurants et sorties choisis personnellement et adapte les trajets et visites des journées concernées autour de ces emplacements :\n- ${listLines.join('\n- ')}`;
        this.modalController.openAdjustTripModal('ai', instruction);
      },
      onToast: (msg, variant) => this.modalController.showToast(msg, variant)
    });
    this.notifyHostTripState();
    clearTimeout(this._urlCheckTimer);
    this._urlCheckTimer = setTimeout(() => this.verifyRenderedLinksAsync(), 450);
  }

  async verifyRenderedLinksAsync() {
    if (!window.chrome?.webview?.postMessage) return;
    const containers = [
      document.getElementById('tabCircuits'),
      document.getElementById('tabTours'),
      document.getElementById('tabFlights')
    ].filter(Boolean);
    if (containers.length === 0) return;

    const ignoredHosts = /(^|\.)(google\.|booking\.com|tripadvisor\.|airbnb\.|skyscanner\.|kayak\.|momondo\.|diplomatie\.gouv\.fr|openstreetmap\.org)/i;
    const linksByUrl = new Map();
    containers.forEach((root) => {
      root.querySelectorAll('a[href^="http"]').forEach((a) => {
        const href = String(a.getAttribute('href') || '').trim();
        if (!href) return;
        try {
          const host = new URL(href).hostname;
          if (ignoredHosts.test(host)) return;
        } catch {
          return;
        }
        if (!linksByUrl.has(href)) linksByUrl.set(href, []);
        linksByUrl.get(href).push(a);
      });
    });

    const applyStatus = (url, status) => {
      if (status !== 'dead') return;
      (linksByUrl.get(url) || []).forEach((a) => {
        if (a.classList.contains('link-dead')) return;
        a.classList.add('link-dead');
        const badge = document.createElement('span');
        badge.className = 'link-dead-badge';
        badge.title = 'Ce lien semble inaccessible (erreur 404 ou domaine introuvable)';
        badge.textContent = '⚠️ Lien mort';
        a.insertAdjacentElement('afterend', badge);
      });
    };

    const toVerify = [];
    for (const url of linksByUrl.keys()) {
      if (this.urlCheckCache.has(url)) {
        applyStatus(url, this.urlCheckCache.get(url));
      } else {
        toVerify.push(url);
      }
    }
    if (toVerify.length === 0) return;

    const res = await this.requestHostFileAction({
      type: 'check_urls_batch',
      urls: toVerify.slice(0, 40)
    });
    if (!res || !res.ok || !res.results) return;
    Object.entries(res.results).forEach(([url, status]) => {
      this.urlCheckCache.set(url, status);
      applyStatus(url, status);
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new VacancesApp();
});
