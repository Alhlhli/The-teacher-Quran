'use strict';

function createReading(app) {
  const { dom, state, SURAHS } = app.model;
  const horizontal = () => state.pageDirection === 'horizontal';
  const fonts = new Map();
  let observer, targetPage, current;

  let root, panel, fitButton;
  let fitHeight = localStorage.getItem('quran_fit_height') === 'true';
  const paged = () => fitHeight || horizontal();

  // Keep the printed proportions. Measure the taller leaf before scaling a spread.
  function resizePage() {
    if (!fitHeight || !current?.isConnected || !panel.clientHeight || !dom.contentMushafText.clientWidth) return;
    const css = getComputedStyle(panel);
    const top = root.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
    const available = panel.clientHeight - top - parseFloat(css.paddingBottom) - 4;
    const width = Math.min(dom.contentMushafText.clientWidth, spread() ? 1528 : 760);
    root.style.setProperty('--fit-width', width + 'px');
    if (root.offsetHeight && available > 0) {
      root.style.setProperty('--fit-height', Math.min(1, available / root.offsetHeight));
    }
  }

  function setFitHeight(enabled) {
    if (fitHeight === enabled) return;
    const anchor = visiblePage();
    if (anchor?.isConnected) reveal(anchor);
    fitHeight = enabled;
    localStorage.setItem('quran_fit_height', String(enabled));
    layout();
    if (current?.isConnected) {
      panel.scrollTop = dom.contentMushafText.scrollLeft = 0;
      if (!paged()) goTo(Number(current.dataset.page), false);
      else prepare(current);
    }
  }

  const modes = ['one', 'two', 'auto'];
  const savedMode = localStorage.getItem('quran_page_layout');
  let mode = modes.includes(savedMode) ? savedMode : 'auto';
  const landscape = matchMedia('(orientation: landscape)');
  const spread = () => root.classList.contains('two-pages');
  const firstOfPair = page => page % 2 ? page : page - 1;
  const step = (page, delta) => spread() ? firstOfPair(page) + delta * 2 : page + delta;

  function updateFullButton() {
    const full = app.ui.isMobileView() ? dom.btnFocusPage.getAttribute('aria-pressed') === 'true'
      : dom.mushafSidePanel.classList.contains('maximized');
    dom.btnReadingFull.setAttribute('aria-pressed', String(full));
    dom.btnReadingFull.textContent = full ? (state.lang === 'ar' ? 'استعادة' : '↙')
      : state.lang === 'ar' ? '⛶ كامل' : state.lang === 'fr' ? 'Plein' : 'Full';
  }

  function visiblePage() {
    if (paged() || !current?.isConnected || !panel.clientHeight) return current;
    const top = panel.getBoundingClientRect().top + 36;
    const active = root.querySelector('.word-active');
    if (active && active.getBoundingClientRect().bottom > top &&
        active.getBoundingClientRect().top < top + panel.clientHeight) return active.closest('.mushaf-real-page');
    return [...root.children].find(box => box.dataset.page && box.getBoundingClientRect().bottom > top) || current;
  }

  function updateLayout() {
    updateFullButton();
    for (const button of dom.mushafFontControls.querySelectorAll('[data-pages]')) {
      button.setAttribute('aria-pressed', String(button.dataset.pages === mode));
      button.textContent = (state.lang === 'ar' ? ['صفحة','صفحتان','تلقائي']
        : state.lang === 'fr' ? ['1 page','2 pages','Auto'] : ['1 page','2 pages','Auto'])[modes.indexOf(button.dataset.pages)];
    }
    const width = panel.clientWidth;
    if (!width) return;
    const next = mode === 'two' || (mode === 'auto' && landscape.matches && width >= (app.ui.isMobileView() ? 610 : 920));
    if (next === spread()) return;
    const anchor = visiblePage();
    if (anchor?.isConnected) {
      state.currentMushafPage = Number(anchor.dataset.page);
      if (state.currentMushafTab === 'text') targetPage = state.currentMushafPage;
    }
    root.classList.toggle('two-pages', next);
    if (state.currentMushafTab === 'text' && state.viewSurahNumber) {
      const surah = SURAHS.find(s => s.number === state.viewSurahNumber);
      if (!next && targetPage && surah && (targetPage < surah.startPage || targetPage > surah.endPage)) {
        goToSurah(targetPage);
      } else app.mushaf.ensureText();
    }
  }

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
    const zoom = fitHeight ? Number(root.style.getPropertyValue('--fit-height')) || 1 : 1;
    for (const line of box.querySelectorAll('.mushaf-line:not(.line-surah_header,.line-bismillah)')) {
      const children = [...line.children].filter(el => !el.hidden);
      const spanWidth = children.reduce((sum, el) => sum + el.getBoundingClientRect().width / zoom, 0);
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
    resizePage();
    fit(box);
    if (state.quranFont === 'tajweed') colorPage(box);
  }

  function reveal(box) {
    if (!box || box === current) return;
    const page = Number(box.dataset.page);
    const sameSpread = spread() && current && firstOfPair(Number(current.dataset.page)) === firstOfPair(page);
    current?.classList.remove('current-page');
    root.querySelector('.facing-page')?.classList.remove('facing-page');
    current = box;
    box.classList.add('current-page');
    state.currentMushafPage = page;
    const other = spread() && root.querySelector('[data-page="' + (page % 2 ? page + 1 : page - 1) + '"]');
    if (other) other.classList.add('facing-page');
    if (paged() && !sameSpread) {
      panel.scrollTop = 0;
      dom.contentMushafText.scrollLeft = 0;
      prepare(box);
      if (other) prepare(other);
      if (!navigator.connection?.saveData) prefetch(step(page, 1));
    }
  }

  function goToSurah(page) {
    const surah = SURAHS.find(s => s.startPage <= page && s.endPage >= page);
    if (!surah) return;
    targetPage = page;
    app.mushaf.loadSurahInMushaf(surah.number);
  }

  function goTo(page, manual = true) {
    if (page < 1 || page > 604) return;
    const box = root.querySelector('[data-page="' + page + '"]');
    if (manual) app.mushaf.setFollowPlayback(false);
    if (!box) return goToSurah(page);
    reveal(box);
    if (!paged()) {
      panel.scrollBy({top: box.getBoundingClientRect().top - panel.getBoundingClientRect().top - 4});
    }
  }

  function header(head, page) {
    for (const delta of [-1, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.disabled = step(page, delta) < 1 || step(page, delta) > 604;
      button.setAttribute('aria-label', delta < 0 ? 'الصفحة السابقة' : 'الصفحة التالية');
      button.textContent = delta < 0 ? '›' : '‹';
      button.addEventListener('click', () => goTo(step(page, delta)));
      if (delta < 0) head.prepend(button);
      else head.append(button);
    }
  }

  function rendered() {
    const boxes = root.querySelectorAll('.mushaf-real-page');
    observer.disconnect();
    current = null;
    if (!boxes.length) { targetPage = null; return; }
    const page = targetPage || state.currentMushafPage;
    const chosen = root.querySelector('[data-page="' + page + '"]') || boxes[0];
    reveal(chosen);
    if (!paged() && (targetPage || chosen !== boxes[0])) goTo(Number(chosen.dataset.page), false);
    targetPage = null;
    for (const box of boxes) observer.observe(box);
    if (!paged()) {
      if (chosen.classList.contains('unicode-page')) for (const box of boxes) fit(box);
      prepare(chosen);
    }
  }

  function layout() {
    const single = horizontal();
    root.classList.toggle('single-page', paged());
    root.classList.toggle('fit-height', fitHeight);
    fitButton.setAttribute('aria-pressed', String(fitHeight));
    fitButton.textContent = state.lang === 'ar' ? '↕ ملاءمة' : state.lang === 'fr' ? '↕ Ajuster' : '↕ Fit';
    fitButton.title = state.lang === 'ar' ? 'ملاءمة رأسية لارتفاع الصفحة' : state.lang === 'fr' ? 'Adapter à la hauteur' : 'Fit height';
    fitButton.setAttribute('aria-label', fitButton.title);
    root.classList.toggle('no-frame', !state.pageFrame);
    root.classList.toggle('no-title', !state.showPageTitle);
    updateLayout();
    dom.selPageDirection.value = state.pageDirection;
    dom.chkPageTitle.checked = state.showPageTitle;
    dom.chkPageFrame.checked = state.pageFrame;
    dom.btnReadingDirection.textContent = state.lang === 'ar' ? (single ? '↔ أفقي' : '↕ رأسي')
      : single ? '↔ Horizontal' : '↕ Vertical';
  }

  function init() {
    root = dom.quranVersesContainer;
    panel = dom.mushafPanelBody;
    fitButton = document.getElementById('btnFitHeight');
    fitButton.addEventListener('click', () => setFitHeight(!fitHeight));
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting && entry.target.isConnected) prepare(entry.target);
    }, {root: dom.mushafPanelBody, rootMargin: '320px 0px'});
    layout();
    const watcher = new ResizeObserver(() => {
      updateLayout();
      resizePage();
      for (const page of root.querySelectorAll('.current-page,.facing-page')) fit(page);
    });
    watcher.observe(panel);
    const pageSize = new ResizeObserver(resizePage);
    pageSize.observe(root);
    pageSize.observe(dom.contentMushafText);
    landscape.addEventListener('change', updateLayout);
    dom.btnReadingFull.addEventListener('click', () => {
      if (app.ui.isMobileView()) dom.btnFocusPage.click();
      else app.mushaf.toggleMushafMaximize();
    });
    for (const button of dom.mushafFontControls.querySelectorAll('[data-pages]')) {
      button.addEventListener('click', () => {
        mode = button.dataset.pages;
        localStorage.setItem('quran_page_layout', mode);
        updateLayout();
      });
    }
    document.addEventListener('quran:langchange', layout);
    function setDirection(direction) {
      const anchor = visiblePage();
      if (anchor?.isConnected) reveal(anchor);
      state.pageDirection = direction;
      localStorage.setItem('quran_page_direction', direction);
      layout();
      if (current?.isConnected) {
        if (paged()) {
          dom.mushafPanelBody.scrollTop = 0;
          prepare(current);
          const other = root.querySelector('.facing-page');
          if (other) prepare(other);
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
    let gesture;
    panel.addEventListener('touchstart', event => {
      const [touch] = event.touches;
      const area = event.target === panel || event.target.closest('#contentMushafText, #mushafImageWrapper');
      gesture = event.touches.length === 1 && area && !event.target.closest('input,select,button,a')
        ? {
          touch,
          tab: state.currentMushafTab,
          atTop: panel.scrollTop <= 1,
          atBottom: panel.scrollHeight - panel.scrollTop - panel.clientHeight <= 2
        }
        : null;
    }, {passive:true});
    panel.addEventListener('touchcancel', () => { gesture = null; }, {passive:true});
    panel.addEventListener('touchend', event => {
      const start = gesture;
      gesture = null;
      if (!start || event.touches.length || start.tab !== state.currentMushafTab) return;
      const end = [...event.changedTouches].find(touch => touch.identifier === start.touch.identifier);
      if (!end) return;
      const x = end.clientX - start.touch.clientX;
      const y = end.clientY - start.touch.clientY;
      const sideways = Math.abs(x) >= Math.max(55, 1.5 * Math.abs(y));
      const vertical = !horizontal() && Math.abs(y) >= Math.max(55, 1.5 * Math.abs(x));
      if (!sideways && !vertical) return;
      const delta = Math.sign(sideways ? x : -y);
      const atEdge = delta > 0 ? start.atBottom : start.atTop;
      if (start.tab === 'image') {
        if (state.mushafZoom <= 100 && (sideways || atEdge)) app.mushaf.changeMushafPage(delta);
      } else if (start.tab === 'text') {
        if (sideways || paged()) {
          const page = visiblePage();
          if (page?.isConnected) goTo(step(Number(page.dataset.page), delta));
        } else if (atEdge) {
          const edge = delta > 0 ? root.lastElementChild : root.firstElementChild;
          if (edge?.dataset.page) goTo(step(Number(edge.dataset.page), delta));
        }
      }
    }, {passive:true});
    window.addEventListener('online', () => {
      for (const retry of dom.quranVersesContainer.querySelectorAll('.font-retry')) colorPage(retry.parentElement);
    });
  }
  return { init, rendered, header, reveal, prefetch, spread, setFitHeight, updateFullButton };
}
