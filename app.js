'use strict';

// تُنشأ الوحدات قبل ربط الأحداث، وتشترك في حالة واحدة دون فرض خادم على مستخدم الملف المحلي.
(function () {
  const app = { model: createModel() };
  app.qcf = createQcf4(QCF_INDEX);
  app.ui = createUi(app);
  app.library = createLibrary(app);
  app.reading = createReading(app);
  app.mushaf = createMushaf(app);
  app.study = createStudy(app);
  app.sync = createSync(app);
  app.player = createPlayer(app);
  app.stats = createStats(app);
  app.downloads = createDownloads(app);
  app.events = createEvents(app);

  const {
    state, loadJson, SURAHS, pickAllowed, MUSHAF_TABS, QURAN_FONTS, dom
  } = app.model;

  async function initApp() {
    cacheDomElements(dom);
    app.reading.init();
    app.player.restoreMidadLinks();
    app.ui.applyTheme(state.theme);
    app.ui.applyUiSize(state.uiSize);
    app.ui.applyDarkImages(state.darkImages);
    app.ui.applyReadingAppearancePrefs();
    app.library.initScopeAndDownloadPickers();
    app.ui.applyLanguage(state.lang);
    app.mushaf.applyQuranFontFamily(state.quranFont);
    app.mushaf.applyQuranFontScale();
    app.mushaf.initMushafResizer();
    app.mushaf.initMushafImageZoomAndPan();
    app.mushaf.populateQuickNavSurahs();
    app.mushaf.populateMushafEditionSelect();
    app.sync.updateSyncStatusUI();
    app.events.bindEvents();
    app.ui.initUxEnhancements();
    app.player.initAudioPlayer();

    // روابط مباشرة: ?surah=78&tab=tafsir أو حسب إعداد البدء المختار
    const urlParams = new URLSearchParams(window.location.search);
    const requestedSurah = parseInt(urlParams.get('surah'), 10);
    const scopeSurahs = app.library.getScopedSurahsList();
    let defaultInitial = 1;
    if (state.startupSurahMode === 'scope_first' && scopeSurahs.length > 0) {
      defaultInitial = scopeSurahs[0].number;
    } else if (state.startupSurahMode === 'last_session') {
      const savedSess = loadJson('quran_last_session', null);
      const savedSurah = savedSess?.surahNumber ?? savedSess?.surah;
      if (SURAHS.some(s => s.number === savedSurah)) {
        defaultInitial = savedSurah;
      } else if (scopeSurahs.length > 0) {
        defaultInitial = scopeSurahs[0].number;
      }
    }
    const initialSurah = SURAHS.some(s => s.number === requestedSurah) ? requestedSurah : defaultInitial;
    const savedTabPref = (state.defaultMushafTab && state.defaultMushafTab !== 'remember')
      ? state.defaultMushafTab
      : localStorage.getItem('quran_mushaf_tab');
    const initialTab = pickAllowed(urlParams.get('tab') || savedTabPref, MUSHAF_TABS, 'text');

    app.mushaf.loadSurahInMushaf(initialSurah);
    app.mushaf.switchMushafTab(initialTab);

    if (app.ui.isMobileView() && urlParams.has('tab')) {
      app.ui.switchMobileView('mushaf');
    }

    await app.downloads.checkOfflineCacheStatus();
    app.downloads.applyWelcomeBannerVisibility();
    if (state.cachedUrls.size) app.library.renderSurahCards();
    app.stats.checkSessionResume();
    app.ui.updateStatus(app.ui.t('readyStatus'));

    window.QuranTeacherBridge = {
      getSurahs: () => SURAHS,
      getJuzs: () => window.QURAN_JUZS || [],
      getState: () => ({
        lang: state.lang,
        theme: state.theme,
        quranFont: state.quranFont,
        viewSurahNumber: state.viewSurahNumber,
        currentSurahNumber: state.currentSurahNumber,
        currentMushafTab: state.currentMushafTab,
        reciterId: state.reciterId,
        syncGranularity: state.syncGranularity,
        viewScopeMode: state.viewScopeMode,
        recordedBlob: state.recordedBlob || null,
        activeVerse: state.activeVerse,
        activeWord: state.activeWord
      }),
      isMobileView: app.ui.isMobileView,
      switchMobileView: app.ui.switchMobileView,
      switchMushafTab: app.mushaf.switchMushafTab,
      loadSurahInMushaf: app.mushaf.loadSurahInMushaf,
      loadRefSurahInMushaf: app.mushaf.loadRefSurahInMushaf,
      navigateToVerse: app.mushaf.navigateToVerse,
      loadQcfVerse: app.qcf.loadVerse,
      getQcfWord: app.mushaf.getQcfWord,
      getQcfEnd: app.mushaf.getQcfEnd,
      setQuranFontFamily: (fontKey) => {
        if (QURAN_FONTS[fontKey] && state.quranFont !== fontKey) {
          app.mushaf.applyQuranFontFamily(fontKey);
        }
      },
      highlightActiveVerseAndWord: app.mushaf.highlightActiveVerseAndWord,
      setFollowPlayback: app.mushaf.setFollowPlayback,
      seekToWord: app.sync.seekToWord,
      seekToVerse: app.sync.seekToVerse,
      pauseTeacherAudio: () => { if (dom.audio && !dom.audio.paused) dom.audio.pause(); },
      updateStatus: app.ui.updateStatus,
      scrollIntoPanel: app.mushaf.scrollIntoPanel
    };
    document.dispatchEvent(new CustomEvent('quran:appready'));
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
