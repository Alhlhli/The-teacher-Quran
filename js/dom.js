'use strict';

function cacheDomElements(dom) {
  dom.html = document.documentElement;
  dom.audio = document.getElementById('audioPlayer');
  const ids = `
    appContainer appTitle appSubtitle themePalette langMenuBtn langBtnText langDropdown btnStats
    statsBtnText btnShortcuts shortcutsBtnText btnAbout aboutBtnText btnSettings settingsBtnText
    recitersList btnSelectAll btnMultiSelect btnSingleSelect chkInstantPlay btnReset
    btnReadingMode lblReadingMode btnRecordVoice lblRecordVoice recordTimer btnPlayRecording
    lblPlayRecording lblSmartTasmi btnPlayMain lblPlayMain btnFilterFavorites btnOptionsMenu
    optionsDropdown optSelectAll optDeselectAll optInvertSelection optPlaySelected
    optDownloadSelected optOpenMindmap txtSearch btnClearSearch lblSelectionSummary
    sessionResumeBanner lblResumeText btnResumePlay btnResumeDismiss surahsContentColumn
    lblMobileTitle btnMobileTabSurahs lblMobileTabSurahs btnMobileTabMushaf lblMobileTabMushaf
    btnMobileThemeToggle btnMobileSettingsToggle cardsViewport cardsGrid mushafResizer
    mushafSidePanel btnMaximizeMushaf tabMushafImage tabMushafText tabMushafTasmi tabMushafInfo
    tabMushafTafsir tabMushafMindmap mushafPageControls btnPagePrev lblMushafPageNumber
    btnPageNext selMushafEdition btnZoomOut lblZoomPercent btnZoomIn btnZoomReset
    mushafFontControls selQuranFontFamily btnFontMinus lblFontSizePercent btnFontPlus
    btnReadingDirection btnReadingFull selPageDirection chkPageFrame chkPageTitle mushafQuickNav selQuickSurah selQuickVerse btnQuickPrevVerse
    btnFocusPage btnPracticeOptions btnQuickNextVerse btnQuickSwitch btnQuickFollow mushafSubBar mushafPanelBody
    chkEnableBrowserCache chkAutoCachePlayed contentMushafImage
    mushafImageWrapper imgMushafPage mushafLoadingSpinner contentMushafText contentMushafTasmi
    lblTextSurahTitle lblBasmala quranVersesContainer tajweedLegend btnTajweedDetails
    tajweedLegendDetails contentMushafInfo infoSurahTitle pillRevelation pillOrder pillAyahs
    pillPage lblSurahOverview lblSurahTopics contentMushafTafsir lblTafsirSurahTitle
    tafsirVersesList contentMushafMindmap lblMindmapTitle mindmapTopicsFlow
    btnPrintSurahEncyclopedia encyclopediaPrintRoot playerIslandWrapper lblCurrentTime seekSlider
    seekSliderFill lblTotalTime lblNowPlayingSurah selPlayerReciter btnPrev btnPlayPause
    svgPlay svgPause btnStop btnNext btnRepeat repeatBadge btnSpeed lblSpeed btnMute
    selDefaultSpeed muteIcon volumeSlider volumeSliderFill lblVolumePercent lblStatus lblInfo
    statTotalMinutes statCompletedCount statTopSurah statTopReciter statsTableBody btnResetStats
    statsSurahChart statsReciterChart statsSurahSort statsReciterTableBody
    recordedAudioElement btnDownloadRecording selTheme selLang rbFullName rbShortName
    lblStorageStatus downloadProgressBar downloadCurrentFile downloadPercent
    btnDownloadCurrentReciter btnDownloadAllReciters btnCancelDownload btnClearOfflineCache
    selTafsirEdition btnRefreshTafsirApi lblTafsirSourceBadge selCardSize selUiSize chkDarkImages
    chkAutoAdvance chkAutoResume chkWordSyncActive chkAutoOpenTextOnPlay viewScopeBar selQuickJuz
    btnOpenScopeSettings lblScopeBadge btnQuickSyncMode pillJuzs btnRefreshInfoApi
    lblInfoApiStatus boxSurahApiInfo lblSurahApiDetails btnRefreshEncyclopediaApi
    selStartupSurahMode selDefaultMushafTab selHighlightStyle chkKeyboardShortcuts rbScopeAll
    rbScopeSingleJuz rbScopeMultiJuz rbScopeRange scopeSingleJuzWrap selSingleJuz
    scopeMultiJuzWrap multiJuzGrid scopeRangeWrap inpScopeFromSurah inpScopeToSurah
    chkScopeSyncQuickNav chkScopeAutoOpenFirst chkShowJuzBadgesOnCards selSettingQuranFont
    selSettingQuranFontScale selSettingMushafEdition selWordClickAction selMushafPaperBg
    selMushafLineHeight chkAutoScrollMushaf chkShowQuickNavBar chkWheelPageFlip
    chkHideUnavailableSurahs chkShowCardNumbers chkShowCardAyahs chkShowCardRevelation
    chkShowCardPages selSyncGranularity selGhamdiSource selSyncSourceMode chkPreferQdcAudio
    chkAutoFetchMetadataApi lblSyncSourceStatus btnRunQudAlign
    selUnavailableSurahBehavior selSeekStepSec selSleepTimer lblSleepTimerStatus selDownloadScope
    selDownloadReciters dlSingleJuzWrap selDlSingleJuz dlMultiJuzWrap btnDlCopyViewJuzs
    btnDlJuzClear dlMultiJuzGrid dlRecitersWrap dlRecitersChecklist selDlTafsirScope
    selDlConcurrency chkDlAudio chkDlTimings chkDlInfoApi chkDlSkipExisting lblDownloadEstimate
    lblBrowserQuota btnStartCustomDownload btnClearApiCaches btnExportSettingsBackup
    btnImportSettingsBackup inpImportBackup lblBackupStatus btnGuide welcomeGuideBanner
    btnDismissWelcomeBanner btnWelcomeDownloadQcf4 btnWelcomeOpenGuide btnWelcomeOpenSettings
    welcomeQcf4ProgressBar lblWelcomeQcf4Status chkShowWelcomeBanner btnSettingsOpenGuide
    lblQcf4CacheStatus qcf4ProgressBar qcf4CurrentFile qcf4Percent btnDownloadQcf4Essentials
    btnDlOpenGuide lblGuideQcf4Status guideQcf4ProgressBar guideQcf4CurrentFile guideQcf4Percent
    btnGuideDownloadQcf4 btnGuideOpenDownloads chkGuideShowOnStartup
  `;
  for (const id of ids.trim().split(/\s+/)) dom[id] = document.getElementById(id);
}
