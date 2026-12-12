/* ==========================================================================
   MWR Life — Travel Advantage | Live CBR Rates, Slideshow & Editor Engine
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_HIDDEN_KEY = 'mwrlife_hidden_slides_v1';
  const STORAGE_RATE_KEY = 'mwrlife_cbr_cache_v1';

  // Fallback rates if user is completely offline on first visit
  let state = {
    usd: 78.75,
    eur: 90.88,
    dateStr: 'актуальный курс ЦБ РФ',
    isLive: false,
    hiddenIds: new Set(),
    mode: 'edit', // 'edit' | 'slideshow'
    currentIndex: 0,
    filter: 'all' // 'all' | 'visible' | 'hidden'
  };

  // Load persisted per-user slide visibility from localStorage
  function loadHiddenSlides() {
    try {
      const raw = localStorage.getItem(STORAGE_HIDDEN_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          state.hiddenIds = new Set(arr.map(Number));
        }
      }
    } catch (e) {
      console.warn('Could not read saved slide preferences:', e);
    }
  }

  function saveHiddenSlides() {
    try {
      localStorage.setItem(STORAGE_HIDDEN_KEY, JSON.stringify(Array.from(state.hiddenIds)));
    } catch (e) {
      console.warn('Could not save slide preferences:', e);
    }
  }

  // Format integer rubles with Russian non-breaking spaces: 134 348 ₽
  function formatRub(val) {
    const rounded = Math.round(val);
    return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + '\u00A0₽';
  }

  // Format exact CBR rate with comma: 78,75
  function formatRate(val) {
    return Number(val).toFixed(4).replace(/\.?0+$/, '').replace('.', ',');
  }

  // Format ISO date from CBR API to DD.MM.YYYY
  function formatCbrDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  // Fetch official Central Bank of Russia daily rates
  async function fetchCbrRates() {
    // First load cached rate if available so UI updates instantaneously
    try {
      const cached = localStorage.getItem(STORAGE_RATE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.usd && parsed.eur) {
          state.usd = Number(parsed.usd);
          state.eur = Number(parsed.eur);
          state.dateStr = parsed.dateStr || state.dateStr;
          recalculateAll();
        }
      }
    } catch (e) {}

    // Fetch fresh daily bulletin from official CBR JSON mirror
    try {
      const resp = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      if (data && data.Valute && data.Valute.USD && data.Valute.EUR) {
        const usdVal = data.Valute.USD.Value / (data.Valute.USD.Nominal || 1);
        const eurVal = data.Valute.EUR.Value / (data.Valute.EUR.Nominal || 1);
        const formattedDate = formatCbrDate(data.Date) || formatCbrDate(new Date().toISOString());

        state.usd = usdVal;
        state.eur = eurVal;
        state.dateStr = formattedDate;
        state.isLive = true;

        localStorage.setItem(STORAGE_RATE_KEY, JSON.stringify({
          usd: usdVal,
          eur: eurVal,
          dateStr: formattedDate
        }));

        recalculateAll();
        return;
      }
    } catch (err) {
      console.warn('Primary CBR endpoint unavailable, trying backup:', err);
    }

    // Secondary endpoint fallback
    try {
      const resp2 = await fetch('https://www.cbr-xml-daily.ru/latest.js', { cache: 'no-store' });
      if (resp2.ok) {
        const data2 = await resp2.json();
        if (data2 && data2.rates && data2.rates.USD && data2.rates.EUR) {
          state.usd = 1 / data2.rates.USD;
          state.eur = 1 / data2.rates.EUR;
          state.dateStr = formatCbrDate(data2.date) || formatCbrDate(new Date().toISOString());
          state.isLive = true;
          recalculateAll();
          return;
        }
      }
    } catch (err2) {
      console.warn('Backup CBR endpoint unavailable, using cached/default rates.');
    }

    state.isLive = false;
    recalculateAll();
  }

  // Recalculate all dynamic currency fields across all 42 slides
  function recalculateAll() {
    const USD = state.usd;
    const EUR = state.eur;

    // Update topbar & HUD rate displays
    const usdStr = formatRate(USD);
    const eurStr = formatRate(EUR);

    const topUsd = document.getElementById('cbr-usd-val');
    const topEur = document.getElementById('cbr-eur-val');
    const topDate = document.getElementById('cbr-date-val');
    const topDot = document.getElementById('cbr-status-dot');
    const hudRate = document.getElementById('hud-rate-val');

    if (topUsd) topUsd.textContent = `${usdStr} ₽`;
    if (topEur) topEur.textContent = `${eurStr} ₽`;
    if (topDate) {
      topDate.textContent = state.isLive
        ? `ЦБ РФ на ${state.dateStr}`
        : `Резервный курс (${state.dateStr})`;
    }
    if (topDot) {
      topDot.classList.toggle('offline', !state.isLive);
    }
    if (hudRate) {
      hudRate.textContent = `ЦБ РФ: 1$ = ${usdStr}₽ · 1€ = ${eurStr}₽`;
    }

    // Update every [data-calc] element using exact CBR daily rate & integer rounding
    document.querySelectorAll('[data-calc]').forEach((el) => {
      const type = el.dataset.calc;

      if (type === 'usd') {
        const amount = parseFloat(el.dataset.amount || '0');
        el.textContent = formatRub(amount * USD);
      } else if (type === 'eur') {
        const amount = parseFloat(el.dataset.amount || '0');
        el.textContent = formatRub(amount * EUR);
      } else if (type === 'diff-rub-usd') {
        // Fixed RUB price minus (USD * rate)
        const baseRub = parseFloat(el.dataset.rub || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        const diff = baseRub - Math.round(usdAmt * USD);
        el.textContent = formatRub(diff);
      } else if (type === 'total-save-rub-usd-cb') {
        // (Base RUB - round(USD * rate)) + round(CashbackUSD * rate)
        const baseRub = parseFloat(el.dataset.rub || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        const cbUsd = parseFloat(el.dataset.cb || '0');
        const total = (baseRub - Math.round(usdAmt * USD)) + Math.round(cbUsd * USD);
        el.textContent = formatRub(total);
      } else if (type === 'diff-eur-usd') {
        // round(EUR * eurRate) - round(USD * usdRate)
        const eurAmt = parseFloat(el.dataset.eur || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        const diff = Math.round(eurAmt * EUR) - Math.round(usdAmt * USD);
        el.textContent = formatRub(diff);
      } else if (type === 'diff-usd-usd') {
        // round(USD1 * usdRate) - round(USD2 * usdRate)
        const usdHigh = parseFloat(el.dataset.usdHigh || '0');
        const usdLow = parseFloat(el.dataset.usdLow || '0');
        const diff = Math.round(usdHigh * USD) - Math.round(usdLow * USD);
        el.textContent = formatRub(diff);
      }
    });

    // Update dynamic CBR footnotes on slides
    document.querySelectorAll('[data-rate-note]').forEach((el) => {
      const kind = el.dataset.rateNote;
      const datePart = state.dateStr && state.dateStr.includes('.') ? ` на ${state.dateStr}` : '';
      if (kind === 'usd') {
        el.textContent = `*Все расчеты по актуальному курсу ЦБ РФ${datePart}: 1$ = ${usdStr}₽ (итоговые суммы округлены до целого рубля)`;
      } else if (kind === 'eur-usd') {
        el.textContent = `*Все расчеты по актуальному курсу ЦБ РФ${datePart}: 1€ = ${eurStr}₽, 1$ = ${usdStr}₽ (итоговые суммы округлены до целого рубля)`;
      }
    });
  }

  // Get list of all slide DOM elements
  function getAllSlides() {
    return Array.from(document.querySelectorAll('.slide'));
  }

  // Get only slides not hidden by the current user
  function getVisibleSlides() {
    return getAllSlides().filter((s) => !state.hiddenIds.has(Number(s.dataset.slideId)));
  }

  // Build / Refresh Editor Grid
  function renderEditorGrid() {
    const grid = document.getElementById('slides-grid');
    if (!grid) return;

    const allSlides = getAllSlides();
    const visibleCount = allSlides.length - state.hiddenIds.size;

    const countEl = document.getElementById('active-slides-count');
    if (countEl) {
      countEl.textContent = `Активно слайдов: ${visibleCount} из ${allSlides.length}`;
    }

    grid.innerHTML = '';

    allSlides.forEach((slideEl) => {
      const id = Number(slideEl.dataset.slideId);
      const title = slideEl.dataset.title || `Слайд ${id}`;
      const category = slideEl.dataset.category || 'Слайд';
      const thumb = slideEl.dataset.thumb || 'images/image1.png';
      const hasCalc = slideEl.dataset.hasCalc === 'true';
      const isHidden = state.hiddenIds.has(id);

      if (state.filter === 'visible' && isHidden) return;
      if (state.filter === 'hidden' && !isHidden) return;

      const card = document.createElement('div');
      card.className = `grid-card${isHidden ? ' is-hidden' : ''}`;

      card.innerHTML = `
        <div class="grid-thumb" data-jump-id="${id}" title="Нажмите, чтобы открыть этот слайд">
          <img src="${thumb}" alt="${title}" loading="lazy">
          <div class="grid-thumb-overlay">
            <div class="grid-badges">
              <span class="badge-num">#${String(id).padStart(2, '0')}</span>
              <span class="badge-tag ${hasCalc ? 'calc' : ''}">${hasCalc ? '💱 Авто-курс ЦБ' : category}</span>
            </div>
            <div class="grid-thumb-title">${title}</div>
          </div>
        </div>
        <div class="grid-body">
          <label class="toggle-label">
            <input type="checkbox" ${!isHidden ? 'checked' : ''} data-toggle-id="${id}">
            <span class="toggle-track"></span>
            <span class="toggle-state-text">${!isHidden ? 'Показан' : 'Скрыт'}</span>
          </label>
          <button type="button" class="btn-open-slide" data-jump-id="${id}">Открыть →</button>
        </div>
      `;

      grid.appendChild(card);
    });
  }

  // Toggle single slide visibility
  function toggleSlideVisibility(id, makeVisible) {
    if (makeVisible) {
      state.hiddenIds.delete(id);
    } else {
      state.hiddenIds.add(id);
    }
    saveHiddenSlides();
    renderEditorGrid();
  }

  // Enter Slideshow Mode (Fullscreen + 1 slide per window)
  function startSlideshow(startSlideId = null) {
    const visibleSlides = getVisibleSlides();
    if (visibleSlides.length === 0) {
      alert('Все слайды сейчас скрыты. Включите хотя бы один слайд в режиме редактирования.');
      return;
    }

    // Request browser Fullscreen API over all windows
    const docEl = document.documentElement;
    if (docEl.requestFullscreen && !document.fullscreenElement) {
      docEl.requestFullscreen().catch(() => {
        // Fallback: CSS fixed 100vw x 100vh overlay still covers full window cleanly
      });
    }

    let targetIdx = 0;
    if (startSlideId !== null) {
      // Ensure the requested slide is visible if user clicked "Открыть" on it
      if (state.hiddenIds.has(startSlideId)) {
        state.hiddenIds.delete(startSlideId);
        saveHiddenSlides();
        renderEditorGrid();
      }
      const updatedVisible = getVisibleSlides();
      const found = updatedVisible.findIndex((s) => Number(s.dataset.slideId) === startSlideId);
      if (found !== -1) targetIdx = found;
    }

    state.mode = 'slideshow';
    state.currentIndex = targetIdx;

    const stage = document.getElementById('slideshow-stage');
    if (stage) stage.classList.add('active');
    document.body.style.overflow = 'hidden';

    renderActiveSlide();
    resetHudTimer();
  }

  // Exit Slideshow Mode back to Edit Mode
  function exitSlideshow() {
    state.mode = 'edit';

    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }

    const stage = document.getElementById('slideshow-stage');
    if (stage) stage.classList.remove('active');
    document.body.style.overflow = '';

    getAllSlides().forEach((s) => s.classList.remove('current'));
    renderEditorGrid();
  }

  // Render strictly 1 slide in Slideshow Mode
  function renderActiveSlide() {
    const visibleSlides = getVisibleSlides();
    if (visibleSlides.length === 0) {
      exitSlideshow();
      return;
    }

    if (state.currentIndex < 0) state.currentIndex = 0;
    if (state.currentIndex >= visibleSlides.length) state.currentIndex = visibleSlides.length - 1;

    getAllSlides().forEach((s) => s.classList.remove('current'));
    const activeSlide = visibleSlides[state.currentIndex];
    activeSlide.classList.add('current');

    const counterEl = document.getElementById('hud-counter');
    if (counterEl) {
      counterEl.textContent = `${state.currentIndex + 1} / ${visibleSlides.length}`;
    }

    const progressEl = document.getElementById('hud-progress');
    if (progressEl) {
      const pct = ((state.currentIndex + 1) / visibleSlides.length) * 100;
      progressEl.style.width = `${pct}%`;
    }
  }

  function nextSlide() {
    const visibleSlides = getVisibleSlides();
    if (state.currentIndex < visibleSlides.length - 1) {
      state.currentIndex++;
      renderActiveSlide();
    }
    resetHudTimer();
  }

  function prevSlide() {
    if (state.currentIndex > 0) {
      state.currentIndex--;
      renderActiveSlide();
    }
    resetHudTimer();
  }

  // Auto-fade HUD during presentation
  let hudTimeout = null;
  function resetHudTimer() {
    const hud = document.getElementById('slideshow-hud');
    if (!hud) return;
    hud.classList.remove('hud-hidden');
    clearTimeout(hudTimeout);
    hudTimeout = setTimeout(() => {
      if (state.mode === 'slideshow') {
        hud.classList.add('hud-hidden');
      }
    }, 3200);
  }

  // Event Listeners Setup
  function bindEvents() {
    // Topbar buttons
    const btnStartPlay = document.getElementById('btn-start-slideshow');
    if (btnStartPlay) {
      btnStartPlay.addEventListener('click', () => startSlideshow(null));
    }

    const btnRefreshRate = document.getElementById('btn-refresh-cbr');
    if (btnRefreshRate) {
      btnRefreshRate.addEventListener('click', () => {
        btnRefreshRate.textContent = '⏳...';
        fetchCbrRates().finally(() => {
          btnRefreshRate.textContent = '↻ Обновить';
        });
      });
    }

    // Bulk visibility buttons
    const btnShowAll = document.getElementById('btn-show-all');
    if (btnShowAll) {
      btnShowAll.addEventListener('click', () => {
        state.hiddenIds.clear();
        saveHiddenSlides();
        renderEditorGrid();
      });
    }

    const btnHideAll = document.getElementById('btn-hide-all');
    if (btnHideAll) {
      btnHideAll.addEventListener('click', () => {
        getAllSlides().forEach((s) => state.hiddenIds.add(Number(s.dataset.slideId)));
        saveHiddenSlides();
        renderEditorGrid();
      });
    }

    const btnResetDefault = document.getElementById('btn-reset-default');
    if (btnResetDefault) {
      btnResetDefault.addEventListener('click', () => {
        state.hiddenIds.clear();
        state.filter = 'all';
        saveHiddenSlides();
        renderEditorGrid();
      });
    }

    // Filter buttons
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderEditorGrid();
      });
    });

    // Grid delegation (toggle switch + open slide)
    const grid = document.getElementById('slides-grid');
    if (grid) {
      grid.addEventListener('change', (e) => {
        const toggle = e.target.closest('[data-toggle-id]');
        if (toggle) {
          const id = Number(toggle.dataset.toggleId);
          toggleSlideVisibility(id, toggle.checked);
        }
      });

      grid.addEventListener('click', (e) => {
        const jumpBtn = e.target.closest('[data-jump-id]');
        if (jumpBtn) {
          const id = Number(jumpBtn.dataset.jumpId);
          startSlideshow(id);
        }
      });
    }

    // Slideshow HUD controls
    const hudPrev = document.getElementById('hud-prev');
    const hudNext = document.getElementById('hud-next');
    const hudExit = document.getElementById('hud-exit');
    const hudFs = document.getElementById('hud-fullscreen');

    if (hudPrev) hudPrev.addEventListener('click', (e) => { e.stopPropagation(); prevSlide(); });
    if (hudNext) hudNext.addEventListener('click', (e) => { e.stopPropagation(); nextSlide(); });
    if (hudExit) hudExit.addEventListener('click', (e) => { e.stopPropagation(); exitSlideshow(); });
    if (hudFs) {
      hudFs.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      });
    }

    // Click on slide viewport to advance (unless clicking buttons/links/HUD)
    const viewport = document.getElementById('slide-viewport');
    if (viewport) {
      viewport.addEventListener('click', (e) => {
        if (state.mode !== 'slideshow') return;
        if (e.target.closest('button, a, .slideshow-hud')) return;
        const clickX = e.clientX;
        if (clickX < window.innerWidth * 0.25) {
          prevSlide();
        } else {
          nextSlide();
        }
      });

      viewport.addEventListener('mousemove', resetHudTimer);

      // Mobile / Tablet Touch Swipe
      let touchStartX = 0;
      viewport.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
      }, { passive: true });

      viewport.addEventListener('touchend', (e) => {
        if (state.mode !== 'slideshow') return;
        const diffX = e.changedTouches[0].screenX - touchStartX;
        if (Math.abs(diffX) > 45) {
          if (diffX < 0) nextSlide();
          else prevSlide();
        }
      }, { passive: true });
    }

    // Keyboard navigation in Slideshow Mode
    document.addEventListener('keydown', (e) => {
      if (state.mode !== 'slideshow') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        nextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prevSlide();
      } else if (e.key === 'Home') {
        e.preventDefault();
        state.currentIndex = 0;
        renderActiveSlide();
      } else if (e.key === 'End') {
        e.preventDefault();
        state.currentIndex = getVisibleSlides().length - 1;
        renderActiveSlide();
      } else if (e.key === 'Escape') {
        // Exit slideshow cleanly when pressing Escape
        exitSlideshow();
      }
    });
  }

  // Initialize App
  document.addEventListener('DOMContentLoaded', () => {
    loadHiddenSlides();
    recalculateAll();
    renderEditorGrid();
    bindEvents();
    fetchCbrRates();
  });
})();
