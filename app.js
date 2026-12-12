/* ==========================================================================
   MWR Life — Travel Advantage | Live CBR Rates (2-decimal), Slideshow & List Editor
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_HIDDEN_KEY = 'mwrlife_hidden_slides_v1';
  const STORAGE_RATE_KEY = 'mwrlife_cbr_cache_v2';

  let state = {
    usd: 78.75,
    eur: 90.88,
    dateStr: 'актуальный курс ЦБ РФ',
    isLive: false,
    hiddenIds: new Set(),
    mode: 'edit', // 'edit' | 'slideshow'
    currentIndex: 0,
    filter: 'all', // 'all' | 'visible' | 'hidden'
    wasFullscreen: false
  };

  // Round CBR exchange rate to 2 decimal places before any calculation
  function roundRate2(val) {
    return Math.round(Number(val) * 100) / 100;
  }

  function loadHiddenSlides() {
    try {
      const raw = localStorage.getItem(STORAGE_HIDDEN_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          state.hiddenIds = new Set(arr.map(Number));
        }
      }
    } catch (e) {}
  }

  function saveHiddenSlides() {
    try {
      localStorage.setItem(STORAGE_HIDDEN_KEY, JSON.stringify(Array.from(state.hiddenIds)));
    } catch (e) {}
  }

  // Format integer rubles with non-breaking spaces: 141 240 ₽
  function formatRub(val) {
    const rounded = Math.round(val);
    return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + '\u00A0₽';
  }

  // Format 2-decimal CBR rate with comma: 82,79
  function formatRate(val) {
    return roundRate2(val).toFixed(2).replace('.', ',');
  }

  function formatCbrDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  async function fetchCbrRates() {
    try {
      const cached = localStorage.getItem(STORAGE_RATE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.usd && parsed.eur) {
          state.usd = roundRate2(parsed.usd);
          state.eur = roundRate2(parsed.eur);
          state.dateStr = parsed.dateStr || state.dateStr;
          recalculateAll();
        }
      }
    } catch (e) {}

    try {
      const resp = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      if (data && data.Valute && data.Valute.USD && data.Valute.EUR) {
        const rawUsd = data.Valute.USD.Value / (data.Valute.USD.Nominal || 1);
        const rawEur = data.Valute.EUR.Value / (data.Valute.EUR.Nominal || 1);
        const usdVal = roundRate2(rawUsd);
        const eurVal = roundRate2(rawEur);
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
    } catch (err) {}

    try {
      const resp2 = await fetch('https://www.cbr-xml-daily.ru/latest.js', { cache: 'no-store' });
      if (resp2.ok) {
        const data2 = await resp2.json();
        if (data2 && data2.rates && data2.rates.USD && data2.rates.EUR) {
          state.usd = roundRate2(1 / data2.rates.USD);
          state.eur = roundRate2(1 / data2.rates.EUR);
          state.dateStr = formatCbrDate(data2.date) || formatCbrDate(new Date().toISOString());
          state.isLive = true;
          recalculateAll();
          return;
        }
      }
    } catch (err2) {}

    state.isLive = false;
    recalculateAll();
  }

  function recalculateAll() {
    const USD = roundRate2(state.usd);
    const EUR = roundRate2(state.eur);

    const usdStr = formatRate(USD);
    const eurStr = formatRate(EUR);

    const topUsd = document.getElementById('cbr-usd-val');
    const topEur = document.getElementById('cbr-eur-val');
    const topDate = document.getElementById('cbr-date-val');
    const topDot = document.getElementById('cbr-status-dot');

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

    document.querySelectorAll('[data-calc]').forEach((el) => {
      const type = el.dataset.calc;

      if (type === 'usd') {
        const amount = parseFloat(el.dataset.amount || '0');
        el.textContent = formatRub(amount * USD);
      } else if (type === 'eur') {
        const amount = parseFloat(el.dataset.amount || '0');
        el.textContent = formatRub(amount * EUR);
      } else if (type === 'diff-rub-usd') {
        const baseRub = parseFloat(el.dataset.rub || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        el.textContent = formatRub(baseRub - Math.round(usdAmt * USD));
      } else if (type === 'total-save-rub-usd-cb') {
        const baseRub = parseFloat(el.dataset.rub || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        const cbUsd = parseFloat(el.dataset.cb || '0');
        el.textContent = formatRub((baseRub - Math.round(usdAmt * USD)) + Math.round(cbUsd * USD));
      } else if (type === 'diff-eur-usd') {
        const eurAmt = parseFloat(el.dataset.eur || '0');
        const usdAmt = parseFloat(el.dataset.usd || '0');
        el.textContent = formatRub(Math.round(eurAmt * EUR) - Math.round(usdAmt * USD));
      } else if (type === 'diff-usd-usd') {
        const usdHigh = parseFloat(el.dataset.usdHigh || '0');
        const usdLow = parseFloat(el.dataset.usdLow || '0');
        el.textContent = formatRub(Math.round(usdHigh * USD) - Math.round(usdLow * USD));
      } else if (type === 'total-save-usd-usd-cb') {
        const usdHigh = parseFloat(el.dataset.usdHigh || '0');
        const usdLow = parseFloat(el.dataset.usdLow || '0');
        const cbUsd = parseFloat(el.dataset.cb || '0');
        el.textContent = formatRub((Math.round(usdHigh * USD) - Math.round(usdLow * USD)) + Math.round(cbUsd * USD));
      }
    });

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

  function getAllSlides() {
    return Array.from(document.querySelectorAll('.slide'));
  }

  function getVisibleSlides() {
    return getAllSlides().filter((s) => !state.hiddenIds.has(Number(s.dataset.slideId)));
  }

  // Hydrate lazy images inside a slide and its immediate neighbors for instant display
  function hydrateSlideImages(slideEl) {
    if (!slideEl) return;
    slideEl.querySelectorAll('img[data-src]').forEach((img) => {
      img.src = img.dataset.src;
      img.removeAttribute('data-src');
    });
  }

  // Render Single-Row Sequential List in Edit Mode
  function renderEditorList() {
    const list = document.getElementById('slides-list');
    if (!list) return;

    const allSlides = getAllSlides();
    const visibleCount = allSlides.length - state.hiddenIds.size;

    const countEl = document.getElementById('active-slides-count');
    if (countEl) {
      countEl.textContent = `Активно слайдов: ${visibleCount} из ${allSlides.length}`;
    }

    list.innerHTML = '';

    allSlides.forEach((slideEl) => {
      const id = Number(slideEl.dataset.slideId);
      const title = slideEl.dataset.title || `Слайд ${id}`;
      const category = slideEl.dataset.category || 'Слайд';
      const thumb = slideEl.dataset.thumb || 'images/image1.jpg';
      const hasCalc = slideEl.dataset.hasCalc === 'true';
      const isHidden = state.hiddenIds.has(id);

      if (state.filter === 'visible' && isHidden) return;
      if (state.filter === 'hidden' && !isHidden) return;

      const row = document.createElement('div');
      row.className = `slide-row${isHidden ? ' is-hidden' : ''}`;

      row.innerHTML = `
        <div class="row-num">#${String(id).padStart(2, '0')}</div>
        <div class="row-thumb" data-jump-id="${id}" title="Открыть слайд #${id}">
          <img src="${thumb}" alt="" loading="lazy" decoding="async">
        </div>
        <div class="row-info" data-jump-id="${id}">
          <div class="row-title">${title}</div>
          <div class="row-meta">
            <span class="badge-tag ${hasCalc ? 'calc' : ''}">${hasCalc ? '💱 Авто-курс ЦБ' : category}</span>
          </div>
        </div>
        <label class="toggle-label" title="Показать или скрыть слайд в режиме слайд-шоу">
          <input type="checkbox" ${!isHidden ? 'checked' : ''} data-toggle-id="${id}">
          <span class="toggle-track"></span>
          <span class="toggle-state-text">${!isHidden ? 'Показан' : 'Скрыт'}</span>
        </label>
        <button type="button" class="btn-open-slide" data-jump-id="${id}">Открыть →</button>
      `;

      list.appendChild(row);
    });
  }

  function toggleSlideVisibility(id, makeVisible) {
    if (makeVisible) {
      state.hiddenIds.delete(id);
    } else {
      state.hiddenIds.add(id);
    }
    saveHiddenSlides();
    renderEditorList();
  }

  function startSlideshow(startSlideId = null) {
    const visibleSlides = getVisibleSlides();
    if (visibleSlides.length === 0) {
      alert('Все слайды сейчас скрыты. Включите хотя бы один слайд в списке.');
      return;
    }

    state.wasFullscreen = false;
    const docEl = document.documentElement;
    if (docEl.requestFullscreen && !document.fullscreenElement) {
      docEl.requestFullscreen().then(() => {
        state.wasFullscreen = true;
      }).catch(() => {});
    }

    let targetIdx = 0;
    if (startSlideId !== null) {
      if (state.hiddenIds.has(startSlideId)) {
        state.hiddenIds.delete(startSlideId);
        saveHiddenSlides();
        renderEditorList();
      }
      const updatedVisible = getVisibleSlides();
      const found = updatedVisible.findIndex((s) => Number(s.dataset.slideId) === startSlideId);
      if (found !== -1) targetIdx = found;
    }

    state.mode = 'slideshow';
    state.currentIndex = targetIdx;

    document.documentElement.classList.add('slideshow-open');
    document.body.classList.add('slideshow-open');

    const stage = document.getElementById('slideshow-stage');
    if (stage) stage.classList.add('active');

    renderActiveSlide();
  }

  function exitSlideshow() {
    if (state.mode !== 'slideshow') return;
    state.mode = 'edit';

    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }

    document.documentElement.classList.remove('slideshow-open');
    document.body.classList.remove('slideshow-open');

    const stage = document.getElementById('slideshow-stage');
    if (stage) stage.classList.remove('active');

    getAllSlides().forEach((s) => s.classList.remove('current'));
    renderEditorList();
  }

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
    hydrateSlideImages(activeSlide);
    hydrateSlideImages(visibleSlides[state.currentIndex + 1]);
    hydrateSlideImages(visibleSlides[state.currentIndex - 1]);
    activeSlide.classList.add('current');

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
  }

  function prevSlide() {
    if (state.currentIndex > 0) {
      state.currentIndex--;
      renderActiveSlide();
    }
  }

  function bindEvents() {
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

    const btnShowAll = document.getElementById('btn-show-all');
    if (btnShowAll) {
      btnShowAll.addEventListener('click', () => {
        state.hiddenIds.clear();
        saveHiddenSlides();
        renderEditorList();
      });
    }

    const btnHideAll = document.getElementById('btn-hide-all');
    if (btnHideAll) {
      btnHideAll.addEventListener('click', () => {
        getAllSlides().forEach((s) => state.hiddenIds.add(Number(s.dataset.slideId)));
        saveHiddenSlides();
        renderEditorList();
      });
    }

    const btnResetDefault = document.getElementById('btn-reset-default');
    if (btnResetDefault) {
      btnResetDefault.addEventListener('click', () => {
        state.hiddenIds.clear();
        state.filter = 'all';
        document.querySelectorAll('[data-filter]').forEach((b) => {
          b.classList.toggle('active', b.dataset.filter === 'all');
        });
        saveHiddenSlides();
        renderEditorList();
      });
    }

    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderEditorList();
      });
    });

    const list = document.getElementById('slides-list');
    if (list) {
      list.addEventListener('change', (e) => {
        const toggle = e.target.closest('[data-toggle-id]');
        if (toggle) {
          toggleSlideVisibility(Number(toggle.dataset.toggleId), toggle.checked);
        }
      });

      list.addEventListener('click', (e) => {
        if (e.target.closest('.toggle-label')) return;
        const jumpBtn = e.target.closest('[data-jump-id]');
        if (jumpBtn) {
          startSlideshow(Number(jumpBtn.dataset.jumpId));
        }
      });
    }

    const viewport = document.getElementById('slide-viewport');
    if (viewport) {
      viewport.addEventListener('click', (e) => {
        if (state.mode !== 'slideshow') return;
        if (e.target.closest('button, a')) return;
        if (e.clientX < window.innerWidth * 0.25) {
          prevSlide();
        } else {
          nextSlide();
        }
      });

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
        exitSlideshow();
      }
    });

    // When browser exits fullscreen via Esc, automatically return to Edit mode
    document.addEventListener('fullscreenchange', () => {
      if (state.mode === 'slideshow' && state.wasFullscreen && !document.fullscreenElement) {
        exitSlideshow();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    loadHiddenSlides();
    recalculateAll();
    renderEditorList();
    bindEvents();
    fetchCbrRates();
  });
})();
