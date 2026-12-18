'use strict';

function createUi(app) {
  const {
    dom, state, MOBILE_BREAKPOINT, getAvailableSurahNumbers, RECITERS
  } = app.model;

  // ==========================================
  // LOCALIZATION DICTIONARY
  // ==========================================
  const I18N = {
    ar: {
      appTitle: 'المصحف المعلم',
      appSubtitle: 'تلاوات تعليمية لترسيخ الحفظ والتدبر | جميع السور (114 سورة) وفق المتاح لكل قارئ',
      langBtn: 'العربية ▾',
      shortcuts: 'الاختصارات',
      about: 'حول البرنامج',
      stats: 'الإحصائيات',
      settingsBtn: 'الإعدادات والتحميل',
      playAll: 'تشغيل السور المتوفرة للقارئ',
      playSelected: 'تشغيل المحدد ({0})',
      noSelection: 'لم يتم تحديد سور',
      selectionSummary: 'تم اختيار {0} من {1} سورة',
      selectAll: '☑ اختيار الكل',
      multiSelect: '📑 اختيار متعدد',
      singleSelect: '🎯 اختيار فردي',
      instantPlay: '⚡ تشغيل مباشر',
      reset: '🔄 إعادة ضبط',
      options: 'خيارات ▾',
      favorites: 'المفضلة',
      readingMode: 'المصحف والتفسير',
      search: 'بحث:',
      searchPlaceholder: 'اسم السورة أو رقمها...',
      surahDefaultTitle: 'اختر سورة للبدء',
      reciterBy: 'بصوت: {0}',
      nowPlaying: 'جاري الاستماع الآن',
      readyStatus: 'جاهز للاستماع والتدبر',
      infoStatus: '114 سورة • القرآن الكريم كاملاً',
      repeatNormal: 'بدون تكرار',
      repeatSurah: 'تكرار السورة',
      repeatList: 'تكرار الكل',
      speed: 'السرعة: {0}×',
      mute: 'كتم الصوت (M)',
      unmute: 'تشغيل الصوت',
      downloadOneReciter: 'تحميل السور المتوفرة لهذا القارئ ({0} سورة)',
      downloadAllReciters: 'تحميل السور المتوفرة لجميع القراء ({0} ملفاً)',
      downloadCancel: 'إلغاء التحميل',
      storageStatus: 'تم تخزين {0} من {1} ملفاً في الذاكرة المحلية',
      downloadFinished: 'اكتمل التحميل بنجاح!',
      downloadFinishedWithErrors: 'اكتمل التحميل مع تعذر {0} ملفاً.',
      downloadCancelled: 'تم إلغاء عملية التحميل.',
      downloading: 'جاري تحميل: {0}',
      downloadReady: 'جاهز للتحميل',
      clearCache: 'تفريغ الذاكرة',
      recordStart: '🎙 تسجيل التلاوة',
      recordStop: '⏹ إيقاف التسجيل',
      playRecord: 'استماع تسجيلك',
      mobileTabSurahs: 'السور',
      mobileTabMushaf: 'المصحف'
    },
    en: {
      appTitle: 'Teacher Quran',
      appSubtitle: 'Educational recitations for memorization | All 114 Surahs by reciter availability',
      langBtn: 'English ▾',
      shortcuts: 'Shortcuts',
      about: 'About',
      stats: 'Statistics',
      settingsBtn: 'Settings & Downloads',
      playAll: 'Play Available Surahs',
      playSelected: 'Play Selected ({0})',
      noSelection: 'No surahs selected',
      selectionSummary: '{0} of {1} surahs selected',
      selectAll: '☑ Select All',
      multiSelect: '📑 Multi-Select',
      singleSelect: '🎯 Single Select',
      instantPlay: '⚡ Instant Play',
      reset: '🔄 Reset',
      options: 'Options ▾',
      favorites: 'Favorites',
      readingMode: 'Mushaf & Tafsir',
      search: 'Search:',
      searchPlaceholder: 'Surah name or number...',
      surahDefaultTitle: 'Select a surah to begin',
      reciterBy: 'Reciter: {0}',
      nowPlaying: 'Now Playing',
      readyStatus: 'Ready for listening & memorization',
      infoStatus: '114 Surahs • Full Noble Quran',
      repeatNormal: 'No Repeat',
      repeatSurah: 'Repeat Surah',
      repeatList: 'Repeat All',
      speed: 'Speed: {0}×',
      mute: 'Mute (M)',
      unmute: 'Unmute',
      downloadOneReciter: 'Download available surahs for this reciter ({0} files)',
      downloadAllReciters: 'Download available surahs for all 9 reciters ({0} files)',
      downloadCancel: 'Cancel Download',
      storageStatus: 'Stored {0} of {1} files in local offline cache',
      downloadFinished: 'Download completed successfully!',
      downloadFinishedWithErrors: 'Download finished, {0} files failed.',
      downloadCancelled: 'Download was cancelled.',
      downloading: 'Downloading: {0}',
      downloadReady: 'Ready to download',
      clearCache: 'Clear Storage',
      recordStart: '🎙 Record Voice',
      recordStop: '⏹ Stop Recording',
      playRecord: 'Play Your Recording',
      mobileTabSurahs: 'Surahs',
      mobileTabMushaf: 'Mushaf'
    },
    fr: {
      appTitle: 'Le Coran Enseignant',
      appSubtitle: 'Récitations éducatives pour la mémorisation | 114 Sourates selon disponibilité',
      langBtn: 'Français ▾',
      shortcuts: 'Raccourcis',
      about: 'À propos',
      stats: 'Statistiques',
      settingsBtn: 'Paramètres & Téléchargements',
      playAll: 'Lire les sourates disponibles',
      playSelected: 'Lire la sélection ({0})',
      noSelection: 'Aucune sourate sélectionnée',
      selectionSummary: '{0} sur {1} sourates sélectionnées',
      selectAll: '☑ Tout sélectionner',
      multiSelect: '📑 Sélection multiple',
      singleSelect: '🎯 Sélection unique',
      instantPlay: '⚡ Lecture directe',
      reset: '🔄 Réinitialiser',
      options: 'Options ▾',
      favorites: 'Favoris',
      readingMode: 'Coran & Tafsir',
      search: 'Recherche :',
      searchPlaceholder: 'Nom ou numéro...',
      surahDefaultTitle: 'Sélectionnez une sourate',
      reciterBy: 'Récitateur : {0}',
      nowPlaying: 'En cours de lecture',
      readyStatus: 'Prêt pour l\'écoute et la mémorisation',
      infoStatus: '114 Sourates • Coran complet',
      repeatNormal: 'Sans répétition',
      repeatSurah: 'Répéter la sourate',
      repeatList: 'Répéter tout',
      speed: 'Vitesse : {0}×',
      mute: 'Muet (M)',
      unmute: 'Activer le son',
      downloadOneReciter: 'Télécharger les sourates disponibles ({0} fichiers)',
      downloadAllReciters: 'Télécharger pour les 9 récitateurs ({0} fichiers)',
      downloadCancel: 'Annuler le téléchargement',
      storageStatus: '{0} sur {1} fichiers stockés hors-ligne',
      downloadFinished: 'Téléchargement terminé avec succès !',
      downloadFinishedWithErrors: 'Téléchargement terminé, {0} fichiers en échec.',
      downloadCancelled: 'Téléchargement annulé.',
      downloading: 'Téléchargement de : {0}',
      downloadReady: 'Prêt au téléchargement',
      clearCache: 'Effacer la mémoire',
      recordStart: '🎙 Enregistrer',
      recordStop: '⏹ Arrêter',
      playRecord: 'Écouter votre enregistrement',
      mobileTabSurahs: 'Sourates',
      mobileTabMushaf: 'Coran'
    }
  };

  function applyReadingAppearancePrefs() {
    if (dom.html) {
      dom.html.setAttribute('data-highlight-style', state.highlightStyle || 'gold');
    }
    if (dom.quranVersesContainer) {
      dom.quranVersesContainer.setAttribute('data-mushaf-paper', state.mushafPaperBg || 'theme');
      dom.quranVersesContainer.style.setProperty('--mushaf-line-height', state.mushafLineHeight || '2.05');
    }
  }

  function isMobileView() {
    return window.innerWidth <= MOBILE_BREAKPOINT || matchMedia('(max-width: 960px) and (max-height: 480px) and (orientation: landscape)').matches;
  }

  function t(key, ...args) {
    const langDict = I18N[state.lang] || I18N.ar;
    let text = langDict[key] || I18N.ar[key] || key;
    args.forEach((val, i) => {
      text = text.replace(new RegExp(`\\{${i}\\}`, 'g'), val);
    });
    return text;
  }

  function getReciterDisplayName(reciter) {
    if (!reciter) return '';
    const isMobile = isMobileView();
    if (state.lang === 'en') {
      return (state.showFullName && !isMobile) ? reciter.nameEnFull : reciter.nameEnShort;
    }
    if (state.lang === 'fr') {
      return (state.showFullName && !isMobile) ? reciter.nameFrFull : reciter.nameFrShort;
    }
    return (state.showFullName && !isMobile) ? reciter.nameArFull : reciter.nameArShort;
  }

  let surahFontReady;
  function surahTitle(number, fallback) {
    const title = document.createElement('span');
    const glyph = typeof QCF_INDEX === 'undefined' ? null : QCF_INDEX.headers[number];
    if (!glyph || !document.fonts) {
      title.textContent = fallback;
      return title;
    }

    if (!surahFontReady) {
      surahFontReady = document.fonts.load('16px QCF4_QBSML', glyph).then(fonts => {
        if (fonts.length) document.documentElement.classList.add('surah-font-ready');
      }).catch(() => {});
    }

    title.className = 'surah-name';
    const text = document.createElement('span');
    text.className = 'surah-name-text';
    text.textContent = fallback;
    const calligraphy = document.createElement('span');
    calligraphy.className = 'surah-name-glyph';
    calligraphy.setAttribute('aria-hidden', 'true');
    calligraphy.textContent = glyph;
    title.append(text, calligraphy);
    return title;
  }

  function formatAyahCount(count) {
    if (state.lang === 'en') return count + (count === 1 ? ' verse' : ' verses');
    if (state.lang === 'fr') return count + (count <= 1 ? ' verset' : ' versets');
    if (count === 2) return 'آيتان';
    const lastTwo = count % 100;
    return count + (lastTwo >= 3 && lastTwo <= 10 ? ' آيات' : ' آية');
  }

  function getSurahName(surah) {
    if (!surah) return '';
    if (state.lang === 'en') return `Surah ${surah.nameEn}`;
    if (state.lang === 'fr') return `Sourate ${surah.nameFr}`;
    return `سورة ${surah.nameAr}`;
  }

  // ==========================================
  // THEME MANAGEMENT
  // ==========================================
  function applyTheme(themeName) {
    state.theme = themeName;
    localStorage.setItem('quran_theme', themeName);
    dom.html.setAttribute('data-theme', themeName);
    const themeColor = document.querySelector('meta[name="theme-color"]');
    themeColor.content = getComputedStyle(dom.html).getPropertyValue('--header-bg').trim();

    document.querySelectorAll('.theme-swatch').forEach(btn => {
      const selected = btn.dataset.themeName === themeName;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });

    if (dom.selTheme) dom.selTheme.value = themeName;
  }

  function cycleTheme() {
    const themes = Array.from(dom.selTheme.options, option => option.value);
    const nextIdx = (themes.indexOf(state.theme) + 1) % themes.length;
    applyTheme(themes[nextIdx]);
  }

  // حجم خط البرنامج العام (يكبّر/يصغّر الواجهة كاملة عبر جذر الصفحة)
  function applyUiSize(size) {
    let px = parseInt(size, 10);
    if (isNaN(px)) px = 17;
    px = Math.max(13, Math.min(26, px));
    state.uiSize = px;
    localStorage.setItem('quran_ui_size', String(px));
    dom.html.style.fontSize = `${px}px`;
    if (dom.selUiSize) dom.selUiSize.value = String(px);
  }

  // تغميق صور المصحف داخل الثيمات الغامقة
  function applyDarkImages(enabled) {
    state.darkImages = !!enabled;
    localStorage.setItem('quran_dark_images', String(state.darkImages));
    dom.html.classList.toggle('no-dark-images', !state.darkImages);
    if (dom.chkDarkImages) dom.chkDarkImages.checked = state.darkImages;
  }

  // ==========================================
  // LANGUAGE AND MOBILE NAVIGATION
  // ==========================================
  function switchMobileView(viewName) {
    const { appContainer } = dom;
    if (!appContainer) return;
    appContainer.setAttribute('data-mobile-view', viewName);
    if (viewName === 'mushaf') app.mushaf.ensureText();

    if (dom.btnMobileTabSurahs) {
      dom.btnMobileTabSurahs.classList.toggle('active', viewName === 'surahs');
    }
    if (dom.btnMobileTabMushaf) {
      dom.btnMobileTabMushaf.classList.toggle('active', viewName === 'mushaf');
    }
  }

  function applyLanguage(lang) {
    state.lang = lang;
    localStorage.setItem('quran_lang', lang);
    const isAr = (lang === 'ar');

    dom.html.setAttribute('lang', lang);
    dom.html.setAttribute('dir', isAr ? 'rtl' : 'ltr');

    // Header Texts
    dom.appTitle.textContent = t('appTitle');
    dom.appSubtitle.textContent = t('appSubtitle');
    dom.langBtnText.textContent = t('langBtn');
    dom.shortcutsBtnText.textContent = t('shortcuts');
    dom.aboutBtnText.textContent = t('about');
    dom.statsBtnText.textContent = t('stats');
    dom.settingsBtnText.textContent = t('settingsBtn');

    // Toolbar Texts
    document.getElementById('lblSelectAll').textContent = t('selectAll');
    document.getElementById('lblMultiSelect').textContent = t('multiSelect');
    document.getElementById('lblSingleSelect').textContent = t('singleSelect');
    document.getElementById('lblInstantPlay').textContent = t('instantPlay');
    document.getElementById('lblReset').textContent = t('reset');
    document.getElementById('lblFavorites').textContent = t('favorites');
    dom.lblReadingMode.textContent = t('readingMode');
    dom.lblRecordVoice.textContent = state.isRecording ? t('recordStop') : t('recordStart');
    dom.lblPlayRecording.textContent = t('playRecord');
    if (dom.lblSmartTasmi) {
      dom.lblSmartTasmi.textContent = (lang === 'en') ? '🎯 Smart Tasmi\'' : (lang === 'fr' ? '🎯 Récitation IA' : '🎯 التسميع الذكي');
    }
    document.getElementById('lblOptionsMenu').textContent = t('options');
    document.getElementById('lblSearch').textContent = t('search');
    dom.txtSearch.placeholder = t('searchPlaceholder');

    const isFr = (lang === 'fr');
    const tr = (ar, en, fr) => isAr ? ar : (isFr ? fr : en);

    // Options menu
    document.getElementById('optSelectAll').textContent = t('selectAll');
    document.getElementById('optDeselectAll').textContent = tr('☒ إلغاء تحديد الكل', '☒ Deselect All', '☒ Tout désélectionner');
    document.getElementById('optInvertSelection').textContent = tr('🔄 عكس التحديد', '🔄 Invert Selection', '🔄 Inverser la sélection');
    document.getElementById('optPlaySelected').textContent = tr('▶ تشغيل السور المحددة', '▶ Play Selected Surahs', '▶ Lire les sourates sélectionnées');
    document.getElementById('optDownloadSelected').textContent = tr('📥 تحميل السور المحددة أوفلاين', '📥 Download Selected Offline', '📥 Télécharger la sélection hors-ligne');
    document.getElementById('optOpenMindmap').textContent = tr('📚 فتح موسوعات السورة', '📚 Open Surah Encyclopedia', '📚 Ouvrir l’encyclopédie de la sourate');

    // Mushaf Tabs & Quick Navigation
    if (dom.tabMushafImage) dom.tabMushafImage.textContent = tr('صورة', 'Mushaf Page', 'Page du Mushaf');
    if (dom.tabMushafText) dom.tabMushafText.textContent = tr('المصحف', 'Uthmani Script', 'Texte Othmani');
    if (dom.tabMushafTasmi) dom.tabMushafTasmi.textContent = tr('التسميع', 'Tasmi\'', 'Récitation');
    if (dom.tabMushafInfo) dom.tabMushafInfo.textContent = tr('المقاصد', 'Surah Info', 'Infos Sourate');
    if (dom.tabMushafTafsir) dom.tabMushafTafsir.textContent = tr('التفاسير', 'Tafsir', 'Tafsir');
    if (dom.tabMushafMindmap) dom.tabMushafMindmap.textContent = tr('الموسوعات', 'Encyclopedia', 'Encyclopédie');
    if (dom.btnPrintSurahEncyclopedia) dom.btnPrintSurahEncyclopedia.textContent = tr('🖨️ طباعة الموسوعة PDF', '🖨️ Print Encyclopedia PDF', '🖨️ Imprimer l’encyclopédie PDF');
    if (dom.btnPagePrev) dom.btnPagePrev.textContent = tr('◀ السابقة', '◀ Prev', '◀ Préc.');
    if (dom.btnPageNext) dom.btnPageNext.textContent = tr('التالية ▶', 'Next ▶', 'Suiv. ▶');
    dom.btnQuickPrevVerse.setAttribute('aria-label', tr('الآية السابقة', 'Previous verse', 'Verset précédent'));
    dom.btnQuickNextVerse.setAttribute('aria-label', tr('الآية التالية', 'Next verse', 'Verset suivant'));
    dom.selPlayerReciter.setAttribute('aria-label', tr('تغيير القارئ', 'Change reciter', 'Changer de récitateur'));
    dom.btnFocusPage.setAttribute('aria-label', tr('توسيع صفحة القراءة', 'Reading focus', 'Lecture immersive'));
    dom.btnPracticeOptions.textContent = tr('خيارات التسميع', 'Practice options', 'Options de récitation');
    if (dom.btnQuickFollow) dom.btnQuickFollow.textContent = tr('🎯 تتبع التلاوة', '🎯 Follow Audio', '🎯 Suivre l’audio');

    // Modals & Settings Localization
    const version = document.getElementById('aboutVersion').dataset.version;
    const versionText = ['الإصدار ' + version, 'Version ' + version, 'Version ' + version];
    const modalMap = {
      statsTitle: ['📊 إحصائيات الاستماع والإنجاز', '📊 Listening Statistics & Progress', '📊 Statistiques d’écoute et progrès'],
      btnResetStats: ['تصفير الإحصائيات', 'Reset Statistics', 'Réinitialiser les statistiques'],
      shortcutsTitle: ['⌨️ اختصارات لوحة المفاتيح', '⌨️ Keyboard Shortcuts', '⌨️ Raccourcis clavier'],
      scPlayPause: ['تشغيل / إيقاف مؤقت', 'Play / Pause', 'Lecture / Pause'],
      scNextPrev: ['السورة التالية / السابقة', 'Next / Previous Surah', 'Sourate suivante / précédente'],
      scVolume: ['رفع / خفض مستوى الصوت', 'Volume Up / Down', 'Augmenter / Baisser le volume'],
      scMute: ['كتم / استعادة الصوت', 'Mute / Unmute', 'Activer / Couper le son'],
      scRepeat: ['تبديل نمط التكرار (سورة / كل / لا)', 'Cycle Repeat Mode (Surah / All / Off)', 'Mode de répétition (Sourate / Tout / Non)'],
      scSelectAll: ['تحديد جميع السور (114 سورة)', 'Select All Surahs', 'Sélectionner toutes les sourates'],
      scDeselectAll: ['إلغاء تحديد كل السور', 'Deselect All Surahs', 'Tout désélectionner'],
      scSingleMode: ['نمط الاختيار الفردي', 'Single-Select Mode', 'Mode sélection unique'],
      scMultiMode: ['نمط الاختيار المتعدد', 'Multi-Select Mode', 'Mode sélection multiple'],
      scReset: ['إعادة ضبط كامل للبرنامج (عدا التحميلات)', 'Full Reset (keeps downloads)', 'Réinitialisation complète (hors téléchargements)'],
      scTheme: ['تبديل ألوان الثيم (7 ثيمات)', 'Cycle Theme (7 themes)', 'Changer de thème (7 thèmes)'],
      scLang: ['تغيير لغة البرنامج', 'Cycle Interface Language', 'Changer la langue'],
      scHelp: ['عرض نافذة الاختصارات', 'Show Shortcuts Dialog', 'Afficher les raccourcis'],
      scClose: ['إغلاق النوافذ المنبثقة وعارض المصحف', 'Close Modals / Mushaf Viewer', 'Fermer les fenêtres et le Mushaf'],
      btnShortcutsClose: ['إغلاق', 'Close', 'Fermer'],
      btnTajweedLegend: ['رموز التجويد', 'Tajweed colors', 'Couleurs du tajwid'],
      aboutTitle: ['المصحف المعلم', 'Teacher Quran', 'Le Coran Enseignant'],
      welcomeSummary: ['دليل البدء والتثبيت والعمل دون اتصال', 'Start, install & use offline', 'Démarrage, installation et mode hors ligne'],
      aboutVersion: versionText,
      settingsVersion: versionText,
      aboutDesc: [
        'برنامج قرآني تعليمي تفاعلي لجميع سور القرآن الكريم (114 سورة) بتسعة من كبار القراء المعلمين وفق السور المتوفرة لكل قارئ، مع خطوط مصحف المدينة والمزامنة الآلية (بالكلمة والآية) والتفاسير ومقاصد السور ونطاقات الأجزاء والتحميل أوفلاين والتسميع الذكي.',
        'Interactive educational Quran application for all 114 Surahs with 9 renowned teacher reciters, complete Madinah Mushaf typography, automatic word/ayah sync, Tafsir & Maqasid API enrichment, flexible Juz view/download scopes, student recording, and Smart Tasmi\'.',
        'Application éducative interactive du Coran pour les 114 sourates avec 9 récitateurs enseignants, polices Madinah Mushaf complètes, synchronisation automatique mot/verset, Tafsir et Maqasid via API, filtrage par Juz et récitation IA.'
      ],
      creditsHeader: ['✨ تم التطوير والبرمجة بواسطة:', '✨ Developed & Programmed by:', '✨ Développé et programmé par :'],
      aboutRecitersTitle: ['🎙 القراء المعلمون (9 قراء معلمين):', '🎙 Teacher Reciters (9 Reciters):', '🎙 Récitateurs enseignants (9 récitateurs) :'],
      btnAboutClose: ['إغلاق', 'Close', 'Fermer'],
      settingsTitle: ['⚙️ خيارات البرنامج وإعدادات العرض والمزامنة والتحميل', '⚙️ App, Display, Sync & Download Settings', '⚙️ Paramètres d’affichage, synchronisation et téléchargements'],
      tabSetGeneral: ['🎨 المظهر واللغة', '🎨 Appearance & Language', '🎨 Apparence & Langue'],
      tabSetCustom: ['📐 النطاق والواجهة', '📐 Scope & Display', '📐 Portée & Affichage'],
      tabSetAudio: ['🎙️ التلاوة والمزامنة', '🎙️ Audio & Auto-Sync', '🎙️ Audio & Sync'],
      tabSetDownloads: ['📥 التحميل والنسخ', '📥 Offline & Backup', '📥 Hors-ligne & Sauvegarde'],
      legendGeneral: ['المظهر والألوان', 'Appearance & Themes', 'Apparence et thèmes'],
      lblSettingTheme: ['الثيم اللوني المفضل:', 'Preferred Color Theme:', 'Thème de couleur préféré :'],
      lblSettingLang: ['لغة الواجهة:', 'Interface Language:', 'Langue de l’interface :'],
      legendNameFormat: ['صيغة عرض أسماء القراء في الشريط العلوي', 'Reciter Name Display Format', 'Format d’affichage du nom des récitateurs'],
      lblShowFullNameOption: ['عرض الاسم الكامل للقارئ (مثال: محمد صديق المنشاوي)', 'Show full reciter name (e.g., Muhammad Siddiq Al-Minshawi)', 'Afficher le nom complet du récitateur'],
      lblShowTitleOnlyOption: ['عرض اللقب فقط (مثال: المنشاوي)', 'Show short title only (e.g., Al-Minshawi)', 'Afficher uniquement le titre court'],
      lblStartupFocusLegend: ['🚀 بدء التشغيل، التظليل، والاختصارات', '🚀 Startup, Highlighting & Shortcuts', '🚀 Démarrage, surbrillance & raccourcis'],
      lblStartupSurahMode: ['السورة المفتوحة عند تشغيل البرنامج:', 'Initial Surah on startup:', 'Sourate initiale au démarrage :'],
      lblDefaultMushafTab: ['التبويب الافتراضي في لوحة المصحف:', 'Default Mushaf panel tab:', 'Onglet par défaut du Mushaf :'],
      lblHighlightStyle: ['لون ونمط تظليل التلاوة النشطة:', 'Active word/ayah highlight style:', 'Style de surbrillance :'],
      lblKeyboardShortcuts: ['تفعيل اختصارات لوحة المفاتيح السريعة (المسافة، الأسهم، تكبير المصحف)', 'Enable keyboard shortcuts (Space, Arrows, Zoom)', 'Activer les raccourcis clavier'],
      legendViewScope: ['🔖 نطاق العرض: جزء محدد / أجزاء محددة / المصحف كامل', '🔖 View Scope: Single Juz / Multi-Juz / Full Quran', '🔖 Portée : Un Juz / Plusieurs Juz / Coran complet'],
      lblScopeAllOpt: ['المصحف كاملاً (114 سورة • 30 جزءاً)', 'Full Noble Quran (114 Surahs • 30 Juz)', 'Coran complet (114 sourates • 30 Juz)'],
      lblScopeSingleOpt: ['جزء محدد (جزء واحد من 1 إلى 30)', 'Single Juz (pick 1 to 30)', 'Juz unique (1 à 30)'],
      lblScopeMultiOpt: ['أجزاء محددة (تحديد متعدد من الـ 30 جزءاً)', 'Multiple Juzs (multi-select from 30 Juz)', 'Plusieurs Juz (sélection multiple)'],
      lblScopeRangeOpt: ['نطاق سور مخصص (من سورة إلى سورة)', 'Custom Surah range (From – To)', 'Plage personnalisée de sourates'],
      lblSelSingleJuz: ['اختر الجزء المطلوب عرضه:', 'Select Juz to display:', 'Choisir le Juz à afficher :'],
      lblScopeSyncQuickNav: ['قصر قائمة الانتقال السريع وتشغيل الكل/التالي على نطاق العرض المختار', 'Restrict Quick Nav & Play All/Next to active scope', 'Limiter la navigation et lecture à la portée'],
      lblScopeAutoOpenFirst: ['الانتقال تلقائياً إلى أول سورة في الجزء/النطاق عند التبديل', 'Auto-open first Surah when switching scope', 'Ouvrir automatiquement la 1re sourate'],
      lblShowJuzBadgesOnCards: ['عرض أرقام الأجزاء ونطاق الصفحات داخل بطاقات السور', 'Show Juz & page badges inside Surah cards', 'Afficher les badges de Juz sur les cartes'],
      lblSettingQuranFont: ['الخط الافتراضي للقرآن:', 'Default Quran font:', 'Police par défaut du Coran :'],
      lblSettingQuranFontScale: ['حجم خط المصحف:', 'Mushaf font scale:', 'Taille du texte :'],
      lblSettingMushafEdition: ['طبعة صور المصحف المصور:', 'Mushaf page image edition:', 'Édition des images du Mushaf :'],
      lblWordClickAction: ['إجراء النقر على الكلمة في المصحف:', 'Word click action:', 'Action au clic sur un mot :'],
      lblAutoScrollMushaf: ['التمرير التلقائي لإبقاء الكلمة والآية النشطة في منتصف المصحف أثناء التلاوة', 'Auto-scroll Mushaf to keep active word centered', 'Défilement automatique vers le mot actif'],
      lblShowQuickNavBar: ['إظهار شريط التنقل السريع (السورة / الآية / التفسير) أعلى المصحف', 'Show Quick Navigation bar above Mushaf', 'Afficher la barre de navigation rapide'],
      lblWheelPageFlip: ['تقليب صفحات صور المصحف باستخدام عجلة الفأرة', 'Flip Mushaf page images with mouse wheel', 'Tourner les pages avec la molette'],
      lblCardSizeSelect: ['حجم بطاقات السور:', 'Surah card size:', 'Taille des cartes :'],
      lblMushafPaperBg: ['خلفية صفحات المصحف الورقية:', 'Mushaf page background:', 'Fond des pages du Mushaf :'],
      lblMushafLineHeight: ['تباعد الأسطر في القراءة النصية:', 'Mushaf line spacing:', 'Interligne du Mushaf :'],
      legendMushafLines: ['📖 خيارات خط وعرض المصحف', '📖 Mushaf Layout & Font Options', '📖 Options d’affichage du Mushaf'],
      lblPageFrame: ['إظهار إطار صفحة المصحف', 'Show page border', 'Afficher le cadre'],
      lblPageTitle: ['إظهار اسم السورة والجزء أعلى الصفحة', 'Show surah and juz', 'Afficher la sourate et le juz'],
      lblPageDirection: ['التنقل بين الصفحات', 'Page navigation', 'Navigation des pages'],
      optPageVertical: ['رأسي • تمرير لأعلى وأسفل', 'Vertical scrolling', 'Défilement vertical'],
      optPageHorizontal: ['أفقي • التنقل بالسحب يمينًا ويسارًا', 'Horizontal swiping', 'Balayage horizontal'],
      legendCardSize: ['🃏 إعدادات عرض بطاقات السور في القائمة', '🃏 Surah Cards Display Options', '🃏 Affichage des cartes de sourates'],
      legendUiImprovements: ['🖥️ تحسينات العرض والقراءة', '🖥️ Display & Reading Enhancements', '🖥️ Améliorations d’affichage'],
      lblUiSize: ['حجم خط البرنامج بشكل عام:', 'Overall UI Font Size:', 'Taille globale de la police :'],
      lblDarkImages: ['تغميق صور المصحف تلقائياً عند تفعيل الثيمات الغامقة', 'Automatically dim Mushaf page images in dark themes', 'Assombrir les images du Mushaf avec les thèmes sombres'],
      legendToolbarBtns: ['أزرار شريط الأدوات الرئيسي (تفعيل / إخفاء)', 'Main Toolbar Buttons (Show / Hide)', 'Boutons de la barre d’outils (Afficher / Masquer)'],
      legendAudioOptions: ['خيارات الاستماع والتقديم التلقائي', 'Playback & Auto-Advance Options', 'Options de lecture et d’avance automatique'],
      lblAutoAdvance: ['الانتقال التلقائي للسورة التالية عند انتهاء التلاوة', 'Automatically advance to next surah when playback ends', 'Passer automatiquement à la sourate suivante'],
      lblAutoResume: ['حفظ موضع الاستماع الأخير وعرض شريط المتابعة التلقائية', 'Save last playback position and show resume banner', 'Enregistrer la dernière position d’écoute'],
      lblWordSyncActive: ['تفعيل المزامنة اللحظية للكلمات والآيات أثناء التلاوة', 'Enable real-time word and verse highlighting during playback', 'Activer la synchronisation mot à mot en temps réel'],
      lblAutoOpenTextOnPlay: ['فتح تبويب «الرسم العثماني» تلقائياً عند بدء التلاوة الصوتية', 'Automatically switch to Uthmani Script tab on playback', 'Ouvrir automatiquement le texte à la lecture'],
      legendAutoSyncApi: ['🔄 المزامنة الآلية (بالآية أو بالكلمة) وواجهات API', '🔄 Auto-Sync (Ayah / Word) & APIs', '🔄 Synchronisation automatique & APIs'],
      lblSyncGranularity: ['دقة التتبع والمزامنة:', 'Sync granularity:', 'Granularité de synchronisation :'],
      lblGhamdiSource: ['مصدر تشغيل سعد الغامدي','Saad Al-Ghamdi playback source','Source audio de Saad Al-Ghamdi'],
      optGhamdiAuto: ['تلقائي · مداد ثم المصحف الذهبي عند التأخر','Auto · Golden Quran if Midad is slow','Auto · Golden Quran si Midad tarde'],
      optGhamdiGolden: ['المصحف الذهبي أولًا','Golden Quran first','Golden Quran en priorité'],
      optGhamdiMidad: ['مداد فقط','Midad only','Midad uniquement'],
      lblSyncSourceMode: ['مصدر مزامنة بقية السور (2–77):', 'Surah 2–77 sync source:', 'Source de synchronisation (2–77) :'],
      lblPreferQdcAudio: ['تفضيل المنشاوي مع ترديد الأطفال من Quran.com عند توفر توقيت مطابق', 'Prefer Minshawi with children from Quran.com when timing matches', 'Privilégier Minshawi avec enfants sur Quran.com si les repères concordent'],
      lblAutoFetchMetadataApi: ['إكمال التفاسير ومقاصد السور ومعلوماتها تلقائياً عبر واجهات API المفتوحة', 'Auto-complete Tafsir, Maqasid & info via open APIs', 'Compléter automatiquement Tafsir & infos via API'],
      lblPlaybackBehaviorLegend: ['🎚️ سلوك المشغل، السرعة، ومؤقت النوم', '🎚️ Playback Behavior, Speed & Sleep Timer', '🎚️ Lecture, vitesse et minuterie'],
      lblDefaultSpeed: ['سرعة التلاوة الافتراضية:', 'Default playback speed:', 'Vitesse par défaut :'],
      lblUnavailableSurahBehavior: ['عند اختيار سورة غير متوفرة للقارئ الحالي:', 'If Surah unavailable for reciter:', 'Si la sourate n’est pas disponible :'],
      lblSeekStepSec: ['مقدار القفز الصوتي (Shift + الأسهم):', 'Seek step (Shift + Arrows):', 'Pas d’avance/retour :'],
      lblSleepTimer: ['مؤقت النوم التلقائي لإيقاف التلاوة:', 'Auto sleep timer:', 'Minuterie de sommeil :'],
      legendBrowserCache: ['⚡ خيارات التخزين المؤقت في المتصفح (Offline Cache)', '⚡ Browser Offline Cache Options', '⚡ Options du cache hors-ligne'],
      lblEnableBrowserCache: ['تفعيل الذاكرة المؤقتة للمتصفح للاستماع والتصفح بدون إنترنت (Offline Cache)', 'Enable browser cache for offline listening and browsing', 'Activer le cache du navigateur pour le mode hors-ligne'],
      lblAutoCachePlayed: ['حفظ تلقائي لجميع ما يتم الاستماع إليه أو قراءته في ذاكرة المتصفح للرجوع إليه أوفلاين', 'Automatically cache played audio and viewed pages for offline use', 'Mettre automatiquement en cache les fichiers écoutés'],
      legendDownloads: ['مدير التحميل الشامل (جزء محدد / أجزاء / المصحف كامل / التفاسير والمقاصد)', 'Comprehensive Offline Download Manager (Juz / Multi-Juz / Full / Tafsir)', 'Gestionnaire de téléchargement complet'],
      lblDownloadScope: ['نطاق السور للتحميل:', 'Surahs download scope:', 'Portée de téléchargement :'],
      lblDownloadReciters: ['القراء المشمولون بالتحميل:', 'Reciters to download:', 'Récitateurs à télécharger :'],
      lblBackupDataLegend: ['💾 النسخ الاحتياطي للإعدادات والمفضلة والإحصائيات', '💾 Settings, Favorites & Stats Backup', '💾 Sauvegarde et restauration'],
      btnSettingsClose: ['إغلاق', 'Close', 'Fermer'],
      guideBtnText: ['التعليمات ومصحف المدينة', 'Guide & Madinah Mushaf', 'Guide & Madinah Mushaf'],
      lblWelcomeTitle: ['✨ مرحباً بك في المصحف المعلم — تعليمات البدء السريع وتجهيز مصحف المدينة', '✨ Welcome to The Teacher Quran — Quick-Start & Madinah Mushaf Setup', '✨ Bienvenue dans le Coran — Guide rapide & Madinah Mushaf'],
      btnDismissWelcomeBanner: ['✕ إخفاء عند البدء', '✕ Hide on startup', '✕ Masquer au démarrage'],
      lblWelcomeDownloadQcf4Btn: ['تحميل ملفات مصحف المدينة', 'Download Essential Madinah Mushaf Files', 'Télécharger les fichiers Madinah Mushaf'],
      lblWelcomeOpenGuideBtn: ['التعليمات الكاملة', 'Full Instructions', 'Instructions complètes'],
      lblWelcomeOpenSettingsBtn: ['الإعدادات', 'Settings', 'Paramètres'],
      lblShowWelcomeBanner: ['إظهار بطاقة الترحيب وتعليمات البدء وتجهيز مصحف المدينة عند فتح الصفحة', 'Show welcome card, instructions & Madinah Mushaf setup on page load', 'Afficher la carte de bienvenue et Madinah Mushaf au démarrage'],
      lblSettingsOpenGuide: ['فتح دليل التعليمات الشامل وتجهيز مصحف المدينة', 'Open Full Instructions & Madinah Mushaf Setup Guide', 'Ouvrir le guide complet et Madinah Mushaf'],
      lblQcf4EssentialsLegend: ['📐 تجهيز الملفات الأساسية وخطوط مصحف المدينة', '📐 Essential App Files & Madinah Mushaf Fonts Setup', '📐 Fichiers essentiels et polices Madinah Mushaf'],
      lblQcf4EssentialsDesc: ['تثبيت خطوط مصحف المدينة (48 خطاً لكل صفحات المصحف الـ 604) مع ملفات النواة والخطوط النصية لتشغيل المصحف بسرعة فائقة وأوفلاين.', 'Install all 48 Madinah Mushaf glyph fonts (604 pages) plus core app & text fonts for fast offline reading.', 'Installer les 48 polices Madinah Mushaf (604 pages) et fichiers de base hors-ligne.'],
      lblDownloadQcf4EssentialsBtn: ['تحميل الملفات الأساسية + خطوط مصحف المدينة', 'Download Essential Files + All 48 Madinah Mushaf Fonts', 'Télécharger les fichiers + 48 polices Madinah Mushaf'],
      lblDlOpenGuideBtn: ['التعليمات ودليل البدء', 'Instructions & Setup Guide', 'Instructions et guide'],
      guideTitle: ['📘 دليل التعليمات وتجهيز ملفات مصحف المدينة', '📘 Instructions Guide & Essential Madinah Mushaf Files Setup', '📘 Guide d’instructions et fichiers Madinah Mushaf'],
      lblGuideSec1Title: ['📖 1. القراءة وعرض مصحف المدينة والأجزاء', '📖 1. Reading, Madinah Mushaf & Juz Scopes', '📖 1. Lecture, Mushaf et plages Juz'],
      lblGuideSec2Title: ['🎙️ 2. الاستماع والمزامنة الآلية (بالكلمة أو بالآية) ومؤقت النوم', '🎙️ 2. Audio, Auto-Sync (Word/Ayah) & Sleep Timer', '🎙️ 2. Audio, synchro auto (Mot/Verset) et minuteur'],
      lblGuideSec3Title: ['📚 3. التفاسير، مقاصد السور، والتسميع الذكي (TajweedFormer V4)', '📚 3. Tafsirs, Surah Maqasid & Smart Tasmi’ (TajweedFormer V4)', '📚 3. Tafsirs, Maqasid et récitation (TajweedFormer V4)'],
      lblGuideSec4Title: ['📥 4. تحميل ملفات مصحف المدينة للعمل السريع وبدون إنترنت', '📥 4. Download Essential Madinah Mushaf Files for Fast Offline Use', '📥 4. Télécharger les fichiers Madinah Mushaf hors-ligne'],
      lblGuideDownloadQcf4Btn: ['تحميل ملفات مصحف المدينة كاملة الآن', 'Download All Essential Madinah Mushaf Files Now', 'Télécharger tout le pack Madinah Mushaf'],
      lblGuideOpenDownloadsBtn: ['فتح مدير التحميل الشامل', 'Open Offline Download Manager', 'Ouvrir le gestionnaire de téléchargement'],
      lblGuideShowOnStartup: ['إظهار بطاقة الترحيب وتعليمات البدء عند فتح الصفحة', 'Show welcome card & startup instructions on page load', 'Afficher les instructions au démarrage'],
      btnGuideClose: ['إغلاق', 'Close', 'Fermer']
    };
    for (const [id, texts] of Object.entries(modalMap)) {
      const el = document.getElementById(id);
      if (el) el.textContent = tr(texts[0], texts[1], texts[2]);
    }

    if (document.getElementById('btnScopeAll')) document.getElementById('btnScopeAll').textContent = tr('📖 المصحف كاملاً', '📖 Full Quran', '📖 Coran complet');
    if (document.getElementById('btnScopeSingleJuz')) document.getElementById('btnScopeSingleJuz').textContent = tr('🔖 جزء محدد', '🔖 Single Juz', '🔖 Un Juz');
    if (document.getElementById('btnScopeMultiJuz')) document.getElementById('btnScopeMultiJuz').textContent = tr('🧩 أجزاء محددة', '🧩 Multi-Juz', '🧩 Plusieurs Juz');
    if (document.getElementById('btnScopeRange')) document.getElementById('btnScopeRange').textContent = tr('📑 نطاق سور', '📑 Surah Range', '📑 Plage');
    if (dom.btnOpenScopeSettings) dom.btnOpenScopeSettings.textContent = tr('⚙️ تحديد الأجزاء', '⚙️ Configure Juz', '⚙️ Configurer Juz');
    if (dom.btnRefreshInfoApi) dom.btnRefreshInfoApi.textContent = tr('🔄 إثراء عبر API', '🔄 Enrich via API', '🔄 Enrichir via API');
    if (dom.btnRefreshEncyclopediaApi) dom.btnRefreshEncyclopediaApi.textContent = tr('🔄 إثراء API', '🔄 API Enrich', '🔄 Enrichir API');

    app.library.updateViewScopeUI();
    app.sync.updateQuickSyncButtonLabel();
    updateDownloadButtonsLabels();
    app.downloads.updateDownloadEstimateUI();
    app.player.updateSleepTimerStatusUI();
    app.downloads.checkEssentialQcf4Status();

    if (dom.lblInfo) dom.lblInfo.textContent = app.library.getScopeDisplayTitle();
    if (dom.selLang) dom.selLang.value = lang;
    if (dom.lblMobileTabSurahs) dom.lblMobileTabSurahs.textContent = t('mobileTabSurahs');
    if (dom.lblMobileTabMushaf) dom.lblMobileTabMushaf.textContent = t('mobileTabMushaf');
    if (dom.lblMobileTitle) dom.lblMobileTitle.textContent = t('appTitle').split('-')[0].trim();

    app.library.updateSelectionToolbar();
    app.library.renderRecitersBar();
    app.library.renderSurahCards();
    app.player.updateNowPlayingInfo();
    updateStatus(t('readyStatus'));
    document.dispatchEvent(new CustomEvent('quran:langchange', { detail: { lang } }));
  }

  function updateDownloadButtonsLabels() {
    const curAvailCount = getAvailableSurahNumbers(app.library.getCurrentReciter()).length;
    const totalAll = RECITERS.reduce((sum, r) => sum + getAvailableSurahNumbers(r).length, 0);
    const elOne = document.getElementById('lblDownloadOneReciter');
    const elAll = document.getElementById('lblDownloadAllReciters');
    const elCancel = document.getElementById('lblDownloadCancel');
    const elClear = document.getElementById('lblClearCache');
    if (elOne) elOne.textContent = t('downloadOneReciter', curAvailCount);
    if (elAll) elAll.textContent = t('downloadAllReciters', totalAll);
    if (elCancel) elCancel.textContent = t('downloadCancel');
    if (elClear) elClear.textContent = t('clearCache');
  }

  function cycleLanguage() {
    const langs = ['ar', 'en', 'fr'];
    const nextIdx = (langs.indexOf(state.lang) + 1) % langs.length;
    applyLanguage(langs[nextIdx]);
  }

  // ==========================================
  // MODALS & DROPDOWNS
  // ==========================================
  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.style.display = 'flex';
      closeAllDropdowns();
    }
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.style.display = 'none';
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach(m => m.style.display = 'none');
  }

  function closeAllDropdowns() {
    document.querySelectorAll('.dropdown-menu').forEach(d => d.classList.remove('show'));
  }

  function updateStatus(text) {
    dom.lblStatus.textContent = text;
  }

  // ==========================================
  // MOBILE UX, ACCESSIBILITY & SERVICE WORKER
  // ==========================================
  function initUxEnhancements() {
    const $ = (id) => document.getElementById(id);
    const root = document.documentElement;
    const safe = (name, fn) => { try { fn(); } catch (e) { console.warn('[ux]', name, e); } };
    const mq = window.matchMedia('(max-width: 860px), (max-width: 960px) and (max-height: 480px) and (orientation: landscape)');
    const lang = () => root.getAttribute('lang') || 'ar';
    const L = (ar, en, fr) => ({ ar, en, fr: fr || en }[lang()] || ar);

    safe('touch', () => {
      const coarse = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
      root.classList.toggle('is-touch', coarse);
    });

    safe('player', () => {
      const wrap = $('playerIslandWrapper');
      const appEl = $('appContainer');
      if (!wrap || !appEl) return;
      const home = { parent: wrap.parentNode, next: wrap.nextSibling };
      const voice = $('voicePracticeGroup');
      const chips = document.querySelector('.toolbar-content > .toolbar-group.tb-chips');
      const voiceHome = voice ? { parent: voice.parentNode, next: voice.nextSibling } : null;
      const placeVoice = () => {
        if (!voice || !chips || chips === voice) return;
        if (mq.matches) { chips.appendChild(voice); voice.classList.add('mx-in-chips'); }
        else {
          voice.classList.remove('mx-in-chips');
          voiceHome.parent.insertBefore(voice, voiceHome.next && voiceHome.next.parentNode === voiceHome.parent ? voiceHome.next : null);
        }
      };
      const place = () => {
        placeVoice();
        if (mq.matches) {
          const strip = $('statusStrip');
          if (wrap.parentNode !== appEl) appEl.insertBefore(wrap, strip || null);
        } else if (wrap.parentNode !== home.parent) {
          home.parent.insertBefore(wrap, home.next && home.next.parentNode === home.parent ? home.next : null);
        }
      };
      place();
      (mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place));
    });

    safe('miniPlayer', () => {
      const island = $('playerIsland');
      const appEl = $('appContainer');
      if (!island) return;
      const h = document.createElement('button');
      h.type = 'button'; h.className = 'mx-player-handle';
      h.style.display = 'none';
      const KEY = 'mx_mini_player';
      const get = () => {
        try {
          const v = localStorage.getItem(KEY);
          if (v !== null) return v === '1';
        } catch (e) {}
        return true;
      };
      const set = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} };
      const render = () => {
        const mini = island.classList.contains('mx-mini');
        h.setAttribute('aria-expanded', String(!mini));
        h.setAttribute('aria-label', mini ? L('توسيع المشغل', 'Expand player', 'Agrandir le lecteur') : L('تصغير المشغل', 'Collapse player', 'Réduire le lecteur'));
      };
      h.addEventListener('click', () => { island.classList.toggle('mx-mini'); set(island.classList.contains('mx-mini')); render(); });
      island.insertBefore(h, island.firstChild);
      const apply = () => {
        h.style.display = mq.matches ? 'flex' : 'none';
        const inMushaf = appEl && appEl.getAttribute('data-mobile-view') === 'mushaf';
        island.classList.toggle('mx-mini', mq.matches && (inMushaf || get()));
        render();
      };
      apply();
      (mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply));
      if (appEl) new MutationObserver(apply).observe(appEl, { attributes: true, attributeFilter: ['data-mobile-view'] });
    });

    safe('backButton', () => {
      const appEl = $('appContainer');
      if (!appEl || !window.history || !history.pushState) return;
      let internal = false;
      new MutationObserver(() => {
        if (!mq.matches || internal) return;
        const view = appEl.getAttribute('data-mobile-view');
        if (view === 'mushaf' && !(history.state && history.state.mxView === 'mushaf')) {
          history.pushState({ mxView: 'mushaf' }, '');
        } else if (view === 'surahs' && history.state && history.state.mxView === 'mushaf') {
          internal = true;
          history.back();
          setTimeout(() => { internal = false; }, 150);
        }
      }).observe(appEl, { attributes: true, attributeFilter: ['data-mobile-view'] });

      window.addEventListener('popstate', () => {
        if (internal || !mq.matches) return;
        if (appEl.getAttribute('data-mobile-view') === 'mushaf') {
          internal = true;
          const tab = $('btnMobileTabSurahs');
          if (tab) tab.click();
          setTimeout(() => { internal = false; }, 150);
        }
      });
    });

    safe('collapseTools', () => {
      const sub = $('mushafSubBar');
      const header = document.querySelector('.mushaf-panel-header');
      if (!sub || !sub.parentNode) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mx-toggle-tools';
      btn.setAttribute('aria-controls', 'mushafSubBar');
      const render = () => {
        const collapsed = sub.classList.contains('mx-collapsed');
        btn.setAttribute('aria-expanded', String(!collapsed));
        btn.classList.toggle('active', !collapsed);
        btn.textContent = collapsed
          ? L('⚙ الخط والعرض', '⚙ Display', '⚙ Affichage')
          : L('✕ إخفاء', '✕ Hide', '✕ Masquer');
        btn.title = L('إظهار/إخفاء أدوات الخط والتكبير والطبعة', 'Toggle display tools', 'Outils d’affichage');
      };
      btn.addEventListener('click', () => { sub.classList.toggle('mx-collapsed'); render(); });
      if (header) header.appendChild(btn);
      else sub.parentNode.insertBefore(btn, sub);
      const apply = () => {
        btn.style.display = mq.matches ? 'inline-flex' : 'none';
        if (mq.matches) { if (!btn.dataset.init) { sub.classList.add('mx-collapsed'); btn.dataset.init = '1'; } }
        else sub.classList.remove('mx-collapsed');
        render();
      };
      apply();
      (mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply));
      new MutationObserver(render).observe(root, { attributes: true, attributeFilter: ['lang'] });
    });

    safe('a11y', () => {
      const label = (el) => {
        if (el.hasAttribute('aria-label')) return;
        const txt = (el.textContent || '').replace(/[\s\u200f\u200e]+/g, '');
        const hasText = /[\p{L}\p{N}]/u.test(txt);
        const title = el.getAttribute('title');
        if (title && (!hasText || txt.length < 3)) el.setAttribute('aria-label', title);
      };
      document.querySelectorAll('button, a[title]').forEach(label);

      const fixCards = () => {
        document.querySelectorAll('.surah-card').forEach((card) => {
          const fav = card.querySelector('.card-fav-btn');
          if (!fav) return;
          fav.setAttribute('aria-pressed', String(card.classList.contains('is-favorite')));
          if (!fav.hasAttribute('aria-label')) {
            fav.setAttribute('aria-label', L('إضافة إلى المفضلة', 'Toggle favorite', 'Ajouter aux favoris'));
          }
        });
      };
      const grid = $('cardsGrid') || document.querySelector('.cards-grid');
      if (grid) { new MutationObserver(fixCards).observe(grid, { childList: true, subtree: true }); fixCards(); }

      ['btnSingleSelect', 'btnMultiSelect', 'btnReadingMode', 'btnFilterFavorites', 'btnRepeat'].forEach((id) => {
        const el = $(id); if (!el) return;
        const sync = () => el.setAttribute('aria-pressed', String(/\bactive(-mode)?\b/.test(el.className)));
        sync();
        new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ['class'] });
      });

      document.querySelectorAll('.mobile-nav-tab, .mushaf-tab').forEach((tab) => {
        tab.setAttribute('role', 'tab');
        const sync = () => tab.setAttribute('aria-selected', String(tab.classList.contains('active')));
        sync();
        new MutationObserver(sync).observe(tab, { attributes: true, attributeFilter: ['class'] });
      });

      ['lblStatus', 'lblNowPlayingSurah'].forEach((id) => {
        const el = $(id); if (el) { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); }
      });

      const slider = $('seekSlider');
      if (slider) {
        const upd = () => {
          const pct = Math.round((slider.value / (slider.max || 1000)) * 100);
          slider.setAttribute('aria-valuetext', pct + '%');
        };
        slider.addEventListener('input', upd); upd();
      }
    });

    safe('vh', () => {
      if (window.CSS && CSS.supports && CSS.supports('height', '100dvh')) return;
      const set = () => root.style.setProperty('--mx-vh', window.innerHeight * 0.01 + 'px');
      set(); window.addEventListener('resize', set); window.addEventListener('orientationchange', set);
      const st = document.createElement('style');
      st.textContent = '@media (max-width: 860px), (max-width: 960px) and (max-height: 480px) and (orientation: landscape){.app-container{height:calc(var(--mx-vh,1vh)*100)!important}}';
      document.head.appendChild(st);
    });

    safe('sw', () => {
      if (!('serviceWorker' in navigator)) return;
      if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return;
      const reg = () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[sw]', e));
      if (document.readyState === 'complete') reg();
      else window.addEventListener('load', reg, { once: true });
    });
  }

  return {
    applyTheme, applyUiSize, applyDarkImages, applyReadingAppearancePrefs, applyLanguage,
    isMobileView, switchMobileView, updateStatus, t, getReciterDisplayName,
    updateDownloadButtonsLabels, getSurahName, surahTitle, formatAyahCount, openModal, closeAllDropdowns, closeModal,
    cycleTheme, closeAllModals, cycleLanguage, initUxEnhancements
  };
}
