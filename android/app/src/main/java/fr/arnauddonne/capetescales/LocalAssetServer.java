package fr.arnauddonne.capetescales;

import android.content.res.AssetManager;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Serveur HTTP/1.1 léger sur 127.0.0.1 servant les fichiers statiques embarqués dans assets/wwwroot/
 * afin de supporter pleinement les modules ES6, Leaflet et localStorage dans la WebView Android.
 */
public final class LocalAssetServer {
    private static final String ANDROID_BRIDGE_INJECTION =
        "<link rel=\"stylesheet\" href=\"css/android.css\" />\n" +
        "<script>\n" +
        "(function () {\n" +
        "  document.documentElement.classList.add('is-android-app');\n" +
        "  const listeners = new Set();\n" +
        "  window.chrome = window.chrome || {};\n" +
        "  window.chrome.webview = {\n" +
        "    postMessage(msg) {\n" +
        "      if (window.AndroidHost && typeof window.AndroidHost.postMessage === 'function') {\n" +
        "        window.AndroidHost.postMessage(typeof msg === 'string' ? msg : JSON.stringify(msg));\n" +
        "      }\n" +
        "    },\n" +
        "    addEventListener(type, fn) {\n" +
        "      if (type === 'message' && typeof fn === 'function') listeners.add(fn);\n" +
        "    },\n" +
        "    removeEventListener(type, fn) {\n" +
        "      if (type === 'message') listeners.delete(fn);\n" +
        "    }\n" +
        "  };\n" +
        "  window.__capAndroidDeliver = function (jsonStr) {\n" +
        "    let data = jsonStr;\n" +
        "    try { data = JSON.parse(jsonStr); } catch (_) {}\n" +
        "    const evt = { data };\n" +
        "    listeners.forEach((fn) => {\n" +
        "      try { fn(evt); } catch (e) { console.error(e); }\n" +
        "    });\n" +
        "  };\n" +
        "  document.addEventListener('DOMContentLoaded', () => {\n" +
        "    const shortLabels = {\n" +
        "      prepare: 'Préparer',\n" +
        "      circuits: 'Voyage',\n" +
        "      tours: 'Agences',\n" +
        "      flights: 'Transport',\n" +
        "      summary: 'Synthèse'\n" +
        "    };\n" +
        "    const applyShortTabLabels = () => {\n" +
        "      document.querySelectorAll('#mainTabsBar .tab-btn[data-tab]').forEach((btn) => {\n" +
        "        const key = btn.dataset.tab;\n" +
        "        if (!shortLabels[key]) return;\n" +
        "        const span = btn.querySelector('span:not(.tab-icon-wrap):not(.tab-count-pill)') || btn.querySelector('#tabTransportLabel');\n" +
        "        if (span && span.textContent !== shortLabels[key]) span.textContent = shortLabels[key];\n" +
        "      });\n" +
        "    };\n" +
        "    applyShortTabLabels();\n" +
        "    const trLbl = document.getElementById('tabTransportLabel');\n" +
        "    if (trLbl) {\n" +
        "      new MutationObserver(() => { if (trLbl.textContent !== 'Transport') trLbl.textContent = 'Transport'; })\n" +
        "        .observe(trLbl, { childList: true, characterData: true, subtree: true });\n" +
        "    }\n" +
        "    const syncActiveTabAttr = () => {\n" +
        "      const act = document.querySelector('#mainTabsBar .tab-btn[data-tab].active');\n" +
        "      document.documentElement.setAttribute('data-android-tab', act ? act.dataset.tab : 'prepare');\n" +
        "    };\n" +
        "    syncActiveTabAttr();\n" +
        "    const tabsBar = document.getElementById('mainTabsBar');\n" +
        "    if (tabsBar) {\n" +
        "      new MutationObserver(syncActiveTabAttr).observe(tabsBar, { attributes: true, subtree: true, attributeFilter: ['class'] });\n" +
        "    }\n" +
        "    // Export HTML : ouvrir directement dans le navigateur (ou partager) sans modale d'options\n" +
        "    const rbModal = document.getElementById('roadbookShareModal');\n" +
        "    if (rbModal) {\n" +
        "      let rbWasHidden = rbModal.hidden;\n" +
        "      new MutationObserver(() => {\n" +
        "        const nowHidden = rbModal.hidden;\n" +
        "        if (rbWasHidden && !nowHidden) {\n" +
        "          rbModal.hidden = true;\n" +
        "          setTimeout(() => { document.getElementById('btnRoadbookSaveLocal')?.click(); }, 30);\n" +
        "        }\n" +
        "        rbWasHidden = rbModal.hidden;\n" +
        "      }).observe(rbModal, { attributes: true, attributeFilter: ['hidden'] });\n" +
        "    }\n" +
        "    // Déplacer les recommandations météo & sécurité dans le sous-onglet Événements & Alertes\n" +
        "    const advBanner = document.getElementById('advisoriesBanner');\n" +
        "    const eventsPanel = document.getElementById('circuitSubTabEventsPanel');\n" +
        "    if (advBanner && eventsPanel) {\n" +
        "      eventsPanel.appendChild(advBanner);\n" +
        "    }\n" +
        "    // Déplacer l'avertissement IA en bas de l'onglet 1 avec explication code + bouton Coller la réponse\n" +
        "    const aiDisclaimer = document.querySelector('#tabCircuits .ai-disclaimer-banner');\n" +
        "    const launchpad = document.querySelector('#tabPrepare .generate-launchpad');\n" +
        "    if (aiDisclaimer && launchpad) {\n" +
        "      const discDiv = aiDisclaimer.querySelector('div');\n" +
        "      if (discDiv) {\n" +
        "        discDiv.innerHTML = '<strong>Aide IA indicative :</strong> vérifiez toujours horaires, tarifs et réservations officiels.<br>⏳ La génération peut prendre <strong>plusieurs minutes</strong>. L\\'IA va produire un texte technique en code qui peut paraître illisible : <strong>c\\'est tout à fait normal</strong> ! Copiez la réponse puis revenez ici (import automatique) ou collez-la ci-dessous.';\n" +
        "      }\n" +
        "      if (!document.getElementById('btnAndroidLaunchpadPasteAi')) {\n" +
        "        const pasteBtn = document.createElement('button');\n" +
        "        pasteBtn.type = 'button';\n" +
        "        pasteBtn.id = 'btnAndroidLaunchpadPasteAi';\n" +
        "        pasteBtn.className = 'btn btn-outline btn-sm android-launchpad-paste-btn';\n" +
        "        pasteBtn.textContent = '📋 Coller la réponse de l\\'IA';\n" +
        "        pasteBtn.addEventListener('click', () => {\n" +
        "          document.getElementById('btnHeaderPasteAiTrip')?.click();\n" +
        "        });\n" +
        "        aiDisclaimer.appendChild(pasteBtn);\n" +
        "      }\n" +
        "      launchpad.appendChild(aiDisclaimer);\n" +
        "    }\n" +
        "    // Sélecteur d'IA par défaut directement dans l'encart de création\n" +
        "    if (launchpad && !document.getElementById('androidLaunchpadAiPicker')) {\n" +
        "      const picker = document.createElement('div');\n" +
        "      picker.id = 'androidLaunchpadAiPicker';\n" +
        "      picker.className = 'android-launchpad-ai-picker';\n" +
        "      picker.innerHTML = `\n" +
        "        <label for=\"selAndroidLaunchpadAi\" class=\"field-label\">🤖 IA par défaut (onglet intégré gratuit)</label>\n" +
        "        <select id=\"selAndroidLaunchpadAi\">\n" +
        "          <option value=\"gemini\">Google Gemini</option>\n" +
        "          <option value=\"chatgpt\">ChatGPT</option>\n" +
        "          <option value=\"claude\">Claude</option>\n" +
        "          <option value=\"mistral\">Le Chat (Mistral)</option>\n" +
        "          <option value=\"perplexity\">Perplexity</option>\n" +
        "          <option value=\"copilot\">Microsoft Copilot</option>\n" +
        "        </select>\n" +
        "      `;\n" +
        "      const actionsEl = launchpad.querySelector('.launchpad-actions');\n" +
        "      if (actionsEl) launchpad.insertBefore(picker, actionsEl); else launchpad.appendChild(picker);\n" +
        "      const selAi = document.getElementById('selAndroidLaunchpadAi');\n" +
        "      if (selAi) {\n" +
        "        try {\n" +
        "          const s = JSON.parse(localStorage.getItem('cap_escales_settings_v1') || '{}');\n" +
        "          if (s.preferredWebAi) selAi.value = s.preferredWebAi;\n" +
        "        } catch (_) {}\n" +
        "        selAi.addEventListener('change', () => {\n" +
        "          const val = selAi.value || 'gemini';\n" +
        "          try {\n" +
        "            const raw = localStorage.getItem('cap_escales_settings_v1');\n" +
        "            const s = raw ? JSON.parse(raw) : {};\n" +
        "            s.preferredWebAi = val;\n" +
        "            localStorage.setItem('cap_escales_settings_v1', JSON.stringify(s));\n" +
        "          } catch (_) {}\n" +
        "          document.querySelector('#webAiPickerGrid [data-ai-provider=\"' + val + '\"]')?.click();\n" +
        "        });\n" +
        "      }\n" +
        "    }\n" +
        "    // 3 onglets fixes en bas pour l'onglet Voyage : Détail, Événements, Carte\n" +
        "    document.documentElement.setAttribute('data-android-voyage-view', 'itinerary');\n" +
        "    if (!document.getElementById('androidVoyageBottomBar')) {\n" +
        "      const vBar = document.createElement('nav');\n" +
        "      vBar.id = 'androidVoyageBottomBar';\n" +
        "      vBar.className = 'android-voyage-bottom-bar no-print';\n" +
        "      vBar.setAttribute('aria-label', 'Vues du voyage');\n" +
        "      vBar.innerHTML = `\n" +
        "        <button type=\"button\" class=\"android-voyage-tab active\" data-voyage-view=\"itinerary\"><span class=\"android-voyage-ico\">📅</span><span class=\"android-voyage-lbl\">Programme</span></button>\n" +
        "        <button type=\"button\" class=\"android-voyage-tab\" data-voyage-view=\"events\"><span class=\"android-voyage-ico\">🔔<span class=\"android-voyage-badge\" id=\"androidVoyageEventsBadge\" hidden>0</span></span><span class=\"android-voyage-lbl\">Infos clés</span></button>\n" +
        "        <button type=\"button\" class=\"android-voyage-tab\" data-voyage-view=\"map\"><span class=\"android-voyage-ico\">🗺️</span><span class=\"android-voyage-lbl\">Carte</span></button>\n" +
        "      `;\n" +
        "      document.body.appendChild(vBar);\n" +
        "      const setVoyageView = (view) => {\n" +
        "        document.documentElement.setAttribute('data-android-voyage-view', view);\n" +
        "        vBar.querySelectorAll('.android-voyage-tab').forEach((b) => {\n" +
        "          b.classList.toggle('active', b.dataset.voyageView === view);\n" +
        "        });\n" +
        "        if (view === 'events') {\n" +
        "          document.getElementById('btnCircuitSubTabEvents')?.click();\n" +
        "        } else {\n" +
        "          document.getElementById('btnCircuitSubTabItinerary')?.click();\n" +
        "          if (view === 'map') {\n" +
        "            setTimeout(() => { window.dispatchEvent(new Event('resize')); }, 80);\n" +
        "            setTimeout(() => { document.getElementById('btnRecenterMap')?.click(); }, 180);\n" +
        "          }\n" +
        "        }\n" +
        "      };\n" +
        "      vBar.querySelectorAll('.android-voyage-tab').forEach((b) => {\n" +
        "        b.addEventListener('click', () => setVoyageView(b.dataset.voyageView));\n" +
        "      });\n" +
        "      const evBadgeSrc = document.getElementById('circuitEventsCountBadge');\n" +
        "      const evBadgeDst = document.getElementById('androidVoyageEventsBadge');\n" +
        "      if (evBadgeSrc && evBadgeDst) {\n" +
        "        const syncEvBadge = () => {\n" +
        "          evBadgeDst.textContent = evBadgeSrc.textContent;\n" +
        "          evBadgeDst.hidden = evBadgeSrc.hidden;\n" +
        "        };\n" +
        "        new MutationObserver(syncEvBadge).observe(evBadgeSrc, { childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });\n" +
        "        syncEvBadge();\n" +
        "      }\n" +
        "    }\n" +
        "    // Regrouper les visites journalières dans un sous-menu cliquable (comme Restos & Hôtels)\n" +
        "    const wrapDayActivities = () => {\n" +
        "      document.querySelectorAll('#daysTimeline .day-card-body').forEach((body) => {\n" +
        "        const ul = body.querySelector(':scope > ul.activity-list');\n" +
        "        if (!ul || ul.closest('.day-detail-drawer--visits')) return;\n" +
        "        const count = ul.querySelectorAll(':scope > li').length;\n" +
        "        const details = document.createElement('details');\n" +
        "        details.className = 'day-detail-drawer day-detail-drawer--visits';\n" +
        "        const summary = document.createElement('summary');\n" +
        "        summary.innerHTML = '<span>🧭 Visites &amp; Activités</span><span class=\"drawer-meta-pill\">' + count + ' étape' + (count > 1 ? 's' : '') + '</span>';\n" +
        "        const drawerBody = document.createElement('div');\n" +
        "        drawerBody.className = 'day-detail-drawer-body';\n" +
        "        ul.parentNode.insertBefore(details, ul);\n" +
        "        drawerBody.appendChild(ul);\n" +
        "        details.appendChild(summary);\n" +
        "        details.appendChild(drawerBody);\n" +
        "      });\n" +
        "    };\n" +
        "    const timelineEl = document.getElementById('daysTimeline');\n" +
        "    if (timelineEl) {\n" +
        "      new MutationObserver(wrapDayActivities).observe(timelineEl, { childList: true });\n" +
        "      wrapDayActivities();\n" +
        "    }\n" +
        "    const tripStrip = document.getElementById('headerTripStrip');\n" +
        "    const mainShell = document.querySelector('main.app-shell');\n" +
        "    if (tripStrip && mainShell) {\n" +
        "      mainShell.prepend(tripStrip);\n" +
        "    }\n" +
        "    document.querySelectorAll('.prepare-hero-badge, .prepare-hero h2, .prepare-hero p').forEach((el) => {\n" +
        "      if ((el.textContent || '').includes('sur votre ordinateur')) {\n" +
        "        el.textContent = el.textContent.replace('sur votre ordinateur', 'sur votre téléphone');\n" +
        "      }\n" +
        "    });\n" +
        "    document.querySelectorAll('#settingsModal fieldset legend').forEach((leg) => {\n" +
        "      const txt = leg.textContent || '';\n" +
        "      if (txt.includes(\"Affichage de l'en-tête\")) {\n" +
        "        const fs = leg.closest('fieldset');\n" +
        "        if (fs) fs.style.display = 'none';\n" +
        "      }\n" +
        "    });\n" +
        "    document.querySelectorAll('.splash-version-pill, #helpModal strong').forEach((el) => {\n" +
        "      if ((el.textContent || '').includes('Application Bureau Windows')) {\n" +
        "        el.textContent = el.textContent.replace('Application Bureau Windows', 'Application Android');\n" +
        "      }\n" +
        "    });\n" +
        "    document.querySelectorAll('.saved-trips-toolbar .field-meta').forEach((el) => {\n" +
        "      if ((el.textContent || '').includes('ordinateur')) {\n" +
        "        el.textContent = el.textContent.replace('un dossier de votre ordinateur', 'la mémoire de votre téléphone');\n" +
        "      }\n" +
        "    });\n" +
        "    // Simplifier les textes pour petit écran\n" +
        "    const textMap = {\n" +
        "      geminiWebModalTitle: 'Assistant IA',\n" +
        "      webAiStep1Title: '1. Copiez et ouvrez votre IA',\n" +
        "      webAiStep2Title: '2. Collez la réponse ici',\n" +
        "      btnCopyAndOpenGeminiWeb: '1. Copier & Ouvrir l\\'IA',\n" +
        "      btnCopyGeminiWebOnly: 'Copier',\n" +
        "      btnPasteGeminiWeb: 'Coller',\n" +
        "      btnImportGeminiWebJson: '2. Afficher le voyage'\n" +
        "    };\n" +
        "    Object.entries(textMap).forEach(([id, txt]) => {\n" +
        "      const el = document.getElementById(id);\n" +
        "      if (el) el.textContent = txt;\n" +
        "    });\n" +
        "    // Bouton Modifier (si actif) à gauche + bouton unique Options & Réglages à droite du titre\n" +
        "    const headerInner = document.querySelector('.app-header .header-inner');\n" +
        "    if (headerInner && !document.getElementById('btnAndroidUnifiedMenu')) {\n" +
        "      const rightActions = document.createElement('div');\n" +
        "      rightActions.className = 'android-header-right-actions';\n" +
        "      const adjustBtn = document.getElementById('btnAdjustTrip');\n" +
        "      if (adjustBtn) {\n" +
        "        const adjLabel = adjustBtn.querySelector('span');\n" +
        "        if (adjLabel) adjLabel.textContent = 'Modifier';\n" +
        "        rightActions.appendChild(adjustBtn);\n" +
        "      }\n" +
        "      const menuBtn = document.createElement('button');\n" +
        "      menuBtn.type = 'button';\n" +
        "      menuBtn.id = 'btnAndroidUnifiedMenu';\n" +
        "      menuBtn.className = 'android-unified-menu-btn';\n" +
        "      menuBtn.setAttribute('aria-label', 'Menu et réglages');\n" +
        "      menuBtn.innerHTML = '⚙️';\n" +
        "      rightActions.appendChild(menuBtn);\n" +
        "      const switchTripBtn = document.createElement('button');\n" +
        "      switchTripBtn.type = 'button';\n" +
        "      switchTripBtn.id = 'btnAndroidSwitchTrip';\n" +
        "      switchTripBtn.className = 'android-switch-trip-btn';\n" +
        "      switchTripBtn.hidden = true;\n" +
        "      switchTripBtn.setAttribute('aria-label', 'Changer de voyage');\n" +
        "      switchTripBtn.innerHTML = '🔀 <span>1/3</span>';\n" +
        "      rightActions.appendChild(switchTripBtn);\n" +
        "      const resetTopBtn = document.createElement('button');\n" +
        "      resetTopBtn.type = 'button';\n" +
        "      resetTopBtn.id = 'btnAndroidResetAll';\n" +
        "      resetTopBtn.className = 'android-reset-all-btn';\n" +
        "      resetTopBtn.hidden = true;\n" +
        "      resetTopBtn.title = 'Tout réinitialiser';\n" +
        "      resetTopBtn.setAttribute('aria-label', 'Tout réinitialiser');\n" +
        "      resetTopBtn.textContent = '↺';\n" +
        "      resetTopBtn.addEventListener('click', () => {\n" +
        "        document.querySelector('.js-clear-active-search')?.click();\n" +
        "      });\n" +
        "      rightActions.appendChild(resetTopBtn);\n" +
        "      headerInner.appendChild(rightActions);\n" +
        "      const appHeader = document.querySelector('.app-header');\n" +
        "      const activeTripBar = document.createElement('div');\n" +
        "      activeTripBar.id = 'androidActiveTripBar';\n" +
        "      activeTripBar.className = 'android-active-trip-bar';\n" +
        "      activeTripBar.hidden = true;\n" +
        "      activeTripBar.innerHTML = '<button type=\"button\" class=\"android-active-trip-main\" id=\"btnAndroidActiveTripMain\"><span class=\"android-active-trip-badge\" id=\"androidActiveTripBadge\">Voyage 1/3</span><span class=\"android-active-trip-title\" id=\"androidActiveTripTitle\"></span></button>';\n" +
        "      if (appHeader) appHeader.appendChild(activeTripBar);\n" +
        "      const tripModal = document.createElement('div');\n" +
        "      tripModal.id = 'androidTripSwitcherModal';\n" +
        "      tripModal.className = 'modal-backdrop no-print';\n" +
        "      tripModal.hidden = true;\n" +
        "      tripModal.innerHTML = `\n" +
        "        <div class=\"modal-dialog modal-dialog--compact\">\n" +
        "          <div class=\"modal-header\">\n" +
        "            <div><h2>Choisir un voyage</h2></div>\n" +
        "            <button type=\"button\" class=\"icon-close\" id=\"btnCloseAndroidTripModal\" aria-label=\"Fermer\">&times;</button>\n" +
        "          </div>\n" +
        "          <div class=\"modal-body android-menu-list\" id=\"androidTripSwitcherList\"></div>\n" +
        "        </div>\n" +
        "      `;\n" +
        "      document.body.appendChild(tripModal);\n" +
        "      const closeTripModal = () => { tripModal.hidden = true; };\n" +
        "      const openTripModal = () => { syncAndroidTripState(); tripModal.hidden = false; };\n" +
        "      switchTripBtn.addEventListener('click', openTripModal);\n" +
        "      document.getElementById('btnAndroidActiveTripMain')?.addEventListener('click', openTripModal);\n" +
        "      document.getElementById('btnCloseAndroidTripModal')?.addEventListener('click', closeTripModal);\n" +
        "      tripModal.addEventListener('click', (e) => { if (e.target === tripModal) closeTripModal(); });\n" +
        "      const syncAndroidTripState = () => {\n" +
        "        const banner = document.getElementById('tripOverviewBanner');\n" +
        "        const pills = banner ? Array.from(banner.querySelectorAll('.overview-circuit-pill')) : [];\n" +
        "        const hasTrip = Boolean(banner && !banner.hidden && pills.length > 0);\n" +
        "        switchTripBtn.hidden = !hasTrip;\n" +
        "        resetTopBtn.hidden = !hasTrip;\n" +
        "        activeTripBar.hidden = !hasTrip;\n" +
        "        if (!hasTrip) return;\n" +
        "        let activeIdx = pills.findIndex((p) => p.classList.contains('active'));\n" +
        "        if (activeIdx < 0) activeIdx = 0;\n" +
        "        const total = pills.length;\n" +
        "        const badgeText = 'Voyage ' + (activeIdx + 1) + '/' + total;\n" +
        "        const titleEl = banner.querySelector('.overview-title, h2, h3');\n" +
        "        const titleText = titleEl ? (titleEl.textContent || '').trim() : (pills[activeIdx].textContent || '').trim();\n" +
        "        const swSpan = switchTripBtn.querySelector('span');\n" +
        "        if (swSpan) swSpan.textContent = (activeIdx + 1) + '/' + total;\n" +
        "        activeTripBar.setAttribute('data-circuit-idx', String(activeIdx % 4));\n" +
        "        const barBadge = document.getElementById('androidActiveTripBadge');\n" +
        "        const barTitle = document.getElementById('androidActiveTripTitle');\n" +
        "        if (barBadge) barBadge.textContent = badgeText;\n" +
        "        if (barTitle) barTitle.textContent = titleText;\n" +
        "        // Intégrer grande thématique + résumé + stats dans le 1er pavé détaillé\n" +
        "        const selectedCard = document.querySelector('#circuitsCardsGrid .circuit-card.selected');\n" +
        "        const selHeader = document.getElementById('selectedCircuitHeader');\n" +
        "        const overviewMain = banner.querySelector('.overview-banner-main');\n" +
        "        if (overviewMain && !overviewMain.querySelector('.android-overview-summary-box')) {\n" +
        "          const themeStyle = (pills[activeIdx]?.textContent || '').trim();\n" +
        "          const taglineTxt = selHeader?.querySelector('p')?.textContent?.trim() || '';\n" +
        "          const sumTxt = selectedCard?.querySelector('.circuit-summary')?.textContent?.trim() || '';\n" +
        "          const box = document.createElement('div');\n" +
        "          box.className = 'android-overview-summary-box';\n" +
        "          if (themeStyle) {\n" +
        "            const th = document.createElement('div');\n" +
        "            th.className = 'android-overview-theme';\n" +
        "            th.textContent = '✨ ' + themeStyle;\n" +
        "            box.appendChild(th);\n" +
        "          }\n" +
        "          if (taglineTxt) {\n" +
        "            const tg = document.createElement('div');\n" +
        "            tg.className = 'android-overview-tagline';\n" +
        "            tg.textContent = taglineTxt;\n" +
        "            box.appendChild(tg);\n" +
        "          }\n" +
        "          if (sumTxt) {\n" +
        "            const p = document.createElement('p');\n" +
        "            p.className = 'android-overview-summary-text';\n" +
        "            p.textContent = sumTxt;\n" +
        "            box.appendChild(p);\n" +
        "          }\n" +
        "          if (total > 1) {\n" +
        "            const hint = document.createElement('div');\n" +
        "            hint.className = 'android-swipe-hint';\n" +
        "            hint.textContent = '← Glissez gauche / droite ici pour changer de voyage →';\n" +
        "            box.appendChild(hint);\n" +
        "          }\n" +
        "          overviewMain.appendChild(box);\n" +
        "        }\n" +
        "        const list = document.getElementById('androidTripSwitcherList');\n" +
        "        if (list) {\n" +
        "          list.innerHTML = '';\n" +
        "          pills.forEach((pill, i) => {\n" +
        "            const isAct = i === activeIdx;\n" +
        "            const btn = document.createElement('button');\n" +
        "            btn.type = 'button';\n" +
        "            btn.className = 'btn ' + (isAct ? 'btn-primary' : 'btn-outline') + ' android-menu-item android-trip-choice-btn';\n" +
        "            btn.setAttribute('data-circuit-idx', String(i % 4));\n" +
        "            btn.textContent = (isAct ? '✓ ' : '') + 'Voyage ' + (i + 1) + ' — ' + (pill.textContent || '').trim();\n" +
        "            btn.addEventListener('click', () => {\n" +
        "              pill.click();\n" +
        "              closeTripModal();\n" +
        "            });\n" +
        "            list.appendChild(btn);\n" +
        "          });\n" +
        "        }\n" +
        "      };\n" +
        "      const ovBanner = document.getElementById('tripOverviewBanner');\n" +
        "      if (ovBanner) {\n" +
        "        let sx = 0, sy = 0;\n" +
        "        ovBanner.addEventListener('touchstart', (e) => {\n" +
        "          if (e.touches && e.touches.length === 1) {\n" +
        "            sx = e.touches[0].clientX;\n" +
        "            sy = e.touches[0].clientY;\n" +
        "          }\n" +
        "        }, { passive: true });\n" +
        "        ovBanner.addEventListener('touchend', (e) => {\n" +
        "          if (!e.changedTouches || e.changedTouches.length === 0) return;\n" +
        "          const dx = e.changedTouches[0].clientX - sx;\n" +
        "          const dy = e.changedTouches[0].clientY - sy;\n" +
        "          if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.25) return;\n" +
        "          const pills = Array.from(ovBanner.querySelectorAll('.overview-circuit-pill'));\n" +
        "          if (pills.length < 2) return;\n" +
        "          let cur = pills.findIndex((p) => p.classList.contains('active'));\n" +
        "          if (cur < 0) cur = 0;\n" +
        "          const next = dx < 0 ? (cur + 1) % pills.length : (cur - 1 + pills.length) % pills.length;\n" +
        "          pills[next].click();\n" +
        "        }, { passive: true });\n" +
        "        const ovObs = new MutationObserver(() => syncAndroidTripState());\n" +
        "        ovObs.observe(ovBanner, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });\n" +
        "        syncAndroidTripState();\n" +
        "      }\n" +
        "      const menuModal = document.createElement('div');\n" +
        "      menuModal.id = 'androidUnifiedMenuModal';\n" +
        "      menuModal.className = 'modal-backdrop no-print';\n" +
        "      menuModal.hidden = true;\n" +
        "      menuModal.innerHTML = `\n" +
        "        <div class=\"modal-dialog modal-dialog--compact\">\n" +
        "          <div class=\"modal-header\">\n" +
        "            <div><h2>Options &amp; Réglages</h2></div>\n" +
        "            <button type=\"button\" class=\"icon-close\" id=\"btnCloseAndroidMenu\" aria-label=\"Fermer\">&times;</button>\n" +
        "          </div>\n" +
        "          <div class=\"modal-body android-menu-list\">\n" +
        "            <button type=\"button\" class=\"btn btn-primary android-menu-item\" data-proxy-btn=\"btnHeaderPasteAiTrip\">📋 Coller une réponse IA</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" data-proxy-btn=\"btnSavedTrips\">🔖 Mes voyages sauvegardés</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" data-proxy-btn=\"btnLoadTripFile\">📂 Ouvrir un fichier (.capescales)</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" data-proxy-btn=\"btnOpenHistory\">🕒 Historique des recherches</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" data-proxy-btn=\"btnOpenSettings\">🤖 Réglages &amp; Assistant IA</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" id=\"btnAndroidMenuPickFolder\">📁 Choisir le dossier des exports</button>\n" +
        "            <button type=\"button\" class=\"btn btn-secondary android-menu-item\" id=\"btnAndroidMenuOpenFolder\">📂 Voir le dossier des exports</button>\n" +
        "            <div class=\"android-menu-folder-path\" id=\"androidMenuExportFolderLabel\">Dossier : Dossier par défaut du téléphone</div>\n" +
        "            <button type=\"button\" class=\"btn btn-ghost android-menu-item\" data-proxy-btn=\"btnOpenHelp\">❓ Aide &amp; Manuel utilisateur</button>\n" +
        "            <div class=\"android-menu-theme-row\">\n" +
        "              <span>Thème :</span>\n" +
        "              <div class=\"android-menu-theme-btns\">\n" +
        "                <button type=\"button\" class=\"btn btn-sm btn-outline\" data-android-theme=\"light\">☀️ Clair</button>\n" +
        "                <button type=\"button\" class=\"btn btn-sm btn-outline\" data-android-theme=\"system\">Auto</button>\n" +
        "                <button type=\"button\" class=\"btn btn-sm btn-outline\" data-android-theme=\"dark\">🌙 Sombre</button>\n" +
        "              </div>\n" +
        "            </div>\n" +
        "          </div>\n" +
        "        </div>\n" +
        "      `;\n" +
        "      document.body.appendChild(menuModal);\n" +
        "      const closeMenu = () => { menuModal.hidden = true; };\n" +
        "      menuBtn.addEventListener('click', () => { menuModal.hidden = false; });\n" +
        "      document.getElementById('btnCloseAndroidMenu')?.addEventListener('click', closeMenu);\n" +
        "      menuModal.addEventListener('click', (e) => { if (e.target === menuModal) closeMenu(); });\n" +
        "      menuModal.querySelectorAll('[data-proxy-btn]').forEach((b) => {\n" +
        "        b.addEventListener('click', () => {\n" +
        "          closeMenu();\n" +
        "          document.getElementById(b.dataset.proxyBtn)?.click();\n" +
        "        });\n" +
        "      });\n" +
        "      menuModal.querySelectorAll('[data-android-theme]').forEach((b) => {\n" +
        "        b.addEventListener('click', () => {\n" +
        "          document.querySelector('#themeSwitcher [data-theme-choice=\"' + b.dataset.androidTheme + '\"]')?.click();\n" +
        "          closeMenu();\n" +
        "        });\n" +
        "      });\n" +
        "      const syncFolderLbl = (pathTxt) => {\n" +
        "        const lbl = document.getElementById('androidMenuExportFolderLabel');\n" +
        "        if (lbl && pathTxt) lbl.textContent = 'Dossier : ' + pathTxt;\n" +
        "      };\n" +
        "      try {\n" +
        "        const s = JSON.parse(localStorage.getItem('cap_escales_settings_v1') || '{}');\n" +
        "        if (s.defaultFolder) syncFolderLbl(s.defaultFolder);\n" +
        "      } catch (_) {}\n" +
        "      document.getElementById('btnAndroidMenuPickFolder')?.addEventListener('click', () => {\n" +
        "        window.chrome.webview.postMessage({ type: 'pick_folder', requestId: 'menu_pf_' + Date.now() });\n" +
        "      });\n" +
        "      document.getElementById('btnAndroidMenuOpenFolder')?.addEventListener('click', () => {\n" +
        "        window.chrome.webview.postMessage({ type: 'open_folder', requestId: 'menu_of_' + Date.now() });\n" +
        "      });\n" +
        "      window.chrome.webview.addEventListener('message', (evt) => {\n" +
        "        const d = evt && evt.data;\n" +
        "        if (!d) return;\n" +
        "        if (d.type === 'host_capabilities' && d.defaultFolder) {\n" +
        "          syncFolderLbl(d.defaultFolder);\n" +
        "        } else if (d.type === 'pick_folder_result' && d.ok && d.directory) {\n" +
        "          syncFolderLbl(d.directory);\n" +
        "          try {\n" +
        "            const raw = localStorage.getItem('cap_escales_settings_v1');\n" +
        "            const s = raw ? JSON.parse(raw) : {};\n" +
        "            s.defaultFolder = d.directory;\n" +
        "            localStorage.setItem('cap_escales_settings_v1', JSON.stringify(s));\n" +
        "          } catch (_) {}\n" +
        "        } else if (d.type === 'android_clipboard_trip' && d.text) {\n" +
        "          const respEl = document.getElementById('textareaGeminiWebResponse');\n" +
        "          const impBtn = document.getElementById('btnImportGeminiWebJson');\n" +
        "          if (respEl && impBtn) {\n" +
        "            respEl.value = d.text;\n" +
        "            respEl.dispatchEvent(new Event('input', { bubbles: true }));\n" +
        "            impBtn.click();\n" +
        "            setTimeout(() => {\n" +
        "              const resEl = document.getElementById('resultsContainer');\n" +
        "              const wm = document.getElementById('geminiWebModal');\n" +
        "              if (wm && resEl && !resEl.hidden) wm.hidden = true;\n" +
        "            }, 250);\n" +
        "          }\n" +
        "        }\n" +
        "      });\n" +
        "    }\n" +
        "    // Envoi automatique du prompt vers l'application IA par défaut à l'ouverture de geminiWebModal\n" +
        "    const aiMeta = {\n" +
        "      gemini: { name: 'Google Gemini', url: 'https://gemini.google.com/app' },\n" +
        "      chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },\n" +
        "      claude: { name: 'Claude', url: 'https://claude.ai/new' },\n" +
        "      mistral: { name: 'Le Chat (Mistral)', url: 'https://chat.mistral.ai/chat' },\n" +
        "      perplexity: { name: 'Perplexity', url: 'https://www.perplexity.ai/' },\n" +
        "      copilot: { name: 'Microsoft Copilot', url: 'https://copilot.microsoft.com/' }\n" +
        "    };\n" +
        "    const triggerAndroidAiLaunch = () => {\n" +
        "      const promptEl = document.getElementById('textareaGeminiWebPrompt');\n" +
        "      const prompt = promptEl ? (promptEl.value || '').trim() : '';\n" +
        "      if (!prompt) return false;\n" +
        "      let providerId = 'gemini';\n" +
        "      const activeCard = document.querySelector('#webAiPickerGrid .ai-picker-card.active, #webAiPickerGrid [aria-checked=\"true\"]');\n" +
        "      if (activeCard && activeCard.dataset && activeCard.dataset.aiProvider) {\n" +
        "        providerId = activeCard.dataset.aiProvider;\n" +
        "      } else {\n" +
        "        try {\n" +
        "          const s = JSON.parse(localStorage.getItem('cap_escales_settings_v1') || '{}');\n" +
        "          if (s.preferredWebAi && aiMeta[s.preferredWebAi]) providerId = s.preferredWebAi;\n" +
        "        } catch (_) {}\n" +
        "      }\n" +
        "      const meta = aiMeta[providerId] || aiMeta.gemini;\n" +
        "      window.chrome.webview.postMessage({\n" +
        "        type: 'launch_ai_app',\n" +
        "        providerId,\n" +
        "        providerName: meta.name,\n" +
        "        url: meta.url,\n" +
        "        prompt\n" +
        "      });\n" +
        "      return true;\n" +
        "    };\n" +
        "    const webModal = document.getElementById('geminiWebModal');\n" +
        "    // --- IA Directe intégrée (clé API personnelle + notification Android) ---\n" +
        "    const DIRECT_AI_KEY = 'cap_android_direct_ai_v1';\n" +
        "    const readDirectAiCfg = () => {\n" +
        "      try {\n" +
        "        const raw = localStorage.getItem(DIRECT_AI_KEY);\n" +
        "        const parsed = raw ? JSON.parse(raw) : {};\n" +
        "        return { provider: parsed.provider || 'gemini', model: parsed.model || 'auto', apiKey: (parsed.apiKey || '').trim() };\n" +
        "      } catch (_) {\n" +
        "        return { provider: 'gemini', model: 'auto', apiKey: '' };\n" +
        "      }\n" +
        "    };\n" +
        "    const saveDirectAiCfg = (cfg) => {\n" +
        "      try { localStorage.setItem(DIRECT_AI_KEY, JSON.stringify(cfg)); } catch (_) {}\n" +
        "    };\n" +
        "    const settingsForm = document.querySelector('#settingsModal form');\n" +
        "    if (settingsForm && !document.getElementById('androidDirectAiFieldset')) {\n" +
        "      const fs = document.createElement('fieldset');\n" +
        "      fs.id = 'androidDirectAiFieldset';\n" +
        "      fs.className = 'settings-section android-direct-ai-section';\n" +
        "      fs.innerHTML = `\n" +
        "        <legend>✨ IA Directe intégrée (sans copier-coller)</legend>\n" +
        "        <div class=\"field-group\">\n" +
        "          <p class=\"field-meta\" style=\"margin-top:0;\">Renseignez une clé API personnelle (ex. clé gratuite Google AI Studio) pour générer le voyage directement dans l'application avec notification dès qu'il est prêt. Sans clé, l'appli ouvrira votre assistant IA habituel.</p>\n" +
        "          <label for=\"selAndroidDirectProvider\" class=\"field-label\">Fournisseur IA</label>\n" +
        "          <select id=\"selAndroidDirectProvider\">\n" +
        "            <option value=\"gemini\">Google Gemini (gratuit — AI Studio)</option>\n" +
        "            <option value=\"groq\">Groq Llama 3.3 70B (gratuit &amp; très rapide)</option>\n" +
        "            <option value=\"mistral\">Mistral AI (européen)</option>\n" +
        "            <option value=\"openrouter\">OpenRouter (multi-modèles)</option>\n" +
        "            <option value=\"openai\">OpenAI (ChatGPT API)</option>\n" +
        "          </select>\n" +
        "          <div id=\"androidDirectModelWrap\">\n" +
        "            <label for=\"selAndroidDirectModel\" class=\"field-label\" style=\"margin-top:8px;\">Modèle Gemini</label>\n" +
        "            <select id=\"selAndroidDirectModel\">\n" +
        "              <option value=\"auto\">Auto (détection + bascule auto si 503)</option>\n" +
        "              <option value=\"gemini-2.0-flash\">Gemini 2.0 Flash</option>\n" +
        "              <option value=\"gemini-2.5-flash\">Gemini 2.5 Flash</option>\n" +
        "              <option value=\"gemini-2.5-pro\">Gemini 2.5 Pro</option>\n" +
        "              <option value=\"gemini-1.5-flash\">Gemini 1.5 Flash</option>\n" +
        "            </select>\n" +
        "          </div>\n" +
        "          <label for=\"inpAndroidDirectKey\" class=\"field-label\" style=\"margin-top:8px;\">Clé API personnelle</label>\n" +
        "          <div class=\"password-row\">\n" +
        "            <input type=\"password\" id=\"inpAndroidDirectKey\" placeholder=\"Collez votre clé API ici\" autocomplete=\"off\" spellcheck=\"false\" />\n" +
        "            <button type=\"button\" class=\"btn btn-ghost btn-sm\" id=\"btnToggleAndroidDirectKey\">Afficher</button>\n" +
        "          </div>\n" +
        "          <p class=\"field-meta\" style=\"margin-bottom:0;\"><a id=\"lnkAndroidDirectKeyHelp\" href=\"https://aistudio.google.com/apikey\" target=\"_blank\" rel=\"noopener noreferrer\">🔑 Obtenir une clé gratuite sur Google AI Studio ↗</a></p>\n" +
        "        </div>\n" +
        "      `;\n" +
        "      settingsForm.prepend(fs);\n" +
        "      const selProv = document.getElementById('selAndroidDirectProvider');\n" +
        "      const selMod = document.getElementById('selAndroidDirectModel');\n" +
        "      const modWrap = document.getElementById('androidDirectModelWrap');\n" +
        "      const lnkHelp = document.getElementById('lnkAndroidDirectKeyHelp');\n" +
        "      const inpKey = document.getElementById('inpAndroidDirectKey');\n" +
        "      const btnTog = document.getElementById('btnToggleAndroidDirectKey');\n" +
        "      const provLinks = {\n" +
        "        gemini: { url: 'https://aistudio.google.com/apikey', txt: '🔑 Obtenir une clé gratuite sur Google AI Studio ↗' },\n" +
        "        groq: { url: 'https://console.groq.com/keys', txt: '🔑 Obtenir une clé gratuite sur Groq Console ↗' },\n" +
        "        mistral: { url: 'https://console.mistral.ai/api-keys/', txt: '🔑 Obtenir une clé sur Mistral Console ↗' },\n" +
        "        openrouter: { url: 'https://openrouter.ai/keys', txt: '🔑 Obtenir une clé sur OpenRouter ↗' },\n" +
        "        openai: { url: 'https://platform.openai.com/api-keys', txt: '🔑 Obtenir une clé sur OpenAI Platform ↗' }\n" +
        "      };\n" +
        "      const syncProvUi = () => {\n" +
        "        const p = selProv ? selProv.value : 'gemini';\n" +
        "        if (modWrap) modWrap.style.display = p === 'gemini' ? '' : 'none';\n" +
        "        const info = provLinks[p] || provLinks.gemini;\n" +
        "        if (lnkHelp) { lnkHelp.href = info.url; lnkHelp.textContent = info.txt; }\n" +
        "      };\n" +
        "      const cfgInit = readDirectAiCfg();\n" +
        "      if (selProv) selProv.value = cfgInit.provider;\n" +
        "      if (selMod) selMod.value = cfgInit.model || 'auto';\n" +
        "      if (inpKey) inpKey.value = cfgInit.apiKey;\n" +
        "      syncProvUi();\n" +
        "      const persistDirect = () => {\n" +
        "        syncProvUi();\n" +
        "        saveDirectAiCfg({\n" +
        "          provider: selProv ? selProv.value : 'gemini',\n" +
        "          model: selMod ? selMod.value : 'auto',\n" +
        "          apiKey: inpKey ? inpKey.value.trim() : ''\n" +
        "        });\n" +
        "      };\n" +
        "      selProv?.addEventListener('change', persistDirect);\n" +
        "      selMod?.addEventListener('change', persistDirect);\n" +
        "      inpKey?.addEventListener('input', persistDirect);\n" +
        "      settingsForm.addEventListener('submit', persistDirect);\n" +
        "      btnTog?.addEventListener('click', () => {\n" +
        "        if (!inpKey) return;\n" +
        "        const show = inpKey.type === 'password';\n" +
        "        inpKey.type = show ? 'text' : 'password';\n" +
        "        btnTog.textContent = show ? 'Masquer' : 'Afficher';\n" +
        "      });\n" +
        "    }\n" +
        "    const loadingOverlay = document.createElement('div');\n" +
        "    loadingOverlay.id = 'androidDirectAiLoading';\n" +
        "    loadingOverlay.className = 'android-direct-loading';\n" +
        "    loadingOverlay.hidden = true;\n" +
        "    loadingOverlay.innerHTML = `\n" +
        "      <div class=\"card android-direct-loading-card\">\n" +
        "        <div class=\"android-direct-spinner\" aria-hidden=\"true\"></div>\n" +
        "        <h3>✨ Création de votre voyage en cours…</h3>\n" +
        "        <p>La génération complète (3 circuits, hôtels, restos, événements) peut prendre <strong>2 à 6 minutes</strong> (délai étendu jusqu'à 10 min).</p>\n" +
        "        <p class=\"android-direct-notif-tip\">🔔 Vous pouvez quitter ou mettre l'appli en arrière-plan : une <strong>notification Android</strong> vous préviendra dès que votre voyage est prêt.</p>\n" +
        "        <div class=\"android-direct-timer\" id=\"androidDirectAiTimer\">Temps écoulé : 00:00</div>\n" +
        "        <button type=\"button\" class=\"btn btn-outline\" id=\"btnCancelAndroidDirectAi\">Annuler</button>\n" +
        "      </div>\n" +
        "    `;\n" +
        "    document.body.appendChild(loadingOverlay);\n" +
        "    let activeDirectReqId = null;\n" +
        "    let directTimerId = null;\n" +
        "    const stopDirectLoading = () => {\n" +
        "      if (directTimerId) { clearInterval(directTimerId); directTimerId = null; }\n" +
        "      loadingOverlay.hidden = true;\n" +
        "    };\n" +
        "    document.getElementById('btnCancelAndroidDirectAi')?.addEventListener('click', () => {\n" +
        "      activeDirectReqId = null;\n" +
        "      stopDirectLoading();\n" +
        "    });\n" +
        "    window.chrome.webview.addEventListener('message', (evt) => {\n" +
        "      const d = evt && evt.data;\n" +
        "      if (!d || d.type !== 'direct_ai_result') return;\n" +
        "      if (!activeDirectReqId || d.requestId !== activeDirectReqId) return;\n" +
        "      activeDirectReqId = null;\n" +
        "      stopDirectLoading();\n" +
        "      if (d.ok && d.text) {\n" +
        "        const respEl = document.getElementById('textareaGeminiWebResponse');\n" +
        "        const impBtn = document.getElementById('btnImportGeminiWebJson');\n" +
        "        if (respEl && impBtn) {\n" +
        "          respEl.value = d.text;\n" +
        "          impBtn.click();\n" +
        "        }\n" +
        "      } else {\n" +
        "        if (webModal) webModal.hidden = false;\n" +
        "        const errBox = document.getElementById('geminiWebErrorBox');\n" +
        "        if (errBox) {\n" +
        "          errBox.textContent = d.error || 'Erreur lors de la génération IA directe.';\n" +
        "          errBox.hidden = false;\n" +
        "        }\n" +
        "      }\n" +
        "    });\n" +
        "    const startDirectAiIfConfigured = () => {\n" +
        "      const cfg = readDirectAiCfg();\n" +
        "      if (!cfg.apiKey) return false;\n" +
        "      const promptEl = document.getElementById('textareaGeminiWebPrompt');\n" +
        "      const prompt = promptEl ? (promptEl.value || '').trim() : '';\n" +
        "      if (!prompt) return false;\n" +
        "      const destEl = document.getElementById('destination');\n" +
        "      const destination = destEl ? (destEl.value || '').trim() : '';\n" +
        "      if (webModal) webModal.hidden = true;\n" +
        "      activeDirectReqId = 'dai_' + Date.now();\n" +
        "      const startedAt = Date.now();\n" +
        "      const timerEl = document.getElementById('androidDirectAiTimer');\n" +
        "      if (timerEl) timerEl.textContent = 'Temps écoulé : 00:00';\n" +
        "      loadingOverlay.hidden = false;\n" +
        "      if (directTimerId) clearInterval(directTimerId);\n" +
        "      directTimerId = setInterval(() => {\n" +
        "        const sec = Math.floor((Date.now() - startedAt) / 1000);\n" +
        "        const mm = String(Math.floor(sec / 60)).padStart(2, '0');\n" +
        "        const ss = String(sec % 60).padStart(2, '0');\n" +
        "        if (timerEl) timerEl.textContent = 'Temps écoulé : ' + mm + ':' + ss;\n" +
        "      }, 1000);\n" +
        "      window.chrome.webview.postMessage({\n" +
        "        type: 'direct_ai_generate',\n" +
        "        requestId: activeDirectReqId,\n" +
        "        provider: cfg.provider,\n" +
        "        model: cfg.model || 'auto',\n" +
        "        apiKey: cfg.apiKey,\n" +
        "        prompt,\n" +
        "        destination\n" +
        "      });\n" +
        "      return true;\n" +
        "    };\n" +
        "    // Deux boutons explicites : IA intégrée vs IA externe (copier-coller)\n" +
        "    let pendingLaunchMode = 'direct';\n" +
        "    const btnGen = document.getElementById('btnGenerate');\n" +
        "    const btnGenLbl = document.getElementById('btnGenerateLabel');\n" +
        "    if (btnGenLbl) btnGenLbl.textContent = 'Créer via l\\'IA intégrée';\n" +
        "    if (btnGen) {\n" +
        "      btnGen.addEventListener('click', () => { pendingLaunchMode = 'direct'; });\n" +
        "      if (!document.getElementById('btnGenerateExternalAi')) {\n" +
        "        const extBtn = document.createElement('button');\n" +
        "        extBtn.type = 'button';\n" +
        "        extBtn.id = 'btnGenerateExternalAi';\n" +
        "        extBtn.className = 'btn btn-secondary btn-lg launchpad-cta';\n" +
        "        extBtn.textContent = '📋 Créer via IA externe (copier-coller)';\n" +
        "        extBtn.addEventListener('click', () => {\n" +
        "          pendingLaunchMode = 'external';\n" +
        "          const form = document.getElementById('tripForm');\n" +
        "          if (form) form.requestSubmit();\n" +
        "        });\n" +
        "        btnGen.insertAdjacentElement('afterend', extBtn);\n" +
        "      }\n" +
        "    }\n" +
        "    if (webModal) {\n" +
        "      let wasHidden = webModal.hidden;\n" +
        "      const obs = new MutationObserver(() => {\n" +
        "        const nowHidden = webModal.hidden;\n" +
        "        if (wasHidden && !nowHidden) {\n" +
        "          setTimeout(() => {\n" +
        "            if (pendingLaunchMode === 'external') {\n" +
        "              triggerAndroidAiLaunch();\n" +
        "            } else if (!startDirectAiIfConfigured()) {\n" +
        "              webModal.hidden = true;\n" +
        "              document.getElementById('btnOpenSettings')?.click();\n" +
        "              setTimeout(() => {\n" +
        "                document.getElementById('androidDirectAiFieldset')?.scrollIntoView({ behavior: 'smooth', block: 'start' });\n" +
        "                alert('Renseignez votre clé API dans \"IA Directe intégrée\" (ou utilisez \"Créer via IA externe\").');\n" +
        "              }, 120);\n" +
        "            }\n" +
        "          }, 180);\n" +
        "        }\n" +
        "        wasHidden = nowHidden;\n" +
        "      });\n" +
        "      obs.observe(webModal, { attributes: true, attributeFilter: ['hidden'] });\n" +
        "    }\n" +
        "    const btnCopyOpen = document.getElementById('btnCopyAndOpenGeminiWeb');\n" +
        "    if (btnCopyOpen) {\n" +
        "      btnCopyOpen.addEventListener('click', (e) => {\n" +
        "        if (triggerAndroidAiLaunch()) {\n" +
        "          e.preventDefault();\n" +
        "          e.stopImmediatePropagation();\n" +
        "        }\n" +
        "      }, true);\n" +
        "    }\n" +
        "  });\n" +
        "})();\n" +
        "</script>\n";

    private final AssetManager assets;
    private ServerSocket serverSocket;
    private ExecutorService executor;
    private volatile boolean running;
    private int port;

    public LocalAssetServer(AssetManager assets) {
        this.assets = assets;
    }

    public int start() throws IOException {
        serverSocket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
        port = serverSocket.getLocalPort();
        running = true;
        executor = Executors.newCachedThreadPool();

        Thread acceptThread = new Thread(() -> {
            while (running) {
                try {
                    final Socket client = serverSocket.accept();
                    executor.execute(() -> handleClient(client));
                } catch (IOException ignored) {
                    if (!running) break;
                }
            }
        }, "CapEscales-LocalHttp");
        acceptThread.setDaemon(true);
        acceptThread.start();
        return port;
    }

    public int getPort() {
        return port;
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
        if (executor != null) {
            executor.shutdownNow();
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(8000);
            BufferedInputStream in = new BufferedInputStream(s.getInputStream());
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                // Ignore remaining request headers
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                sendError(s.getOutputStream(), 400, "Bad Request");
                return;
            }

            String rawPath = parts[1];
            int qIdx = rawPath.indexOf('?');
            if (qIdx >= 0) rawPath = rawPath.substring(0, qIdx);
            rawPath = URLDecoder.decode(rawPath, "UTF-8");

            if (rawPath.equals("/") || rawPath.isEmpty()) {
                rawPath = "/index.html";
            }

            String cleanPath = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;
            if (cleanPath.contains("..")) {
                sendError(s.getOutputStream(), 403, "Forbidden");
                return;
            }

            String assetPath = "wwwroot/" + cleanPath;
            byte[] body;
            try (InputStream assetStream = assets.open(assetPath)) {
                body = readAllBytes(assetStream);
            } catch (IOException notFound) {
                sendError(s.getOutputStream(), 404, "Not Found");
                return;
            }

            if (cleanPath.equalsIgnoreCase("index.html")) {
                String html = new String(body, StandardCharsets.UTF_8);
                int headEnd = html.toLowerCase(Locale.ROOT).lastIndexOf("</head>");
                if (headEnd >= 0) {
                    html = html.substring(0, headEnd) + ANDROID_BRIDGE_INJECTION + html.substring(headEnd);
                    body = html.getBytes(StandardCharsets.UTF_8);
                }
            }

            String mime = getMimeType(cleanPath);
            OutputStream out = s.getOutputStream();
            String headers =
                "HTTP/1.1 200 OK\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + body.length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));
            out.write(body);
            out.flush();
        } catch (Exception ignored) {
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int prev = -1;
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') {
                byte[] arr = buf.toByteArray();
                int len = (prev == '\r' && arr.length > 0) ? arr.length - 1 : arr.length;
                return new String(arr, 0, len, StandardCharsets.UTF_8);
            }
            buf.write(b);
            prev = b;
        }
        if (buf.size() == 0) return null;
        return buf.toString("UTF-8");
    }

    private static byte[] readAllBytes(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    private static void sendError(OutputStream out, int code, String msg) throws IOException {
        byte[] body = msg.getBytes(StandardCharsets.UTF_8);
        String headers =
            "HTTP/1.1 " + code + " " + msg + "\r\n" +
            "Content-Type: text/plain; charset=utf-8\r\n" +
            "Content-Length: " + body.length + "\r\n" +
            "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    private static String getMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".md") || lower.endsWith(".txt")) return "text/markdown; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
