'use strict';

function createModel() {
  // ==========================================
  // DATA MODELS & RECITERS
  // ==========================================

  // 114 Surahs (Complete Quran: 1 to 114)
  const SURAHS = Object.values(window.QURAN_DATA || {})
    .map(s => ({ ...s, startPage: Number(s.startPage), endPage: Number(s.endPage) }))
    .sort((a, b) => a.number - b.number);

  const makeSurahRange = (from, to) => {
    const out = [];
    for (let i = from; i <= to; i++) out.push(i);
    return out;
  };

  const RECITERS = [
    {
      id: 1,
      nameArFull: 'محمد صديق المنشاوي (المصحف المعلم)',
      nameArShort: 'المنشاوي',
      nameEnFull: 'Muhammad Siddiq Al-Minshawi (Teacher)',
      nameEnShort: 'Al-Minshawi',
      nameFrFull: 'Muhammad Siddiq Al-Minshawi (Enseignant)',
      nameFrShort: 'Al-Minshawi',
      baseUrl: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r3/',
      folder: 'minshawi',
      availableSurahs: null
    },
    {
      id: 2,
      nameArFull: 'ماهر المعيقلي (المصحف المعلم)',
      nameArShort: 'المعيقلي',
      nameEnFull: 'Maher Al-Muaiqly (Teacher)',
      nameEnShort: 'Al-Muaiqly',
      nameFrFull: 'Maher Al-Muaiqly (Enseignant)',
      nameFrShort: 'Al-Muaiqly',
      baseUrl: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r2/',
      folder: 'maher',
      availableSurahs: [1].concat(makeSurahRange(78, 114))
    },
    {
      id: 3,
      nameArFull: 'عبد البارئ محمد (المصحف المعلم)',
      nameArShort: 'عبد البارئ',
      nameEnFull: 'Abdul-Bari Muhammad (Teacher)',
      nameEnShort: 'Abdul-Bari',
      nameFrFull: 'Abdul-Bari Muhammad (Enseignant)',
      nameFrShort: 'Abdul-Bari',
      baseUrl: 'https://cdn.mp3quran.net/audio/abdulbari-muhammad/r2/',
      folder: 'abdulbari',
      availableSurahs: [1, 3, 5].concat(makeSurahRange(27, 114))
    },
    {
      id: 4,
      nameArFull: 'الحسيني العزازي (المصحف المعلم)',
      nameArShort: 'العزازي',
      nameEnFull: 'Al-Husayni Al-Azazi (Teacher)',
      nameEnShort: 'Al-Azazi',
      nameFrFull: 'Al-Husayni Al-Azazi (Enseignant)',
      nameFrShort: 'Al-Azazi',
      baseUrl: 'https://cdn.mp3quran.net/audio/husayni-azazi/r1/',
      folder: '3zazi',
      availableSurahs: makeSurahRange(58, 114)
    },
    {
      id: 5,
      nameArFull: 'عبد الله الموسى (المصحف المعلم)',
      nameArShort: 'الموسى',
      nameEnFull: 'Abdullah Al-Mousa (Teacher)',
      nameEnShort: 'Al-Mousa',
      nameFrFull: 'Abdullah Al-Mousa (Enseignant)',
      nameFrShort: 'Al-Mousa',
      baseUrl: 'https://cdn.mp3quran.net/audio/abdullah-mousa/r2/',
      folder: 'mousa',
      // في التسجيل المكرر للأعلى ينتقل الصوت من الآية الخامسة إلى السابعة.
      availableSurahs: [1].concat(makeSurahRange(78, 86), makeSurahRange(88, 114))
    },
    {
      id: 6,
      nameArFull: 'محمود خليل الحصري (المصحف المعلم)',
      nameArShort: 'الحصري',
      nameEnFull: 'Mahmoud Khalil Al-Hussary (Teacher)',
      nameEnShort: 'Al-Hussary',
      nameFrFull: 'Mahmoud Khalil Al-Hussary (Enseignant)',
      nameFrShort: 'Al-Hussary',
      folder: 'hussary',
      baseUrl: 'https://download.quranicaudio.com/quran/husary_muallim_kids_repeat/',
      cacheFolder: 'hussary-kids',
      availableSurahs: null
    },
    {
      id: 7,
      nameArFull: 'سعد بن سعيد الغامدي (المصحف المعلم)',
      nameArShort: 'سعد الغامدي',
      nameEnFull: 'Saad Al-Ghamdi (Teacher)',
      nameEnShort: 'Saad Al-Ghamdi',
      nameFrFull: 'Saad Al-Ghamdi (Enseignant)',
      nameFrShort: 'Saad Al-Ghamdi',
      folder: 'ghamdi',
      availableSurahs: null
    },
    {
      id: 8,
      nameArFull: 'فارس عباد (المصحف المعلم)',
      nameArShort: 'فارس عباد',
      nameEnFull: 'Fares Abbad (Teacher)',
      nameEnShort: 'Fares Abbad',
      nameFrFull: 'Fares Abbad (Enseignant)',
      nameFrShort: 'Fares Abbad',
      folder: 'abbad',
      // التسجيل التعليمي المتاح ينتهي قبل الآية الرابعة من قريش.
      availableSurahs: makeSurahRange(1,105).concat(makeSurahRange(107,114))
    },
    {
      id: 9,
      nameArFull: 'محمود خليل الحصري (المصحف المعلم - رواية ورش)',
      nameArShort: 'ورش - الحصري',
      nameEnFull: 'Mahmoud Khalil Al-Hussary (Warsh - Teacher)',
      nameEnShort: 'Warsh - Al-Hussary',
      nameFrFull: 'Mahmoud Khalil Al-Hussary (Warsh - Enseignant)',
      nameFrShort: 'Warsh - Al-Hussary',
      folder: 'warsh',
      availableSurahs: null
    }
  ];

  function isReciterSurahAvailable(reciterOrId, surahNumber) {
    const r = (reciterOrId && typeof reciterOrId === 'object') ? reciterOrId : RECITERS.find(x => x.id === reciterOrId);
    if (!r) return false;
    if (!Array.isArray(r.availableSurahs)) return true;
    return r.availableSurahs.includes(surahNumber);
  }

  function getAvailableSurahNumbers(reciterOrId) {
    const r = (reciterOrId && typeof reciterOrId === 'object') ? reciterOrId : RECITERS.find(x => x.id === reciterOrId);
    if (!r) return [];
    return SURAHS.filter(s => isReciterSurahAvailable(r, s.number)).map(s => s.number);
  }

  function getAvailableRecitersForSurah(surahNumber) {
    return RECITERS.filter(r => isReciterSurahAvailable(r, surahNumber));
  }

  // ==========================================
  // APPLICATION STATE & PERSISTENCE
  // ==========================================
  const CACHE_NAME = 'quran-juz-amma-v1';

  // مصادر صور المصحف — التجويد أولاً وافتراضياً
  const MUSHAF_SOURCES = [
    {
      id: 'tajweed',
      label: '🎨 تجويد',
      urlFn: p => `https://www.islamicbook.ws/2/${p}.jpg`
    },
    {
      id: 'hefzmoyaser',
      label: '📗 الحفظ الميسر',
      urlFn: p => `https://newapi.hefzmoyaser.net/storage/mushaf_images/hafs/${p}.webp`
    },
    {
      id: 'aayaat',
      label: 'Aayaat',
      urlFn: p => `https://cdn.aayaat.net/storage/outputs/image/HafsK_Page${p}.png`
    },
    {
      id: 'yousefheiba',
      label: 'YH Pages',
      urlFn: p => `https://quran.yousefheiba.com/api/quran-pages/${String(p).padStart(3, '0')}.png`
    },
    {
      id: 'islamdb',
      label: 'Islam-DB',
      urlFn: p => `https://quran.islam-db.com/data/pages/quranpages_1024/images/page${String(p).padStart(3, '0')}.png`
    },
    {
      id: 'surahquran',
      label: 'SurahQ',
      urlFn: p => `https://surahquran.com/img/pages-quran/page${String(p).padStart(3, '0')}.png`
    },
    {
      id: 'maknon_hafs',
      label: 'مكنون حفص',
      urlFn: p => `https://raw.githubusercontent.com/maknon/Quran/refs/heads/main/pages-hafs/${p}.png`
    },
    {
      id: 'maknon_warsh',
      label: 'مكنون ورش',
      urlFn: p => `https://raw.githubusercontent.com/maknon/Quran/refs/heads/main/pages-warsh/${p}.png`
    },
    {
      id: 'govar',
      label: 'Govar',
      urlFn: p => `https://raw.githubusercontent.com/GovarJabbar/Quran-PNG/refs/heads/master/${String(p)}.png`
    }
  ];
  const MUSHAF_EDITIONS = MUSHAF_SOURCES.map(s => s.id);
  const TAFSIR_EDITIONS = ['muyassar', 'saadi', 'ibnkathir', 'baghawi', 'qurtubi', 'tabari', 'jalalayn', 'mokhtasar', 'waseet', 'tadabbur', 'tahrir', 'gharib'];
  const FONT_SCALE = { min: 60, max: 200, step: 10, default: 100 };
  const MOBILE_BREAKPOINT = 860;
  const MUSHAF_TABS = ['image', 'text', 'tasmi', 'info', 'tafsir', 'mindmap'];
  const QURAN_FONTS = {
    qcf4: "'Amiri Quran', serif",
    amiri: "'Amiri Quran', 'KFGQPC Uthmanic Script HAFS', 'Amiri', 'Traditional Arabic', serif",
    uthmanic: "'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Traditional Arabic', serif",
    naskh: "'Uthman Naskh', 'Noto Naskh Arabic', Tahoma, sans-serif",
    mequran: "'ME Quran', 'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', serif",
    tajweed: "'Amiri Quran', serif"
  };

  // قراءة آمنة من التخزين المحلي: أي قيمة تالفة تُستبدل بالقيمة الافتراضية
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const value = JSON.parse(raw);
      if (Array.isArray(fallback) && !Array.isArray(value)) return fallback;
      return value ?? fallback;
    } catch (e) {
      return fallback;
    }
  }

  function pickAllowed(value, allowed, fallback) {
    return allowed.includes(value) ? value : fallback;
  }

  function clampFontScale(value) {
    const v = parseInt(value, 10);
    if (isNaN(v)) return FONT_SCALE.default;
    return Math.max(FONT_SCALE.min, Math.min(FONT_SCALE.max, v));
  }

  function clampSurahNum(v, fallback) {
    const n = parseInt(v, 10);
    return (!isNaN(n) && n >= 1 && n <= 114) ? n : fallback;
  }

  function clampJuzNum(v, fallback) {
    const n = parseInt(v, 10);
    return (!isNaN(n) && n >= 1 && n <= 30) ? n : fallback;
  }

  function createEmptyStats() {
    return { totalSeconds: 0, completedSurahs: 0, surahPlays: {}, reciterPlays: {}, surahSeconds: {}, lastPlayed: {} };
  }

  function loadStats() {
    const stats = createEmptyStats();
    const saved = loadJson('quran_listening_stats', {});
    for (const key of Object.keys(stats)) {
      const value = saved[key];
      if (typeof stats[key] === 'number') {
        if (Number.isFinite(value) && value >= 0) stats[key] = value;
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        stats[key] = Object.fromEntries(Object.entries(value)
          .filter(([id, count]) => /^\d+$/.test(id) && Number.isFinite(count) && count >= 0));
      }
    }
    return stats;
  }

  const state = {
    activeVerse: 0,
    activeWord: 0,
    activeSurah: null,
    followPlayback: true,
    theme: localStorage.getItem('quran_theme') || 'calmBeige',
    lang: pickAllowed(localStorage.getItem('quran_lang'), ['ar', 'en', 'fr'], 'ar'),
    reciterId: pickAllowed(Number(localStorage.getItem('quran_reciter_id')), RECITERS.map(r => r.id), 1),
    showFullName: localStorage.getItem('quran_show_fullname') !== 'false',
    selectionMode: localStorage.getItem('quran_selection_mode') || 'single',
    instantPlay: localStorage.getItem('quran_instant_play') !== 'false',
    volume: Math.min(100, Math.max(0, Number(localStorage.getItem('quran_volume') ?? 85) || 0)),
    lastNonZeroVolume: 85,
    repeatMode: pickAllowed(Number(localStorage.getItem('quran_repeat_mode')), [0, 1, 2], 0),
    playbackSpeed: parseFloat(localStorage.getItem('quran_speed') || '1.0'),
    selectedSurahNumbers: new Set(),
    favorites: new Set(loadJson('quran_favorites', [])),
    filterFavorites: false,
    searchQuery: '',

    // نطاق العرض (المصحف كامل / جزء محدد / أجزاء محددة / نطاق سور)
    viewScopeMode: pickAllowed(localStorage.getItem('quran_view_scope_mode'), ['all', 'single_juz', 'multi_juz', 'surah_range'], 'all'),
    singleJuz: clampJuzNum(localStorage.getItem('quran_single_juz'), 30),
    multiJuzs: new Set((loadJson('quran_multi_juzs', [30]) || [30]).map(n => clampJuzNum(n, 30))),
    rangeFromSurah: clampSurahNum(localStorage.getItem('quran_range_from_surah'), 1),
    rangeToSurah: clampSurahNum(localStorage.getItem('quran_range_to_surah'), 114),
    scopeSyncQuickNav: localStorage.getItem('quran_scope_sync_quicknav') !== 'false',
    scopeAutoOpenFirst: localStorage.getItem('quran_scope_auto_open_first') !== 'false',
    showJuzBadgesOnCards: localStorage.getItem('quran_show_juz_badges') !== 'false',

    // عارض المصحف وتخصيص العرض
    mushafZoom: 100,
    panX: 0,
    panY: 0,
    mushafPanelWidth: parseInt(localStorage.getItem('quran_mushaf_panel_width') || '650', 10),
    quranFont: pickAllowed(localStorage.getItem('quran_font_family'), Object.keys(QURAN_FONTS), 'qcf4'),
    quranFontScale: clampFontScale(localStorage.getItem('quran_font_scale')),
    pageDirection: pickAllowed(localStorage.getItem('quran_page_direction'), ['vertical', 'horizontal'], 'vertical'),
    pageFrame: localStorage.getItem('quran_page_frame') !== 'false',
    showPageTitle: localStorage.getItem('quran_page_title') !== 'false',
    enableBrowserCache: localStorage.getItem('quran_enable_browser_cache') !== 'false',
    autoCachePlayed: localStorage.getItem('quran_auto_cache_played') !== 'false',
    currentMushafTab: null,
    currentMushafPage: 1,
    viewSurahNumber: null,
    mushafEdition: pickAllowed(localStorage.getItem('quran_mushaf_edition'), MUSHAF_EDITIONS, MUSHAF_EDITIONS[0]),
    tafsirEdition: pickAllowed(localStorage.getItem('quran_tafsir_edition'), TAFSIR_EDITIONS, 'muyassar'),
    wordSyncActive: localStorage.getItem('quran_word_sync') !== 'false',
    wordClickAction: pickAllowed(localStorage.getItem('quran_word_click_action'), ['seek', 'copy', 'tafsir'], 'seek'),
    autoScrollMushaf: localStorage.getItem('quran_auto_scroll_mushaf') !== 'false',
    showQuickNavBar: localStorage.getItem('quran_show_quick_nav_bar') !== 'false',
    wheelPageFlip: localStorage.getItem('quran_wheel_page_flip') !== 'false',
    hideUnavailableSurahs: localStorage.getItem('quran_hide_unavailable') === 'true',
    showCardNumbers: localStorage.getItem('quran_show_card_numbers') !== 'false',
    showCardAyahs: localStorage.getItem('quran_show_card_ayahs') !== 'false',
    showCardRevelation: localStorage.getItem('quran_show_card_rev') === 'true',
    showCardPages: localStorage.getItem('quran_show_card_pages') === 'true',
    startupSurahMode: pickAllowed(localStorage.getItem('quran_startup_surah_mode'), ['last_session', 'scope_first', 'surah_1'], 'last_session'),
    defaultMushafTab: pickAllowed(localStorage.getItem('quran_default_mushaf_tab'), ['remember', 'text', 'image', 'tasmi', 'info', 'tafsir', 'mindmap'], 'remember'),
    highlightStyle: pickAllowed(localStorage.getItem('quran_highlight_style'), ['gold', 'emerald', 'blue', 'underline'], 'gold'),
    mushafPaperBg: pickAllowed(localStorage.getItem('quran_mushaf_paper'), ['theme', 'parchment', 'cream', 'pure', 'oled'], 'theme'),
    mushafLineHeight: pickAllowed(localStorage.getItem('quran_mushaf_line_height'), ['1.7', '2.05', '2.4'], '1.7'),
    keyboardShortcutsEnabled: localStorage.getItem('quran_keyboard_shortcuts') !== 'false',
    showWelcomeBanner: localStorage.getItem('quran_welcome_dismissed') !== 'true',
    isDownloadingQcf4: false,
    cardSize: localStorage.getItem('quran_card_size') || 'medium',
    uiSize: parseInt(localStorage.getItem('quran_ui_size') || '17', 10),
    darkImages: localStorage.getItem('quran_dark_images') !== 'false',
    autoAdvance: localStorage.getItem('quran_auto_advance') !== 'false',
    autoResume: localStorage.getItem('quran_auto_resume') !== 'false',
    autoOpenTextOnPlay: localStorage.getItem('quran_auto_open_text_on_play') !== 'false',
    unavailableSurahBehavior: pickAllowed(localStorage.getItem('quran_unavailable_behavior'), ['auto_switch', 'warn'], 'auto_switch'),
    seekStepSec: parseInt(localStorage.getItem('quran_seek_step_sec') || '10', 10) || 10,
    sleepTimerMode: '0',
    sleepTimerEndsAt: 0,

    // إعدادات المزامنة الآلية والـ API
    syncGranularity: pickAllowed(localStorage.getItem('quran_sync_granularity'), ['word', 'ayah'], 'word'),
    ghamdiSource: pickAllowed(localStorage.getItem('quran_ghamdi_source'), ['auto', 'golden', 'midad'], 'auto'),
    syncSourceMode: pickAllowed(localStorage.getItem('quran_sync_source_mode'), ['auto', 'local_only'], 'auto'),
    preferQdcAudio: localStorage.getItem('quran_prefer_qdc_audio') !== 'false',
    autoFetchMetadataApi: localStorage.getItem('quran_auto_fetch_metadata') !== 'false',

    // إعدادات مدير التحميل المتقدم
    dlScope: pickAllowed(localStorage.getItem('quran_dl_scope'), ['current_view', 'single_juz', 'multi_juz', 'selected_cards', 'all_quran'], 'current_view'),
    dlSingleJuz: clampJuzNum(localStorage.getItem('quran_dl_single_juz'), 30),
    dlMultiJuzs: new Set((loadJson('quran_dl_multi_juzs', [30]) || [30]).map(n => clampJuzNum(n, 30))),
    dlRecitersMode: pickAllowed(localStorage.getItem('quran_dl_reciters_mode'), ['current', 'custom', 'all'], 'current'),
    dlRecitersCustom: new Set((loadJson('quran_dl_reciters_custom', [1]) || [1]).map(n => parseInt(n, 10)).filter(n => n >= 1 && n <= 9)),
    dlTafsirScope: pickAllowed(localStorage.getItem('quran_dl_tafsir_scope'), ['none', 'current', 'core4', 'all9'], 'current'),
    dlConcurrency: Math.max(1, Math.min(4, parseInt(localStorage.getItem('quran_dl_concurrency') || '2', 10) || 2)),
    dlAudio: localStorage.getItem('quran_dl_audio') !== 'false',
    dlTimings: localStorage.getItem('quran_dl_timings') !== 'false',
    dlInfoApi: localStorage.getItem('quran_dl_info_api') !== 'false',
    dlSkipExisting: localStorage.getItem('quran_dl_skip_existing') !== 'false',

    // حالة التشغيل
    currentSurahNumber: null,
    isPlaying: false,
    playlist: [],
    playlistIndex: -1,

    // تسجيل صوت الطالب
    mediaRecorder: null,
    recordedBlob: null,
    recordedBlobUrl: null,
    isRecording: false,
    recordTimerInterval: null,
    recordSeconds: 0,

    // التحميل أوفلاين
    isDownloading: false,
    downloadAbortController: null,
    cachedUrls: new Set(),

    // إحصائيات الاستماع
    stats: loadStats()
  };

  // DOM Elements cache
  const dom = {};

  return {
    dom, state, loadJson, SURAHS, pickAllowed, MUSHAF_TABS, QURAN_FONTS, MOBILE_BREAKPOINT,
    getAvailableSurahNumbers, RECITERS, isReciterSurahAvailable, clampJuzNum, clampSurahNum,
    MUSHAF_SOURCES, clampFontScale, FONT_SCALE, getAvailableRecitersForSurah,
    createEmptyStats, CACHE_NAME, MUSHAF_EDITIONS, TAFSIR_EDITIONS
  };
}
