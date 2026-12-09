/**
 * interaction.js
 * ---------------------------------------------------------------
 * الطالبة الثالثة: التفاعل والربط والاختبار (Interaction, Integration & Testing)
 *
 * يربط واجهة HTML/CSS بمحرك المحاكاة في simulation.js:
 * - تفعيل وإدارة أزرار التحكم (Play, Pause, Step, Reset, Speed, Scenario, Language).
 * - منع تشغيل أكثر من مؤقت واحد في الوقت نفسه.
 * - تحديث حالات الفلاسفة والشوكات بصريًا بعد كل خطوة.
 * - عرض حالة النظام وتنبيه الـ Deadlock وتمييز الفلاسفة المشاركين فيه.
 * - إدارة سجل الأحداث ومسحه وإعادة بنائه عند تغيير اللغة.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';

  function init() {
    if (!global.DiningPhilosophers || !global.DiningPhilosophers.DiningSimulation) {
      if (typeof console !== 'undefined') {
        console.error('simulation.js must be loaded before interaction.js');
      }
      return;
    }

    const { DiningSimulation, SCENARIOS } = global.DiningPhilosophers;

    /* =============================================================
     * 1) مراجع عناصر DOM
     * ============================================================= */
    const languageSelect = document.getElementById('language-select');
    const scenarioSelect = document.getElementById('scenario');
    const scenarioDescEl = document.getElementById('scenario-description');
    const speedInput = document.getElementById('simulation-speed');
    const speedValueEl = document.getElementById('speed-value');

    const startBtn = document.getElementById('start');
    const pauseBtn = document.getElementById('pause');
    const stepBtn = document.getElementById('step');
    const resetBtn = document.getElementById('reset');
    const previewNoteEl = document.querySelector('.preview-note');

    const stepCountEl = document.getElementById('step-count');
    const statusPanelEl = document.querySelector('.status-panel');
    const systemStatusEl = document.getElementById('system-status');
    const runStateEl = document.getElementById('run-state');
    const statusSummaryEl = document.getElementById('status-summary');
    const availableCountEl = document.getElementById('available-count');
    const waitingCountEl = document.getElementById('waiting-count');
    const deadlockStateEl = document.getElementById('deadlock-state');
    const modeStateEl = document.getElementById('mode-state');

    const eventLogListEl = document.getElementById('event-log-list');
    const eventLogEmptyEl = document.getElementById('event-log-empty');
    const logBoxEl = document.querySelector('.log-box');
    const translationsTpl = document.getElementById('simulation-translations');

    /* =============================================================
     * 2) قاموس الترجمة ثنائي اللغة (en / ar)
     * ============================================================= */
    const translations = { en: {}, ar: {} };

    function collectTranslationsFrom(root) {
      if (!root) return;
      root.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (!key) return;
        if (!(key in translations.en)) {
          translations.en[key] = el.textContent;
        }
        const arText = el.getAttribute('data-i18n-ar');
        if (arText !== null && !(key in translations.ar)) {
          translations.ar[key] = arText;
        }
      });
    }

    collectTranslationsFrom(document);
    if (translationsTpl && translationsTpl.content) {
      collectTranslationsFrom(translationsTpl.content);
    }

    function t(key, lang) {
      const l = lang || currentLang;
      if (translations[l] && translations[l][key] !== undefined) {
        return translations[l][key];
      }
      if (translations.en[key] !== undefined) {
        return translations.en[key];
      }
      return key;
    }

    /* =============================================================
     * 3) حالة التشغيل والمحرك
     * ============================================================= */
    let currentLang = languageSelect && languageSelect.value === 'ar' ? 'ar' : 'en';
    const initialScenario =
      scenarioSelect && scenarioSelect.value ? scenarioSelect.value : SCENARIOS.CIRCULAR_WAIT;

    const sim = new DiningSimulation({
      scenario: initialScenario,
      language: currentLang
    });

    let timer = null;
    let runState = 'idle'; // 'idle' | 'running' | 'paused' | 'deadlocked'
    const MAX_DOM_LOG_ITEMS = 500;

    /* =============================================================
     * 4) دوال المساعدة للعرض والترجمة
     * ============================================================= */
    function isDynamicTextElement(el) {
      return (
        el.classList.contains('seat-state') ||
        el.classList.contains('fork-state-text') ||
        el === runStateEl ||
        el === statusSummaryEl ||
        el === deadlockStateEl ||
        el === modeStateEl
      );
    }

    function applyStaticTranslations(lang) {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

      document.querySelectorAll('[data-i18n]').forEach(el => {
        if (isDynamicTextElement(el)) return;
        const key = el.getAttribute('data-i18n');
        if (!key) return;
        const text = t(key, lang);
        if (el.tagName === 'TITLE') {
          document.title = text;
        } else {
          el.textContent = text;
        }
      });
    }

    function setBdiMessage(container, templateText, placeholder, value, lang) {
      const parts = templateText.split(placeholder);
      if (parts.length === 1) {
        container.textContent = templateText;
        return;
      }
      const fragment = document.createDocumentFragment();
      parts.forEach((part, idx) => {
        if (part) fragment.appendChild(document.createTextNode(part));
        if (idx < parts.length - 1) {
          if (lang === 'ar') {
            const bdi = document.createElement('bdi');
            bdi.dir = 'ltr';
            bdi.textContent = value;
            fragment.appendChild(bdi);
          } else {
            fragment.appendChild(document.createTextNode(value));
          }
        }
      });
      container.replaceChildren(fragment);
    }

    function getSpeed() {
      const val = speedInput ? Number(speedInput.value) : 1;
      return Number.isFinite(val) && val > 0 ? val : 1;
    }

    function updateSpeedDisplay() {
      if (speedValueEl) {
        speedValueEl.textContent = getSpeed() + '×';
      }
    }

    function getScenarioKey(scenario) {
      return scenario === SCENARIOS.RESOURCE_ORDERING
        ? 'scenario.ordered'
        : 'scenario.leftFirst';
    }

    function updateScenarioDescription() {
      if (!scenarioDescEl) return;
      const scenario = sim.getScenario();
      const key =
        scenario === SCENARIOS.RESOURCE_ORDERING
          ? 'scenario.orderedDescription'
          : 'scenario.leftFirstDescription';
      scenarioDescEl.setAttribute('data-i18n', key);
      scenarioDescEl.textContent = t(key, currentLang);
    }

    function syncControls(isDeadlocked) {
      if (languageSelect) languageSelect.disabled = false;
      if (scenarioSelect) scenarioSelect.disabled = false;
      if (speedInput) speedInput.disabled = false;
      if (resetBtn) resetBtn.disabled = false;

      if (startBtn) startBtn.disabled = isDeadlocked;
      if (pauseBtn) pauseBtn.disabled = isDeadlocked;
      if (stepBtn) stepBtn.disabled = isDeadlocked;
    }

    /* =============================================================
     * 5) رسم حالة المحاكاة على الواجهة (DOM Rendering)
     * ============================================================= */
    function renderPhilosophers(philosophers) {
      philosophers.forEach(p => {
        const seat = document.getElementById(p.domId);
        if (!seat) return;
        seat.dataset.state = p.state;
        seat.dataset.deadlocked = p.inDeadlock ? 'true' : 'false';

        const stateEl = seat.querySelector('.seat-state');
        if (stateEl) {
          const stateKey = 'state.' + p.state;
          stateEl.setAttribute('data-i18n', stateKey);
          stateEl.textContent = t(stateKey, currentLang);
        }
      });
    }

    function renderForks(forks) {
      forks.forEach(f => {
        const forkEl = document.getElementById(f.domId);
        if (!forkEl) return;
        forkEl.dataset.state = f.status;

        const ownerEl = forkEl.querySelector('.fork-owner');
        if (ownerEl) {
          if (f.heldByLabel) {
            ownerEl.textContent = f.heldByLabel;
            ownerEl.hidden = false;
          } else {
            ownerEl.textContent = '';
            ownerEl.hidden = true;
          }
        }

        const stateTextEl = forkEl.querySelector('.fork-state-text');
        if (stateTextEl) {
          if (f.status === 'held' && f.heldByLabel) {
            stateTextEl.setAttribute('data-i18n', 'fork.heldBy');
            setBdiMessage(
              stateTextEl,
              t('fork.heldBy', currentLang),
              '{philosopher}',
              f.heldByLabel,
              currentLang
            );
          } else if (f.status === 'held') {
            stateTextEl.setAttribute('data-i18n', 'fork.held');
            stateTextEl.textContent = t('fork.held', currentLang);
          } else {
            stateTextEl.setAttribute('data-i18n', 'fork.available');
            stateTextEl.textContent = t('fork.available', currentLang);
          }
        }
      });
    }

    function renderSystemStatus(snap) {
      const s = snap.system;
      const totalPhilosophers = snap.philosophers.length;
      const totalForks = snap.forks.length;

      if (stepCountEl) {
        stepCountEl.textContent = String(s.stepCount).padStart(2, '0');
      }
      if (availableCountEl) {
        availableCountEl.textContent = `${s.availableForks} / ${totalForks}`;
      }
      if (waitingCountEl) {
        waitingCountEl.textContent = `${s.waitingPhilosophers} / ${totalPhilosophers}`;
      }

      if (modeStateEl) {
        const modeKey = getScenarioKey(s.scenario);
        modeStateEl.setAttribute('data-i18n', modeKey);
        modeStateEl.textContent = t(modeKey, currentLang);
      }

      if (statusPanelEl) {
        statusPanelEl.dataset.deadlocked = s.isDeadlocked ? 'true' : 'false';
      }
      if (systemStatusEl) {
        systemStatusEl.dataset.deadlocked = s.isDeadlocked ? 'true' : 'false';
      }

      if (deadlockStateEl) {
        const dlKey = s.isDeadlocked ? 'status.detected' : 'status.none';
        deadlockStateEl.setAttribute('data-i18n', dlKey);
        deadlockStateEl.dataset.deadlocked = s.isDeadlocked ? 'true' : 'false';
        deadlockStateEl.textContent = t(dlKey, currentLang);
      }

      const effectiveRunState = s.isDeadlocked
        ? 'deadlocked'
        : timer !== null
          ? 'running'
          : s.stepCount === 0
            ? 'idle'
            : runState;

      if (runStateEl) {
        const badgeKey = 'status.' + effectiveRunState;
        runStateEl.setAttribute('data-i18n', badgeKey);
        runStateEl.dataset.state = effectiveRunState;
        runStateEl.textContent = t(badgeKey, currentLang);
      }

      if (statusSummaryEl) {
        if (s.isDeadlocked) {
          statusSummaryEl.setAttribute('data-i18n', 'status.circularWaitSummary');
          const summary = t('status.circularWaitSummary', currentLang);
          if (s.deadlockCycleText) {
            const frag = document.createDocumentFragment();
            frag.appendChild(document.createTextNode(summary + ' '));
            const cycleBdi = document.createElement('bdi');
            cycleBdi.dir = 'ltr';
            cycleBdi.className = 'deadlock-cycle';
            cycleBdi.textContent = `(${s.deadlockCycleText})`;
            frag.appendChild(cycleBdi);
            statusSummaryEl.replaceChildren(frag);
          } else {
            statusSummaryEl.textContent = summary;
          }
        } else if (s.stepCount === 0) {
          statusSummaryEl.setAttribute('data-i18n', 'status.initial');
          statusSummaryEl.textContent = t('status.initial', currentLang);
        } else {
          statusSummaryEl.removeAttribute('data-i18n');
          statusSummaryEl.textContent =
            currentLang === 'ar'
              ? `يأكل: ${s.eatingCount} · جائع: ${s.hungryCount} · يفكّر: ${s.thinkingCount}.`
              : `Eating: ${s.eatingCount} · Hungry: ${s.hungryCount} · Thinking: ${s.thinkingCount}.`;
        }
      }
    }

    function render(snap) {
      renderPhilosophers(snap.philosophers);
      renderForks(snap.forks);
      renderSystemStatus(snap);
      syncControls(snap.system.isDeadlocked);
    }

    /* =============================================================
     * 6) سجل الأحداث (Event Log)
     * ============================================================= */
    function createLogItem(e) {
      const li = document.createElement('li');
      li.dataset.type = e.type;
      li.dataset.tick = String(e.tick);
      li.textContent = e.message;
      return li;
    }

    function appendEvents(events) {
      if (!eventLogListEl || !events || events.length === 0) return;
      const frag = document.createDocumentFragment();
      events.forEach(e => frag.appendChild(createLogItem(e)));
      eventLogListEl.appendChild(frag);

      while (eventLogListEl.children.length > MAX_DOM_LOG_ITEMS) {
        eventLogListEl.removeChild(eventLogListEl.firstElementChild);
      }

      if (eventLogEmptyEl) {
        eventLogEmptyEl.hidden = true;
      }
      if (logBoxEl) {
        logBoxEl.scrollTop = logBoxEl.scrollHeight;
      }
    }

    function clearLog() {
      if (eventLogListEl) {
        eventLogListEl.replaceChildren();
      }
      if (eventLogEmptyEl) {
        eventLogEmptyEl.hidden = false;
      }
    }

    function rebuildLog() {
      if (!eventLogListEl) return;
      const allEvents = sim.getEvents();
      eventLogListEl.replaceChildren();
      if (allEvents.length === 0) {
        if (eventLogEmptyEl) eventLogEmptyEl.hidden = false;
        return;
      }
      appendEvents(allEvents);
    }

    /* =============================================================
     * 7) المؤقّت والتحكم في التشغيل
     * ============================================================= */
    function stopTimer() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    }

    function tick() {
      const snap = sim.step();
      if (snap.events && snap.events.length > 0) {
        appendEvents(snap.events);
      }
      if (snap.system.isDeadlocked) {
        stopTimer();
        runState = 'deadlocked';
      }
      render(snap);
    }

    function startTimer() {
      stopTimer();
      if (sim.getSystemState().isDeadlocked) return;
      runState = 'running';
      const delayMs = Math.round(1000 / getSpeed());
      timer = setInterval(tick, delayMs);
    }

    function handleStart() {
      if (sim.getSystemState().isDeadlocked) return;
      startTimer();
      render(sim.getSnapshot());
    }

    function handlePause() {
      stopTimer();
      const s = sim.getSystemState();
      runState = s.isDeadlocked ? 'deadlocked' : s.stepCount === 0 ? 'idle' : 'paused';
      render(sim.getSnapshot());
    }

    function handleStep() {
      if (sim.getSystemState().isDeadlocked) return;
      stopTimer();
      runState = 'paused';
      tick();
    }

    function handleReset() {
      stopTimer();
      runState = 'idle';
      const snap = sim.reset();
      clearLog();
      render(snap);
    }

    function handleScenarioChange() {
      if (!scenarioSelect) return;
      stopTimer();
      runState = 'idle';
      const snap = sim.setScenario(scenarioSelect.value);
      updateScenarioDescription();
      clearLog();
      render(snap);
    }

    function handleSpeedChange() {
      updateSpeedDisplay();
      if (timer !== null) {
        startTimer();
      }
    }

    function handleLanguageChange() {
      if (!languageSelect) return;
      currentLang = languageSelect.value === 'ar' ? 'ar' : 'en';
      sim.setLanguage(currentLang);
      applyStaticTranslations(currentLang);
      updateScenarioDescription();
      render(sim.getSnapshot());
      rebuildLog();
    }

    /* =============================================================
     * 8) ربط الأحداث والتهيئة الأولية
     * ============================================================= */
    if (startBtn) startBtn.addEventListener('click', handleStart);
    if (pauseBtn) pauseBtn.addEventListener('click', handlePause);
    if (stepBtn) stepBtn.addEventListener('click', handleStep);
    if (resetBtn) resetBtn.addEventListener('click', handleReset);
    if (scenarioSelect) scenarioSelect.addEventListener('change', handleScenarioChange);
    if (speedInput) {
      speedInput.addEventListener('input', handleSpeedChange);
      speedInput.addEventListener('change', handleSpeedChange);
    }
    if (languageSelect) languageSelect.addEventListener('change', handleLanguageChange);

    if (previewNoteEl) {
      previewNoteEl.hidden = true;
    }

    applyStaticTranslations(currentLang);
    updateSpeedDisplay();
    updateScenarioDescription();
    clearLog();
    render(sim.getSnapshot());

    global.DiningInteraction = {
      sim: sim,
      render: render,
      start: handleStart,
      pause: handlePause,
      step: handleStep,
      reset: handleReset,
      isRunning: function () {
        return timer !== null;
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
