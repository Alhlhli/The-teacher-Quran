'use strict';

function createLibrary(app) {
  const {
    getAvailableSurahNumbers, state, isReciterSurahAvailable, RECITERS, dom, SURAHS, clampJuzNum,
    clampSurahNum, pickAllowed
  } = app.model;

  // ==========================================
  // RECITERS SELECTOR BAR
  // ==========================================
  function formatReciterTag(reciter) {
    const count = getAvailableSurahNumbers(reciter).length;
    if (state.lang === 'fr') return `${count} sourates`;
    if (state.lang === 'en') return `${count} surahs`;
    return `${count} سورة`;
  }

  function syncRecitersAvailabilityBadges() {
    const surahNum = state.viewSurahNumber;
    const playing = state.currentSurahNumber || surahNum;
    for (const option of dom.selPlayerReciter.options) {
      option.disabled = Boolean(playing && !isReciterSurahAvailable(Number(option.value), playing));
    }
    if (dom.selPlayerReciter.dataset.current !== String(state.reciterId)) {
      dom.selPlayerReciter.dataset.current = String(state.reciterId);
      document.dispatchEvent(new Event('quran:reciter'));
    }
    dom.selPlayerReciter.value = String(state.reciterId);
    document.querySelectorAll('.reciter-card').forEach(c => {
      const rId = parseInt(c.getAttribute('data-id'), 10);
      c.classList.toggle('active', rId === state.reciterId);
      const avail = !surahNum || isReciterSurahAvailable(rId, surahNum);
      c.classList.toggle('reciter-unavailable-surah', !avail);
      const r = RECITERS.find(x => x.id === rId);
      if (r) {
        const name = app.ui.getReciterDisplayName(r);
        c.title = avail
          ? `${name} (${formatReciterTag(r)})`
          : `${name} — ${state.lang === 'ar' ? 'لا تتوفر نسخة مكرّرة كاملة لهذه السورة' :
            state.lang === 'fr' ? 'Répétition complète indisponible' : 'No complete repeat track for this surah'}`;
      }
    });
  }

  function renderRecitersBar() {
    dom.recitersList.replaceChildren();
    const lang = state.lang === 'ar' ? 'Ar' : state.lang === 'fr' ? 'Fr' : 'En';
    dom.selPlayerReciter.replaceChildren(...RECITERS.map(r => {
      const option = new Option(r['name' + lang + 'Short'], r.id);
      option.title = r['name' + lang + 'Full'] + ' · ' + formatReciterTag(r);
      return option;
    }));

    RECITERS.forEach(reciter => {
      const card = document.createElement('div');
      const curView = state.viewSurahNumber;
      const availForView = !curView || isReciterSurahAvailable(reciter, curView);
      card.className = `reciter-card ${reciter.id === state.reciterId ? 'active' : ''} ${availForView ? '' : 'reciter-unavailable-surah'}`;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('data-id', reciter.id);
      card.title = `${app.ui.getReciterDisplayName(reciter)} (${formatReciterTag(reciter)})`;

      const info = document.createElement('div');
      info.className = 'reciter-info';
      const name = document.createElement('span');
      name.className = 'reciter-name';
      name.textContent = app.ui.getReciterDisplayName(reciter);
      const tag = document.createElement('span');
      tag.className = 'reciter-tag';
      const prefix = (state.lang === 'ar') ? 'المصحف المعلم' : ((state.lang === 'fr') ? 'Coran Enseignant' : 'Teacher Quran');
      tag.textContent = `${prefix} · ${formatReciterTag(reciter)}`;
      info.appendChild(name);
      info.appendChild(tag);

      card.appendChild(info);

      card.addEventListener('click', () => selectReciter(reciter.id));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectReciter(reciter.id);
        }
      });

      dom.recitersList.appendChild(card);
    });
    syncRecitersAvailabilityBadges();
  }

  function selectReciter(reciterId) {
    if (state.reciterId === reciterId) return;

    // نلتقط موضع التشغيل والكلمة الحالية قبل تغيير القارئ
    const hasActiveAudio = state.currentSurahNumber !== null;
    // The media element changes synchronously, whereas play/pause events arrive later.
    const wasPlaying = !dom.audio.paused && !dom.audio.ended;
    const oldTimeSec = hasActiveAudio ? (dom.audio.currentTime || 0) : 0;
    const target = hasActiveAudio ? app.sync.playbackTarget(oldTimeSec, dom.audio.duration) : null;

    state.reciterId = reciterId;
    localStorage.setItem('quran_reciter_id', reciterId);

    const newReciter = getCurrentReciter();
    app.ui.updateStatus((state.lang === 'ar' ? 'تم اختيار: ' : 'Selected: ') + app.ui.getReciterDisplayName(newReciter));

    syncRecitersAvailabilityBadges();
    app.ui.updateDownloadButtonsLabels();
    app.downloads.updateDownloadEstimateUI();
    app.sync.updateSyncStatusUI();
    renderSurahCards();
    app.player.updateNowPlayingInfo();

    if (!hasActiveAudio) return;

    // نفس الكلمة عند القارئ الجديد، وإلا نفس الموضع الزمني
    app.player.loadAudio(state.currentSurahNumber, oldTimeSec, wasPlaying, target);
  }

  function getCurrentReciter() {
    return RECITERS.find(r => r.id === state.reciterId) || RECITERS[0];
  }

  // ==========================================
  // 7b. JUZ & VIEW SCOPE ENGINE (114 السور • 30 جزءاً)
  // ==========================================
  function getJuzNumber(j) {
    return (j && (j.number || j.id)) || 0;
  }

  function getSurahJuzs(surah) {
    if (surah && Array.isArray(surah.juzs) && surah.juzs.length > 0) return surah.juzs;
    const juzs = window.QURAN_JUZS || [];
    const out = [];
    for (const j of juzs) {
      const s0 = j.startSurah || j.firstSurah || 0;
      const s1 = j.endSurah || j.lastSurah || 0;
      if (surah && ((Array.isArray(j.surahs) && j.surahs.includes(surah.number)) || (surah.number >= s0 && surah.number <= s1))) {
        const jNum = getJuzNumber(j);
        if (jNum) out.push(jNum);
      }
    }
    return out.length > 0 ? out : [1];
  }

  function formatJuzOptionLabel(j) {
    if (!j) return '';
    const num = getJuzNumber(j);
    const name = j.nameAr ? `: ${j.nameAr}` : '';
    const pages = (j.startPage && j.endPage) ? ` (ص ${j.startPage}–${j.endPage})` : '';
    if (state.lang === 'en') return `Juz ${num}${name}${j.startPage ? ` (p.${j.startPage}–${j.endPage})` : ''}`;
    if (state.lang === 'fr') return `Juz ${num}${name}${j.startPage ? ` (p.${j.startPage}–${j.endPage})` : ''}`;
    return `الجزء ${num}${name}${pages}`;
  }

  function getScopeSurahsSet(scopeMode, singleJuz, multiJuzSet, rangeFrom, rangeTo) {
    const mode = scopeMode || state.viewScopeMode;
    const allNums = SURAHS.map(s => s.number);
    if (mode === 'all') return new Set(allNums);

    const juzList = window.QURAN_JUZS || [];
    if (mode === 'single_juz') {
      const targetJuz = clampJuzNum(singleJuz !== undefined ? singleJuz : state.singleJuz, 30);
      const jObj = juzList.find(j => getJuzNumber(j) === targetJuz);
      if (jObj && Array.isArray(jObj.surahs)) return new Set(jObj.surahs);
      return new Set(allNums.filter(n => {
        const sObj = SURAHS.find(s => s.number === n);
        return sObj && getSurahJuzs(sObj).includes(targetJuz);
      }));
    }

    if (mode === 'multi_juz') {
      const picked = multiJuzSet || state.multiJuzs;
      if (!picked || picked.size === 0) return new Set();
      const out = new Set();
      picked.forEach(jId => {
        const jObj = juzList.find(j => getJuzNumber(j) === jId);
        if (jObj && Array.isArray(jObj.surahs)) {
          jObj.surahs.forEach(n => out.add(n));
        } else {
          SURAHS.forEach(s => { if (getSurahJuzs(s).includes(jId)) out.add(s.number); });
        }
      });
      return out;
    }

    if (mode === 'surah_range') {
      const a = clampSurahNum(rangeFrom !== undefined ? rangeFrom : state.rangeFromSurah, 1);
      const b = clampSurahNum(rangeTo !== undefined ? rangeTo : state.rangeToSurah, 114);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      return new Set(allNums.filter(n => n >= lo && n <= hi));
    }

    return new Set(allNums);
  }

  function getScopedSurahsList() {
    const set = getScopeSurahsSet();
    return SURAHS.filter(s => set.has(s.number));
  }

  function getScopeDisplayTitle() {
    const isAr = (state.lang === 'ar');
    const isFr = (state.lang === 'fr');
    const count = getScopedSurahsList().length;
    if (state.viewScopeMode === 'single_juz') {
      const j = (window.QURAN_JUZS || []).find(x => getJuzNumber(x) === state.singleJuz);
      const title = j ? (isAr ? `الجزء ${getJuzNumber(j)} (${j.nameAr || ''})` : `Juz ${getJuzNumber(j)}`) : `Juz ${state.singleJuz}`;
      return isAr ? `${title} • ${count} سورة` : (isFr ? `${title} • ${count} sourates` : `${title} • ${count} surahs`);
    }
    if (state.viewScopeMode === 'multi_juz') {
      const nums = Array.from(state.multiJuzs).sort((a, b) => a - b);
      const label = nums.length > 0 ? nums.join('، ') : '—';
      return isAr ? `${nums.length} أجزاء (${label}) • ${count} سورة` : `${nums.length} Juz (${nums.join(', ')}) • ${count}`;
    }
    if (state.viewScopeMode === 'surah_range') {
      const lo = Math.min(state.rangeFromSurah, state.rangeToSurah);
      const hi = Math.max(state.rangeFromSurah, state.rangeToSurah);
      return isAr ? `السور (${lo} – ${hi}) • ${count} سورة` : `Surahs (${lo}–${hi}) • ${count}`;
    }
    return isAr ? `المصحف كاملاً • ${count} سورة` : (isFr ? `Coran complet • ${count} sourates` : `Full Quran • ${count} surahs`);
  }

  function renderJuzPickerGrid(gridEl, selectedSet, onToggle) {
    if (!gridEl) return;
    gridEl.innerHTML = '';
    const juzs = window.QURAN_JUZS || Array.from({ length: 30 }, (_, i) => ({ number: i + 1, nameAr: `الجزء ${i + 1}` }));
    juzs.forEach(j => {
      const jNum = getJuzNumber(j);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `juz-btn-cell ${selectedSet.has(jNum) ? 'selected' : ''}`;
      btn.textContent = String(jNum);
      btn.title = formatJuzOptionLabel(j);
      btn.addEventListener('click', () => onToggle(jNum));
      gridEl.appendChild(btn);
    });
  }

  function renderDlRecitersChecklist() {
    if (!dom.dlRecitersChecklist) return;
    dom.dlRecitersChecklist.innerHTML = '';
    RECITERS.forEach(r => {
      const lbl = document.createElement('label');
      lbl.className = 'check-label';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = state.dlRecitersCustom.has(r.id);
      chk.addEventListener('change', () => {
        if (chk.checked) state.dlRecitersCustom.add(r.id);
        else state.dlRecitersCustom.delete(r.id);
        localStorage.setItem('quran_dl_reciters_custom', JSON.stringify(Array.from(state.dlRecitersCustom)));
        app.downloads.updateDownloadEstimateUI();
      });
      const sp = document.createElement('span');
      sp.textContent = `${app.ui.getReciterDisplayName(r)} (${getAvailableSurahNumbers(r).length})`;
      lbl.appendChild(chk);
      lbl.appendChild(sp);
      dom.dlRecitersChecklist.appendChild(lbl);
    });
  }

  function populateJuzSelect(selectEl, selectedJuz) {
    if (!selectEl) return;
    selectEl.innerHTML = '';
    const juzs = window.QURAN_JUZS || Array.from({ length: 30 }, (_, i) => ({ number: i + 1, nameAr: '', startPage: 1, endPage: 604 }));
    juzs.forEach(j => {
      selectEl.appendChild(new Option(formatJuzOptionLabel(j), String(getJuzNumber(j))));
    });
    selectEl.value = String(selectedJuz);
  }

  function refreshDlMultiJuzGrid() {
    renderJuzPickerGrid(dom.dlMultiJuzGrid, state.dlMultiJuzs, (jId) => {
      if (state.dlMultiJuzs.has(jId)) state.dlMultiJuzs.delete(jId);
      else state.dlMultiJuzs.add(jId);
      localStorage.setItem('quran_dl_multi_juzs', JSON.stringify(Array.from(state.dlMultiJuzs)));
      refreshDlMultiJuzGrid();
      app.downloads.updateDownloadEstimateUI();
    });
  }

  function initScopeAndDownloadPickers() {
    populateJuzSelect(dom.selQuickJuz, state.singleJuz);
    populateJuzSelect(dom.selSingleJuz, state.singleJuz);
    populateJuzSelect(dom.selDlSingleJuz, state.dlSingleJuz);

    refreshDlMultiJuzGrid();
    renderDlRecitersChecklist();
  }

  function updateViewScopeUI() {
    const mode = state.viewScopeMode;
    document.querySelectorAll('#viewScopeBar .scope-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-scope') === mode);
    });

    if (dom.selQuickJuz) {
      dom.selQuickJuz.style.display = (mode === 'single_juz') ? 'inline-block' : 'none';
      dom.selQuickJuz.value = String(state.singleJuz);
    }
    if (dom.btnOpenScopeSettings) {
      dom.btnOpenScopeSettings.style.display = (mode === 'multi_juz' || mode === 'surah_range') ? 'inline-flex' : 'none';
    }
    if (dom.lblScopeBadge) {
      dom.lblScopeBadge.textContent = getScopeDisplayTitle();
    }
    if (dom.lblInfo) {
      dom.lblInfo.textContent = getScopeDisplayTitle();
    }

    if (dom.rbScopeAll) dom.rbScopeAll.checked = (mode === 'all');
    if (dom.rbScopeSingleJuz) dom.rbScopeSingleJuz.checked = (mode === 'single_juz');
    if (dom.rbScopeMultiJuz) dom.rbScopeMultiJuz.checked = (mode === 'multi_juz');
    if (dom.rbScopeRange) dom.rbScopeRange.checked = (mode === 'surah_range');

    if (dom.scopeSingleJuzWrap) dom.scopeSingleJuzWrap.style.display = (mode === 'single_juz') ? 'block' : 'none';
    if (dom.scopeMultiJuzWrap) dom.scopeMultiJuzWrap.style.display = (mode === 'multi_juz') ? 'block' : 'none';
    if (dom.scopeRangeWrap) dom.scopeRangeWrap.style.display = (mode === 'surah_range') ? 'block' : 'none';

    if (dom.selSingleJuz) dom.selSingleJuz.value = String(state.singleJuz);
    if (dom.inpScopeFromSurah) dom.inpScopeFromSurah.value = String(state.rangeFromSurah);
    if (dom.inpScopeToSurah) dom.inpScopeToSurah.value = String(state.rangeToSurah);

    renderJuzPickerGrid(dom.multiJuzGrid, state.multiJuzs, (jId) => {
      if (state.multiJuzs.has(jId)) state.multiJuzs.delete(jId);
      else state.multiJuzs.add(jId);
      localStorage.setItem('quran_multi_juzs', JSON.stringify(Array.from(state.multiJuzs)));
      setViewScopeMode('multi_juz');
    });
  }

  function setViewScopeMode(mode, options = {}) {
    state.viewScopeMode = pickAllowed(mode, ['all', 'single_juz', 'multi_juz', 'surah_range'], 'all');
    localStorage.setItem('quran_view_scope_mode', state.viewScopeMode);
    updateViewScopeUI();
    renderSurahCards();
    app.mushaf.populateQuickNavSurahs();
    updateSelectionToolbar();
    app.downloads.updateDownloadEstimateUI();

    if (state.scopeAutoOpenFirst && !options.skipAutoOpen) {
      const scoped = getScopedSurahsList();
      if (scoped.length > 0 && (!state.viewSurahNumber || !scoped.some(s => s.number === state.viewSurahNumber))) {
        app.mushaf.loadSurahInMushaf(scoped[0].number);
      }
    }
  }

  // ==========================================
  // SURAH CARDS GRID & RENDERING
  // ==========================================
  function titleImage(number) {
    return number === 1 || number >= 78 ? 'Assets/SurahTitles/' + String(number).padStart(3, '0') + '.png' : null;
  }

  function renderSurahCards() {
    dom.cardsGrid.innerHTML = '';
    const filteredSurahs = getFilteredSurahs();

    if (filteredSurahs.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.style.cssText = 'grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-secondary); font-size: 1rem;';
      emptyMsg.textContent = (state.lang === 'ar') ? 'لا توجد سور مطابقة لنطاق العرض أو البحث الحالي' : 'No matching surahs found';
      dom.cardsGrid.appendChild(emptyMsg);
      return;
    }

    filteredSurahs.forEach(surah => {
      const isSelected = state.selectedSurahNumbers.has(surah.number);
      const isPlaying = (state.currentSurahNumber === surah.number && state.isPlaying);
      const isFav = state.favorites.has(surah.number);
      const isCached = app.downloads.isSurahCached(surah.number);
      const isAvail = isReciterSurahAvailable(state.reciterId, surah.number);

      const card = document.createElement('div');
      card.className = `surah-card ${isSelected ? 'selected' : ''} ${isPlaying ? 'playing' : ''} ${isFav ? 'is-favorite' : ''} ${isAvail ? '' : 'surah-unavailable'}`;
      card.setAttribute('data-number', surah.number);
      card.setAttribute('tabindex', '0');
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${app.ui.getSurahName(surah)}, ${surah.ayahs} ${app.ui.t('ayahs')}`);
      if (!isAvail) {
        card.title = state.lang === 'ar' ? 'للقراءة والتسميع، لا يتوفر تسجيل تعليمي كامل لهذا القارئ' : 'No complete teaching recording for this reciter';
      }

      // Row 1: Header (Number Badge + State Icon / Fav Star)
      const headerRow = document.createElement('div');
      headerRow.className = 'card-header-row';

      const numBadge = document.createElement('span');
      numBadge.className = 'surah-num-badge';
      numBadge.textContent = state.showCardNumbers ? surah.number : '';
      if (!state.showCardNumbers) numBadge.style.visibility = 'hidden';

      const rightIcons = document.createElement('div');
      rightIcons.style.display = 'flex';
      rightIcons.style.alignItems = 'center';
      rightIcons.style.gap = '4px';

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'card-fav-btn';
      favBtn.title = isFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة';
      favBtn.textContent = isFav ? '★' : '☆';
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(surah.number);
      });
      rightIcons.appendChild(favBtn);

      if (isPlaying) {
        const playIcon = document.createElement('span');
        playIcon.className = 'card-state-icon';
        playIcon.textContent = '▶';
        rightIcons.appendChild(playIcon);
      } else if (isSelected) {
        const checkIcon = document.createElement('span');
        checkIcon.className = 'card-state-icon';
        checkIcon.textContent = '✓';
        rightIcons.appendChild(checkIcon);
      }

      headerRow.appendChild(numBadge);
      headerRow.appendChild(rightIcons);

      // Row 2: Title (Calligraphy Image for Juz Amma & Al-Fatihah; clean Quranic Typography for Surahs 2..77)
      const titleRow = document.createElement('div');
      titleRow.className = 'card-title-row';

      const image = titleImage(surah.number);
      const showName = () => {
        const textSpan = document.createElement('span');
        textSpan.className = 'surah-text-title';
        textSpan.textContent = surah.nameAr;
        titleRow.replaceChildren(textSpan);
      };
      if (image) {
        const img = document.createElement('img');
        img.className = 'surah-calligraphy-img';
        img.alt = surah.nameAr;
        img.loading = 'lazy';
        img.onerror = showName;
        img.src = image;
        titleRow.appendChild(img);
      } else {
        showName();
      }

      // Row 3: Bottom Info (Ayah count or Now Playing)
      const infoRow = document.createElement('div');
      infoRow.className = 'card-info-row';

      const ayahLabel = document.createElement('span');
      ayahLabel.className = 'ayah-count-label';
      if (isPlaying) {
        ayahLabel.textContent = `▶ ${app.ui.t('nowPlaying')}`;
      } else if (state.showCardAyahs) {
        ayahLabel.textContent = `${surah.ayahs} ${app.ui.t('ayahs')}`;
      }
      if (ayahLabel.textContent) infoRow.appendChild(ayahLabel);

      if (!isAvail && !isCached) {
        const unavailBadge = document.createElement('span');
        unavailBadge.className = 'card-unavail-badge';
        unavailBadge.textContent = (state.lang === 'ar') ? 'بلا صوت' : 'No audio';
        infoRow.appendChild(unavailBadge);
      }

      if (isCached) {
        const offlineDot = document.createElement('span');
        offlineDot.className = 'offline-dot';
        offlineDot.title = 'محملة للاستماع أوفلاين';
        infoRow.appendChild(offlineDot);
      }

      card.appendChild(headerRow);
      card.appendChild(titleRow);
      card.appendChild(infoRow);

      // Optional extra meta badges (Juz / Revelation / Pages)
      if (state.showJuzBadgesOnCards || state.showCardRevelation || state.showCardPages) {
        const metaRow = document.createElement('div');
        metaRow.className = 'card-meta-tags';
        if (state.showJuzBadgesOnCards) {
          const juzs = getSurahJuzs(surah);
          const jb = document.createElement('span');
          jb.className = 'surah-juz-badge';
          jb.textContent = juzs.length > 1 ? `ج ${juzs[0]}–${juzs[juzs.length - 1]}` : `ج ${juzs[0]}`;
          metaRow.appendChild(jb);
        }
        if (state.showCardRevelation) {
          const rb = document.createElement('span');
          rb.className = 'surah-rev-badge';
          rb.textContent = surah.isMeccan ? 'مكية' : 'مدنية';
          metaRow.appendChild(rb);
        }
        if (state.showCardPages) {
          const pb = document.createElement('span');
          pb.className = 'surah-juz-badge';
          pb.textContent = surah.startPage === surah.endPage ? `ص ${surah.startPage}` : `ص ${surah.startPage}–${surah.endPage}`;
          metaRow.appendChild(pb);
        }
        card.appendChild(metaRow);
      }

      card.addEventListener('click', () => handleCardClick(surah.number));
      card.addEventListener('dblclick', () => { if (!state.instantPlay) app.player.playSurah(surah.number); });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleCardClick(surah.number);
        else if (e.key === ' ') { e.preventDefault(); app.player.playSurah(surah.number); }
      });

      dom.cardsGrid.appendChild(card);
    });
  }

  function handleCardClick(surahNumber) {
    // في نمط الاختيار المتعدد: النقر يضيف/يزيل السورة من التحديد فقط دون تشغيل
    if (state.selectionMode === 'multi') {
      toggleCardSelection(surahNumber);
      app.mushaf.loadSurahInMushaf(surahNumber);
      return;
    }

    // نمط الاختيار الفردي
    if (state.instantPlay) {
      state.selectedSurahNumbers.clear();
      state.selectedSurahNumbers.add(surahNumber);
      updateSelectionToolbar();
      app.player.playSurah(surahNumber);
    } else {
      toggleCardSelection(surahNumber);
      app.mushaf.loadSurahInMushaf(surahNumber);
    }
  }

  function toggleCardSelection(surahNumber) {
    if (state.selectionMode === 'single') {
      if (state.selectedSurahNumbers.has(surahNumber)) {
        state.selectedSurahNumbers.clear();
      } else {
        state.selectedSurahNumbers.clear();
        state.selectedSurahNumbers.add(surahNumber);
      }
    } else {
      if (state.selectedSurahNumbers.has(surahNumber)) {
        state.selectedSurahNumbers.delete(surahNumber);
      } else {
        state.selectedSurahNumbers.add(surahNumber);
      }
    }
    updateSelectionToolbar();
    renderSurahCards();
  }

  function toggleFavorite(surahNumber) {
    if (state.favorites.has(surahNumber)) {
      state.favorites.delete(surahNumber);
    } else {
      state.favorites.add(surahNumber);
    }
    localStorage.setItem('quran_favorites', JSON.stringify(Array.from(state.favorites)));
    renderSurahCards();
  }

  function getFilteredSurahs() {
    const scopeSet = getScopeSurahsSet();
    let list = SURAHS.filter(s => scopeSet.has(s.number));

    if (state.hideUnavailableSurahs) {
      list = list.filter(s => isReciterSurahAvailable(state.reciterId, s.number));
    }

    if (state.filterFavorites) {
      list = list.filter(s => state.favorites.has(s.number));
    }

    if (state.searchQuery) {
      const q = state.searchQuery.trim().toLowerCase()
        .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))      // ٠-٩ → 0-9
        .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));     // ۰-۹ → 0-9
      const normalizeAr = (str) => {
        return str
          .replace(/[أإآ]/g, 'ا')
          .replace(/ة/g, 'ه')
          .replace(/ى/g, 'ي')
          .replace(/[\u064B-\u065F]/g, '');
      };
      const qNorm = normalizeAr(q);

      list = list.filter(s => {
        const numMatch = s.number.toString().includes(q);
        const arNorm = normalizeAr(s.nameAr);
        const arMatch = arNorm.includes(qNorm);
        const enMatch = (s.nameEn || '').toLowerCase().includes(q);
        const frMatch = (s.nameFr || '').toLowerCase().includes(q);
        return numMatch || arMatch || enMatch || frMatch;
      });
    }

    return list;
  }

  // ==========================================
  // TOOLBAR & SELECTION
  // ==========================================
  function setSelectionMode(mode) {
    state.selectionMode = mode;
    localStorage.setItem('quran_selection_mode', mode);
    dom.btnSingleSelect.classList.toggle('active-mode', mode === 'single');
    dom.btnMultiSelect.classList.toggle('active-mode', mode === 'multi');
    updateSelectionToolbar();
  }

  function selectAllSurahs() {
    const visible = getFilteredSurahs();
    state.selectedSurahNumbers = new Set((visible.length ? visible : SURAHS).map(s => s.number));
    setSelectionMode('multi');
    updateSelectionToolbar();
    renderSurahCards();
  }

  function deselectAllSurahs() {
    state.selectedSurahNumbers.clear();
    updateSelectionToolbar();
    renderSurahCards();
  }

  function invertSelection() {
    const pool = getScopedSurahsList();
    const inverted = new Set();
    (pool.length ? pool : SURAHS).forEach(s => {
      if (!state.selectedSurahNumbers.has(s.number)) {
        inverted.add(s.number);
      }
    });
    state.selectedSurahNumbers = inverted;
    setSelectionMode('multi');
    updateSelectionToolbar();
    renderSurahCards();
  }

  // إعادة ضبط شاملة: البرنامج والعرض وكل المحفوظ في المتصفح — عدا التحميلات الأوفلاين
  function fullReset() {
    if (!confirm('سيتم إعادة ضبط البرنامج بالكامل: المظهر واللغة والإعدادات والمفضلة والإحصائيات ومواضع الاستماع ونسبة العرض. لن تُحذف التحميلات المحفوظة (الأوفلاين). هل تريد المتابعة؟')) {
      return;
    }
    // حذف كل الإعدادات المحفوظة في localStorage (لا تمسّ ذاكرة التحميلات في Cache API)
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.indexOf('quran_') === 0) keys.push(key);
    }
    keys.forEach(k => localStorage.removeItem(k));
    // إعادة تحميل البرنامج بحالة المصنع الافتراضية
    window.location.reload();
  }

  function updateSelectionToolbar() {
    const count = state.selectedSurahNumbers.size;
    const scopedTotal = getScopedSurahsList().length || SURAHS.length;

    dom.lblSelectionSummary.hidden = count === 0;
    if (count === 0) {
      dom.lblSelectionSummary.textContent = app.ui.t('noSelection');
      dom.lblPlayMain.textContent = app.ui.t('playAll');
    } else {
      dom.lblSelectionSummary.textContent = app.ui.t('selectionSummary', count, scopedTotal);
      dom.lblPlayMain.textContent = app.ui.t('playSelected', count);
    }
  }

  return {
    titleImage, initScopeAndDownloadPickers, updateViewScopeUI, getScopedSurahsList, renderSurahCards,
    getScopeDisplayTitle, updateSelectionToolbar, renderRecitersBar, getCurrentReciter,
    syncRecitersAvailabilityBadges, getSurahJuzs, getScopeSurahsSet, selectReciter,
    selectAllSurahs, deselectAllSurahs, invertSelection, setViewScopeMode, setSelectionMode,
    fullReset, refreshDlMultiJuzGrid
  };
}
