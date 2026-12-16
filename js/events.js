'use strict';

function createEvents(app) {
  const {
    dom, state, pickAllowed, MUSHAF_EDITIONS, FONT_SCALE, clampJuzNum, TAFSIR_EDITIONS,
    clampSurahNum, clampFontScale, MUSHAF_SOURCES
  } = app.model;

  // ==========================================
  // EVENT LISTENERS & SHORTCUTS
  // ==========================================
  function bindEvents() {
    dom.quranVersesContainer.addEventListener('click', e => {
      const el = e.target.closest('.quran-word, .verse-sign');
      if (!el || dom.quranVersesContainer.dataset.refSurah) return;
      e.stopPropagation();
      const { surah, verse, word } = el.dataset;
      if (word) app.sync.handleWordClick(Number(surah), Number(verse), Number(word));
      else app.sync.seekToVerse(Number(verse), Number(surah));
    });
    dom.themePalette.addEventListener('click', (e) => {
      const swatch = e.target.closest('.theme-swatch');
      if (swatch) app.ui.applyTheme(swatch.getAttribute('data-theme-name'));
    });

    dom.langMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.langDropdown.classList.toggle('show');
    });

    dom.langDropdown.addEventListener('click', (e) => {
      const item = e.target.closest('.dropdown-item');
      if (item) {
        app.ui.applyLanguage(item.getAttribute('data-lang'));
        app.ui.closeAllDropdowns();
      }
    });

    dom.btnOptionsMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.optionsDropdown.classList.toggle('show');
    });

    dom.optSelectAll.addEventListener('click', () => { app.library.selectAllSurahs(); app.ui.closeAllDropdowns(); });
    dom.optDeselectAll.addEventListener('click', () => { app.library.deselectAllSurahs(); app.ui.closeAllDropdowns(); });
    dom.optInvertSelection.addEventListener('click', () => { app.library.invertSelection(); app.ui.closeAllDropdowns(); });
    dom.optPlaySelected.addEventListener('click', () => { app.player.playAll(); app.ui.closeAllDropdowns(); });
    dom.optDownloadSelected.addEventListener('click', () => { app.ui.openModal('settingsModal'); app.ui.closeAllDropdowns(); });
    dom.optOpenMindmap.addEventListener('click', () => {
      if (app.ui.isMobileView()) app.ui.switchMobileView('mushaf');
      app.mushaf.switchMushafTab('mindmap');
      app.ui.closeAllDropdowns();
    });

    // Modals Open
    dom.btnStats.addEventListener('click', app.stats.openStatsModal);
    dom.statsSurahSort.addEventListener('change', app.stats.renderSurahTable);
    dom.btnShortcuts.addEventListener('click', () => app.ui.openModal('shortcutsModal'));
    dom.btnAbout.addEventListener('click', () => app.ui.openModal('aboutModal'));
    dom.btnSettings.addEventListener('click', () => app.ui.openModal('settingsModal'));

    // Reading & Mushaf Mode (Always Visible - Maximize / Restore Toggle)
    dom.btnReadingMode.addEventListener('click', () => app.mushaf.toggleMushafMaximize());
    if (dom.btnMaximizeMushaf) {
      dom.btnMaximizeMushaf.addEventListener('click', () => app.mushaf.toggleMushafMaximize());
    }

    // Mushaf Tabs
    dom.tabMushafImage.addEventListener('click', () => app.mushaf.switchMushafTab('image'));
    dom.tabMushafText.addEventListener('click', () => app.mushaf.switchMushafTab('text'));
    if (dom.tabMushafTasmi) dom.tabMushafTasmi.addEventListener('click', () => app.mushaf.switchMushafTab('tasmi'));
    dom.tabMushafInfo.addEventListener('click', () => app.mushaf.switchMushafTab('info'));
    dom.tabMushafTafsir.addEventListener('click', () => app.mushaf.switchMushafTab('tafsir'));
    dom.tabMushafMindmap.addEventListener('click', () => app.mushaf.switchMushafTab('mindmap'));
    if (dom.btnPrintSurahEncyclopedia) {
      dom.btnPrintSurahEncyclopedia.addEventListener('click', () => app.study.printEncyclopediaPdf());
    }

    // Mushaf Page Navigation
    dom.btnPagePrev.addEventListener('click', () => app.mushaf.changeMushafPage(-1));
    dom.btnPageNext.addEventListener('click', () => app.mushaf.changeMushafPage(1));
    dom.selMushafEdition.value = state.mushafEdition;
    dom.selMushafEdition.addEventListener('change', (e) => {
      state.mushafEdition = pickAllowed(e.target.value, MUSHAF_EDITIONS, MUSHAF_EDITIONS[0]);
      localStorage.setItem('quran_mushaf_edition', state.mushafEdition);
      app.mushaf.loadMushafPageImage(state.currentMushafPage);
    });

    // تكبير خط المصحف (أزرار + Ctrl مع عجلة الفأرة) واختيار نوع الخط
    dom.btnFontMinus.addEventListener('click', () => app.mushaf.adjustQuranFontScale(-FONT_SCALE.step));
    dom.btnFontPlus.addEventListener('click', () => app.mushaf.adjustQuranFontScale(FONT_SCALE.step));
    dom.lblFontSizePercent.addEventListener('click', () => app.mushaf.adjustQuranFontScale(FONT_SCALE.default - state.quranFontScale));
    dom.contentMushafText.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      app.mushaf.adjustQuranFontScale(e.deltaY < 0 ? FONT_SCALE.step : -FONT_SCALE.step);
    }, { passive: false });
    dom.selQuranFontFamily.addEventListener('change', (e) => app.mushaf.applyQuranFontFamily(e.target.value));

    // تفاصيل ألوان التجويد (فتح/إغلاق بنظام الشبكة المتجاوبة)
    if (dom.btnTajweedDetails) {
      dom.btnTajweedDetails.addEventListener('click', () => {
        const expanded = dom.tajweedLegend.classList.toggle('expanded');
        if (dom.tajweedLegendDetails) {
          dom.tajweedLegendDetails.style.display = expanded ? 'grid' : 'none';
        }
        dom.btnTajweedDetails.textContent = expanded ? 'إخفاء ⌃' : 'تفاصيل ⌄';
        dom.btnTajweedDetails.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      });
    }

    // التنقل السريع بين السور والآيات والنص والتفسير
    dom.selQuickSurah.addEventListener('change', (e) => app.mushaf.navigateToVerse(parseInt(e.target.value, 10), 1));
    dom.selQuickVerse.addEventListener('change', (e) => app.mushaf.navigateToVerse(state.viewSurahNumber, parseInt(e.target.value, 10)));
    dom.selPlayerReciter.addEventListener('change', e => app.library.selectReciter(Number(e.target.value)));
    dom.btnFocusPage.addEventListener('click', () => {
      const focus = dom.btnFocusPage.getAttribute('aria-pressed') !== 'true';
      dom.btnFocusPage.setAttribute('aria-pressed', String(focus));
    });
    dom.btnPracticeOptions.addEventListener('click', () => {
      const open = dom.btnPracticeOptions.getAttribute('aria-expanded') !== 'true';
      dom.btnPracticeOptions.setAttribute('aria-expanded', String(open));
    });
    dom.btnQuickPrevVerse.addEventListener('click', () => app.mushaf.stepVerse(-1));
    dom.btnQuickNextVerse.addEventListener('click', () => app.mushaf.stepVerse(1));
    dom.btnQuickSwitch.addEventListener('click', () => {
      const targetTab = (state.currentMushafTab === 'text') ? 'tafsir' : 'text';
      app.mushaf.openVerseInTab(targetTab, parseInt(dom.selQuickVerse.value, 10));
    });
    dom.btnQuickFollow.addEventListener('click', app.mushaf.resumeFollowPlayback);

    // Mouse wheel page navigation on Mushaf Image (if enabled & not zoomed-in)
    let isWheelThrottled = false;
    dom.contentMushafImage.addEventListener('wheel', (e) => {
      if (!state.wheelPageFlip || e.ctrlKey || e.metaKey || state.mushafZoom > 100) return;
      e.preventDefault();
      if (isWheelThrottled) return;
      isWheelThrottled = true;
      setTimeout(() => { isWheelThrottled = false; }, 260);

      if (e.deltaY > 0) {
        app.mushaf.changeMushafPage(1);
      } else if (e.deltaY < 0) {
        app.mushaf.changeMushafPage(-1);
      }
    }, { passive: false });

    // شريط اختيار نطاق العرض السريع أعلى قائمة السور
    if (dom.viewScopeBar) {
      dom.viewScopeBar.addEventListener('click', (e) => {
        const pill = e.target.closest('.scope-pill[data-scope]');
        if (pill) app.library.setViewScopeMode(pill.getAttribute('data-scope'));
      });
    }
    if (dom.selQuickJuz) {
      dom.selQuickJuz.addEventListener('change', (e) => {
        state.singleJuz = clampJuzNum(e.target.value, 30);
        localStorage.setItem('quran_single_juz', String(state.singleJuz));
        app.library.setViewScopeMode('single_juz');
      });
    }
    if (dom.btnOpenScopeSettings) {
      dom.btnOpenScopeSettings.addEventListener('click', () => {
        app.ui.openModal('settingsModal');
        const btnCustom = document.getElementById('tabSetCustom');
        if (btnCustom) btnCustom.click();
      });
    }
    if (dom.btnQuickSyncMode) {
      dom.btnQuickSyncMode.addEventListener('click', () => {
        state.syncGranularity = (state.syncGranularity === 'word') ? 'ayah' : 'word';
        localStorage.setItem('quran_sync_granularity', state.syncGranularity);
        if (dom.selSyncGranularity) dom.selSyncGranularity.value = state.syncGranularity;
        app.sync.updateQuickSyncButtonLabel();
        if (state.syncGranularity === 'ayah') {
          dom.quranVersesContainer.querySelectorAll('.quran-word.word-active').forEach(el => el.classList.remove('word-active'));
          state.activeWord = 0;
        }
        app.ui.updateStatus(state.syncGranularity === 'ayah' ? '📖 وضع المزامنة: بالآية كاملة' : '🔤 وضع المزامنة: بالكلمة والآية');
      });
    }
    if (dom.btnRefreshInfoApi) {
      dom.btnRefreshInfoApi.addEventListener('click', () => {
        if (state.viewSurahNumber) app.study.enrichSurahFromApi(state.viewSurahNumber, true);
      });
    }
    if (dom.btnRefreshTafsirApi) {
      dom.btnRefreshTafsirApi.addEventListener('click', () => {
        if (state.viewSurahNumber) app.study.loadTafsirForSurah(state.viewSurahNumber, true);
      });
    }
    if (dom.btnRefreshEncyclopediaApi) {
      dom.btnRefreshEncyclopediaApi.addEventListener('click', async () => {
        if (!state.viewSurahNumber) return;
        const enriched = await app.study.enrichSurahFromApi(state.viewSurahNumber, true);
        app.study.loadEncyclopediaForCurrentSurah(true);
        if (enriched && enriched.albitaqat && dom.mindmapTopicsFlow) {
          app.ui.updateStatus('🌐 تم تحديث بيانات ومقاصد السورة عبر API.');
        }
      });
    }

    function setMushafLines(enabled) {
      state.preserveMushafLines = enabled;
      localStorage.setItem('quran_preserve_lines', String(enabled));
      if (dom.chkPreserveMushafLines) dom.chkPreserveMushafLines.checked = enabled;
      app.mushaf.ensureText();
    }
    dom.btnToggleMushafLines?.addEventListener('click', () => setMushafLines(!state.preserveMushafLines));
    if (dom.chkPreserveMushafLines) {
      dom.chkPreserveMushafLines.checked = state.preserveMushafLines;
      dom.chkPreserveMushafLines.addEventListener('change', e => setMushafLines(e.target.checked));
    }

    if (dom.chkEnableBrowserCache) {
      dom.chkEnableBrowserCache.checked = state.enableBrowserCache;
      dom.chkEnableBrowserCache.addEventListener('change', (e) => {
        state.enableBrowserCache = e.target.checked;
        localStorage.setItem('quran_enable_browser_cache', String(state.enableBrowserCache));
      });
    }

    if (dom.chkAutoCachePlayed) {
      dom.chkAutoCachePlayed.checked = state.autoCachePlayed;
      dom.chkAutoCachePlayed.addEventListener('change', (e) => {
        state.autoCachePlayed = e.target.checked;
        localStorage.setItem('quran_auto_cache_played', String(state.autoCachePlayed));
      });
    }

    // Tafsir Edition Selector
    if (dom.selTafsirEdition) {
      dom.selTafsirEdition.value = state.tafsirEdition;
      dom.selTafsirEdition.addEventListener('change', (e) => {
        state.tafsirEdition = pickAllowed(e.target.value, TAFSIR_EDITIONS, 'muyassar');
        localStorage.setItem('quran_tafsir_edition', state.tafsirEdition);
        app.study.loadTafsirForSurah(state.viewSurahNumber);
      });
    }

    dom.selDefaultSpeed.addEventListener('change', (e) => app.player.setPlaybackSpeed(parseFloat(e.target.value)));

    // التسجيل والتشغيل مباشرة بدون نافذة منبثقة
    dom.btnRecordVoice.addEventListener('click', app.player.toggleVoiceRecording);
    dom.btnPlayRecording.addEventListener('click', app.player.toggleRecordingPlayback);
    if (dom.recordedAudioElement) {
      dom.recordedAudioElement.addEventListener('play', () => {
        if (dom.lblPlayRecording) dom.lblPlayRecording.textContent = '⏹ إيقاف التسجيل';
      });
      dom.recordedAudioElement.addEventListener('pause', () => {
        if (dom.lblPlayRecording) dom.lblPlayRecording.textContent = app.ui.t('playRecord');
      });
      dom.recordedAudioElement.addEventListener('ended', () => {
        if (dom.lblPlayRecording) dom.lblPlayRecording.textContent = app.ui.t('playRecord');
      });
    }

    // Stats Reset
    dom.btnResetStats.addEventListener('click', app.stats.resetStats);

    // Modals Close
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => app.ui.closeModal(btn.getAttribute('data-close-modal')));
    });

    document.querySelectorAll('.modal-backdrop').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) app.ui.closeModal(modal.id);
      });
    });

    // Toolbar
    dom.btnSelectAll.addEventListener('click', app.library.selectAllSurahs);
    dom.btnSingleSelect.addEventListener('click', () => app.library.setSelectionMode('single'));
    dom.btnMultiSelect.addEventListener('click', () => app.library.setSelectionMode('multi'));
    dom.btnReset.addEventListener('click', app.library.fullReset);
    dom.btnPlayMain.addEventListener('click', app.player.playAll);

    dom.chkInstantPlay.checked = state.instantPlay;
    dom.chkInstantPlay.addEventListener('change', (e) => {
      state.instantPlay = e.target.checked;
      localStorage.setItem('quran_instant_play', state.instantPlay);
    });

    dom.btnFilterFavorites.addEventListener('click', () => {
      state.filterFavorites = !state.filterFavorites;
      dom.btnFilterFavorites.classList.toggle('active', state.filterFavorites);
      app.library.renderSurahCards();
    });

    dom.txtSearch.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      dom.btnClearSearch.style.display = state.searchQuery ? 'block' : 'none';
      app.library.renderSurahCards();
    });

    dom.btnClearSearch.addEventListener('click', () => {
      state.searchQuery = '';
      dom.txtSearch.value = '';
      dom.btnClearSearch.style.display = 'none';
      app.library.renderSurahCards();
    });

    // Player Buttons
    dom.btnPlayPause.addEventListener('click', app.player.togglePlayPause);
    dom.btnStop.addEventListener('click', app.player.stopAudio);
    dom.btnNext.addEventListener('click', app.player.nextTrack);
    dom.btnPrev.addEventListener('click', app.player.prevTrack);
    dom.btnRepeat.addEventListener('click', app.player.cycleRepeatMode);
    document.getElementById('btnReplayVerse').addEventListener('click', () => {
      if (!state.currentSurahNumber) return;
      const timing = app.sync.getTimingForSurah(state.currentSurahNumber, app.library.getCurrentReciter().folder);
      if (!timing || !app.sync.durationMatches(timing,dom.audio.duration)) return;
      const now = app.sync.playbackMs(timing,dom.audio.currentTime);
      const item = timing?.ts?.filter(entry => entry.f <= now).pop();
      if (!item) return;
      app.sync.seekToVerse(Number(item.vk.split(':')[1]), state.currentSurahNumber);
    });
    dom.btnSpeed.addEventListener('click', app.player.cyclePlaybackSpeed);
    dom.btnMute.addEventListener('click', app.player.toggleMute);

    // Settings Modal Tabs
    function openSettingsModalTab(tabName) {
      app.ui.openModal('settingsModal');
      if (tabName) {
        const navBtn = document.querySelector(`.settings-nav-btn[data-settings-tab="${tabName}"]`);
        if (navBtn) navBtn.click();
      }
    }

    document.querySelectorAll('.settings-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-settings-tab');
        document.querySelectorAll('.settings-nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        document.querySelectorAll('.settings-tab-pane').forEach(p => p.style.display = 'none');
        const targetId = `paneSet${tab.charAt(0).toUpperCase() + tab.slice(1)}`;
        const targetPane = document.getElementById(targetId);
        if (targetPane) targetPane.style.display = 'flex';
        if (tab === 'downloads') {
          app.downloads.updateDownloadEstimateUI();
          app.downloads.checkEssentialQcf4Status();
        }
        if (tab === 'audio') {
          app.sync.updateSyncStatusUI();
          app.player.updateSleepTimerStatusUI();
        }
      });
    });

    // Card Size
    function applyCardSize(size) {
      dom.cardsGrid.classList.remove('size-small', 'size-medium', 'size-large', 'size-xlarge');
      if (size !== 'medium') {
        dom.cardsGrid.classList.add(`size-${size}`);
      }
    }

    if (dom.selCardSize) {
      dom.selCardSize.value = state.cardSize;
      dom.selCardSize.addEventListener('change', (e) => {
        state.cardSize = e.target.value;
        localStorage.setItem('quran_card_size', state.cardSize);
        applyCardSize(state.cardSize);
      });
      applyCardSize(state.cardSize);
    }

    // حجم خط البرنامج والتغميق التلقائي للصور
    if (dom.selUiSize) {
      dom.selUiSize.value = String(state.uiSize);
      dom.selUiSize.addEventListener('change', (e) => app.ui.applyUiSize(e.target.value));
    }
    if (dom.chkDarkImages) {
      dom.chkDarkImages.checked = state.darkImages;
      dom.chkDarkImages.addEventListener('change', (e) => app.ui.applyDarkImages(e.target.checked));
    }

    // إعدادات Tab 1 الإضافية: بدء التشغيل والتظليل والاختصارات
    if (dom.selStartupSurahMode) {
      dom.selStartupSurahMode.value = state.startupSurahMode;
      dom.selStartupSurahMode.addEventListener('change', (e) => {
        state.startupSurahMode = pickAllowed(e.target.value, ['last_session', 'scope_first', 'surah_1'], 'last_session');
        localStorage.setItem('quran_startup_surah_mode', state.startupSurahMode);
      });
    }
    if (dom.selDefaultMushafTab) {
      dom.selDefaultMushafTab.value = state.defaultMushafTab;
      dom.selDefaultMushafTab.addEventListener('change', (e) => {
        state.defaultMushafTab = pickAllowed(e.target.value, ['remember', 'text', 'image', 'tasmi', 'info', 'tafsir', 'mindmap'], 'remember');
        localStorage.setItem('quran_default_mushaf_tab', state.defaultMushafTab);
      });
    }
    if (dom.selHighlightStyle) {
      dom.selHighlightStyle.value = state.highlightStyle;
      dom.selHighlightStyle.addEventListener('change', (e) => {
        state.highlightStyle = pickAllowed(e.target.value, ['gold', 'emerald', 'blue', 'underline'], 'gold');
        localStorage.setItem('quran_highlight_style', state.highlightStyle);
        app.ui.applyReadingAppearancePrefs();
      });
    }
    if (dom.chkKeyboardShortcuts) {
      dom.chkKeyboardShortcuts.checked = state.keyboardShortcutsEnabled;
      dom.chkKeyboardShortcuts.addEventListener('change', (e) => {
        state.keyboardShortcutsEnabled = e.target.checked;
        localStorage.setItem('quran_keyboard_shortcuts', String(state.keyboardShortcutsEnabled));
      });
    }

    // التعليمات، بطاقة الترحيب عند البدء، وتحميل الملفات الأساسية QCF4
    function openGuideModal() {
      app.ui.openModal('guideModal');
      app.downloads.checkEssentialQcf4Status();
    }

    [dom.btnGuide, dom.btnWelcomeOpenGuide, dom.btnSettingsOpenGuide, dom.btnDlOpenGuide].forEach((btn) => {
      if (btn) btn.addEventListener('click', openGuideModal);
    });

    if (dom.btnWelcomeOpenSettings) {
      dom.btnWelcomeOpenSettings.addEventListener('click', () => app.ui.openModal('settingsModal'));
    }

    if (dom.btnGuideOpenDownloads) {
      dom.btnGuideOpenDownloads.addEventListener('click', () => {
        app.ui.closeModal('guideModal');
        openSettingsModalTab('downloads');
      });
    }

    if (dom.btnDismissWelcomeBanner) {
      dom.btnDismissWelcomeBanner.addEventListener('click', () => app.downloads.setShowWelcomeBanner(false));
    }

    [dom.chkShowWelcomeBanner, dom.chkGuideShowOnStartup].forEach((chk) => {
      if (!chk) return;
      chk.checked = Boolean(state.showWelcomeBanner);
      chk.addEventListener('change', (e) => app.downloads.setShowWelcomeBanner(e.target.checked));
    });

    [dom.btnWelcomeDownloadQcf4, dom.btnDownloadQcf4Essentials, dom.btnGuideDownloadQcf4].forEach((btn) => {
      if (btn) btn.addEventListener('click', app.downloads.downloadEssentialQcf4Files);
    });

    // إعدادات Tab 2: نطاق العرض وتخصيص المصحف والبطاقات
    [
      [dom.rbScopeAll, 'all'],
      [dom.rbScopeSingleJuz, 'single_juz'],
      [dom.rbScopeMultiJuz, 'multi_juz'],
      [dom.rbScopeRange, 'surah_range']
    ].forEach(([el, mode]) => {
      if (!el) return;
      el.addEventListener('change', () => { if (el.checked) app.library.setViewScopeMode(mode); });
    });

    if (dom.selSingleJuz) {
      dom.selSingleJuz.addEventListener('change', (e) => {
        state.singleJuz = clampJuzNum(e.target.value, 30);
        localStorage.setItem('quran_single_juz', String(state.singleJuz));
        app.library.setViewScopeMode('single_juz');
      });
    }

    const bindJuzPreset = (id, rangeFrom, rangeTo) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        state.multiJuzs = new Set();
        for (let j = rangeFrom; j <= rangeTo; j++) state.multiJuzs.add(j);
        localStorage.setItem('quran_multi_juzs', JSON.stringify(Array.from(state.multiJuzs)));
        app.library.setViewScopeMode('multi_juz');
      });
    };
    bindJuzPreset('btnPresetJuz30', 30, 30);
    bindJuzPreset('btnPresetJuz29_30', 29, 30);
    bindJuzPreset('btnPresetJuz28_30', 28, 30);
    bindJuzPreset('btnPresetJuz21_30', 21, 30);
    bindJuzPreset('btnPresetJuz1_15', 1, 15);
    bindJuzPreset('btnPresetJuz16_30', 16, 30);
    const btnMultiJuzClear = document.getElementById('btnMultiJuzClear');
    if (btnMultiJuzClear) {
      btnMultiJuzClear.addEventListener('click', () => {
        state.multiJuzs.clear();
        localStorage.setItem('quran_multi_juzs', '[]');
        app.library.setViewScopeMode('multi_juz', { skipAutoOpen: true });
      });
    }

    const onRangeInput = () => {
      if (dom.inpScopeFromSurah) state.rangeFromSurah = clampSurahNum(dom.inpScopeFromSurah.value, 1);
      if (dom.inpScopeToSurah) state.rangeToSurah = clampSurahNum(dom.inpScopeToSurah.value, 114);
      localStorage.setItem('quran_range_from_surah', String(state.rangeFromSurah));
      localStorage.setItem('quran_range_to_surah', String(state.rangeToSurah));
      app.library.setViewScopeMode('surah_range');
    };
    if (dom.inpScopeFromSurah) dom.inpScopeFromSurah.addEventListener('change', onRangeInput);
    if (dom.inpScopeToSurah) dom.inpScopeToSurah.addEventListener('change', onRangeInput);

    if (dom.chkScopeSyncQuickNav) {
      dom.chkScopeSyncQuickNav.checked = state.scopeSyncQuickNav;
      dom.chkScopeSyncQuickNav.addEventListener('change', (e) => {
        state.scopeSyncQuickNav = e.target.checked;
        localStorage.setItem('quran_scope_sync_quicknav', String(state.scopeSyncQuickNav));
        app.mushaf.populateQuickNavSurahs();
      });
    }
    if (dom.chkScopeAutoOpenFirst) {
      dom.chkScopeAutoOpenFirst.checked = state.scopeAutoOpenFirst;
      dom.chkScopeAutoOpenFirst.addEventListener('change', (e) => {
        state.scopeAutoOpenFirst = e.target.checked;
        localStorage.setItem('quran_scope_auto_open_first', String(state.scopeAutoOpenFirst));
      });
    }
    if (dom.chkShowJuzBadgesOnCards) {
      dom.chkShowJuzBadgesOnCards.checked = state.showJuzBadgesOnCards;
      dom.chkShowJuzBadgesOnCards.addEventListener('change', (e) => {
        state.showJuzBadgesOnCards = e.target.checked;
        localStorage.setItem('quran_show_juz_badges', String(state.showJuzBadgesOnCards));
        app.library.renderSurahCards();
      });
    }

    if (dom.selSettingQuranFont) {
      dom.selSettingQuranFont.value = state.quranFont;
      dom.selSettingQuranFont.addEventListener('change', (e) => app.mushaf.applyQuranFontFamily(e.target.value));
    }
    if (dom.selSettingQuranFontScale) {
      dom.selSettingQuranFontScale.value = String(state.quranFontScale);
      dom.selSettingQuranFontScale.addEventListener('change', (e) => {
        const target = clampFontScale(e.target.value);
        app.mushaf.adjustQuranFontScale(target - state.quranFontScale);
      });
    }
    if (dom.selSettingMushafEdition) {
      dom.selSettingMushafEdition.innerHTML = '';
      MUSHAF_SOURCES.forEach(s => dom.selSettingMushafEdition.appendChild(new Option(s.label, s.id)));
      dom.selSettingMushafEdition.value = state.mushafEdition;
      dom.selSettingMushafEdition.addEventListener('change', (e) => {
        state.mushafEdition = pickAllowed(e.target.value, MUSHAF_EDITIONS, MUSHAF_EDITIONS[0]);
        localStorage.setItem('quran_mushaf_edition', state.mushafEdition);
        if (dom.selMushafEdition) dom.selMushafEdition.value = state.mushafEdition;
        if (state.currentMushafTab === 'image') app.mushaf.loadMushafPageImage(state.currentMushafPage);
      });
    }
    if (dom.selWordClickAction) {
      dom.selWordClickAction.value = state.wordClickAction;
      dom.selWordClickAction.addEventListener('change', (e) => {
        state.wordClickAction = pickAllowed(e.target.value, ['seek', 'copy', 'tafsir'], 'seek');
        localStorage.setItem('quran_word_click_action', state.wordClickAction);
      });
    }
    if (dom.selMushafPaperBg) {
      dom.selMushafPaperBg.value = state.mushafPaperBg;
      dom.selMushafPaperBg.addEventListener('change', (e) => {
        state.mushafPaperBg = pickAllowed(e.target.value, ['theme', 'parchment', 'cream', 'pure', 'oled'], 'theme');
        localStorage.setItem('quran_mushaf_paper', state.mushafPaperBg);
        app.ui.applyReadingAppearancePrefs();
      });
    }
    if (dom.selMushafLineHeight) {
      dom.selMushafLineHeight.value = state.mushafLineHeight;
      dom.selMushafLineHeight.addEventListener('change', (e) => {
        state.mushafLineHeight = pickAllowed(e.target.value, ['1.7', '2.05', '2.4'], '2.05');
        localStorage.setItem('quran_mushaf_line_height', state.mushafLineHeight);
        app.ui.applyReadingAppearancePrefs();
      });
    }
    if (dom.chkAutoScrollMushaf) {
      dom.chkAutoScrollMushaf.checked = state.autoScrollMushaf;
      dom.chkAutoScrollMushaf.addEventListener('change', (e) => {
        state.autoScrollMushaf = e.target.checked;
        localStorage.setItem('quran_auto_scroll_mushaf', String(state.autoScrollMushaf));
      });
    }
    if (dom.chkShowQuickNavBar) {
      dom.chkShowQuickNavBar.checked = state.showQuickNavBar;
      dom.chkShowQuickNavBar.addEventListener('change', (e) => {
        state.showQuickNavBar = e.target.checked;
        localStorage.setItem('quran_show_quick_nav_bar', String(state.showQuickNavBar));
        app.mushaf.updateQuickNav();
      });
    }
    if (dom.chkWheelPageFlip) {
      dom.chkWheelPageFlip.checked = state.wheelPageFlip;
      dom.chkWheelPageFlip.addEventListener('change', (e) => {
        state.wheelPageFlip = e.target.checked;
        localStorage.setItem('quran_wheel_page_flip', String(state.wheelPageFlip));
      });
    }
    [
      [dom.chkHideUnavailableSurahs, 'hideUnavailableSurahs', 'quran_hide_unavailable'],
      [dom.chkShowCardNumbers, 'showCardNumbers', 'quran_show_card_numbers'],
      [dom.chkShowCardAyahs, 'showCardAyahs', 'quran_show_card_ayahs'],
      [dom.chkShowCardRevelation, 'showCardRevelation', 'quran_show_card_rev'],
      [dom.chkShowCardPages, 'showCardPages', 'quran_show_card_pages']
    ].forEach(([chk, key, storageKey]) => {
      if (!chk) return;
      chk.checked = Boolean(state[key]);
      chk.addEventListener('change', (e) => {
        state[key] = e.target.checked;
        localStorage.setItem(storageKey, String(state[key]));
        app.library.renderSurahCards();
      });
    });

    // Toolbar button toggles
    function syncVoiceGroupVisibility() {
      const grp = document.getElementById('voicePracticeGroup');
      if (!grp) return;
      const recBtn = document.getElementById('btnRecordVoice');
      const tasmiBtn = document.getElementById('btnSmartTasmi');
      const showRec = !recBtn || recBtn.style.display !== 'none';
      const showTasmi = !tasmiBtn || tasmiBtn.style.display !== 'none';
      grp.style.display = (showRec || showTasmi) ? '' : 'none';
    }

    function bindToolbarToggle(chkId, btnId, afterChange) {
      const chk = document.getElementById(chkId);
      const btn = document.getElementById(btnId);
      if (!chk || !btn) return;
      const saved = localStorage.getItem(`quran_show_${btnId}`);
      if (saved !== null) {
        chk.checked = (saved === 'true');
        btn.style.display = chk.checked ? '' : 'none';
      }
      if (afterChange) afterChange();
      chk.addEventListener('change', () => {
        btn.style.display = chk.checked ? '' : 'none';
        localStorage.setItem(`quran_show_${btnId}`, String(chk.checked));
        if (afterChange) afterChange();
      });
    }

    bindToolbarToggle('chkShowSelectAll', 'btnSelectAll');
    bindToolbarToggle('chkShowMultiSelect', 'btnMultiSelect');
    bindToolbarToggle('chkShowSingleSelect', 'btnSingleSelect');
    bindToolbarToggle('chkShowInstantPlay', 'lblInstantPlayWrap');
    bindToolbarToggle('chkShowReset', 'btnReset');
    bindToolbarToggle('chkShowFavorites', 'btnFilterFavorites');
    bindToolbarToggle('chkShowVoiceRecord', 'btnRecordVoice', syncVoiceGroupVisibility);
    bindToolbarToggle('chkShowSmartTasmi', 'btnSmartTasmi', syncVoiceGroupVisibility);

    // Audio & Auto-Sync options (Tab 3)
    if (dom.chkAutoAdvance) {
      dom.chkAutoAdvance.checked = state.autoAdvance;
      dom.chkAutoAdvance.addEventListener('change', (e) => {
        state.autoAdvance = e.target.checked;
        localStorage.setItem('quran_auto_advance', String(state.autoAdvance));
      });
    }

    if (dom.chkAutoResume) {
      dom.chkAutoResume.checked = state.autoResume;
      dom.chkAutoResume.addEventListener('change', (e) => {
        state.autoResume = e.target.checked;
        localStorage.setItem('quran_auto_resume', String(state.autoResume));
      });
    }

    if (dom.chkWordSyncActive) {
      dom.chkWordSyncActive.checked = state.wordSyncActive;
      dom.chkWordSyncActive.addEventListener('change', (e) => {
        state.wordSyncActive = e.target.checked;
        localStorage.setItem('quran_word_sync', String(state.wordSyncActive));
        if (!state.wordSyncActive) {
          dom.quranVersesContainer.querySelectorAll('.word-active, .verse-active')
            .forEach(el => el.classList.remove('word-active', 'verse-active'));
          state.activeVerse = 0;
          state.activeWord = 0;
        }
      });
    }

    if (dom.chkAutoOpenTextOnPlay) {
      dom.chkAutoOpenTextOnPlay.checked = state.autoOpenTextOnPlay;
      dom.chkAutoOpenTextOnPlay.addEventListener('change', (e) => {
        state.autoOpenTextOnPlay = e.target.checked;
        localStorage.setItem('quran_auto_open_text_on_play', String(state.autoOpenTextOnPlay));
      });
    }

    if (dom.selSyncGranularity) {
      dom.selSyncGranularity.value = state.syncGranularity;
      dom.selSyncGranularity.addEventListener('change', (e) => {
        state.syncGranularity = pickAllowed(e.target.value, ['word', 'ayah'], 'word');
        localStorage.setItem('quran_sync_granularity', state.syncGranularity);
        app.sync.updateQuickSyncButtonLabel();
      });
    }
    function reloadSyncSource() {
      if (state.currentSurahNumber) {
        const target = state.activeVerse > 0 && state.viewSurahNumber === state.currentSurahNumber
          ? {verseNum: state.activeVerse, wordPos: state.activeWord || 1} : null;
        app.player.loadAudio(state.currentSurahNumber, dom.audio.currentTime, !dom.audio.paused, target);
      } else app.sync.updateSyncStatusUI();
    }
    if (dom.selGhamdiSource) {
      dom.selGhamdiSource.value = state.ghamdiSource;
      dom.selGhamdiSource.addEventListener('change', (e) => {
        state.ghamdiSource = pickAllowed(e.target.value, ['auto','golden','midad'], 'auto');
        localStorage.setItem('quran_ghamdi_source', state.ghamdiSource);
        if (app.library.getCurrentReciter().folder === 'ghamdi' && state.currentSurahNumber) {
          app.player.loadAudio(state.currentSurahNumber, dom.audio.currentTime, !dom.audio.paused, null, true);
        }
      });
    }
    if (dom.selSyncSourceMode) {
      dom.selSyncSourceMode.value = state.syncSourceMode;
      dom.selSyncSourceMode.addEventListener('change', (e) => {
        state.syncSourceMode = pickAllowed(e.target.value, ['auto', 'local_only'], 'auto');
        localStorage.setItem('quran_sync_source_mode', state.syncSourceMode);
        reloadSyncSource();
      });
    }
    if (dom.chkPreferQdcAudio) {
      dom.chkPreferQdcAudio.checked = state.preferQdcAudio;
      dom.chkPreferQdcAudio.addEventListener('change', (e) => {
        state.preferQdcAudio = e.target.checked;
        localStorage.setItem('quran_prefer_qdc_audio', String(state.preferQdcAudio));
        reloadSyncSource();
      });
    }
    if (dom.chkAutoFetchMetadataApi) {
      dom.chkAutoFetchMetadataApi.checked = state.autoFetchMetadataApi;
      dom.chkAutoFetchMetadataApi.addEventListener('change', (e) => {
        state.autoFetchMetadataApi = e.target.checked;
        localStorage.setItem('quran_auto_fetch_metadata', String(state.autoFetchMetadataApi));
      });
    }
    window.MaherQud.bind(app, () => openSettingsModalTab('audio'));
    if (dom.btnRunQudAlign) {
      dom.btnRunQudAlign.addEventListener('click', app.sync.runQudAlignmentForCurrentSurah);
    }
    if (dom.selUnavailableSurahBehavior) {
      dom.selUnavailableSurahBehavior.value = state.unavailableSurahBehavior;
      dom.selUnavailableSurahBehavior.addEventListener('change', (e) => {
        state.unavailableSurahBehavior = pickAllowed(e.target.value, ['auto_switch', 'warn'], 'auto_switch');
        localStorage.setItem('quran_unavailable_behavior', state.unavailableSurahBehavior);
      });
    }
    if (dom.selSeekStepSec) {
      dom.selSeekStepSec.value = String(state.seekStepSec);
      dom.selSeekStepSec.addEventListener('change', (e) => {
        state.seekStepSec = parseInt(e.target.value, 10) || 10;
        localStorage.setItem('quran_seek_step_sec', String(state.seekStepSec));
      });
    }
    if (dom.selSleepTimer) {
      dom.selSleepTimer.value = state.sleepTimerMode;
      dom.selSleepTimer.addEventListener('change', (e) => app.player.setSleepTimer(e.target.value));
    }

    // Settings Modal General
    dom.selTheme.value = state.theme;
    dom.selTheme.addEventListener('change', (e) => app.ui.applyTheme(e.target.value));

    dom.selLang.value = state.lang;
    dom.selLang.addEventListener('change', (e) => app.ui.applyLanguage(e.target.value));

    if (state.showFullName) dom.rbFullName.checked = true;
    else dom.rbShortName.checked = true;

    dom.rbFullName.addEventListener('change', () => {
      state.showFullName = true;
      localStorage.setItem('quran_show_fullname', 'true');
      app.library.renderRecitersBar();
      app.player.updateNowPlayingInfo();
    });

    dom.rbShortName.addEventListener('change', () => {
      state.showFullName = false;
      localStorage.setItem('quran_show_fullname', 'false');
      app.library.renderRecitersBar();
      app.player.updateNowPlayingInfo();
    });

    // Tab 4: Advanced Download Manager & Backup
    if (dom.selDownloadScope) {
      dom.selDownloadScope.value = state.dlScope;
      dom.selDownloadScope.addEventListener('change', (e) => {
        state.dlScope = pickAllowed(e.target.value, ['current_view', 'single_juz', 'multi_juz', 'selected_cards', 'all_quran'], 'current_view');
        localStorage.setItem('quran_dl_scope', state.dlScope);
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.selDlSingleJuz) {
      dom.selDlSingleJuz.value = String(state.dlSingleJuz);
      dom.selDlSingleJuz.addEventListener('change', (e) => {
        state.dlSingleJuz = clampJuzNum(e.target.value, 30);
        localStorage.setItem('quran_dl_single_juz', String(state.dlSingleJuz));
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.btnDlCopyViewJuzs) {
      dom.btnDlCopyViewJuzs.addEventListener('click', () => {
        state.dlMultiJuzs = new Set(state.multiJuzs);
        localStorage.setItem('quran_dl_multi_juzs', JSON.stringify(Array.from(state.dlMultiJuzs)));
        app.library.refreshDlMultiJuzGrid();
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.btnDlJuzClear) {
      dom.btnDlJuzClear.addEventListener('click', () => {
        state.dlMultiJuzs.clear();
        localStorage.setItem('quran_dl_multi_juzs', '[]');
        app.library.refreshDlMultiJuzGrid();
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.selDownloadReciters) {
      dom.selDownloadReciters.value = state.dlRecitersMode;
      dom.selDownloadReciters.addEventListener('change', (e) => {
        state.dlRecitersMode = pickAllowed(e.target.value, ['current', 'custom', 'all'], 'current');
        localStorage.setItem('quran_dl_reciters_mode', state.dlRecitersMode);
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.selDlTafsirScope) {
      dom.selDlTafsirScope.value = state.dlTafsirScope;
      dom.selDlTafsirScope.addEventListener('change', (e) => {
        state.dlTafsirScope = pickAllowed(e.target.value, ['none', 'current', 'core4', 'all9'], 'current');
        localStorage.setItem('quran_dl_tafsir_scope', state.dlTafsirScope);
        app.downloads.updateDownloadEstimateUI();
      });
    }
    if (dom.selDlConcurrency) {
      dom.selDlConcurrency.value = String(state.dlConcurrency);
      dom.selDlConcurrency.addEventListener('change', (e) => {
        state.dlConcurrency = Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 2));
        localStorage.setItem('quran_dl_concurrency', String(state.dlConcurrency));
      });
    }
    [
      [dom.chkDlAudio, 'dlAudio', 'quran_dl_audio'],
      [dom.chkDlTimings, 'dlTimings', 'quran_dl_timings'],
      [dom.chkDlInfoApi, 'dlInfoApi', 'quran_dl_info_api'],
      [dom.chkDlSkipExisting, 'dlSkipExisting', 'quran_dl_skip_existing']
    ].forEach(([chk, key, storageKey]) => {
      if (!chk) return;
      chk.checked = Boolean(state[key]);
      chk.addEventListener('change', (e) => {
        state[key] = e.target.checked;
        localStorage.setItem(storageKey, String(state[key]));
        app.downloads.updateDownloadEstimateUI();
      });
    });

    if (dom.btnStartCustomDownload) dom.btnStartCustomDownload.addEventListener('click', () => app.downloads.startDownload());
    dom.btnDownloadCurrentReciter.addEventListener('click', () => app.downloads.startDownload(true, false));
    dom.btnDownloadAllReciters.addEventListener('click', () => app.downloads.startDownload(true, true));
    dom.btnCancelDownload.addEventListener('click', app.downloads.cancelDownload);
    if (dom.btnClearApiCaches) dom.btnClearApiCaches.addEventListener('click', app.downloads.clearApiCaches);
    dom.btnClearOfflineCache.addEventListener('click', app.downloads.clearOfflineCache);

    if (dom.btnExportSettingsBackup) dom.btnExportSettingsBackup.addEventListener('click', app.downloads.exportSettingsBackup);
    if (dom.btnImportSettingsBackup && dom.inpImportBackup) {
      dom.btnImportSettingsBackup.addEventListener('click', () => dom.inpImportBackup.click());
      dom.inpImportBackup.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) app.downloads.importSettingsBackup(e.target.files[0]);
        e.target.value = '';
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown-wrapper')) {
        app.ui.closeAllDropdowns();
      }
    });

    // Mobile Navigation & Switching
    if (dom.btnMobileTabSurahs) {
      dom.btnMobileTabSurahs.addEventListener('click', () => app.ui.switchMobileView('surahs'));
    }
    if (dom.btnMobileTabMushaf) {
      dom.btnMobileTabMushaf.addEventListener('click', () => app.ui.switchMobileView('mushaf'));
    }
    if (dom.btnMobileThemeToggle) {
      dom.btnMobileThemeToggle.addEventListener('click', () => app.ui.cycleTheme());
    }
    if (dom.btnMobileSettingsToggle) {
      dom.btnMobileSettingsToggle.addEventListener('click', () => app.ui.openModal('settingsModal'));
    }

    // تغيير حجم النافذة
    window.addEventListener('resize', () => {
      app.mushaf.ensureText();
      // التكبير الكامل لا يناسب شاشة الجوال: نعود للعرض المقسم
      if (app.ui.isMobileView() && dom.mushafSidePanel.classList.contains('maximized')) {
        app.mushaf.toggleMushafMaximize(false);
      }
      if (state.quranFont === 'tajweed') {
        requestAnimationFrame(app.mushaf.fitTajweedPages);
      }
    });

    window.addEventListener('keydown', handleGlobalKeydown);
  }

  function handleGlobalKeydown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
      if (e.key === 'Escape') e.target.blur();
      return;
    }

    if (e.key === 'Escape') {
      app.ui.closeAllModals();
      app.ui.closeAllDropdowns();
      if (dom.mushafSidePanel.classList.contains('maximized')) {
        app.mushaf.toggleMushafMaximize(false);
      }
      return;
    }

    if (!state.keyboardShortcutsEnabled) return;

    const isCtrl = (e.ctrlKey || e.metaKey);

    if (e.key === 'F1') {
      e.preventDefault();
      app.ui.openModal('shortcutsModal');
      return;
    }

    if (isCtrl && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      app.library.selectAllSurahs();
      return;
    }

    if (isCtrl && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      app.library.deselectAllSurahs();
      return;
    }

    if (isCtrl && e.key === '1') {
      e.preventDefault();
      app.library.setSelectionMode('single');
      return;
    }

    if (isCtrl && e.key === '2') {
      e.preventDefault();
      app.library.setSelectionMode('multi');
      return;
    }

    // Ctrl + M: Toggle Maximize Mushaf Panel
    if (isCtrl && (e.key === 'm' || e.key === 'M')) {
      e.preventDefault();
      app.mushaf.toggleMushafMaximize();
      return;
    }

    if (isCtrl && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      app.library.fullReset();
      return;
    }

    if (isCtrl && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      app.ui.cycleTheme();
      return;
    }

    if (isCtrl && (e.key === 'l' || e.key === 'L')) {
      e.preventDefault();
      app.ui.cycleLanguage();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      app.player.togglePlayPause();
      return;
    }

    if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      app.player.toggleMute();
      return;
    }

    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      app.player.cycleRepeatMode();
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (e.shiftKey && dom.audio && dom.audio.duration > 0) {
        const delta = (state.lang === 'ar') ? -state.seekStepSec : state.seekStepSec;
        dom.audio.currentTime = Math.max(0, Math.min(dom.audio.duration, dom.audio.currentTime + delta));
        return;
      }
      if (state.lang === 'ar') app.player.prevTrack();
      else app.player.nextTrack();
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.shiftKey && dom.audio && dom.audio.duration > 0) {
        const delta = (state.lang === 'ar') ? state.seekStepSec : -state.seekStepSec;
        dom.audio.currentTime = Math.max(0, Math.min(dom.audio.duration, dom.audio.currentTime + delta));
        return;
      }
      if (state.lang === 'ar') app.player.nextTrack();
      else app.player.prevTrack();
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      app.player.setVolume(Math.min(100, state.volume + 5));
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      app.player.setVolume(Math.max(0, state.volume - 5));
      return;
    }
  }

  return {
    bindEvents
  };
}
