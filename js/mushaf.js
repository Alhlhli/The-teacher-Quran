'use strict';

function createMushaf(app) {
  const {
    MUSHAF_TABS, state, dom, SURAHS, QURAN_FONTS, MUSHAF_SOURCES, clampFontScale, FONT_SCALE
  } = app.model;

  // ==========================================
  // MUSHAF VIEWER (IMAGE / TEXT / INFO / TAFSIR / MINDMAP)
  // ==========================================
  function switchMushafTab(tabName) {
    if (!MUSHAF_TABS.includes(tabName)) return;
    state.currentMushafTab = tabName;
    localStorage.setItem('quran_mushaf_tab', tabName);

    document.querySelectorAll('.mushaf-tab').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-tab') === tabName);
    });

    const contents = {
      image: dom.contentMushafImage,
      text: dom.contentMushafText,
      tasmi: dom.contentMushafTasmi,
      info: dom.contentMushafInfo,
      tafsir: dom.contentMushafTafsir,
      mindmap: dom.contentMushafMindmap
    };
    Object.entries(contents).forEach(([name, el]) => el && el.classList.toggle('active', name === tabName));

    const isImage = (tabName === 'image');
    const isText = (tabName === 'text');
    dom.mushafSubBar.style.display = (isImage || isText) ? 'flex' : 'none';
    dom.mushafPageControls.style.display = isImage ? 'flex' : 'none';
    dom.mushafFontControls.style.display = isText ? 'flex' : 'none';
    updateQuickNav();

    if (isImage && state.viewSurahNumber) {
      const s = SURAHS.find(x => x.number === state.viewSurahNumber);
      loadMushafPageImage(state.currentMushafPage || (s ? s.startPage : 1));
    }
    if (!isText && dom.quranVersesContainer.hasAttribute('aria-busy')) invalidateText();
    if (isText) ensureText();
    if (tabName === 'tafsir') app.study.loadTafsirForSurah(state.viewSurahNumber);
    if (isText || tabName === 'tafsir') {
      scrollActiveVerseIntoView('center');
    }
    if (isText && state.quranFont === 'tajweed') {
      requestAnimationFrame(fitTajweedPages);
    }
    if (tabName === 'info' && state.viewSurahNumber && state.autoFetchMetadataApi) {
      app.study.enrichSurahFromApi(state.viewSurahNumber, false);
    }
    if (tabName === 'mindmap') {
      app.study.loadEncyclopediaForCurrentSurah();
    }
    document.dispatchEvent(new CustomEvent('quran:tabchange', { detail: { tab: tabName } }));
  }

  // تمرير الآية الحالية إلى منتصف التبويب المعروض (نص أو تفسير)
  function scrollActiveVerseIntoView(block) {
    if (state.activeVerse <= 0) return;
    requestAnimationFrame(() => {
      let target = null;
      if (state.currentMushafTab === 'text') {
        const s = state.activeSurah || state.viewSurahNumber;
        target = dom.quranVersesContainer.querySelector(`.quran-word[data-surah="${s}"][data-verse="${state.activeVerse}"]`)
          || dom.quranVersesContainer.querySelector(`.quran-word[data-verse="${state.activeVerse}"]`);
      } else if (state.currentMushafTab === 'tafsir') {
        target = app.study.tafsirElement(state.activeVerse);
      }
      if (target) scrollIntoPanel(target, block);
    });
  }

  // تمرير عنصر داخل لوحة المصحف فقط (scrollIntoView كانت تحرّك الصفحة كلها)
  function scrollIntoPanel(el, block = 'nearest') {
    const panel = dom.mushafPanelBody;
    const elRect = el.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();

    let top = 0;
    if (block === 'center') {
      top = (elRect.top + elRect.height / 2) - (panelRect.top + panelRect.height / 2);
    } else if (elRect.top < panelRect.top) {
      top = elRect.top - panelRect.top - 8;
    } else if (elRect.bottom > panelRect.bottom) {
      top = elRect.bottom - panelRect.bottom + 8;
    }
    if (Math.abs(top) > 1) panel.scrollBy({ top, behavior: 'smooth' });

    // التمرير الأفقي عند تكبير نص المصحف
    const scroller = dom.contentMushafText;
    if (state.currentMushafTab === 'text' && scroller.scrollWidth > scroller.clientWidth) {
      const box = scroller.getBoundingClientRect();
      let left = 0;
      if (elRect.left < box.left) left = elRect.left - box.left - 8;
      else if (elRect.right > box.right) left = elRect.right - box.right + 8;
      if (Math.abs(left) > 1) scroller.scrollBy({ left, behavior: 'smooth' });
    }
  }

  let textKey = '';
  let renderToken = 0;
  let activeByRef = false;
  let currentVerses = new Map();

  function syncMushafPageToVerse(surahNum, verseNum) {
    const page = app.qcf.pageForVerse(surahNum, verseNum);
    if (page === state.currentMushafPage) return;
    if (state.currentMushafTab === 'image') loadMushafPageImage(page);
    else state.currentMushafPage = page;
  }

  function invalidateText() {
    renderToken++;
    textKey = '';
    currentVerses.clear();
    dom.quranVersesContainer.removeAttribute('aria-busy');
    delete dom.quranVersesContainer.dataset.qcfPages;
  }

  // لا ننشئ آلاف العناصر لتبويب مخفي أو لقائمة السور على الهاتف.
  async function ensureText() {
    const container = dom.quranVersesContainer;
    if (state.currentMushafTab !== 'text' || container.dataset.refSurah) return;
    if (app.ui.isMobileView() && dom.appContainer.dataset.mobileView !== 'mushaf') return;
    const surah = SURAHS.find(s => s.number === state.viewSurahNumber);
    if (!surah) return;
    const key = [surah.number, state.quranFont, state.preserveMushafLines].join('/');
    if (key === textKey) return;
    if (textKey) invalidateText();
    const token = renderToken;
    textKey = key;
    container.replaceChildren();
    dom.lblTextSurahTitle.style.display = 'none';
    dom.lblBasmala.style.display = 'none';
    // تلميحات ألوان التجويد تظهر فقط مع خط التجويد
    if (dom.tajweedLegend) {
      dom.tajweedLegend.style.display = (state.quranFont === 'tajweed') ? '' : 'none';
    }

    // Update toggle button text if present
    if (dom.btnToggleMushafLines) {
      dom.btnToggleMushafLines.textContent = state.preserveMushafLines ? '📑 أسطر المصحف: مفعّل' : '📜 أسطر المصحف: متصل';
      dom.btnToggleMushafLines.classList.toggle('active', state.preserveMushafLines);
    }

    container.style.fontFamily = QURAN_FONTS[state.quranFont] || QURAN_FONTS.qcf4;

    if (state.quranFont === 'tajweed' && window.TAJWEED_SURAHS?.[surah.number]) {
      container.classList.remove('continuous-flow');
      renderTajweedLines(surah);
    } else {
      let qcf;
      if (state.quranFont === 'qcf4') {
        container.setAttribute('aria-busy', 'true');
        container.textContent = state.lang === 'ar' ? 'جارٍ تحميل السورة…' : state.lang === 'fr' ? 'Chargement…' : 'Loading…';
        try {
          const data = await app.qcf.loadSurah(surah.number);
          if (token !== renderToken) return;
          if (document.fonts) {
            const fonts = new Set(data.pages.map(page => page.font));
            if (state.preserveMushafLines) fonts.add('QCF4_QBSML');
            await Promise.all(Array.from(fonts, font => document.fonts.load('16px "' + font + '"')));
          }
          qcf = data;
        } catch (error) {
          if (token !== renderToken) return;
          textKey = ''; // يمكن إعادة المحاولة عند فتح التبويب مجدداً.
          console.warn(error);
          app.ui.updateStatus(state.lang === 'ar' ? 'تعذّر تحميل رسم المصحف. يُعرض النص المحلي.' :
            state.lang === 'fr' ? 'QCF4 indisponible. Texte local affiché.' : 'QCF4 unavailable. Showing local text.');
        }
        if (token !== renderToken) return;
        container.removeAttribute('aria-busy');
        container.replaceChildren();
        if (qcf) currentVerses = qcf.verses;
      }
      if (qcf && state.preserveMushafLines) renderPages(qcf.pages);
      else renderContinuous(surah, qcf);
    }
    if (state.activeVerse > 0) {
      const { activeVerse, activeWord, activeSurah } = state;
      state.activeSurah = null;
      highlightActiveVerseAndWord(activeVerse, activeWord, 'center', activeSurah || surah.number, activeByRef);
    }
    document.dispatchEvent(new CustomEvent('quran:textrendered', { detail: { surahNumber: surah.number } }));
  }

  function createToken(surah, verse, position, refWord, text, glyph) {
    const el = document.createElement('span');
    el.dataset.surah = surah;
    el.dataset.verse = verse;
    if (position) {
      el.className = 'quran-word';
      el.dataset.word = position;
      if (refWord) el.dataset.refWord = refWord;
      el.title = text + ' (آية ' + verse + ')';
    } else {
      el.className = 'verse-sign';
      el.title = 'انقر للاستماع للآية ' + verse;
    }
    el.textContent = glyph ? glyph.char : text;
    if (glyph) el.style.fontFamily = "'" + glyph.font + "', 'QCF4_QBSML', 'Amiri Quran', serif";
    return el;
  }

  function makePage(page, surahNumber) {
    const box = document.createElement('div');
    box.className = 'mushaf-real-page';
    box.dataset.page = page;
    const head = document.createElement('div');
    head.className = 'mushaf-page-badge-header';
    const juz = window.QURAN_JUZS?.find(j => j.startPage <= page && j.endPage >= page);
    const surah = SURAHS.find(s => s.number === surahNumber);
    const number = n => Number(n).toLocaleString('ar-EG');
    const label = document.createElement('span');
    label.textContent = surah ? 'سورة ' + surah.nameAr : '';
    const folio = document.createElement('b');
    folio.textContent = number(page);
    folio.setAttribute('aria-label', 'صفحة ' + page);
    const part = document.createElement('span');
    part.textContent = juz ? 'الجزء ' + number(juz.number) : '';
    head.append(label, folio, part);
    box.append(head);
    return box;
  }

  function renderPages(pages) {
    dom.quranVersesContainer.classList.remove('continuous-flow');
    const frag = document.createDocumentFragment();
    const qcfRefSeq = {};
    pages.forEach(pData => {
      const pageNum = pData.page;
      const first = pData.lines.find(l => l.words?.some(w => w.verse_key));
      const ref = first?.words.find(w => w.verse_key)?.verse_key;
      const pageBox = makePage(pageNum, Number(ref?.split(':')[0]));
      const divider = (window.TAJWEED_DIVIDERS && window.TAJWEED_DIVIDERS[pageNum]) || 17.65;
      pageBox.style.setProperty('--page-divider', String(divider));

      (pData.lines || []).forEach((line) => {
        const words = line.words || [];
        const lineEl = document.createElement('div');
        let lineClass = 'mushaf-line';
        if (words.some(w => w.type === 'surah_header')) lineClass += ' line-surah_header';
        else if (words.some(w => w.type === 'bismillah')) lineClass += ' line-bismillah';
        else if (words.length <= 6) lineClass += ' line-short line-center';
        lineEl.className = lineClass;

        words.forEach(w => {
          if (w.type === 'surah_header') {
            const hSpan = document.createElement('span');
            hSpan.className = 'surah-header-glyph';
            hSpan.textContent = w.char;
            lineEl.appendChild(hSpan);
          } else if (w.type === 'bismillah') {
            const svg = (window.makeBismillahSvg && window.makeBismillahSvg(w.char.codePointAt(0))) || null;
            if (svg) {
              lineEl.appendChild(svg);
            } else {
              const bSpan = document.createElement('span');
              bSpan.className = 'bismillah-glyph';
              bSpan.textContent = w.char;
              bSpan.style.fontFamily = `'${w.font || pData.font || 'QCF4_Hafs_01'}', 'QCF4_QBSML', 'Amiri Quran', serif`;
              lineEl.appendChild(bSpan);
            }
          } else if (w.type === 'word' || w.type === 'end') {
            const [s, v] = w.verse_key.split(':').map(Number);
            const position = w.type === 'word' ? w.position : 0;
            let ref = 0;
            if (position && w.text !== '#1969') {
              ref = qcfRefSeq[w.verse_key] = (qcfRefSeq[w.verse_key] || 0) + 1;
            }
            lineEl.appendChild(createToken(s, v, position, ref, w.text, w));
          }
        });

        pageBox.appendChild(lineEl);
      });

      frag.appendChild(pageBox);
    });
    dom.quranVersesContainer.appendChild(frag);
    dom.quranVersesContainer.dataset.qcfPages = pages.map(p => p.page).join(',');
  }

  function renderContinuous(surah, qcf) {
    if (!qcf && ['qcf4', 'tajweed'].includes(state.quranFont)) {
      dom.quranVersesContainer.style.fontFamily = QURAN_FONTS.amiri;
    }
    dom.lblTextSurahTitle.style.display = 'block';
    dom.lblBasmala.style.display = (surah.number === 1 || surah.number === 9) ? 'none' : 'block';
    dom.lblTextSurahTitle.textContent = surah.vocalized || `سُورَةُ ${surah.nameAr}`;
    dom.quranVersesContainer.classList.add('continuous-flow');

    const pauseMarkRe = /^[\u06D6-\u06DC\u06DE\u06E9]+$/;
    (surah.verses || []).forEach(v => {
      const verseSpan = document.createElement('span');
      verseSpan.className = 'quran-verse-span';
      verseSpan.setAttribute('data-verse', v.num);

      const verse = qcf?.verses.get(surah.number + ':' + v.num);
      const words = verse ? verse.words : v.text.trim().split(/\s+/);
      const hasLeadingBasmala = !verse && (surah.number === 95 || surah.number === 97) && v.num === 1;
      let ref = 0;
      words.forEach((word, i) => {
        const glyph = verse ? word : null;
        const text = glyph ? glyph.text : word;
        const skip = glyph ? text === '#1969' : pauseMarkRe.test(text.replace(/\uFEFF/g, '')) || (hasLeadingBasmala && i < 4);
        if (skip && !glyph) {
          verseSpan.append(' '+text+' ');
          return;
        }
        if (!skip) ref++;
        verseSpan.appendChild(createToken(surah.number, v.num, glyph ? glyph.position : ref,
          skip ? 0 : ref, text, glyph));
      });
      verseSpan.appendChild(createToken(surah.number, v.num, 0, 0, ' ﴿' + v.num + '﴾ ', verse?.end));
      dom.quranVersesContainer.appendChild(verseSpan);
    });
  }

  // وضع مصحف التجويد: يعرض الصفحة كاملة (كل سورها) مع اسم السورة والبسملة — كفكرة QCF4
  function renderTajweedLines(surah) {
    const data = window.TAJWEED_SURAHS[surah.number];
    const pages = [...new Set(data.lines.map(l => l.page))].sort((a, b) => a - b);
    const tajweedRefSeq = {};

    pages.forEach(page => {
      const surahsOnPage = Object.keys(window.TAJWEED_SURAHS)
        .map(Number)
        .filter(n => (window.TAJWEED_SURAHS[n].lines || []).some(l => l.page === page))
        .sort((a, b) => a - b);
      const pageBox = makePage(page, surahsOnPage[0]);
      // حجم خط التجويد محسوب لكل صفحة حتى لا يخرج النص عن حدوده
      const divider = (window.TAJWEED_DIVIDERS && window.TAJWEED_DIVIDERS[page]) || 18.4;
      pageBox.style.setProperty('--tj-divider', String(divider));
      // لوحة ألوان الوضع الغامق: تحويل الأسود (الفهرس 0) إلى أبيض
      pageBox.style.setProperty('--tj-page-palette', `--tj-dark-${page}`);

      surahsOnPage.forEach(sNum => {
        const sData = window.TAJWEED_SURAHS[sNum];
        const pageLines = sData.lines.filter(l => l.page === page);
        if (!pageLines.length) return;

        const startsHere = sData.lines[0].page === page;

        if (startsHere) {
          // عنوان السورة (زخرفي كما في QCF4)
          const headerEl = document.createElement('div');
          headerEl.className = 'mushaf-line line-surah_header';
          const glyph = app.qcf.headers[sNum];
          if (glyph) {
            const hs = document.createElement('span');
            hs.className = 'surah-header-glyph';
            hs.textContent = glyph;
            headerEl.appendChild(hs);
          } else {
            const s = SURAHS.find(x => x.number === sNum);
            const hs = document.createElement('span');
            hs.className = 'surah-vocalized-title';
            hs.textContent = s ? (s.vocalized || `سُورَةُ ${s.nameAr}`) : `سورة ${sNum}`;
            headerEl.appendChild(hs);
          }
          pageBox.appendChild(headerEl);

          // البسملة (عدا الفاتحة، والتوبة ليست ضمن جزء عم) — تُرسم كـ SVG مثل QCF4
          if (sNum !== 1 && sNum !== 9) {
            const basmalaEl = document.createElement('div');
            basmalaEl.className = 'mushaf-line line-bismillah';
            const svg = (window.makeBismillahSvg && window.makeBismillahSvg(0xF8D6)) || null;
            if (svg) {
              basmalaEl.appendChild(svg);
            } else {
              const bs = document.createElement('span');
              bs.className = 'basmala-text';
              bs.textContent = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
              basmalaEl.appendChild(bs);
            }
            pageBox.appendChild(basmalaEl);
          }
        }

        pageLines.forEach(line => {
          const lineEl = document.createElement('div');
          lineEl.className = 'mushaf-line line-tajweed' + ((line.short || (line.words && line.words.length <= 6)) ? ' line-short line-center' : '');
          const fontFamily = `'tajweed_page_${line.page}', 'Amiri Quran', serif`;

          line.words.forEach(w => {
            const span = document.createElement('span');
            span.style.fontFamily = fontFamily;
            if (w.m) {
              span.className = 'verse-sign';
              span.setAttribute('data-surah', sNum);
              span.setAttribute('data-verse', w.a);
              span.textContent = w.c;
              span.title = `انقر للاستماع للآية ${w.a}`;
            } else {
              const vk = `${sNum}:${w.a}`;
              tajweedRefSeq[vk] = (tajweedRefSeq[vk] || 0) + 1;
              span.className = 'quran-word';
              span.setAttribute('data-surah', sNum);
              span.setAttribute('data-verse', w.a);
              span.setAttribute('data-word', w.p || 1);
              span.setAttribute('data-ref-word', tajweedRefSeq[vk]);
              span.textContent = w.c;
            }
            lineEl.appendChild(span);
          });

          pageBox.appendChild(lineEl);
        });
      });

      dom.quranVersesContainer.appendChild(pageBox);
    });

    // بعد تحميل الخطوط: اضبط حجم كل صفحة حسب العرض الفعلي لمنع خروج النص
    requestAnimationFrame(() => {
      const apply = () => {
        fitTajweedPages();
        requestAnimationFrame(fitTajweedPages);
      };
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(apply).catch(apply);
      } else {
        apply();
      }
    });
  }

  // ضبط حجم أسطر التجويد حسب عرض الصفحة الفعلي (تصحيح تلقائي لأي تجاوز)
  function fitTajweedPages() {
    if (!dom.quranVersesContainer) return;
    const boxes = dom.quranVersesContainer.querySelectorAll('.mushaf-real-page');
    boxes.forEach(box => {
      const lines = box.querySelectorAll('.line-tajweed');
      if (!lines.length) return;
      const avail = lines[0].clientWidth;
      if (!avail) return;
      let ratio = 1;
      lines.forEach(line => {
        let sum = 0;
        line.querySelectorAll(':scope > span').forEach(el => {
          sum += el.getBoundingClientRect().width;
        });
        if (sum > avail) ratio = Math.max(ratio, sum / avail);
      });
      if (ratio > 1.002) {
        const cur = parseFloat(box.style.getPropertyValue('--tj-divider')) || 18.4;
        box.style.setProperty('--tj-divider', (cur * ratio).toFixed(3));
      }
    });
  }

  function loadSurahInMushaf(surahNumber) {
    const surah = SURAHS.find(s => s.number === surahNumber);
    if (!surah) return;

    const wasRefSurah = Boolean(dom.quranVersesContainer && dom.quranVersesContainer.dataset.refSurah);
    const surahChanged = (state.viewSurahNumber !== surahNumber) || wasRefSurah;
    state.viewSurahNumber = surahNumber;

    if (surahChanged) {
      state.activeVerse = 0;
      state.activeWord = 0;
      state.activeSurah = null;
      invalidateText();
      dom.quranVersesContainer.replaceChildren();
      delete dom.quranVersesContainer.dataset.refSurah;
      ensureText();
      app.study.renderSurahInfo(surah);
      if (state.currentMushafTab === 'tafsir') app.study.loadTafsirForSurah(surahNumber);
      app.study.renderMindmap(surah);
      if (state.currentMushafTab === 'mindmap') app.study.loadEncyclopediaForCurrentSurah();
      populateQuickNavVerses(surah);
      if (state.autoFetchMetadataApi && state.currentMushafTab === 'info') {
        app.study.enrichSurahFromApi(surahNumber, false);
      }

      state.currentMushafPage = surah.startPage;
      if (dom.lblMushafPageNumber) dom.lblMushafPageNumber.textContent = `صفحة ${surah.startPage}`;
      if (state.currentMushafTab === 'image') {
        loadMushafPageImage(surah.startPage);
      }
    }
    syncQuickNavSelection();
    app.library.syncRecitersAvailabilityBadges();
    if (surahChanged) {
      document.dispatchEvent(new CustomEvent('quran:surahchange', { detail: { surahNumber } }));
    }
  }

  // عرض أي سورة من السور (1..114) في تبويب النص العثماني عند عدم توفر بيانات QCF4 لها
  function loadRefSurahInMushaf(surahNumber, titleText, ayahsList) {
    if (!dom.quranVersesContainer || !ayahsList || !ayahsList.length) return;
    const sameRef = (state.viewSurahNumber === surahNumber) &&
      (dom.quranVersesContainer.dataset.refSurah === String(surahNumber)) &&
      Boolean(dom.quranVersesContainer.querySelector(`.quran-word[data-surah="${surahNumber}"]`));
    state.viewSurahNumber = surahNumber;
    if (sameRef) return;

    invalidateText();
    state.activeVerse = 0;
    state.activeWord = 0;
    state.activeSurah = null;
    delete dom.quranVersesContainer.dataset.qcfPages;
    dom.quranVersesContainer.dataset.refSurah = String(surahNumber);
    dom.quranVersesContainer.innerHTML = '';
    if (dom.tajweedLegend) dom.tajweedLegend.style.display = 'none';
    dom.lblTextSurahTitle.style.display = 'block';
    dom.lblBasmala.style.display = (surahNumber === 1 || surahNumber === 9) ? 'none' : 'block';
    dom.lblTextSurahTitle.textContent = titleText || `سورة ${surahNumber}`;
    dom.quranVersesContainer.classList.add('continuous-flow');
    const fontCss = "'Amiri Quran', 'KFGQPC Uthmanic Script HAFS', serif";
    dom.quranVersesContainer.style.fontFamily = fontCss;

    ayahsList.forEach(v => {
      const verseSpan = document.createElement('span');
      verseSpan.className = 'quran-verse-span';
      verseSpan.setAttribute('data-verse', v.num);
      (v.words || []).forEach((wText, idx) => {
        const wPos = idx + 1;
        const wSpan = document.createElement('span');
        wSpan.className = 'quran-word';
        wSpan.setAttribute('data-surah', surahNumber);
        wSpan.setAttribute('data-verse', v.num);
        wSpan.setAttribute('data-word', wPos);
        wSpan.setAttribute('data-ref-word', wPos);
        wSpan.textContent = wText;
        wSpan.style.fontFamily = fontCss;
        verseSpan.appendChild(wSpan);
      });
      const sign = document.createElement('span');
      sign.className = 'verse-sign';
      sign.setAttribute('data-surah', surahNumber);
      sign.setAttribute('data-verse', v.num);
      sign.textContent = ` ﴿${String(v.num).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}﴾ `;
      sign.style.fontFamily = fontCss;
      verseSpan.appendChild(sign);
      dom.quranVersesContainer.appendChild(verseSpan);
    });

    if (dom.selQuickVerse) {
      dom.selQuickVerse.innerHTML = '';
      ayahsList.forEach(v => dom.selQuickVerse.appendChild(new Option(String(v.num), v.num)));
    }
    syncQuickNavSelection();
    document.dispatchEvent(new CustomEvent('quran:textrendered', { detail: { surahNumber } }));
    document.dispatchEvent(new CustomEvent('quran:surahchange', { detail: { surahNumber } }));
  }

  function getMushafPageUrl(pageNumber, edition) {
    return `MushafPages/${edition}/${String(pageNumber).padStart(3, '0')}.png`;
  }

  function getRemoteMushafPageUrl(pageNumber, edition) {
    const source = MUSHAF_SOURCES.find(s => s.id === edition) || MUSHAF_SOURCES[0];
    return source.urlFn(pageNumber);
  }

  // تعبئة قائمة طوابع المصحف من مصدر البيانات الموحّد
  function populateMushafEditionSelect() {
    if (!dom.selMushafEdition) return;
    dom.selMushafEdition.innerHTML = '';
    MUSHAF_SOURCES.forEach(source => {
      const option = document.createElement('option');
      option.value = source.id;
      option.textContent = source.label;
      dom.selMushafEdition.appendChild(option);
    });
    dom.selMushafEdition.value = state.mushafEdition;
  }

  let pageLoadToken = 0;
  let pageBlobUrl = null;

  async function loadMushafPageImage(pageNumber) {
    const page = Math.max(1, Math.min(604, pageNumber));
    state.currentMushafPage = page;
    dom.lblMushafPageNumber.textContent = `صفحة ${page}`;

    const token = ++pageLoadToken;
    const img = dom.imgMushafPage;
    const localUrl = getMushafPageUrl(page, state.mushafEdition);
    const remoteUrl = getRemoteMushafPageUrl(page, state.mushafEdition);

    dom.mushafLoadingSpinner.style.display = 'flex';
    img.style.opacity = '0.3';

    // النسخة المحفوظة في ذاكرة المتصفح تُفضَّل لتعمل الصفحة بلا إنترنت
    const cachedUrl = await app.downloads.getCachedObjectUrl([localUrl, remoteUrl]);
    if (token !== pageLoadToken) {
      if (cachedUrl) URL.revokeObjectURL(cachedUrl);
      return;
    }
    if (pageBlobUrl) URL.revokeObjectURL(pageBlobUrl);
    pageBlobUrl = cachedUrl;

    const sources = cachedUrl ? [cachedUrl] : [localUrl, remoteUrl];
    let index = 0;

    img.onload = () => {
      if (token !== pageLoadToken) return;
      dom.mushafLoadingSpinner.style.display = 'none';
      img.style.opacity = '1';
      if (!cachedUrl) app.downloads.cacheRemoteFile(sources[index]);
    };
    img.onerror = () => {
      if (token !== pageLoadToken) return;
      index++;
      if (index < sources.length) {
        img.src = sources[index];
      } else {
        dom.mushafLoadingSpinner.style.display = 'none';
        img.style.opacity = '1';
        app.ui.updateStatus('تعذر تحميل صورة صفحة المصحف. تحقق من الاتصال بالإنترنت.');
      }
    };
    img.src = sources[0];
  }

  function changeMushafPage(delta) {
    loadMushafPageImage(state.currentMushafPage + delta);
  }

  // التكبير يُغيّر حجم خط المصحف وعرض الصفحة معاً فتبقى الأسطر متناسقة
  function adjustQuranFontScale(delta) {
    state.quranFontScale = clampFontScale(state.quranFontScale + delta);
    localStorage.setItem('quran_font_scale', String(state.quranFontScale));
    applyQuranFontScale();
  }

  function applyQuranFontScale() {
    dom.quranVersesContainer.style.setProperty('--mushaf-scale', (state.quranFontScale / 100).toFixed(2));
    dom.lblFontSizePercent.textContent = `${state.quranFontScale}%`;
    dom.btnFontMinus.disabled = (state.quranFontScale <= FONT_SCALE.min);
    dom.btnFontPlus.disabled = (state.quranFontScale >= FONT_SCALE.max);
    if (dom.selSettingQuranFontScale) {
      dom.selSettingQuranFontScale.value = String(state.quranFontScale);
    }
  }

  // ==========================================
  // QURAN FONT & CALLIGRAPHY ENGINE (QCF4 & UTHMANI)
  // ==========================================
  function applyQuranFontFamily(fontKey) {
    const selectedFont = QURAN_FONTS[fontKey] || QURAN_FONTS.qcf4;
    state.quranFont = QURAN_FONTS[fontKey] ? fontKey : 'qcf4';
    localStorage.setItem('quran_font_family', state.quranFont);

    dom.quranVersesContainer.style.fontFamily = selectedFont;
    document.documentElement.style.setProperty('--font-quran', selectedFont);
    dom.selQuranFontFamily.value = state.quranFont;
    if (dom.selSettingQuranFont) {
      dom.selSettingQuranFont.value = state.quranFont;
    }

    ensureText();
  }

  // ==========================================
  // SPLITTER DRAGGABLE RESIZER FOR MUSHAF PANEL
  // ==========================================
  function initMushafResizer() {
    if (!dom.mushafResizer || !dom.mushafSidePanel) return;

    // Restore saved width if available, default to generous 650px
    const savedWidth = localStorage.getItem('quran_mushaf_panel_width');
    if (savedWidth) {
      const w = parseInt(savedWidth, 10);
      if (!isNaN(w) && w >= 360 && w <= window.innerWidth * 0.85) {
        state.mushafPanelWidth = w;
      }
    } else {
      // النسبة الافتراضية ثلثان للسور وثلث للمصحف مع بقاء إمكانية التحريك
      state.mushafPanelWidth = Math.max(360, Math.round(window.innerWidth / 3));
    }

    dom.mushafSidePanel.style.width = `${state.mushafPanelWidth}px`;
    dom.mushafSidePanel.style.flex = `0 0 ${state.mushafPanelWidth}px`;

    let isResizing = false;

    dom.mushafResizer.addEventListener('mousedown', (e) => {
      isResizing = true;
      dom.mushafResizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isResizing) return;
      const isRtl = (document.documentElement.dir === 'rtl' || getComputedStyle(document.documentElement).direction === 'rtl');
      // In RTL layout, the mushaf panel is docked on the left side of the screen
      let newWidth = isRtl ? e.clientX : (window.innerWidth - e.clientX);
      const minW = 360;
      const maxW = Math.round(window.innerWidth * 0.82);
      newWidth = Math.max(minW, Math.min(maxW, newWidth));

      state.mushafPanelWidth = newWidth;
      dom.mushafSidePanel.style.width = `${newWidth}px`;
      dom.mushafSidePanel.style.flex = `0 0 ${newWidth}px`;
    });

    window.addEventListener('mouseup', () => {
      if (isResizing) {
        isResizing = false;
        dom.mushafResizer.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        localStorage.setItem('quran_mushaf_panel_width', String(state.mushafPanelWidth));
      }
    });

    // Touch support for touchscreens
    dom.mushafResizer.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        isResizing = true;
        dom.mushafResizer.classList.add('dragging');
      }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!isResizing || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const isRtl = (document.documentElement.dir === 'rtl' || getComputedStyle(document.documentElement).direction === 'rtl');
      let newWidth = isRtl ? touch.clientX : (window.innerWidth - touch.clientX);
      newWidth = Math.max(360, Math.min(Math.round(window.innerWidth * 0.82), newWidth));
      state.mushafPanelWidth = newWidth;
      dom.mushafSidePanel.style.width = `${newWidth}px`;
      dom.mushafSidePanel.style.flex = `0 0 ${newWidth}px`;
    }, { passive: true });

    window.addEventListener('touchend', () => {
      if (isResizing) {
        isResizing = false;
        dom.mushafResizer.classList.remove('dragging');
        localStorage.setItem('quran_mushaf_panel_width', String(state.mushafPanelWidth));
      }
    });
  }

  // ==========================================
  // MUSHAF IMAGE ZOOM & PAN ENGINE
  // ==========================================
  function initMushafImageZoomAndPan() {
    if (!dom.imgMushafPage || !dom.mushafImageWrapper) return;

    function updateImageTransform() {
      if (state.mushafZoom <= 100) {
        state.panX = 0;
        state.panY = 0;
        dom.imgMushafPage.style.transform = '';
        dom.mushafImageWrapper.style.cursor = 'default';
      } else {
        dom.imgMushafPage.style.transform = `scale(${state.mushafZoom / 100}) translate(${state.panX}px, ${state.panY}px)`;
        dom.mushafImageWrapper.style.cursor = 'grab';
      }
      if (dom.lblZoomPercent) {
        dom.lblZoomPercent.textContent = `${state.mushafZoom}%`;
      }
    }

    function setZoom(newZoom) {
      state.mushafZoom = Math.max(50, Math.min(300, Math.round(newZoom)));
      updateImageTransform();
    }

    if (dom.btnZoomIn) {
      dom.btnZoomIn.addEventListener('click', (e) => {
        e.stopPropagation();
        setZoom(state.mushafZoom + 15);
      });
    }

    if (dom.btnZoomOut) {
      dom.btnZoomOut.addEventListener('click', (e) => {
        e.stopPropagation();
        setZoom(state.mushafZoom - 15);
      });
    }

    if (dom.btnZoomReset) {
      dom.btnZoomReset.addEventListener('click', (e) => {
        e.stopPropagation();
        state.panX = 0;
        state.panY = 0;
        setZoom(100);
      });
    }

    // Double-click to toggle between 100% and 150%
    dom.mushafImageWrapper.addEventListener('dblclick', (e) => {
      e.preventDefault();
      if (state.mushafZoom > 100) {
        state.panX = 0;
        state.panY = 0;
        setZoom(100);
      } else {
        setZoom(150);
      }
    });

    // Ctrl + Mouse Wheel Zoom
    dom.contentMushafImage.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 15 : -15;
        setZoom(state.mushafZoom + delta);
      }
    }, { passive: false });

    // Drag to Pan when Zoomed In
    let isDraggingPan = false;
    let dragStartX = 0;
    let dragStartY = 0;

    dom.mushafImageWrapper.addEventListener('mousedown', (e) => {
      if (state.mushafZoom <= 100) return;
      isDraggingPan = true;
      dragStartX = e.clientX - state.panX;
      dragStartY = e.clientY - state.panY;
      dom.mushafImageWrapper.classList.add('panning');
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDraggingPan) return;
      state.panX = Math.round(e.clientX - dragStartX);
      state.panY = Math.round(e.clientY - dragStartY);
      updateImageTransform();
    });

    window.addEventListener('mouseup', () => {
      if (isDraggingPan) {
        isDraggingPan = false;
        dom.mushafImageWrapper.classList.remove('panning');
      }
    });
  }

  // ==========================================
  // MAXIMIZE / RESTORE MUSHAF PANEL
  // ==========================================
  function toggleMushafMaximize(forceState) {
    const isCurrentlyMax = dom.mushafSidePanel.classList.contains('maximized');
    const makeMax = (forceState !== undefined) ? forceState : !isCurrentlyMax;

    dom.mushafSidePanel.classList.toggle('maximized', makeMax);
    dom.btnReadingMode.classList.toggle('active-mode', makeMax);
    if (dom.surahsContentColumn) {
      dom.surahsContentColumn.classList.toggle('hidden-by-mushaf', makeMax);
    }
    dom.cardsViewport.classList.toggle('hidden-by-mushaf', makeMax);
    if (dom.mushafResizer) {
      dom.mushafResizer.style.display = makeMax ? 'none' : 'flex';
    }
    if (dom.btnMaximizeMushaf) {
      dom.btnMaximizeMushaf.textContent = makeMax ? '🗗' : '⛶';
      dom.btnMaximizeMushaf.title = makeMax ? 'استعادة العرض المقسم' : 'تكبير نافذة المصحف والتفسير';
    }

    // نقل مشغل الصوت بين لوحة البطاقات ولوحة المصحف حسب حالة التكبير
    if (dom.playerIslandWrapper && !app.ui.isMobileView()) {
      if (makeMax && dom.mushafSidePanel) {
        dom.mushafSidePanel.appendChild(dom.playerIslandWrapper);
      } else if (!makeMax && dom.cardsViewport) {
        dom.cardsViewport.appendChild(dom.playerIslandWrapper);
      }
    }
  }

  function highlightActiveVerseAndWord(verseNum, wordPos, scrollBlock = 'nearest', surahNum = state.viewSurahNumber, byRefWord = false) {
    const surahChanged = (state.activeSurah !== surahNum);
    if (!surahChanged && state.activeVerse === verseNum && state.activeWord === wordPos && activeByRef === byRefWord) return;
    const verseChanged = (state.activeVerse !== verseNum) || surahChanged;
    activeByRef = byRefWord;
    state.activeSurah = surahNum;
    state.activeVerse = verseNum;
    state.activeWord = wordPos;

    const container = dom.quranVersesContainer;
    if (verseChanged) {
      container.querySelectorAll('.verse-active').forEach(el => el.classList.remove('verse-active'));
      container.querySelectorAll(
        `.quran-word[data-surah="${surahNum}"][data-verse="${verseNum}"], .verse-sign[data-surah="${surahNum}"][data-verse="${verseNum}"]`
      ).forEach(el => el.classList.add('verse-active'));
    }

    const prevWord = container.querySelector('.quran-word.word-active');
    if (prevWord) prevWord.classList.remove('word-active');
    const shouldScroll = state.autoScrollMushaf || (scrollBlock === 'center');
    const wordEl = (wordPos > 0)
      ? ((byRefWord
        ? container.querySelector(`.quran-word[data-surah="${surahNum}"][data-verse="${verseNum}"][data-ref-word="${wordPos}"]`)
        : null)
        || container.querySelector(`.quran-word[data-surah="${surahNum}"][data-verse="${verseNum}"][data-word="${wordPos}"]`))
      : null;

    if (wordEl) {
      wordEl.classList.add('word-active');
      if (state.currentMushafTab === 'text' && shouldScroll) {
        scrollIntoPanel(wordEl, scrollBlock);
      }
    } else if (wordPos === 0 && state.currentMushafTab === 'text' && shouldScroll) {
      const verseWordEl = container.querySelector(`.quran-word[data-surah="${surahNum}"][data-verse="${verseNum}"]`);
      if (verseWordEl) {
        scrollIntoPanel(verseWordEl, scrollBlock);
      }
    }

    if (!verseChanged) return;

    app.study.syncTafsirHighlight(verseNum, shouldScroll ? scrollBlock : false);
    syncMushafPageToVerse(surahNum, verseNum);
    syncQuickNavSelection();

    const mindmapBlocks = dom.mindmapTopicsFlow.querySelectorAll('.mindmap-block');
    const surah = SURAHS.find(s => s.number === state.viewSurahNumber);
    if (mindmapBlocks.length > 0 && surah) {
      const blockIdx = Math.min(mindmapBlocks.length - 1, Math.floor(((verseNum - 1) / surah.ayahs) * mindmapBlocks.length));
      mindmapBlocks.forEach((block, i) => block.classList.toggle('mindmap-active', i === blockIdx));
    }
  }

  // ==========================================
  // QUICK NAVIGATION (SURAH / VERSE / TEXT <-> TAFSIR)
  // ==========================================
  function populateQuickNavSurahs() {
    dom.selQuickSurah.innerHTML = '';
    const list = state.scopeSyncQuickNav ? app.library.getScopedSurahsList() : SURAHS;
    const pool = list.length > 0 ? [...list] : [...SURAHS];
    if (state.viewSurahNumber && !pool.some(s => s.number === state.viewSurahNumber)) {
      const cur = SURAHS.find(s => s.number === state.viewSurahNumber);
      if (cur) pool.unshift(cur);
    }
    pool.forEach(s => dom.selQuickSurah.appendChild(new Option(`${s.number} - ${s.nameAr}`, s.number)));
    syncQuickNavSelection();
  }

  function populateQuickNavVerses(surah) {
    dom.selQuickVerse.innerHTML = '';
    for (let v = 1; v <= surah.ayahs; v++) {
      dom.selQuickVerse.appendChild(new Option(String(v), v));
    }
  }

  function syncQuickNavSelection() {
    if (!dom.selQuickSurah) return;
    const sStr = String(state.viewSurahNumber || 1);
    if (!Array.from(dom.selQuickSurah.options).some(o => o.value === sStr)) {
      const sObj = SURAHS.find(x => x.number === state.viewSurahNumber);
      if (sObj) dom.selQuickSurah.add(new Option(`${sObj.number} - ${sObj.nameAr}`, sStr), 0);
    }
    dom.selQuickSurah.value = sStr;
    if (dom.selQuickVerse) dom.selQuickVerse.value = String(state.activeVerse > 0 ? state.activeVerse : 1);
  }

  function updateQuickNav() {
    const tab = state.currentMushafTab;
    const visible = state.showQuickNavBar && (tab === 'text' || tab === 'tafsir');
    dom.mushafQuickNav.style.display = visible ? 'flex' : 'none';
    if (!visible) return;

    const toTafsir = (tab === 'text');
    dom.btnQuickSwitch.textContent = toTafsir ? (state.lang === 'ar' ? 'تفسير' : 'Tafsir') : (state.lang === 'ar' ? 'النص' : 'Text');
    dom.btnQuickSwitch.title = toTafsir ? 'الانتقال إلى تفسير هذه الآية' : 'الانتقال إلى نص هذه الآية';
    dom.btnQuickFollow.style.display = (!state.followPlayback && state.currentSurahNumber !== null) ? '' : 'none';
    app.sync.updateQuickSyncButtonLabel();
  }

  function setFollowPlayback(value) {
    state.followPlayback = value;
    updateQuickNav();
  }

  // انتقال يدوي إلى آية: يوقف تتبع التلاوة حتى ينقر المستخدم على آية أو زر «تتبع التلاوة»
  function navigateToVerse(surahNumber, verseNum) {
    const surah = SURAHS.find(s => s.number === surahNumber);
    if (!surah) return;
    const verse = Math.max(1, Math.min(surah.ayahs, verseNum));

    loadSurahInMushaf(surahNumber);
    setFollowPlayback(false);
    highlightActiveVerseAndWord(verse, 1, 'center', surahNumber);
  }

  function openVerseInTab(tabName, verseNum) {
    navigateToVerse(state.viewSurahNumber, verseNum);
    switchMushafTab(tabName);
  }

  function stepVerse(delta) {
    const index = SURAHS.findIndex(s => s.number === state.viewSurahNumber);
    if (index < 0) return;

    let surah = SURAHS[index];
    let verse = (state.activeVerse || 1) + delta;
    if (verse > surah.ayahs) {
      surah = SURAHS[index + 1];
      verse = 1;
    } else if (verse < 1) {
      surah = SURAHS[index - 1];
      if (surah) verse = surah.ayahs;
    }
    if (!surah) return;
    navigateToVerse(surah.number, verse);
  }

  function resumeFollowPlayback() {
    if (state.currentSurahNumber === null) return;
    setFollowPlayback(true);
    loadSurahInMushaf(state.currentSurahNumber);
    app.sync.syncCurrentWordAndVerse(dom.audio.currentTime || 0, dom.audio.duration || 0);
    scrollActiveVerseIntoView('center');
  }

  return {
    applyQuranFontFamily, applyQuranFontScale, initMushafResizer, initMushafImageZoomAndPan,
    populateQuickNavSurahs, populateMushafEditionSelect, loadSurahInMushaf, switchMushafTab,
    loadRefSurahInMushaf, navigateToVerse,
    getQcfWord: (key, pos) => currentVerses.get(key)?.words.find(w => w.position === pos) || null,
    getQcfEnd: key => currentVerses.get(key)?.end || null,
    highlightActiveVerseAndWord, setFollowPlayback, scrollIntoPanel, openVerseInTab,
    toggleMushafMaximize, changeMushafPage, loadMushafPageImage, adjustQuranFontScale,
    stepVerse, resumeFollowPlayback, ensureText, updateQuickNav, fitTajweedPages
  };
}
