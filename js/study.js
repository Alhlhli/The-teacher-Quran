'use strict';

function createStudy(app) {
  const {
    state, dom, SURAHS
  } = app.model;

  const surahApiEnrichCache = new Map();
  let infoEnrichToken = 0;

  function formatSurahJuzLabel(surah) {
    const juzs = app.library.getSurahJuzs(surah);
    if (!juzs || juzs.length === 0) return '';
    const isSingle = juzs.length === 1;
    const rangeTxt = isSingle ? String(juzs[0]) : `${juzs[0]} – ${juzs[juzs.length - 1]}`;
    if (state.lang === 'en') return isSingle ? `Juz ${rangeTxt}` : `Juz ${rangeTxt}`;
    if (state.lang === 'fr') return isSingle ? `Juz ${rangeTxt}` : `Juz ${rangeTxt}`;
    return isSingle ? `الجزء: ${rangeTxt}` : `الأجزاء: ${rangeTxt}`;
  }

  function renderSurahInfo(surah) {
    dom.infoSurahTitle.replaceChildren(
      app.ui.surahTitle(surah.number, surah.vocalized || surah.nameAr),
      ` (${surah.nameEn})`
    );
    dom.pillRevelation.textContent = surah.isMeccan ? 'مكية' : 'مدنية';
    dom.pillOrder.textContent = `ترتيب النزول: ${surah.revelationOrder}`;
    dom.pillAyahs.textContent = `عدد الآيات: ${surah.ayahs}`;
    dom.pillPage.textContent = `الصفحة: ${surah.startPage}`;
    if (dom.pillJuzs) dom.pillJuzs.textContent = formatSurahJuzLabel(surah);
    dom.lblSurahOverview.textContent = surah.overview || '';
    dom.lblSurahTopics.textContent = surah.topics || '';

    const cacheKey = `${surah.number}_${state.lang}`;
    const enriched = surahApiEnrichCache.get(cacheKey);
    renderSurahApiEnrichmentBox(enriched);
  }

  function renderSurahApiEnrichmentBox(enriched) {
    if (!dom.boxSurahApiInfo || !dom.lblSurahApiDetails) return;
    if (!enriched) {
      dom.boxSurahApiInfo.style.display = 'none';
      dom.lblSurahApiDetails.innerHTML = '';
      if (dom.lblInfoApiStatus) {
        dom.lblInfoApiStatus.textContent = 'مكتملة محلياً';
        dom.lblInfoApiStatus.classList.remove('api-live');
      }
      return;
    }

    const parts = [];
    const card = enriched.albitaqat || {};
    const qInfo = enriched.chapterInfo || {};
    const qp = enriched.quranpedia || {};

    const addPart = (label, val) => {
      if (!val || String(val).trim().length < 2) return;
      const div = document.createElement('div');
      div.style.marginBottom = '8px';
      const strong = document.createElement('strong');
      strong.style.color = 'var(--accent-gold)';
      strong.textContent = label + ' ';
      const span = document.createElement('span');
      span.textContent = String(val).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      div.appendChild(strong);
      div.appendChild(span);
      parts.push(div);
    };

    addPart('📖 المقصد العام (البطاقات):', card.general_purpose);
    addPart('🏷️ معنى الاسم وسبب التسمية:', [card.name_meaning, card.name_reason].filter(Boolean).join(' — '));
    addPart('🕰️ سبب النزول ومناسباتها:', [card.revelation_reason, card.occasions].filter(Boolean).join(' — '));
    addPart('🌟 فضائل السورة وأسماؤها:', [card.virtue, card.other_names].filter(Boolean).join(' — '));
    addPart('🌐 خلاصة الموسوعة (Quran.com API):', qInfo.short_text || qInfo.text);
    if (qp && qp.description && !qInfo.short_text) {
      addPart('📚 نبذة إضافية (Quranpedia API):', qp.description);
    }

    dom.lblSurahApiDetails.innerHTML = '';
    if (parts.length > 0) {
      parts.forEach(p => dom.lblSurahApiDetails.appendChild(p));
      dom.boxSurahApiInfo.style.display = 'block';
      if (dom.lblInfoApiStatus) {
        dom.lblInfoApiStatus.textContent = '🌐 مثراة عبر API';
        dom.lblInfoApiStatus.classList.add('api-live');
      }
    } else {
      dom.boxSurahApiInfo.style.display = 'none';
      if (dom.lblInfoApiStatus) {
        dom.lblInfoApiStatus.textContent = 'مكتملة محلياً';
        dom.lblInfoApiStatus.classList.remove('api-live');
      }
    }
  }

  async function enrichSurahFromApi(surahNumber, forceApi = false) {
    if (!window.QuranSyncApi || (!forceApi && !state.autoFetchMetadataApi)) return null;
    const surah = SURAHS.find(s => s.number === surahNumber);
    if (!surah) return null;

    const token = ++infoEnrichToken;
    const cacheKey = `${surahNumber}_${state.lang}`;
    if (!forceApi && surahApiEnrichCache.has(cacheKey)) {
      if (state.viewSurahNumber === surahNumber) {
        renderSurahApiEnrichmentBox(surahApiEnrichCache.get(cacheKey));
      }
      return surahApiEnrichCache.get(cacheKey);
    }

    if (state.viewSurahNumber === surahNumber && dom.lblInfoApiStatus && forceApi) {
      dom.lblInfoApiStatus.textContent = '⏳ جاري الإثراء...';
    }

    try {
      const enriched = await window.QuranSyncApi.fetchSurahEnrichment(surahNumber, state.lang, { forceApi });
      if (enriched) surahApiEnrichCache.set(cacheKey, enriched);
      if (token === infoEnrichToken && state.viewSurahNumber === surahNumber) {
        renderSurahApiEnrichmentBox(enriched);
      }
      return enriched;
    } catch (e) {
      if (token === infoEnrichToken && state.viewSurahNumber === surahNumber && dom.lblInfoApiStatus) {
        dom.lblInfoApiStatus.textContent = 'مكتملة محلياً';
      }
      return null;
    }
  }

  // ==========================================
  // موسوعات السورة (تُدمج الخريطة الذهنية مع العمل/علمتني/الفضل/الخصائص)
  // ==========================================
  let encyclopediaRenderToken = 0;
  let encyclopediaLoadedFor = null;
  const studyUrls = ['chapter-studies.js?v=3.0.3', 'almatny-data.js?v=3.0.3'];
  let encyclopediaScriptsPromise = null;

  function loadEncyclopediaData() {
    if (window.CHAPTER_STUDIES && window.ALMATNY_SOURA) return Promise.resolve();
    if (!encyclopediaScriptsPromise) {
      const loadScript = (src) => new Promise((resolve, reject) => {
        if (document.querySelector(`script[data-encyclopedia="${src}"]`)) { resolve(); return; }
        const s = document.createElement('script');
        s.src = src;
        s.dataset.encyclopedia = src;
        s.onload = resolve;
        s.onerror = () => { s.remove(); reject(new Error(`missing ${src}`)); };
        document.head.appendChild(s);
      });
      encyclopediaScriptsPromise = Promise.all(studyUrls.map(loadScript)).catch(err => { encyclopediaScriptsPromise = null; throw err; });
    }
    return encyclopediaScriptsPromise;
  }

  function splitBrToParagraphs(text) {
    if (!text) return '';
    return String(text)
      .split(/<br\s*\/?>(?:\r?\n)?/i)
      .map(part => part.trim())
      .filter(part => part.length > 0)
      .map(part => `<p>${part}</p>`)
      .join('');
  }

  function appendEncyclopediaSections(container, surahNumber) {
    const cs = (window.CHAPTER_STUDIES || []).find(e => e.chapter_id === surahNumber) || {};
    const am = (window.ALMATNY_SOURA || []).find(e => e.chapter_id === surahNumber) || {};

    if (cs.title) {
      const sub = document.createElement('p');
      sub.className = 'encyclopedia-subtitle';
      sub.textContent = cs.title;
      container.appendChild(sub);
    }

    function formatKeyValues(items) {
      if (!Array.isArray(items) || items.length === 0) return '';
      return items
        .filter(it => it && (it.key || it.value))
        .map(it => `<p><strong class="custom_strong">${it.key || ''}</strong> ${(it.value || '').replace(/\n/g, '<br>')}</p>`)
        .join('');
    }

    const sections = [
      { title: '🏷️ تسمية السورة ومعناها', html: formatKeyValues(cs.section_2) },
      { title: '✨ لطائف ومحاور تدبرية', html: formatKeyValues(cs.section_1) },
      { title: '💡 العمل بالسورة', html: splitBrToParagraphs(cs.quran_working) },
      { title: '🧠 علمتني السورة', html: am.almatny_text || '' },
      { title: '🌟 فضل السورة', html: splitBrToParagraphs(cs.quran_fadel) },
      { title: '📌 خصائص السورة', html: splitBrToParagraphs(cs.quran_properties) }
    ];

    sections.forEach(sec => {
      if (!sec.html) return;
      const wrap = document.createElement('section');
      wrap.className = 'encyclopedia-section';
      const h = document.createElement('h4');
      h.className = 'encyclopedia-section-title';
      h.textContent = sec.title;
      wrap.appendChild(h);
      const body = document.createElement('div');
      body.className = 'encyclopedia-section-body';
      body.innerHTML = sec.html;
      wrap.appendChild(body);
      container.appendChild(wrap);
    });
  }

  function loadEncyclopediaForCurrentSurah(force) {
    const surahNum = state.viewSurahNumber;
    if (!surahNum || !dom.mindmapTopicsFlow) return;
    if (!force && encyclopediaLoadedFor === surahNum) return;

    const container = dom.mindmapTopicsFlow;
    container.querySelectorAll('.encyclopedia-hint, .encyclopedia-loading, .encyclopedia-section, .encyclopedia-subtitle')
      .forEach(el => el.remove());

    const loader = document.createElement('div');
    loader.className = 'encyclopedia-loading';
    loader.textContent = 'جاري تحميل الموسوعات...';
    container.appendChild(loader);

    const token = ++encyclopediaRenderToken;
    loadEncyclopediaData().then(() => {
      if (token !== encyclopediaRenderToken) return;
      loader.remove();
      appendEncyclopediaSections(container, surahNum);
      encyclopediaLoadedFor = surahNum;
    }).catch(() => {
      if (token !== encyclopediaRenderToken) return;
      loader.textContent = 'تعذر تحميل بيانات الموسوعات. تأكد من وجود ملفي chapter-studies.js و almatny-data.js.';
    });
  }

  function renderMindmap(surah) {
    dom.lblMindmapTitle.textContent = `📖 موسوعات سورة ${surah.nameAr}`;
    dom.mindmapTopicsFlow.innerHTML = '';
    encyclopediaRenderToken++;
    encyclopediaLoadedFor = null;

    // الخريطة الذهنية (المحاور) مدمجة داخل تبويب الموسوعات
    const mindTitle = document.createElement('h4');
    mindTitle.className = 'encyclopedia-section-title';
    mindTitle.textContent = '🗺️ الخريطة الذهنية ومحاور السورة';
    dom.mindmapTopicsFlow.appendChild(mindTitle);

    const topics = (surah.topics || '').split(/[؛;.]/).map(s => s.trim()).filter(s => s.length > 3);
    const blocks = topics.length > 0 ? topics : [surah.overview || ''];

    blocks.forEach((topic, idx) => {
      const block = document.createElement('div');
      block.className = 'mindmap-block';
      if (topics.length > 0) {
        const title = document.createElement('strong');
        title.textContent = `المحور ${idx + 1}: `;
        block.appendChild(title);
      }
      block.appendChild(document.createTextNode(topic));
      dom.mindmapTopicsFlow.appendChild(block);
    });

    const hint = document.createElement('p');
    hint.className = 'encyclopedia-hint';
    hint.textContent = 'تُعرض هنا موسوعات السورة: العمل بالسورة، وعلمتني السورة، وفضلها، وخصائصها.';
    dom.mindmapTopicsFlow.appendChild(hint);
  }

  function buildSurahEncyclopediaCardHtml(surah) {
    const cs = (window.CHAPTER_STUDIES || []).find(e => e.chapter_id === surah.number) || {};
    const am = (window.ALMATNY_SOURA || []).find(e => e.chapter_id === surah.number) || {};

    const formatKeyValues = (items) => {
      if (!Array.isArray(items) || items.length === 0) return '';
      return items
        .filter(it => it && (it.key || it.value))
        .map(it => `<p><strong class="custom_strong">${it.key || ''}</strong> ${(it.value || '').replace(/\n/g, '<br>')}</p>`)
        .join('');
    };

    const topics = (surah.topics || '').split(/[؛;.]/).map(s => s.trim()).filter(s => s.length > 3);
    const mindmapHtml = topics.length > 0
      ? topics.map((t, i) => `<div class="print-topic-item"><strong>المحور ${i + 1}:</strong> ${t}</div>`).join('')
      : (surah.overview ? `<p>${surah.overview}</p>` : '');

    const sections = [
      { title: '✨ مقاصد السورة وخلاصتها', html: surah.overview ? `<p>${surah.overview}</p>` : '' },
      { title: '🗺️ الخريطة الذهنية ومحاور السورة', html: mindmapHtml },
      { title: '🏷️ تسمية السورة ومعناها', html: formatKeyValues(cs.section_2) },
      { title: '💎 لطائف ومحاور تدبرية', html: formatKeyValues(cs.section_1) },
      { title: '💡 العمل بالسورة', html: splitBrToParagraphs(cs.quran_working) },
      { title: '🧠 علمتني السورة', html: am.almatny_text ? `<div class="almatny-flow">${am.almatny_text}</div>` : '' },
      { title: '🌟 فضل السورة', html: splitBrToParagraphs(cs.quran_fadel) },
      { title: '📌 خصائص السورة', html: splitBrToParagraphs(cs.quran_properties) }
    ];

    const sectionsHtml = sections
      .filter(s => s.html && s.html.trim().length > 0)
      .map(s => `
        <section class="print-sec">
          <h3 class="print-sec-title">${s.title}</h3>
          <div class="print-sec-body">${s.html}</div>
        </section>
      `).join('');

    return `
      <article class="print-surah-block">
        <header class="print-surah-header">
          <div class="print-surah-title-row">
            <h2>سورة ${surah.nameAr}</h2>
            <div class="print-badges">
              <span class="print-badge">${surah.isMeccan ? 'مكية' : 'مدنية'}</span>
              <span class="print-badge">عدد الآيات: ${surah.ayahs}</span>
              <span class="print-badge">ترتيب النزول: ${surah.revelationOrder}</span>
              <span class="print-badge">الصفحة: ${surah.startPage}</span>
            </div>
          </div>
          ${cs.title ? `<p class="print-surah-subtitle">${cs.title}</p>` : ''}
        </header>
        ${sectionsHtml}
      </article>
    `;
  }

  function printEncyclopediaPdf() {
    const runPrint = () => {
      const surah = SURAHS.find(s => s.number === (state.viewSurahNumber || state.currentSurahNumber || 78)) || SURAHS[1];
      const docTitle = `موسوعة سورة ${surah.nameAr} - المصحف المعلم`;
      const bodyCards = buildSurahEncyclopediaCardHtml(surah);

      let printRoot = dom.encyclopediaPrintRoot || document.getElementById('encyclopediaPrintRoot');
      if (!printRoot) {
        printRoot = document.createElement('div');
        printRoot.id = 'encyclopediaPrintRoot';
        printRoot.className = 'encyclopedia-print-root';
        document.body.appendChild(printRoot);
        dom.encyclopediaPrintRoot = printRoot;
      }

      printRoot.innerHTML = `
        <div class="print-cover-banner">
          <h1>${docTitle}</h1>
          <p>المصحف المعلم • <a dir="ltr" href="https://alhlhli.github.io/The-teacher-Quran/">https://alhlhli.github.io/The-teacher-Quran/</a></p>
          <p>المقاصد • الخريطة الذهنية • اللطائف التدبرية • العمل بالسورة • علمتني السورة • الفضائل والخصائص</p>
        </div>
        ${bodyCards}
      `;

      const originalTitle = document.title;
      document.title = docTitle;
      app.ui.updateStatus(`جاري فتح شاشة الطباعة (${docTitle})...`);

      const cleanupAfterPrint = () => {
        document.title = originalTitle;
        printRoot.innerHTML = '';
        window.removeEventListener('afterprint', cleanupAfterPrint);
      };
      window.addEventListener('afterprint', cleanupAfterPrint);

      window.print();
    };

    if (window.CHAPTER_STUDIES && window.ALMATNY_SOURA) {
      runPrint();
    } else {
      loadEncyclopediaData().then(runPrint).catch(() => {
        app.ui.updateStatus('تعذر تحميل بيانات الموسوعات للطباعة');
      });
    }
  }

  let tafsirItems = []; // [{ el, start, end }] عناصر التفسير المعروضة حالياً
  let tafsirRenderToken = 0;
  const tafsirScripts = new Map();

  // كل كتاب تفسير في ملف مستقل (tafsir/<name>.js) مع استكمال تلقائي لبقية السور (2..77) وكتب API عبر QuranSyncApi
  function loadTafsirEdition(edition) {
    if (window.QURAN_TAFSIRS && window.QURAN_TAFSIRS[edition]) {
      return Promise.resolve(window.QURAN_TAFSIRS[edition]);
    }
    if (window.QuranSyncApi && window.QuranSyncApi.TAFSIR_API_MAP[edition] && window.QuranSyncApi.TAFSIR_API_MAP[edition].apiOnly) {
      window.QURAN_TAFSIRS = window.QURAN_TAFSIRS || {};
      window.QURAN_TAFSIRS[edition] = window.QURAN_TAFSIRS[edition] || {};
      return Promise.resolve(window.QURAN_TAFSIRS[edition]);
    }
    if (!tafsirScripts.has(edition)) {
      tafsirScripts.set(edition, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `tafsir/${edition}.js`;
        script.onload = () => {
          if (window.QURAN_TAFSIRS && window.QURAN_TAFSIRS[edition]) resolve(window.QURAN_TAFSIRS[edition]);
          else reject(new Error(`Tafsir data missing: ${edition}`));
        };
        script.onerror = () => reject(new Error(`Tafsir file not found: ${edition}`));
        document.head.appendChild(script);
      }).catch(err => {
        tafsirScripts.delete(edition);
        throw err;
      }));
    }
    return tafsirScripts.get(edition);
  }

  function showTafsirMessage(text) {
    tafsirItems = [];
    dom.tafsirVersesList.innerHTML = '';
    const msg = document.createElement('div');
    msg.className = 'tafsir-message';
    msg.textContent = text;
    dom.tafsirVersesList.appendChild(msg);
  }

  function updateTafsirSourceBadge(source) {
    if (!dom.lblTafsirSourceBadge) return;
    const isApi = Boolean(source && (source === 'api' || source.indexOf('api-') === 0));
    const isCached = (source === 'cache' || source === 'api-cached');
    dom.lblTafsirSourceBadge.classList.toggle('api-live', isApi || isCached);
    if (isApi) dom.lblTafsirSourceBadge.textContent = '🌐 عبر API';
    else if (isCached) dom.lblTafsirSourceBadge.textContent = '💾 محفوظ من API';
    else if (source === 'local') dom.lblTafsirSourceBadge.textContent = '✅ أوفلاين';
    else dom.lblTafsirSourceBadge.textContent = '';
  }

  async function loadTafsirForSurah(surahNumber, forceApi = false) {
    const surah = SURAHS.find(s => s.number === surahNumber);
    if (!surah) return;

    const edition = state.tafsirEdition;
    const renderKey = surahNumber + '/' + edition;
    if (!forceApi && dom.tafsirVersesList.dataset.renderKey === renderKey) {
      syncTafsirHighlight(state.activeVerse, 'center');
      return;
    }
    delete dom.tafsirVersesList.dataset.renderKey;
    const token = ++tafsirRenderToken;
    dom.lblTafsirSurahTitle.textContent = `تفسير سورة ${surah.nameAr}`;

    if (forceApi) {
      updateTafsirSourceBadge('');
      showTafsirMessage('جاري جلب التفسير وتحديثه عبر API...');
    } else {
      const hasLocalSurah = !!(window.QURAN_TAFSIRS && window.QURAN_TAFSIRS[edition] && window.QURAN_TAFSIRS[edition][surahNumber]);
      if (!hasLocalSurah) showTafsirMessage('جاري تحميل التفسير...');
    }

    try {
      await loadTafsirEdition(edition).catch(() => null);
      if (token !== tafsirRenderToken) return;

      if (window.QuranSyncApi) {
        const res = await window.QuranSyncApi.resolveTafsirSurah(edition, surahNumber, {
          forceApi,
          allowApi: state.autoFetchMetadataApi || forceApi
        });
        if (token !== tafsirRenderToken) return;
        if (res && res.map && Object.keys(res.map).length > 0) {
          updateTafsirSourceBadge(res.source);
          renderTafsirItems(surah, res.map);
          return;
        }
      }

      const localData = (window.QURAN_TAFSIRS && window.QURAN_TAFSIRS[edition]) || {};
      if (localData[surahNumber] && Object.keys(localData[surahNumber]).length > 0) {
        updateTafsirSourceBadge('local');
        renderTafsirItems(surah, localData[surahNumber]);
      } else {
        updateTafsirSourceBadge('');
        showTafsirMessage('لا يتوفر هذا التفسير لهذه السورة حالياً. يمكنك تفعيل الجلب عبر API أو اختيار التفسير الميسر / السعدي / الجلالين / المختصر.');
      }
    } catch (err) {
      console.warn(err);
      if (token === tafsirRenderToken) {
        updateTafsirSourceBadge('');
        showTafsirMessage('تعذر تحميل التفسير من الملف المحلي أو عبر API.');
      }
    }
  }

  // الآيات التي يشرحها الكتاب معاً (قيمتها رقم الآية الأولى في المجموعة) تُعرض في بطاقة واحدة
  function renderTafsirItems(surah, surahMap) {
    const groups = [];
    surah.verses.forEach(v => {
      const entry = surahMap[v.num];
      const last = groups[groups.length - 1];
      if (typeof entry === 'number' && last) {
        last.end = v.num;
      } else {
        groups.push({ start: v.num, end: v.num, text: (typeof entry === 'string') ? entry : '' });
      }
    });

    dom.tafsirVersesList.innerHTML = '';
    tafsirItems = groups.map(group => {
      const el = buildTafsirItem(group);
      dom.tafsirVersesList.appendChild(el);
      return { el, start: group.start, end: group.end };
    });

    dom.tafsirVersesList.dataset.renderKey = surah.number + '/' + state.tafsirEdition;
    syncTafsirHighlight(state.activeVerse, 'center');
  }

  function buildTafsirItem(group) {
    const item = document.createElement('div');
    item.className = 'tafsir-item';
    item.setAttribute('data-verse', group.start);

    const head = document.createElement('div');
    head.className = 'tafsir-item-head';

    const label = document.createElement('div');
    label.className = 'tafsir-verse-label';
    label.textContent = (group.start === group.end) ? `الآية ${group.start}:` : `الآيات ${group.start} – ${group.end}:`;

    const toText = document.createElement('button');
    toText.type = 'button';
    toText.className = 'tafsir-goto-text';
    toText.textContent = '📜 النص';
    toText.title = 'الانتقال إلى نص هذه الآية في الرسم العثماني';
    toText.addEventListener('click', (e) => {
      e.stopPropagation();
      app.mushaf.openVerseInTab('text', group.start);
    });

    head.appendChild(label);
    head.appendChild(toText);

    const body = document.createElement('div');
    body.className = 'tafsir-verse-body';
    body.textContent = group.text || 'لا يتوفر نص تفسير لهذه الآية في هذا الكتاب.';

    item.appendChild(head);
    item.appendChild(body);

    item.addEventListener('click', () => {
      if (window.getSelection().toString()) return; // المستخدم يحدد نصاً للقراءة أو النسخ
      app.sync.seekToVerse(group.start);
    });
    return item;
  }

  function syncTafsirHighlight(verseNum, scrollBlock) {
    let activeEl = null;
    tafsirItems.forEach(it => {
      const isActive = verseNum >= it.start && verseNum <= it.end;
      it.el.classList.toggle('tafsir-active', isActive);
      if (isActive) activeEl = it.el;
    });
    if (activeEl && scrollBlock && state.currentMushafTab === 'tafsir') {
      app.mushaf.scrollIntoPanel(activeEl, scrollBlock);
    }
  }

  return {
    enrichSurahFromApi, loadEncyclopediaForCurrentSurah,
    tafsirElement: verse => tafsirItems.find(it => verse >= it.start && verse <= it.end)?.el,
    renderSurahInfo, loadTafsirForSurah,
    renderMindmap, syncTafsirHighlight, loadTafsirEdition, clearEnrichment: () => surahApiEnrichCache.clear(),
    studyUrls, updateTafsirSourceBadge, printEncyclopediaPdf
  };
}
