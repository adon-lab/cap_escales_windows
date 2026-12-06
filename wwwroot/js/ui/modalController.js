/**
 * Contrôleur des modales (Réglages IA & Vols temps réel, Assistant multi-IA,
 * Modifier ce voyage, Historique, Mes voyages sauvegardés) et notifications Toast.
 */

import { store, WEB_AI_ASSISTANTS, getWebAiAssistant } from '../state/store.js';
import {
  buildGeminiWebPrompt,
  parseImportedPlanJson,
  buildCircuitPatchPrompt,
  parseCircuitPatchJson,
  applyCircuitPatchToPlan
} from '../services/geminiApi.js';
import { addDaysToIso, escapeHtml, formatDateFr, formatTravelersSummary } from '../utils/formatters.js';

export class ModalController {
  constructor({
    onSettingsSaved,
    onLoadSavedTrip,
    onImportGeminiWebPlan,
    onLoadHistoryEntry,
    onDirectJsonImport,
    onLocalAdjustApplied,
    onAiPatchApplied,
    onEditAllParameters,
    onDemoDateRegenerate,
    onPickDefaultFolder
  }) {
    this.onSettingsSaved = onSettingsSaved;
    this.onLoadSavedTrip = onLoadSavedTrip;
    this.onImportGeminiWebPlan = onImportGeminiWebPlan;
    this.onLoadHistoryEntry = onLoadHistoryEntry;
    this.onDirectJsonImport = onDirectJsonImport;
    this.onLocalAdjustApplied = onLocalAdjustApplied;
    this.onAiPatchApplied = onAiPatchApplied;
    this.onEditAllParameters = onEditAllParameters;
    this.onDemoDateRegenerate = onDemoDateRegenerate;
    this.onPickDefaultFolder = onPickDefaultFolder;
    this.activeGeminiWebCriteria = null;
    this.pendingPatchDates = null;
    this.selectedWebAiId = store.settings.preferredWebAi || 'gemini';

    this.els = {
      settingsModal: document.getElementById('settingsModal'),
      settingsForm: document.getElementById('settingsForm'),
      selectPreferredWebAi: document.getElementById('selectPreferredWebAi'),
      selectFlightApiProvider: document.getElementById('selectFlightApiProvider'),
      serpApiFieldGroup: document.getElementById('serpApiFieldGroup'),
      duffelFieldGroup: document.getElementById('duffelFieldGroup'),
      inputSerpApiKey: document.getElementById('inputSerpApiKey'),
      btnToggleSerpApiKey: document.getElementById('btnToggleSerpApiKey'),
      inputDuffelToken: document.getElementById('inputDuffelToken'),
      btnToggleDuffelToken: document.getElementById('btnToggleDuffelToken'),
      inputDefaultBaseDir: document.getElementById('inputDefaultBaseDir'),
      btnPickDefaultBaseDir: document.getElementById('btnPickDefaultBaseDir'),
      btnClearDefaultBaseDir: document.getElementById('btnClearDefaultBaseDir'),
      chkSettingHeaderAutoHide: document.getElementById('chkSettingHeaderAutoHide'),
      chkSettingHeaderHidden: document.getElementById('chkSettingHeaderHidden'),
      chkSettingSavePromptJson: document.getElementById('chkSettingSavePromptJson'),
      btnClearApiKeys: document.getElementById('btnClearApiKeys'),
      savedTripsModal: document.getElementById('savedTripsModal'),
      savedTripsList: document.getElementById('savedTripsList'),
      savedTripsCount: document.getElementById('savedTripsCount'),
      historyModal: document.getElementById('historyModal'),
      historyCountBadge: document.getElementById('historyCountBadge'),
      historyTabListPanel: document.getElementById('historyTabListPanel'),
      historyTabImportPanel: document.getElementById('historyTabImportPanel'),
      searchHistoryList: document.getElementById('searchHistoryList'),
      btnClearHistory: document.getElementById('btnClearHistory'),
      textareaDirectJsonInput: document.getElementById('textareaDirectJsonInput'),
      directJsonErrorBox: document.getElementById('directJsonErrorBox'),
      btnPasteDirectJson: document.getElementById('btnPasteDirectJson'),
      btnCopyCurrentPlanJson: document.getElementById('btnCopyCurrentPlanJson'),
      btnRunDirectJsonImport: document.getElementById('btnRunDirectJsonImport'),
      geminiWebModal: document.getElementById('geminiWebModal'),
      btnGenerateLabel: document.getElementById('btnGenerateLabel'),
      webAiPickerGrid: document.getElementById('webAiPickerGrid'),
      chkSaveWebAiDefault: document.getElementById('chkSaveWebAiDefault'),
      webAiStep1Title: document.getElementById('webAiStep1Title'),
      webAiStep2Title: document.getElementById('webAiStep2Title'),
      webAiGenerationHint: document.getElementById('webAiGenerationHint'),
      geminiWebCriteriaSummary: document.getElementById('geminiWebCriteriaSummary'),
      textareaGeminiWebPrompt: document.getElementById('textareaGeminiWebPrompt'),
      textareaGeminiWebResponse: document.getElementById('textareaGeminiWebResponse'),
      geminiWebErrorBox: document.getElementById('geminiWebErrorBox'),
      btnCopyAndOpenGeminiWeb: document.getElementById('btnCopyAndOpenGeminiWeb'),
      btnCopyGeminiWebOnly: document.getElementById('btnCopyGeminiWebOnly'),
      btnPasteGeminiWeb: document.getElementById('btnPasteGeminiWeb'),
      btnImportGeminiWebJson: document.getElementById('btnImportGeminiWebJson'),
      adjustTripModal: document.getElementById('adjustTripModal'),
      roadbookShareModal: document.getElementById('roadbookShareModal'),
      quickDayBookingModal: document.getElementById('quickDayBookingModal'),
      imagePreviewModal: document.getElementById('imagePreviewModal'),
      imagePreviewImg: document.getElementById('imagePreviewImg'),
      imagePreviewTitle: document.getElementById('imagePreviewTitle'),
      imagePreviewKindBadge: document.getElementById('imagePreviewKindBadge'),
      firstLaunchFolderModal: document.getElementById('firstLaunchFolderModal'),
      clearSearchConfirmModal: document.getElementById('clearSearchConfirmModal'),
      helpModal: document.getElementById('helpModal'),
      helpManualPathLabel: document.getElementById('helpManualPathLabel'),
      btnHelpOpenFlightSettings: document.getElementById('btnHelpOpenFlightSettings'),
      helpChangelogContent: document.getElementById('helpChangelogContent'),
      adjustTripSubtitle: document.getElementById('adjustTripSubtitle'),
      adjustInitialParamsSummary: document.getElementById('adjustInitialParamsSummary'),
      btnEditAllTripParams: document.getElementById('btnEditAllTripParams'),
      adjustTabLocalPanel: document.getElementById('adjustTabLocalPanel'),
      adjustTabAiPanel: document.getElementById('adjustTabAiPanel'),
      adjAdults: document.getElementById('adjAdults'),
      adjChildrenAges: document.getElementById('adjChildrenAges'),
      adjOrigin: document.getElementById('adjOrigin'),
      adjLocalPreviewBox: document.getElementById('adjLocalPreviewBox'),
      btnApplyLocalAdjust: document.getElementById('btnApplyLocalAdjust'),
      btnSwitchToAiDates: document.getElementById('btnSwitchToAiDates'),
      adjPatchStartDate: document.getElementById('adjPatchStartDate'),
      adjPatchDuration: document.getElementById('adjPatchDuration'),
      adjPatchDateSummary: document.getElementById('adjPatchDateSummary'),
      textareaPatchInstruction: document.getElementById('textareaPatchInstruction'),
      chkPatchSeasonality: document.getElementById('chkPatchSeasonality'),
      adjustPatchStatusBox: document.getElementById('adjustPatchStatusBox'),
      patchAiPickerGrid: document.getElementById('patchAiPickerGrid'),
      patchAiGenerationHint: document.getElementById('patchAiGenerationHint'),
      patchManualSummaryLabel: document.getElementById('patchManualSummaryLabel'),
      btnCopyPatchPromptWeb: document.getElementById('btnCopyPatchPromptWeb'),
      btnUpdateDemoDatesOnly: document.getElementById('btnUpdateDemoDatesOnly'),
      patchManualWebDetails: document.getElementById('patchManualWebDetails'),
      textareaPatchJsonInput: document.getElementById('textareaPatchJsonInput'),
      btnPastePatchJson: document.getElementById('btnPastePatchJson'),
      btnApplyPatchJsonManual: document.getElementById('btnApplyPatchJsonManual'),
      modeBadge: document.getElementById('btnModeBadge'),
      modeBadgeLabel: document.getElementById('modeBadgeLabel'),
      toastContainer: document.getElementById('toastContainer')
    };

    this.bindEvents();
    this.renderWebAiPickers();
    this.syncWebAiLabels();
    this.refreshHeaderIndicators();
  }

  bindEvents() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.closeModal(btn.dataset.closeModal);
      });
    });

    [this.els.settingsModal, this.els.savedTripsModal, this.els.geminiWebModal, this.els.historyModal, this.els.adjustTripModal, this.els.roadbookShareModal, this.els.quickDayBookingModal, this.els.imagePreviewModal, this.els.firstLaunchFolderModal, this.els.clearSearchConfirmModal, this.els.helpModal].forEach((backdrop) => {
      if (!backdrop) return;
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          backdrop.hidden = true;
          if (backdrop === this.els.firstLaunchFolderModal && !store.settings.firstLaunchFolderPrompted) {
            store.updateSettings({ firstLaunchFolderPrompted: true });
          }
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.els.settingsModal.hidden = true;
        this.els.savedTripsModal.hidden = true;
        this.els.geminiWebModal.hidden = true;
        this.els.historyModal.hidden = true;
        this.els.adjustTripModal.hidden = true;
        if (this.els.roadbookShareModal) this.els.roadbookShareModal.hidden = true;
        if (this.els.quickDayBookingModal) this.els.quickDayBookingModal.hidden = true;
        if (this.els.imagePreviewModal) this.els.imagePreviewModal.hidden = true;
        if (this.els.firstLaunchFolderModal && !this.els.firstLaunchFolderModal.hidden) {
          this.els.firstLaunchFolderModal.hidden = true;
          if (!store.settings.firstLaunchFolderPrompted) {
            store.updateSettings({ firstLaunchFolderPrompted: true });
          }
        }
        if (this.els.clearSearchConfirmModal) this.els.clearSearchConfirmModal.hidden = true;
        this.els.helpModal.hidden = true;
      }
    });

    // Navigation par rubriques dans la modale d'aide intégrée
    document.querySelectorAll('[data-help-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchHelpTab(btn.dataset.helpTab));
    });

    if (this.els.btnHelpOpenFlightSettings) {
      this.els.btnHelpOpenFlightSettings.addEventListener('click', () => {
        this.closeModal('helpModal');
        this.openSettingsModal();
      });
    }

    // Onglets & actions de la modale « Modifier ce voyage »
    if (this.els.btnEditAllTripParams) {
      this.els.btnEditAllTripParams.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeModal('adjustTripModal');
        if (typeof this.onEditAllParameters === 'function') {
          this.onEditAllParameters();
        }
      });
    }

    document.querySelectorAll('[data-adjust-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchAdjustTab(btn.dataset.adjustTab));
    });

    const getPatchFormDates = () => {
      const c = store.criteria || {};
      const startDate = this.els.adjPatchStartDate.value || c.startDate || '';
      const durationDays = Math.max(2, Math.min(45, Number(this.els.adjPatchDuration.value) || c.durationDays || 10));
      const endDate = startDate ? addDaysToIso(startDate, durationDays) : (c.endDate || '');
      const datesChanged = Boolean(startDate && startDate !== c.startDate) || durationDays !== Number(c.durationDays || 0);
      return { startDate, endDate, durationDays, datesChanged };
    };

    const updatePatchDateSummary = () => {
      const { startDate, endDate, durationDays, datesChanged } = getPatchFormDates();
      if (datesChanged) {
        this.els.chkPatchSeasonality.checked = true;
      }
      const periodLine = startDate
        ? `Période sélectionnée : <strong>${escapeHtml(formatDateFr(startDate, true))} → ${escapeHtml(formatDateFr(endDate, true))}</strong> (${durationDays} jours)`
        : 'Choisissez une date de départ.';
      const changeNote = datesChanged
        ? '<br/><span style="color:var(--ocean-800);font-weight:600;">✓ Nouvelles dates détectées : la météo, les visites de saison, les hôtels et le budget seront mis à jour ensemble.</span>'
        : '<br/><span style="color:var(--text-secondary);">Mêmes dates conservées — précisez ci-dessous ce que vous voulez adapter sur ce circuit.</span>';
      this.els.adjPatchDateSummary.innerHTML = `${periodLine}${changeNote}`;
    };

    [this.els.adjPatchStartDate, this.els.adjPatchDuration].forEach((el) => {
      el.addEventListener('input', updatePatchDateSummary);
      el.addEventListener('change', updatePatchDateSummary);
    });

    const updateLocalAdjustPreview = () => {
      const adults = Math.max(1, Math.min(10, Number(this.els.adjAdults.value) || 2));
      const children = this.parseChildrenAgesInput(this.els.adjChildrenAges.value);
      const originTxt = this.els.adjOrigin.value.trim() || store.criteria?.originLabel || store.criteria?.originIata || '—';
      this.els.adjLocalPreviewBox.innerHTML = `Nouveau groupe : <strong>${escapeHtml(formatTravelersSummary(adults, children))}</strong> • Départ : <strong>${escapeHtml(originTxt)}</strong>`;
    };

    [this.els.adjAdults, this.els.adjChildrenAges, this.els.adjOrigin].forEach((el) => {
      el.addEventListener('input', updateLocalAdjustPreview);
      el.addEventListener('change', updateLocalAdjustPreview);
    });

    this.els.btnApplyLocalAdjust.addEventListener('click', () => {
      if (!store.criteria || !store.plan) return;
      const rawOrigin = this.els.adjOrigin.value.trim();
      const iataMatch = rawOrigin.match(/^([A-Za-z]{3})\b/);
      const originIata = iataMatch ? iataMatch[1].toUpperCase() : undefined;
      const childrenAges = this.parseChildrenAgesInput(this.els.adjChildrenAges.value);

      const result = store.applyLocalCriteriaAdjustment({
        startDate: store.criteria.startDate,
        durationDays: store.criteria.durationDays,
        adults: Number(this.els.adjAdults.value) || store.criteria.adults,
        childrenAges,
        originIata,
        originLabel: rawOrigin || store.criteria.originLabel
      });

      if (typeof this.onLocalAdjustApplied === 'function') {
        this.onLocalAdjustApplied(result);
      }

      this.showToast('Voyageurs, départ, liens et budgets mis à jour immédiatement !', 'success');
      this.closeModal('adjustTripModal');
    });

    this.els.btnSwitchToAiDates.addEventListener('click', () => {
      this.switchAdjustTab('ai');
      this.els.adjPatchStartDate.focus();
    });

    // Idées de modifications rapides
    document.querySelectorAll('[data-patch-prompt]').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.els.textareaPatchInstruction.value = chip.dataset.patchPrompt || '';
        if (/météo|saison|dates/i.test(chip.dataset.patchPrompt || '')) {
          this.els.chkPatchSeasonality.checked = true;
        }
        if (/\+2 jours/i.test(chip.dataset.patchPrompt || '')) {
          const curDur = Number(this.els.adjPatchDuration.value) || store.getSelectedCircuit()?.days?.length || 10;
          this.els.adjPatchDuration.value = String(Math.min(45, curDur + 2));
          updatePatchDateSummary();
        }
        this.els.textareaPatchInstruction.focus();
      });
    });

    const setPatchStatus = (msg, variant = 'info') => {
      if (!msg) {
        this.els.adjustPatchStatusBox.hidden = true;
        return;
      }
      this.els.adjustPatchStatusBox.className = `alert alert-${variant}`;
      this.els.adjustPatchStatusBox.textContent = msg;
      this.els.adjustPatchStatusBox.hidden = false;
    };

    const resolveEffectiveInstruction = () => {
      const custom = this.els.textareaPatchInstruction.value.trim();
      const { startDate, endDate, durationDays, datesChanged } = getPatchFormDates();
      if (custom) return custom;
      if (datesChanged) {
        return `Adapte entièrement ce circuit aux nouvelles dates (${formatDateFr(startDate, true)} au ${formatDateFr(endDate, true)}, ${durationDays} jours) : mets obligatoirement à jour la météo et l'alerte de saison (seasonSummary), les activités et visites ouvertes à cette période, les hébergements et leurs tarifs saisonniers, ainsi que le budget.`;
      }
      return '';
    };

    const applyPatchAndRefresh = (patchObj, promptUsed = '', rawJson = '', appliedDates = null) => {
      const circuit = store.getSelectedCircuit();
      const { plan, changeSummary, newDurationDays } = applyCircuitPatchToPlan(store.plan, circuit.id, patchObj);
      store.plan = plan;

      const targetDates = appliedDates || this.pendingPatchDates || getPatchFormDates();
      if (store.criteria && targetDates?.startDate) {
        const finalDur = newDurationDays || targetDates.durationDays || store.criteria.durationDays;
        store.criteria.startDate = targetDates.startDate;
        store.criteria.durationDays = finalDur;
        store.criteria.endDate = addDaysToIso(targetDates.startDate, finalDur);
      } else if (newDurationDays && store.criteria && newDurationDays !== store.criteria.durationDays) {
        store.criteria.durationDays = newDurationDays;
        if (store.criteria.startDate) {
          store.criteria.endDate = addDaysToIso(store.criteria.startDate, newDurationDays);
        }
      }

      this.pendingPatchDates = null;
      store.liveFlightsCache = {};
      store.activeDayNumber = Math.min(store.activeDayNumber, store.criteria?.durationDays || store.activeDayNumber);
      store.syncCurrentTripIfSaved();
      store.addSearchHistoryEntry({
        criteria: store.criteria,
        prompt: promptUsed,
        rawJson: rawJson || JSON.stringify(plan, null, 2),
        plan,
        // Harmonisation du mode source avec 'gemini-web'
        sourceMode: store.sourceMode || 'gemini-web'
      });
      this.refreshHeaderIndicators();

      if (typeof this.onAiPatchApplied === 'function') {
        this.onAiPatchApplied(changeSummary);
      }
      this.closeModal('adjustTripModal');
    };

    // Recalcul direct des dates si l'utilisateur consulte un exemple hors-ligne
    if (this.els.btnUpdateDemoDatesOnly) {
      this.els.btnUpdateDemoDatesOnly.addEventListener('click', () => {
        const datesInfo = getPatchFormDates();
        if (typeof this.onDemoDateRegenerate === 'function') {
          this.onDemoDateRegenerate(datesInfo);
          this.closeModal('adjustTripModal');
        }
      });
    }

    // Mise à jour via l'assistant IA choisi (2 étapes simples)
    this.els.btnCopyPatchPromptWeb.addEventListener('click', async () => {
      const circuit = store.getSelectedCircuit();
      if (!circuit || !store.criteria) return;

      const datesInfo = getPatchFormDates();
      const instruction = resolveEffectiveInstruction();
      if (!instruction) {
        setPatchStatus('Changez les dates/durée ou précisez votre demande avant de continuer.', 'error');
        return;
      }

      const checkSeason = Boolean(this.els.chkPatchSeasonality.checked) || datesInfo.datesChanged;
      const promptText = buildCircuitPatchPrompt(store.criteria, circuit, instruction, {
        newStartDate: datesInfo.startDate,
        newEndDate: datesInfo.endDate,
        newDurationDays: datesInfo.durationDays,
        checkSeasonality: checkSeason
      });

      this.pendingPatchDates = datesInfo;
      const ai = getWebAiAssistant(this.selectedWebAiId);
      try {
        await navigator.clipboard.writeText(promptText);
      } catch {
        // ignore
      }
      this.els.patchManualWebDetails.open = true;
      window.dispatchEvent(new CustomEvent('cap:patch-ai-prompt-ready', {
        detail: { prompt: promptText, providerId: ai.id }
      }));
      if (!document.documentElement.classList.contains('is-android-app')) {
        window.open(ai.url, '_blank', 'noopener,noreferrer');
      }
      setPatchStatus(`Demande copiée ! Collez-la dans ${ai.shortName} (Ctrl+V), envoyez et patientez (⏳ la réponse de l'IA peut prendre plusieurs minutes), puis collez toute la réponse à l'étape 2.`, 'info');
      this.showToast(`Demande copiée ! ${ai.shortName} ouvert (la réponse peut prendre plusieurs minutes).`, 'success');
    });

    this.els.btnPastePatchJson.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip) {
          this.els.textareaPatchJsonInput.value = clip;
          setPatchStatus('', 'info');
        }
      } catch {
        this.els.textareaPatchJsonInput.focus();
      }
    });

    this.els.btnApplyPatchJsonManual.addEventListener('click', () => {
      try {
        const raw = this.els.textareaPatchJsonInput.value;
        const patchObj = parseCircuitPatchJson(raw);
        const datesInfo = this.pendingPatchDates || getPatchFormDates();
        applyPatchAndRefresh(patchObj, resolveEffectiveInstruction(), raw, datesInfo);
      } catch (err) {
        setPatchStatus(err.message, 'error');
      }
    });

    // Onglets de la modale Historique / Import JSON direct
    document.querySelectorAll('[data-history-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchHistoryTab(btn.dataset.historyTab));
    });

    this.els.btnClearHistory.addEventListener('click', () => {
      store.clearSearchHistory();
      this.refreshHeaderIndicators();
      this.renderSearchHistoryList();
      this.showToast('Historique des recherches vidé.', 'warning');
    });

    this.els.btnPasteDirectJson.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (!clip) {
          this.showToast('Le presse-papiers est vide.', 'warning');
          return;
        }
        this.els.textareaDirectJsonInput.value = clip;
        this.els.directJsonErrorBox.hidden = true;
        this.showToast('Réponse de voyage collée depuis le presse-papiers.', 'success');
      } catch {
        this.showToast('Collez directement avec Ctrl+V dans la zone ci-dessus.', 'warning');
        this.els.textareaDirectJsonInput.focus();
      }
    });

    this.els.btnCopyCurrentPlanJson.addEventListener('click', async () => {
      if (!store.plan) {
        this.showToast('Aucun voyage actif à exporter en JSON pour le moment.', 'warning');
        return;
      }
      const jsonStr = JSON.stringify(store.plan, null, 2);
      this.els.textareaDirectJsonInput.value = jsonStr;
      this.els.directJsonErrorBox.hidden = true;
      try {
        await navigator.clipboard.writeText(jsonStr);
        this.showToast('JSON du voyage actif chargé ici et copié dans le presse-papiers !', 'success');
      } catch {
        this.showToast('JSON du voyage actif chargé dans l\'éditeur.', 'success');
      }
    });

    this.els.btnRunDirectJsonImport.addEventListener('click', () => {
      this.els.directJsonErrorBox.hidden = true;
      try {
        const rawJson = this.els.textareaDirectJsonInput.value;
        const plan = parseImportedPlanJson(rawJson);
        if (typeof this.onDirectJsonImport === 'function') {
          this.onDirectJsonImport(plan, rawJson);
        }
        this.closeModal('historyModal');
      } catch (err) {
        this.els.directJsonErrorBox.textContent = err.message;
        this.els.directJsonErrorBox.hidden = false;
      }
    });

    // Actions Modale Mode Gemini Web (Copier, Ouvrir, Coller, Importer)
    const copyPromptText = async () => {
      const promptText = this.els.textareaGeminiWebPrompt.value;
      try {
        await navigator.clipboard.writeText(promptText);
      } catch {
        this.els.textareaGeminiWebPrompt.select();
        document.execCommand('copy');
      }
    };

    this.els.btnCopyAndOpenGeminiWeb.addEventListener('click', async () => {
      const ai = getWebAiAssistant(this.selectedWebAiId);
      if (this.els.chkSaveWebAiDefault?.checked) {
        store.updateSettings({ preferredWebAi: ai.id });
        this.syncWebAiLabels();
      }
      await copyPromptText();
      this.showToast(`Demande copiée ! Collez-la (Ctrl+V) dans ${ai.shortName} — ⏳ la réponse de l'IA peut prendre plusieurs minutes.`, 'success');
      window.open(ai.url, '_blank', 'noopener,noreferrer');
    });

    this.els.btnCopyGeminiWebOnly.addEventListener('click', async () => {
      const ai = getWebAiAssistant(this.selectedWebAiId);
      if (this.els.chkSaveWebAiDefault?.checked) {
        store.updateSettings({ preferredWebAi: ai.id });
        this.syncWebAiLabels();
      }
      await copyPromptText();
      this.showToast('Demande copiée dans le presse-papiers.', 'success');
    });

    this.els.btnPasteGeminiWeb.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (!clip) {
          this.showToast('Le presse-papiers est vide.', 'warning');
          return;
        }
        this.els.textareaGeminiWebResponse.value = clip;
        this.els.geminiWebErrorBox.hidden = true;
        this.showToast('Réponse collée ! Cliquez sur « 2. Afficher mon voyage ».', 'success');
      } catch {
        this.showToast('Collez directement avec Ctrl+V dans la zone ci-dessus.', 'warning');
        this.els.textareaGeminiWebResponse.focus();
      }
    });

    this.els.btnImportGeminiWebJson.addEventListener('click', () => {
      this.els.geminiWebErrorBox.hidden = true;
      try {
        const rawJson = this.els.textareaGeminiWebResponse.value;
        const promptText = this.els.textareaGeminiWebPrompt.value;
        const plan = parseImportedPlanJson(rawJson);
        if (typeof this.onImportGeminiWebPlan === 'function') {
          this.onImportGeminiWebPlan(this.activeGeminiWebCriteria, plan, promptText, rawJson);
        }
        this.closeModal('geminiWebModal');
      } catch (err) {
        this.els.geminiWebErrorBox.textContent = err.message;
        this.els.geminiWebErrorBox.hidden = false;
      }
    });

    // Afficher / masquer la clé SerpApi ou le jeton Duffel
    const bindSecretToggle = (inputEl, btnEl) => {
      if (!inputEl || !btnEl) return;
      btnEl.addEventListener('click', () => {
        const isPassword = inputEl.type === 'password';
        inputEl.type = isPassword ? 'text' : 'password';
        btnEl.textContent = isPassword ? 'Masquer' : 'Afficher';
      });
    };
    bindSecretToggle(this.els.inputSerpApiKey, this.els.btnToggleSerpApiKey);
    bindSecretToggle(this.els.inputDuffelToken, this.els.btnToggleDuffelToken);

    // Bascule d'affichage entre SerpApi et Duffel
    this.els.selectFlightApiProvider.addEventListener('change', () => {
      this.toggleFlightProviderFields(this.els.selectFlightApiProvider.value);
    });

    // Choix / réinitialisation du dossier de base dans Réglages
    if (this.els.btnPickDefaultBaseDir) {
      this.els.btnPickDefaultBaseDir.addEventListener('click', async () => {
        if (typeof this.onPickDefaultFolder === 'function') {
          const picked = await this.onPickDefaultFolder(this.els.inputDefaultBaseDir?.value || '');
          if (picked && this.els.inputDefaultBaseDir) {
            this.els.inputDefaultBaseDir.value = picked;
          }
        }
      });
    }
    if (this.els.btnClearDefaultBaseDir) {
      this.els.btnClearDefaultBaseDir.addEventListener('click', () => {
        if (this.els.inputDefaultBaseDir) {
          this.els.inputDefaultBaseDir.value = '';
        }
      });
    }

    // Sauvegarde des réglages IA & Vols
    this.els.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const chosenWebAi = this.els.selectPreferredWebAi?.value || 'gemini';
      this.selectedWebAiId = chosenWebAi;

      store.updateSettings({
        preferredWebAi: chosenWebAi,
        flightApiProvider: this.els.selectFlightApiProvider.value,
        serpApiKey: this.els.inputSerpApiKey.value.trim(),
        duffelToken: this.els.inputDuffelToken.value.trim(),
        defaultBaseDirectory: this.els.inputDefaultBaseDir?.value.trim() || '',
        headerTopAutoHide: Boolean(this.els.chkSettingHeaderAutoHide?.checked),
        headerTopHidden: Boolean(this.els.chkSettingHeaderHidden?.checked),
        savePromptAndJsonWithTrip: Boolean(this.els.chkSettingSavePromptJson?.checked)
      });

      this.renderWebAiPickers();
      this.syncWebAiLabels();
      this.refreshHeaderIndicators();
      this.closeModal('settingsModal');
      this.showToast('Réglages enregistrés localement.', 'success');

      if (typeof this.onSettingsSaved === 'function') {
        this.onSettingsSaved();
      }
    });

    // Effacement de la clé vols temps réel
    this.els.btnClearApiKeys.addEventListener('click', () => {
      store.clearApiKeys();
      this.hydrateSettingsForm();
      this.refreshHeaderIndicators();
      this.showToast('Clé de tarifs vols temps réel effacée.', 'warning');
      if (typeof this.onSettingsSaved === 'function') {
        this.onSettingsSaved();
      }
    });
  }

  toggleFlightProviderFields(provider) {
    this.els.serpApiFieldGroup.hidden = provider !== 'serpapi';
    this.els.duffelFieldGroup.hidden = provider !== 'duffel';
  }

  hydrateSettingsForm() {
    const s = store.settings;
    if (this.els.selectPreferredWebAi) {
      this.els.selectPreferredWebAi.value = s.preferredWebAi || 'gemini';
    }

    const provider = s.flightApiProvider || 'serpapi';
    this.els.selectFlightApiProvider.value = provider;
    this.toggleFlightProviderFields(provider);
    this.els.inputSerpApiKey.value = s.serpApiKey || '';
    this.els.inputSerpApiKey.type = 'password';
    if (this.els.btnToggleSerpApiKey) this.els.btnToggleSerpApiKey.textContent = 'Afficher';
    this.els.inputDuffelToken.value = s.duffelToken || '';
    this.els.inputDuffelToken.type = 'password';
    if (this.els.btnToggleDuffelToken) this.els.btnToggleDuffelToken.textContent = 'Afficher';
    if (this.els.inputDefaultBaseDir) {
      this.els.inputDefaultBaseDir.value = s.defaultBaseDirectory || '';
    }
    if (this.els.chkSettingHeaderAutoHide) {
      this.els.chkSettingHeaderAutoHide.checked = Boolean(s.headerTopAutoHide);
    }
    if (this.els.chkSettingHeaderHidden) {
      this.els.chkSettingHeaderHidden.checked = Boolean(s.headerTopHidden);
    }
    if (this.els.chkSettingSavePromptJson) {
      this.els.chkSettingSavePromptJson.checked = Boolean(s.savePromptAndJsonWithTrip);
    }
  }

  openImagePreviewModal({ src, name = 'Aperçu', kind = 'photo' }) {
    if (!this.els.imagePreviewModal || !src) return;
    if (this.els.imagePreviewImg) {
      this.els.imagePreviewImg.src = src;
      this.els.imagePreviewImg.alt = name || 'Aperçu';
    }
    if (this.els.imagePreviewTitle) {
      this.els.imagePreviewTitle.textContent = name || 'Aperçu';
    }
    if (this.els.imagePreviewKindBadge) {
      this.els.imagePreviewKindBadge.textContent = kind === 'plan' ? '🗺️ Plan / Carte' : '📷 Photo';
    }
    this.els.imagePreviewModal.hidden = false;
  }

  updateManualPathDisplay(manualPath) {
    if (!this.els.helpManualPathLabel) return;
    this.els.helpManualPathLabel.textContent = manualPath
      ? `Fichier prêt : ${manualPath}`
      : 'Généré automatiquement à côté du logiciel';
  }

  openSettingsModal() {
    this.hydrateSettingsForm();
    this.els.settingsModal.hidden = false;
  }

  openSavedTripsModal() {
    this.renderSavedTripsList();
    this.els.savedTripsModal.hidden = false;
  }

  openHelpModal(initialTab = 'start') {
    this.switchHelpTab(initialTab);
    this.els.helpModal.hidden = false;
  }

  switchHelpTab(tabName) {
    document.querySelectorAll('[data-help-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.helpTab === tabName);
    });
    document.querySelectorAll('[data-help-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.helpPanel !== tabName;
    });
    if (tabName === 'changelog' && !this.changelogLoaded) {
      this.loadAndRenderChangelog();
    }
  }

  async loadAndRenderChangelog() {
    const target = this.els.helpChangelogContent;
    if (!target) return;
    target.innerHTML = '<p class="field-meta">Chargement de l\'historique des versions…</p>';
    try {
      const resp = await fetch('changelog.md', { cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const md = await resp.text();
      target.innerHTML = this.renderChangelogMarkdown(md);
      this.changelogLoaded = true;
    } catch {
      target.innerHTML = '<div class="alert alert-error">Impossible de charger l\'historique des versions depuis changelog.md.</div>';
    }
  }

  renderChangelogMarkdown(mdText) {
    const formatInline = (txt) =>
      escapeHtml(txt)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');

    const blocks = String(mdText || '').split(/^##\s+\[/m).slice(1);
    if (blocks.length === 0) {
      return '<p class="field-meta">Aucune version enregistrée.</p>';
    }

    return blocks
      .map((block) => {
        const lines = block.split(/\r?\n/);
        const headLine = (lines[0] || '').trim();
        const headMatch = headLine.match(/^([^\]]+)\]\s*(?:—|-)?\s*(.*)$/);
        const version = headMatch ? headMatch[1].trim() : headLine;
        const dateStr = headMatch ? headMatch[2].trim() : '';

        let subtitle = '';
        const items = [];
        for (let i = 1; i < lines.length; i += 1) {
          const line = lines[i].trim();
          if (!line || line === '---') continue;
          if (line.startsWith('### ')) {
            subtitle = line.slice(4).trim();
          } else if (line.startsWith('- ')) {
            items.push({ sub: false, text: line.slice(2).trim() });
          } else if (/^\s{2,}-\s+/.test(lines[i])) {
            items.push({ sub: true, text: lines[i].trim().slice(2).trim() });
          } else if (/^\d+\.\s+/.test(line)) {
            items.push({ sub: true, text: line });
          }
        }

        return `
          <article class="changelog-release-card">
            <div class="changelog-release-head">
              <span class="changelog-version-pill">v${escapeHtml(version)}</span>
              ${dateStr ? `<span class="changelog-date">${escapeHtml(dateStr)}</span>` : ''}
            </div>
            ${subtitle ? `<div class="changelog-release-subtitle">${formatInline(subtitle)}</div>` : ''}
            <ul class="changelog-items-list">
              ${items
                .map((it) => `<li class="${it.sub ? 'changelog-subitem' : ''}">${formatInline(it.text)}</li>`)
                .join('')}
            </ul>
          </article>
        `;
      })
      .join('');
  }

  openHistoryModal(initialTab = 'list') {
    this.renderSearchHistoryList();
    this.switchHistoryTab(initialTab);
    this.els.directJsonErrorBox.hidden = true;
    this.els.historyModal.hidden = false;
  }

  switchHistoryTab(tab) {
    document.querySelectorAll('[data-history-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.historyTab === tab);
    });
    this.els.historyTabListPanel.hidden = tab !== 'list';
    this.els.historyTabImportPanel.hidden = tab !== 'import';
  }

  renderSearchHistoryList() {
    const entries = store.searchHistory;
    if (entries.length === 0) {
      this.els.searchHistoryList.innerHTML = `
        <div style="text-align:center;padding:26px 12px;color:var(--text-muted);">
          <strong>Aucun historique de recherche pour le moment</strong>
          <p style="margin-top:6px;font-size:0.83rem;">
            Chaque voyage créé (via votre assistant IA ou importé) est enregistré automatiquement ici.
          </p>
        </div>
      `;
      return;
    }

    const sourceLabels = {
      gemini: 'Assistant IA',
      'gemini-web': 'Assistant IA',
      'json-import': 'Import direct',
      demo: 'Exemple'
    };

    this.els.searchHistoryList.innerHTML = entries
      .map((entry) => {
        const dt = new Date(entry.createdAt).toLocaleString('fr-FR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        });
        const period = entry.criteria?.startDate
          ? `${formatDateFr(entry.criteria.startDate, true)} → ${formatDateFr(entry.criteria.endDate, true)}`
          : `${entry.plan?.circuits?.[0]?.days?.length || '—'} jours`;

        return `
          <div class="history-item-card">
            <div class="history-item-top">
              <div>
                <strong>${escapeHtml(entry.destination)}</strong>
                <div class="saved-trip-meta">
                  ${escapeHtml(period)} • ${escapeHtml(sourceLabels[entry.sourceMode] || entry.sourceMode)} • ${dt}
                </div>
              </div>
              <span class="tag tag-ocean">${(entry.plan?.circuits || []).length} circuits</span>
            </div>
            <div class="history-item-actions">
              <button type="button" class="btn btn-primary btn-xs js-hist-open" data-id="${escapeHtml(entry.id)}">Ouvrir / Relancer</button>
              ${entry.prompt ? `<button type="button" class="btn btn-outline btn-xs js-hist-copy-prompt" data-id="${escapeHtml(entry.id)}">Copier le Prompt</button>` : ''}
              <button type="button" class="btn btn-outline btn-xs js-hist-copy-json" data-id="${escapeHtml(entry.id)}">Copier le JSON</button>
              <button type="button" class="btn btn-secondary btn-xs js-hist-edit-json" data-id="${escapeHtml(entry.id)}">Éditer le JSON</button>
              <button type="button" class="btn btn-ghost btn-xs btn-danger-text js-hist-delete" data-id="${escapeHtml(entry.id)}">Supprimer</button>
            </div>
          </div>
        `;
      })
      .join('');

    const copyText = async (text, msg) => {
      try {
        await navigator.clipboard.writeText(text);
        this.showToast(msg, 'success');
      } catch {
        this.showToast('Impossible d\'accéder au presse-papiers.', 'error');
      }
    };

    this.els.searchHistoryList.querySelectorAll('.js-hist-open').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = store.getSearchHistoryEntry(btn.dataset.id);
        if (entry && typeof this.onLoadHistoryEntry === 'function') {
          this.onLoadHistoryEntry(entry);
          this.closeModal('historyModal');
        }
      });
    });

    this.els.searchHistoryList.querySelectorAll('.js-hist-copy-prompt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = store.getSearchHistoryEntry(btn.dataset.id);
        if (entry?.prompt) copyText(entry.prompt, 'Prompt copié dans le presse-papiers.');
      });
    });

    this.els.searchHistoryList.querySelectorAll('.js-hist-copy-json').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = store.getSearchHistoryEntry(btn.dataset.id);
        if (entry?.rawJson) copyText(entry.rawJson, 'JSON copié dans le presse-papiers.');
      });
    });

    this.els.searchHistoryList.querySelectorAll('.js-hist-edit-json').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = store.getSearchHistoryEntry(btn.dataset.id);
        if (entry?.rawJson) {
          this.els.textareaDirectJsonInput.value = entry.rawJson;
          this.els.directJsonErrorBox.hidden = true;
          this.switchHistoryTab('import');
        }
      });
    });

    this.els.searchHistoryList.querySelectorAll('.js-hist-delete').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.deleteSearchHistoryEntry(btn.dataset.id);
        this.refreshHeaderIndicators();
        this.renderSearchHistoryList();
      });
    });
  }

  renderWebAiPickers() {
    const activeId = this.selectedWebAiId || store.settings.preferredWebAi || 'gemini';

    if (this.els.webAiPickerGrid) {
      this.els.webAiPickerGrid.innerHTML = WEB_AI_ASSISTANTS.map(
        (ai) => `
          <button
            type="button"
            class="ai-choice-pill ${ai.id === activeId ? 'active' : ''}"
            data-web-ai-id="${escapeHtml(ai.id)}"
            role="radio"
            aria-checked="${ai.id === activeId}"
          >
            <strong>${escapeHtml(ai.name)}</strong>
            <small>${escapeHtml(ai.tagline)}</small>
          </button>
        `
      ).join('');

      this.els.webAiPickerGrid.querySelectorAll('[data-web-ai-id]').forEach((btn) => {
        btn.addEventListener('click', () => this.selectWebAiAssistant(btn.dataset.webAiId, Boolean(this.els.chkSaveWebAiDefault?.checked)));
      });
    }

    if (this.els.patchAiPickerGrid) {
      this.els.patchAiPickerGrid.innerHTML = WEB_AI_ASSISTANTS.map(
        (ai) => `
          <button
            type="button"
            class="ai-choice-pill ai-choice-pill--compact ${ai.id === activeId ? 'active' : ''}"
            data-patch-ai-id="${escapeHtml(ai.id)}"
            role="radio"
            aria-checked="${ai.id === activeId}"
            title="${escapeHtml(ai.name)} — ${escapeHtml(ai.tagline)}"
          >
            <strong>${escapeHtml(ai.shortName)}</strong>
          </button>
        `
      ).join('');

      this.els.patchAiPickerGrid.querySelectorAll('[data-patch-ai-id]').forEach((btn) => {
        btn.addEventListener('click', () => this.selectWebAiAssistant(btn.dataset.patchAiId, true));
      });
    }
  }

  selectWebAiAssistant(aiId, saveAsDefault = true) {
    const ai = getWebAiAssistant(aiId);
    this.selectedWebAiId = ai.id;
    if (saveAsDefault) {
      store.updateSettings({ preferredWebAi: ai.id });
    }
    this.renderWebAiPickers();
    this.syncWebAiLabels();
  }

  syncWebAiLabels() {
    const defaultAi = getWebAiAssistant(store.settings.preferredWebAi || 'gemini');
    const activeAi = getWebAiAssistant(this.selectedWebAiId || defaultAi.id);

    if (this.els.btnGenerateLabel) {
      this.els.btnGenerateLabel.textContent = 'Créer mon voyage';
    }
    if (this.els.webAiStep1Title) {
      this.els.webAiStep1Title.textContent = `Copiez votre demande toute prête et collez-la dans ${activeAi.shortName} (Ctrl+V)`;
    }
    if (this.els.btnCopyAndOpenGeminiWeb) {
      this.els.btnCopyAndOpenGeminiWeb.textContent = `1. Copier ma demande & Ouvrir ${activeAi.shortName}`;
    }
    if (this.els.webAiStep2Title) {
      this.els.webAiStep2Title.textContent = `Copiez toute la réponse de ${activeAi.shortName} puis collez-la ici`;
    }
    if (this.els.btnCopyPatchPromptWeb) {
      this.els.btnCopyPatchPromptWeb.textContent = `1. Copier ma demande & Ouvrir ${activeAi.shortName}`;
    }
    if (this.els.patchManualSummaryLabel) {
      this.els.patchManualSummaryLabel.textContent = `Étape 2 : collez ici la réponse de ${activeAi.shortName}`;
    }
    const guide = activeAi.generationStatusGuide || {};
    const hintHtml = `
      <div class="ai-gen-status-title">👀 Repères visuels dans ${escapeHtml(activeAi.shortName)} :</div>
      <div class="ai-gen-status-row">
        <span class="ai-gen-pill ai-gen-pill--progress">● En cours</span>
        <span>${escapeHtml(guide.inProgress || "Le texte continue de s'afficher progressivement.")}</span>
      </div>
      <div class="ai-gen-status-row">
        <span class="ai-gen-pill ai-gen-pill--done">✓ Terminé</span>
        <span>${escapeHtml(guide.done || "La barre d'actions (Copier) apparaît sous la réponse complète.")}</span>
      </div>
    `;
    if (this.els.webAiGenerationHint) {
      this.els.webAiGenerationHint.innerHTML = hintHtml;
    }
    if (this.els.patchAiGenerationHint) {
      this.els.patchAiGenerationHint.innerHTML = hintHtml;
    }
    this.refreshHeaderIndicators();
  }

  openGeminiWebModal(criteria) {
    this.activeGeminiWebCriteria = criteria;
    this.selectedWebAiId = store.settings.preferredWebAi || 'gemini';
    this.renderWebAiPickers();
    this.syncWebAiLabels();
    const travelers = formatTravelersSummary(criteria.adults, criteria.childrenAges);
    this.els.geminiWebCriteriaSummary.textContent = `${criteria.destination} • ${formatDateFr(criteria.startDate, true)} → ${formatDateFr(criteria.endDate, true)} (${criteria.durationDays} j) • Départ ${criteria.originLabel || criteria.originIata || criteria.homeCity || '—'} • ${travelers}`;
    const promptText = buildGeminiWebPrompt(criteria);
    this.els.textareaGeminiWebPrompt.value = promptText;
    this.els.textareaGeminiWebResponse.value = '';
    this.els.geminiWebErrorBox.hidden = true;
    this.els.geminiWebModal.hidden = false;
    window.dispatchEvent(new CustomEvent('cap:web-ai-prompt-ready', {
      detail: { prompt: promptText, criteria }
    }));
  }

  openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.hidden = false;
  }

  closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.hidden = true;
    if (modalId === 'firstLaunchFolderModal' && !store.settings.firstLaunchFolderPrompted) {
      store.updateSettings({ firstLaunchFolderPrompted: true });
    }
  }

  refreshHeaderIndicators() {
    const defaultAi = getWebAiAssistant(store.settings.preferredWebAi || 'gemini');
    this.els.modeBadge.classList.remove('mode-pill--demo');
    this.els.modeBadge.classList.add('mode-pill--ai');
    this.els.modeBadgeLabel.textContent = `IA : ${defaultAi.shortName}`;

    const count = store.savedTrips.length;
    this.els.savedTripsCount.textContent = String(count);
    this.els.savedTripsCount.hidden = count === 0;

    if (this.els.historyCountBadge) {
      const histCount = store.searchHistory.length;
      this.els.historyCountBadge.textContent = String(histCount);
      this.els.historyCountBadge.hidden = histCount === 0;
    }
  }

  renderSavedTripsList() {
    const trips = store.savedTrips;
    if (trips.length === 0) {
      this.els.savedTripsList.innerHTML = `
        <div style="text-align:center;padding:28px 12px;color:#708391;">
          <strong>Aucun voyage sauvegardé pour le moment</strong>
          <p style="margin-top:6px;font-size:0.84rem;">
            Générez un itinéraire puis cliquez sur <em>Sauvegarder</em> dans l'onglet Récapitulatif &amp; Export.
          </p>
        </div>
      `;
      return;
    }

    this.els.savedTripsList.innerHTML = trips
      .map((t) => {
        const savedDate = new Date(t.savedAt).toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        });
        const period = `${formatDateFr(t.criteria?.startDate, true)} → ${formatDateFr(t.criteria?.endDate, true)}`;
        const displayTitle = (t.plan || t.criteria) ? store.buildGlobalTripTitle(t.plan, t.criteria) : (t.title || 'Voyage sauvegardé');
        return `
          <div class="saved-trip-item" data-trip-id="${escapeHtml(t.id)}">
            <div>
              <strong>${escapeHtml(displayTitle)}</strong>
              <div class="saved-trip-meta">
                ${escapeHtml(period)} • Départ ${escapeHtml(t.criteria?.originLabel || t.criteria?.originIata || t.criteria?.homeCity || '—')} • Sauvegardé le ${savedDate}
              </div>
            </div>
            <div class="saved-trip-actions">
              <button type="button" class="btn btn-secondary btn-sm js-load-trip" data-trip-id="${escapeHtml(t.id)}">Ouvrir</button>
              <button type="button" class="btn btn-ghost btn-sm btn-danger-text js-delete-trip" data-trip-id="${escapeHtml(t.id)}">Supprimer</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.els.savedTripsList.querySelectorAll('.js-load-trip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trip = store.getSavedTrip(btn.dataset.tripId);
        if (trip && typeof this.onLoadSavedTrip === 'function') {
          this.onLoadSavedTrip(trip);
          this.closeModal('savedTripsModal');
        }
      });
    });

    this.els.savedTripsList.querySelectorAll('.js-delete-trip').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.deleteSavedTrip(btn.dataset.tripId);
        this.refreshHeaderIndicators();
        this.renderSavedTripsList();
        this.showToast('Voyage supprimé de la sauvegarde locale.', 'warning');
      });
    });
  }

  parseChildrenAgesInput(raw) {
    return String(raw || '')
      .split(/[,;\s]+/)
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 17);
  }

  openAdjustTripModal(initialTab = 'ai', prefillInstruction = '', overrideDates = null) {
    if (!store.criteria || !store.plan) {
      this.showToast('Créez ou ouvrez d\'abord un voyage pour le modifier.', 'warning');
      return;
    }

    const c = store.criteria;
    const circuit = store.getSelectedCircuit();
    this.pendingPatchDates = null;
    this.selectedWebAiId = store.settings.preferredWebAi || 'gemini';
    this.renderWebAiPickers();
    this.syncWebAiLabels();
    this.els.adjustTripSubtitle.textContent = `Voyage actif : ${store.plan.destination} — Circuit « ${circuit?.title || ''} »`;

    if (this.els.adjustInitialParamsSummary) {
      const modeNames = { flight: 'Avion', train: 'Train', car: 'Voiture', cruise: 'Croisière', other: 'Autre', bus: 'Bus', ferry: 'Ferry', van: 'Van', transfer: 'Transferts', bike: 'Vélo' };
      const comboText = Array.isArray(c.transportModes) && c.transportModes.length > 0
        ? c.transportModes.map((m) => modeNames[m] || m).join(' + ')
        : (modeNames[c.transportMode] || c.transportMode || 'Avion');
      const stopsText = Array.isArray(c.majorStops) && c.majorStops.length > 0
        ? c.majorStops.map((s) => `${s.city}${s.days ? ` (${s.days} j)` : ''}`).join(' → ')
        : 'Aucune';
      const paramItems = [
        ['Destination', c.destination || store.plan.destination || '—'],
        ['Dates & durée', `${formatDateFr(c.startDate, true)} → ${formatDateFr(c.endDate, true)} (${c.durationDays || 10} j)`],
        ['Transport', `${comboText}${c.otherTransportDescription ? ` (${c.otherTransportDescription})` : ''}`],
        ['Départ / Arrivée', `${c.originLabel || c.originIata || c.homeCity || '—'}${c.arrivalCity ? ` → ${c.arrivalCity}` : ''}`],
        ['Voyageurs', `${formatTravelersSummary(c.adults || 2, c.childrenAges || [])}${c.travelerProfile ? ` (${c.travelerProfile})` : ''}`],
        ['Rythme & Budget', `${c.pace || 'Équilibré'} • ${c.budgetLevel || 'Moyen'}${c.budgetCapEur ? ` (plafond ${c.budgetCapEur} €)` : ''}`],
        ['Hébergements', `${(c.accommodations || []).join(', ') || '—'}${Array.isArray(c.hotelStandings) && c.hotelStandings.length ? ` • ${c.hotelStandings.join(', ')}` : ''}${Array.isArray(c.accommodationOptions) && c.accommodationOptions.length ? ` (${c.accommodationOptions.join(', ')})` : ''}`],
        ['Restauration', Array.isArray(c.diningStyles) && c.diningStyles.length ? c.diningStyles.join(', ') : '—'],
        ['Étapes imposées', stopsText],
        ['Envies & options', `${c.wishes || (c.magicOpere !== false ? 'Laisse la magie opérer' : 'Personnalisé')}${c.ecoResponsible ? ' • Éco-responsable' : ''}`]
      ];
      this.els.adjustInitialParamsSummary.innerHTML = paramItems
        .map(([lbl, val]) => `<div class="adjust-param-chip"><strong>${escapeHtml(lbl)}</strong><span>${escapeHtml(val)}</span></div>`)
        .join('');
    }

    this.els.adjPatchStartDate.value = overrideDates?.startDate || c.startDate || '';
    this.els.adjPatchDuration.value = String(overrideDates?.durationDays || circuit?.days?.length || c.durationDays || 10);
    this.els.chkPatchSeasonality.checked = true;
    this.els.textareaPatchInstruction.value = prefillInstruction || '';
    this.els.textareaPatchJsonInput.value = '';
    this.els.adjustPatchStatusBox.hidden = true;
    this.els.patchManualWebDetails.open = true;

    this.els.adjAdults.value = String(c.adults || 2);
    this.els.adjChildrenAges.value = (c.childrenAges || []).join(', ');
    this.els.adjOrigin.value = c.originLabel || c.originIata || '';

    if (this.els.btnUpdateDemoDatesOnly) {
      this.els.btnUpdateDemoDatesOnly.hidden = store.sourceMode !== 'demo';
    }

    this.els.adjPatchStartDate.dispatchEvent(new Event('change'));
    this.els.adjAdults.dispatchEvent(new Event('change'));
    this.switchAdjustTab(initialTab);
    this.els.adjustTripModal.hidden = false;
  }

  switchAdjustTab(tabName) {
    const isAi = tabName === 'ai';
    this.els.adjustTabLocalPanel.hidden = isAi;
    this.els.adjustTabAiPanel.hidden = !isAi;
    document.querySelectorAll('[data-adjust-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.adjustTab === tabName);
    });
  }

  showToast(message, variant = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${variant}`;
    toast.textContent = message;
    this.els.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 250ms ease';
      setTimeout(() => toast.remove(), 260);
    }, 3800);
  }
}
