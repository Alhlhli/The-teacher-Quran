'use strict';

function createReading(app) {
  const { dom, state, SURAHS } = app.model;
  const horizontal = () => state.pageDirection === 'horizontal';
  const fonts = new Map();
  let observer, targetPage, current;

  function loadTajweedFont(page) {
    if (fonts.has(page)) return fonts.get(page);
    const file = 'p' + page + '.woff2';
    const local = page === 1 || page >= 582 ? 'url("Assets/Fonts/tajweed/' + file + '"),' : '';
    const cdn = 'https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/';
    const face = new FontFace('tajweed_page_' + page, local + 'url("' + cdn + file + '")');
    const task = face.load().then(font => {
      document.fonts.add(font);
      return font.family;
    }).catch(error => {
      fonts.delete(page);
      throw error;
    });
    fonts.set(page, task);
    return task;
  }

  // Measure each font at the real page width. Never wrap, truncate or reorder words.
  function fit(box) {
    if (!box.clientWidth) return;
    const sizes = [];
    for (const line of box.querySelectorAll('.mushaf-line:not(.line-surah_header,.line-bismillah)')) {
      const children = [...line.children].filter(el => !el.hidden);
      const spanWidth = children.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0);
      const style = getComputedStyle(line);
      const space = (parseFloat(style.columnGap) || 0) * Math.max(0, children.length - 1);
      const available = line.clientWidth - parseFloat(style.paddingRight) - parseFloat(style.paddingLeft);
      const previous = Number(line.style.getPropertyValue('--fit')) || 1;
      if (spanWidth > 0) sizes.push([line, Math.min(1, previous * (available - 3) / (spanWidth + space))]);
    }
    for (const [line, value] of sizes) line.style.setProperty('--fit', value.toFixed(4));
  }

  async function colorPage(box) {
    if (box.dataset.color) return;
    const page = Number(box.dataset.page);
    box.dataset.color = 'pending';
    const retry = box.querySelector('.font-retry');
    try {
      const family = await loadTajweedFont(page);
      if (!box.isConnected) return;
      // V4 uses the V2 per-page glyph sequence. Pause marks can share a word.
      const extra = window.TAJWEED_EXTRA[page];
      let index = 0, code = 0xfc41, mark = 0;
      for (const line of box.querySelectorAll('.mushaf-line:not(.line-surah_header,.line-bismillah)')) {
        line.classList.add('line-tajweed');
        for (const el of line.children) {
          if (el.hasAttribute('data-sajda')) {
            el.hidden = true; // already encoded in the preceding colored glyph
            continue;
          }
          let glyph = String.fromCodePoint(code++);
          while (extra[mark] === index) {
            glyph += String.fromCodePoint(code++);
            mark++;
          }
          el.textContent = glyph;
          el.style.fontFamily = family;
          index++;
        }
      }
      box.dataset.color = 'ready';
      retry?.remove();
      fit(box);
    } catch {
      if (!box.isConnected) return;
      delete box.dataset.color;
      if (!retry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'font-retry page-nav-btn';
        button.textContent = state.lang === 'ar' ? 'تعذّر تلوين الصفحة • إعادة المحاولة' : 'Color font unavailable • Retry';
        button.addEventListener('click', () => colorPage(box));
        box.prepend(button);
      }
    }
  }

  function prefetch(page) {
    if (state.quranFont === 'tajweed' && page >= 1 && page <= 604 && navigator.onLine) {
      loadTajweedFont(page).catch(() => {}); // The visible page provides retry and fallback.
    }
  }

  function prepare(box) {
    fit(box);
    if (state.quranFont === 'tajweed') colorPage(box);
  }

  function reveal(box) {
    if (!box || box === current) return;
    current?.classList.remove('current-page');
    current = box;
    box.classList.add('current-page');
    state.currentMushafPage = Number(box.dataset.page);
    if (horizontal()) {
      dom.mushafPanelBody.scrollTop = 0;
      dom.contentMushafText.scrollLeft = 0;
      prepare(box);
      if (!navigator.connection?.saveData) prefetch(state.currentMushafPage + 1);
    }
  }

  function goTo(page, manual = true) {
    if (page < 1 || page > 604) return;
    const root = dom.quranVersesContainer;
    const box = root.querySelector('[data-page="' + page + '"]');
    if (manual && state.currentSurahNumber) app.mushaf.setFollowPlayback(false);
    if (!box) {
      const surah = SURAHS.find(s => s.startPage <= page && s.endPage >= page);
      if (surah) {
        targetPage = page;
        app.mushaf.loadSurahInMushaf(surah.number);
      }
      return;
    }
    reveal(box);
    if (!horizontal()) {
      const panel = dom.mushafPanelBody;
      panel.scrollBy({top: box.getBoundingClientRect().top - panel.getBoundingClientRect().top - 4});
    }
  }

  function header(head, page) {
    for (const delta of [-1, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.disabled = page + delta < 1 || page + delta > 604;
      button.setAttribute('aria-label', delta < 0 ? 'الصفحة السابقة' : 'الصفحة التالية');
      button.textContent = delta < 0 ? '›' : '‹';
      button.addEventListener('click', () => goTo(page + delta));
      if (delta < 0) head.prepend(button);
      else head.append(button);
    }
  }

  function rendered() {
    const root = dom.quranVersesContainer;
    const boxes = root.querySelectorAll('.mushaf-real-page');
    observer.disconnect();
    current = null;
    if (!boxes.length) { targetPage = null; return; }
    const page = targetPage || state.currentMushafPage;
    const chosen = root.querySelector('[data-page="' + page + '"]') || boxes[0];
    reveal(chosen);
    if (targetPage && !horizontal()) goTo(Number(chosen.dataset.page), false);
    targetPage = null;
    for (const box of boxes) observer.observe(box);
    if (!horizontal()) {
      if (chosen.classList.contains('unicode-page')) for (const box of boxes) fit(box);
      prepare(chosen);
    }
  }

  function layout() {
    const root = dom.quranVersesContainer;
    const single = horizontal();
    if (single && !root.classList.contains('single-page') && !root.querySelector('.word-active')) {
      const top = dom.mushafPanelBody.getBoundingClientRect().top;
      const visible = [...root.querySelectorAll('.mushaf-real-page')].find(box => box.getBoundingClientRect().bottom > top + 40);
      if (visible) reveal(visible);
    }
    root.classList.toggle('single-page', single);
    root.classList.toggle('no-frame', !state.pageFrame);
    root.classList.toggle('no-title', !state.showPageTitle);
    dom.selPageDirection.value = state.pageDirection;
    dom.chkPageTitle.checked = state.showPageTitle;
    dom.chkPageFrame.checked = state.pageFrame;
    dom.btnReadingDirection.textContent = state.lang === 'ar' ? (single ? '↔ أفقي' : '↕ رأسي')
      : single ? '↔ Horizontal' : '↕ Vertical';
  }

  function init() {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting && entry.target.isConnected) prepare(entry.target);
    }, {root: dom.mushafPanelBody, rootMargin: '320px 0px'});
    layout();
    document.addEventListener('quran:langchange', layout);
    function setDirection(direction) {
      state.pageDirection = direction;
      localStorage.setItem('quran_page_direction', direction);
      layout();
      if (current?.isConnected) {
        if (horizontal()) {
          dom.mushafPanelBody.scrollTop = 0;
          prepare(current);
        } else goTo(Number(current.dataset.page), false);
      }
    }
    dom.selPageDirection.addEventListener('change', e => setDirection(e.target.value));
    dom.btnReadingDirection.addEventListener('click', () => setDirection(horizontal() ? 'vertical' : 'horizontal'));
    for (const [control, field, key] of [[dom.chkPageFrame, 'pageFrame', 'quran_page_frame'],
      [dom.chkPageTitle, 'showPageTitle', 'quran_page_title']]) {
      control.addEventListener('change', () => {
        state[field] = control.checked;
        localStorage.setItem(key, String(control.checked));
        layout();
      });
    }
    let start, atTop, atBottom;
    const panel = dom.mushafPanelBody;
    panel.addEventListener('touchstart', event => {
      atTop = panel.scrollTop <= 1;
      atBottom = panel.scrollHeight - panel.scrollTop - panel.clientHeight <= 2;
      start = event.touches.length === 1 && !event.target.closest('input,select,button') ? event.touches[0] : null;
    }, {passive:true});
    panel.addEventListener('touchend', event => {
      if (!start || event.touches.length) return;
      const x = event.changedTouches[0].clientX - start.clientX;
      const y = event.changedTouches[0].clientY - start.clientY;
      start = null;
      const delta = horizontal() ? x : -y;
      if (Math.abs(delta) < Math.max(55, 1.5 * Math.abs(horizontal() ? y : x))) return;
      if (state.currentMushafTab === 'image' && state.mushafZoom <= 100) {
        if (!horizontal() && !(delta > 0 ? atBottom : atTop)) return;
        app.mushaf.changeMushafPage(Math.sign(delta));
      } else if (state.currentMushafTab === 'text' && current?.isConnected) {
        if (horizontal()) {
          if (state.quranFontScale <= 100) goTo(Number(current.dataset.page) + Math.sign(delta));
        } else if (delta > 0 ? atBottom : atTop) {
          const edge = delta > 0 ? dom.quranVersesContainer.lastElementChild : dom.quranVersesContainer.firstElementChild;
          if (edge?.dataset.page) goTo(Number(edge.dataset.page) + Math.sign(delta));
        }
      }
    }, {passive:true});
    window.addEventListener('online', () => {
      for (const retry of dom.quranVersesContainer.querySelectorAll('.font-retry')) colorPage(retry.parentElement);
    });
  }
  return { init, rendered, header, reveal, prefetch };
}
