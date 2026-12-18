// واجهة التسميع بمحرك TajweedFormer V4 أو Tilawa بحسب اختيار المستخدم.
(function () {
  'use strict';

  const SCRIPT_URL = (document.currentScript && document.currentScript.src) ? document.currentScript.src : window.location.href;
  const TILAWA_WEB_PATH = new URL('./vendor/tilawa/web.js', SCRIPT_URL).href;
  const TILAWA_CACHE_NAME = 'tilawa-models';
  const REF_CACHE_URL = 'https://tilawa.models/reference/ref-v2.json';
  const ORT_RUNTIME_FILES = [
    'https://tilawa.dev/v1/runtime/ort/1.30.0/ort-wasm-simd-threaded.jsep.mjs',
    'https://tilawa.dev/v1/runtime/ort/1.30.0/ort-wasm-simd-threaded.jsep.wasm'
  ];

  // أسماء جميع سور القرآن الكريم (114 سورة) لعرض نتائج التعرف التلقائي الحر لأي سورة
  const SURAH_NAMES_114 = [
    ['الفاتحة', 'Al-Fatihah', 'Al-Fatiha'], ['البقرة', 'Al-Baqarah', 'Al-Baqara'],
    ['آل عمران', 'Ali \'Imran', 'Al-Imran'], ['النساء', 'An-Nisa', 'An-Nisa'],
    ['المائدة', 'Al-Ma\'idah', 'Al-Maida'], ['الأنعام', 'Al-An\'am', 'Al-Anam'],
    ['الأعراف', 'Al-A\'raf', 'Al-Araf'], ['الأنفال', 'Al-Anfal', 'Al-Anfal'],
    ['التوبة', 'At-Tawbah', 'At-Tawba'], ['يونس', 'Yunus', 'Yunus'],
    ['هود', 'Hud', 'Hud'], ['يوسف', 'Yusuf', 'Yusuf'],
    ['الرعد', 'Ar-Ra\'d', 'Ar-Rad'], ['إبراهيم', 'Ibrahim', 'Ibrahim'],
    ['الحجر', 'Al-Hijr', 'Al-Hijr'], ['النحل', 'An-Nahl', 'An-Nahl'],
    ['الإسراء', 'Al-Isra', 'Al-Isra'], ['الكهف', 'Al-Kahf', 'Al-Kahf'],
    ['مريم', 'Maryam', 'Maryam'], ['طه', 'Taha', 'Taha'],
    ['الأنبياء', 'Al-Anbya', 'Al-Anbiya'], ['الحج', 'Al-Hajj', 'Al-Hajj'],
    ['المؤمنون', 'Al-Mu\'minun', 'Al-Muminun'], ['النور', 'An-Nur', 'An-Nur'],
    ['الفرقان', 'Al-Furqan', 'Al-Furqan'], ['الشعراء', 'Ash-Shu\'ara', 'Ash-Shuara'],
    ['النمل', 'An-Naml', 'An-Naml'], ['القصص', 'Al-Qasas', 'Al-Qasas'],
    ['العنكبوت', 'Al-\'Ankabut', 'Al-Ankabut'], ['الروم', 'Ar-Rum', 'Ar-Rum'],
    ['لقمان', 'Luqman', 'Luqman'], ['السجدة', 'As-Sajdah', 'As-Sajda'],
    ['الأحزاب', 'Al-Ahzab', 'Al-Ahzab'], ['سبأ', 'Saba', 'Saba'],
    ['فاطر', 'Fatir', 'Fatir'], ['يس', 'Ya-Sin', 'Ya-Sin'],
    ['الصافات', 'As-Saffat', 'As-Saffat'], ['ص', 'Sad', 'Sad'],
    ['الزمر', 'Az-Zumar', 'Az-Zumar'], ['غافر', 'Ghafir', 'Ghafir'],
    ['فصلت', 'Fussilat', 'Fussilat'], ['الشورى', 'Ash-Shuraa', 'Ash-Shura'],
    ['الزخرف', 'Az-Zukhruf', 'Az-Zukhruf'], ['الدخان', 'Ad-Dukhan', 'Ad-Dukhan'],
    ['الجاثية', 'Al-Jathiyah', 'Al-Jathiya'], ['الأحقاف', 'Al-Ahqaf', 'Al-Ahqaf'],
    ['محمد', 'Muhammad', 'Muhammad'], ['الفتح', 'Al-Fath', 'Al-Fath'],
    ['الحجرات', 'Al-Hujurat', 'Al-Hujurat'], ['ق', 'Qaf', 'Qaf'],
    ['الذاريات', 'Adh-Dhariyat', 'Adh-Dhariyat'], ['الطور', 'At-Tur', 'At-Tur'],
    ['النجم', 'An-Najm', 'An-Najm'], ['القمر', 'Al-Qamar', 'Al-Qamar'],
    ['الرحمن', 'Ar-Rahman', 'Ar-Rahman'], ['الواقعة', 'Al-Waqi\'ah', 'Al-Waqia'],
    ['الحديد', 'Al-Hadid', 'Al-Hadid'], ['المجادلة', 'Al-Mujadila', 'Al-Mujadila'],
    ['الحشر', 'Al-Hashr', 'Al-Hashr'], ['الممتحنة', 'Al-Mumtahanah', 'Al-Mumtahana'],
    ['الصف', 'As-Saf', 'As-Saff'], ['الجمعة', 'Al-Jumu\'ah', 'Al-Jumua'],
    ['المنافقون', 'Al-Munafiqun', 'Al-Munafiqun'], ['التغابن', 'At-Taghabun', 'At-Taghabun'],
    ['الطلاق', 'At-Talaq', 'At-Talaq'], ['التحريم', 'At-Tahrim', 'At-Tahrim'],
    ['الملك', 'Al-Mulk', 'Al-Mulk'], ['القلم', 'Al-Qalam', 'Al-Qalam'],
    ['الحاقة', 'Al-Haqqah', 'Al-Haqqa'], ['المعارج', 'Al-Ma\'arij', 'Al-Maarij'],
    ['نوح', 'Nuh', 'Nuh'], ['الجن', 'Al-Jinn', 'Al-Jinn'],
    ['المزمل', 'Al-Muzzammil', 'Al-Muzzammil'], ['المدثر', 'Al-Muddaththir', 'Al-Muddaththir'],
    ['القيامة', 'Al-Qiyamah', 'Al-Qiyama'], ['الإنسان', 'Al-Insan', 'Al-Insan'],
    ['المرسلات', 'Al-Mursalat', 'Al-Mursalat'], ['النبأ', 'An-Naba', 'An-Naba'],
    ['النازعات', 'An-Nazi\'at', 'An-Naziate'], ['عبس', '\'Abasa', 'Abasa'],
    ['التكوير', 'At-Takwir', 'At-Takwir'], ['الانفطار', 'Al-Infitar', 'Al-Infitar'],
    ['المطففين', 'Al-Mutaffifin', 'Al-Mutaffifin'], ['الانشقاق', 'Al-Inshiqaq', 'Al-Inshiqaq'],
    ['البروج', 'Al-Buruj', 'Al-Buruj'], ['الطارق', 'At-Tariq', 'At-Tariq'],
    ['الأعلى', 'Al-A\'la', 'Al-Ala'], ['الغاشية', 'Al-Ghashiyah', 'Al-Ghashiya'],
    ['الفجر', 'Al-Fajr', 'Al-Fajr'], ['البلد', 'Al-Balad', 'Al-Balad'],
    ['الشمس', 'Ash-Shams', 'Ash-Shams'], ['الليل', 'Al-Layl', 'Al-Layl'],
    ['الضحى', 'Ad-Duhaa', 'Ad-Duha'], ['الشرح', 'Ash-Sharh', 'Ash-Sharh'],
    ['التين', 'At-Tin', 'At-Tin'], ['العلق', 'Al-\'Alaq', 'Al-Alaq'],
    ['القدر', 'Al-Qadr', 'Al-Qadr'], ['البينة', 'Al-Bayyinah', 'Al-Bayyina'],
    ['الزلزلة', 'Az-Zalzalah', 'Az-Zalzala'], ['العاديات', 'Al-\'Adiyat', 'Al-Adiyat'],
    ['القارعة', 'Al-Qari\'ah', 'Al-Qaria'], ['التكاثر', 'At-Takathur', 'At-Takathur'],
    ['العصر', 'Al-\'Asr', 'Al-Asr'], ['الهمزة', 'Al-Humazah', 'Al-Humaza'],
    ['الفيل', 'Al-Fil', 'Al-Fil'], ['قريش', 'Quraysh', 'Quraish'],
    ['الماعون', 'Al-Ma\'un', 'Al-Maun'], ['الكوثر', 'Al-Kawthar', 'Al-Kawthar'],
    ['الكافرون', 'Al-Kafirun', 'Al-Kafirun'], ['النصر', 'An-Nasr', 'An-Nasr'],
    ['المسد', 'Al-Masad', 'Al-Masad'], ['الإخلاص', 'Al-Ikhlas', 'Al-Ikhlas'],
    ['الفلق', 'Al-Falaq', 'Al-Falaq'], ['الناس', 'An-Nas', 'An-Nas']
  ];

  // عدد آيات كل سورة من سور القرآن الكريم (1..114) لدعم العرض والتسميع لجميع السور
  const SURAH_AYAH_COUNTS = [
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98,
    135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
    54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11,
    11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25,
    22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6,
    3, 5, 4, 5, 6
  ];

  const I18N_TASMI = {
    ar: {
      engineName: "محرك التسميع",
      keyRequired: "يتطلب V4 مفتاح Web مفعّلًا لعنوان هذا الموقع. يمكنك استخدام التنبيه السريع الآن.",
      refused: "رفض Quran Lab المفتاح أو عنوان الصفحة. تحقق من إعدادات Web وافتح localhost.",
      connect: "اتصل بالإنترنت ثم أعد محاولة تشغيل V4.",
      v4Cache: "يتطلب التجهيز الأول نحو 57 ميجابايت.",
      v4Privacy: "يعمل التعرف محليًا. يجمع Quran Lab إحصاءات استخدام مجهولة، ومشاركة التسجيلات اختيارية.",
      checkDetails: "المتوقّع {0}، والبديل المحتمل {1}.",
      v4Clean: "تتبّعت القراءة في {0}. لم يرصد الفحص الآلي فروقًا تستدعي التنبيه.",
      heardOnly: "تم التقاط الصوت دون تحديد موضع كافٍ للتقييم.",
      v4Tip: "اقرأ آية أو أكثر بحفص، وقف قليلًا بين الآيات. تظهر النتائج بعد الإيقاف. المدّ حسب المعايرة، وفحص الشدة معطّل في النموذج الحالي. قد يخطئ الفحص ولا يغني عن المعلّم.",
      trackingOnly: "متابعة {0} دون تقييم. اقرأ آيات كاملة بحفص مع وقفة واضحة بين الآيات.",
      fast: "تنبيه سريع",
      v4: "تحليل V4",
      suspect: "راجع الآية {0}، الكلمة {1} · احتمال يحتاج تأكيدًا",
      confirmed: "راجع الآية {0}، الكلمة {1}",
      qalOpt: "تشغيل تنبيه القلقلة التجريبي غير المعتمد",
      trial: "تجريبي غير معتمد",
      reviewed: "شمل الفحص الآلي {0}",
      maddNote: "قدّر الفحص المدّ بـ {0} حركات. القيم المتوقعة {1}.",
      books: "موضع الحكم في كتب التجويد",
      quoted: "النص المنقول في هذه الصفحة",
      bayt: "البيت المستشهد به في هذه الصفحة",
      on_cited_page: "تتضمن الصفحة مصطلحات الحكم",
      located: "عُثر عليه في الكتاب بمصطلحات الحكم",
      modeMemorize: '📖 تسميع محدد (اختبار الحفظ)',
      modeFree: '🎙️ تعرف تلقائي حر (تلاوة مفتوحة)',
      surahLabel: 'السورة:',
      fromAyah: 'من آية:',
      toAyah: 'إلى آية:',
      presetFull: '📄 السورة كاملة',
      presetFromActive: '📌 من الآية الحالية للنهاية',
      presetCurrent: '🎯 الآية الحالية فقط',
      hideText: '🙈 إخفاء وتظليل الآيات أثناء التسميع والتعرّف التلقائي',
      continueNext: '🔁 استمرار التسميع تلقائياً للسورة التالية',
      syncMushaf: '🔄 تتبع ومزامنة صفحة المصحف تلقائياً',
      autoShowMushaf: '📜 إظهار الكلمة مباشرة على مصحف المدينة أثناء التسميع',
      maskLabel: 'نسبة التظليل:',
      mtbMask: 'التظليل',
      islandModeMem: 'تسميع مباشر • إخفاء وتظليل النص',
      islandModeFree: 'تعرّف تلقائي حر • تظليل ومتابعة حية',
      mtbModeMem: '📖 تسميع',
      mtbModeFree: '🎙️ تعرّف حر',
      mtbHide: '🙈 إخفاء النص',
      mtbCont: '⏭ السورة التالية',
      mtbDetails: '⚙️ التفاصيل',
      mtbReport: '📊 التقرير',
      surahAdvance: 'الانتقال تلقائياً إلى {0}',
      showMistakeInMushaf: '📜 في المصحف',
      freeHint: 'ابدأ بالتلاوة من أي سورة في القرآن الكريم، وسيتعرّف المحرك تلقائياً على السورة والآية ويتتبّع قراءتك كلمة بكلمة على جهازك.',
      freeSyncMushaf: '🔄 فتح السورة والآية المتعرَّف عليها في عارض المصحف تلقائياً',
      startMemorize: '🎙️ ابدأ التسميع',
      startFree: '🎙️ ابدأ التعرف التلقائي',
      stopListening: '⏹ إنهاء الجلسة',
      hintWord: '👁️ تلميح الكلمة',
      jumpMushaf: '📜 عرض في المصحف',
      stateIdle: 'جاهز',
      stateLoading: 'جاري التجهيز…',
      stateAcquiring: 'جاري التعرّف…',
      stateLocked: 'متصل ومُتتبع ✓',
      stateAmbiguous: 'موضع محتمل…',
      stateLost: 'بانتظار الكلمة',
      stateEnded: 'اكتملت الجلسة',
      loadingFromCache: 'جاري التحميل من ذاكرة الجهاز…',
      loadingModel: 'جاري تحميل نموذج الذكاء الاصطناعي لمرة واحدة ({0})…',
      loadingRef: 'جاري تحميل فهرس القرآن الكريم…',
      loadingWarmup: 'اللمسات الأخيرة وتجهيز المحرك…',
      cancelLoad: '✕ إلغاء',
      stageWaitTitle: 'في انتظار البدء',
      stageWaitHint: 'اضغط «ابدأ التسميع» ثم اقرأ بصوت واضح (مخصص لرواية حفص).',
      stageListeningMemorize: 'ابدأ بقراءة المقطع المحدد…',
      stageListeningFree: 'اقرأ بضع كلمات من أي سورة؛ سيتعرّف المحرك على موضعك تلقائياً…',
      stageAmbiguousHint: 'تتشابه هذه الكلمات مع أكثر من موضع، استمر في التلاوة…',
      stageLostHint: 'توقّف المؤشر. أعد قراءة الكلمة المنتظرة لمتابعة التسميع.',
      retryPlace: 'أعد الكلمة {1} من الآية {0}',
      summaryTitle: '📊 ملخص جلسة التسميع',
      restartBtn: '🔁 تسميع مرة أخرى',
      ayahsCountLbl: 'آيات مقروءة',
      mistakesCountLbl: 'تنبيهات الحفظ',
      durationLbl: 'مدة التسميع',
      summaryNone: 'لم يتمكن المحرك من التقاط آيات كافية. جرّب القراءة بصوت أوضح أو أقرب للميكروفون.',
      summaryClean: 'تمت قراءة {0}. ما شاء الله، لم تُسجَّل تنبيهات حفظ!',
      summaryWithNotes: 'تمت قراءة {0}. وُجدت {1} تنبيهات للمراجعة.',
      mistakesTitle: '⚠️ تنبيهات لمراجعة الحفظ',
      listenTeacher: '🔊 استماع للمعلم',
      audioCheckSummary: '🔍 فحص تسجيلك الصوتي أو ملف صوتي محفوظ',
      checkRecordedBtn: '🎧 فحص آخر تسجيل من زر التسجيل',
      pickFileBtn: '📁 اختيار ملف صوتي (WAV / MP3 / WebM)',
      fileHint: 'يمكنك التحقق من تلاوة مسجلة مسبقاً دون استخدام الميكروفون مباشرة.',
      noRecordedClip: 'لم يتم تسجيل صوت بعد. اضغط أولاً على «🎙 تسجيل التلاوة» ثم أوقفه، أو اختر ملفاً صوتياً.',
      checkingAudio: 'جاري تحليل الصوت عبر {0}…',
      optionsSummary: '⚙️ إعدادات محرك {0} والتخزين بدون إنترنت',
      tierAuto: 'تلقائي حسب الجهاز (موصى به)',
      tierLite: 'خفيف وسريع (Lite ~25 MB)',
      tierFull: 'كامل وأعلى دقة (Full ~68 MB)',
      levelTitle: "درجة التسميع",
      levelNames: ["عادي","متوسط","صارم"],
      v4Levels: ["تنبيهات أقل تقتصر على المواضع ذات الدليل الأقوى.","حساسية أعلى لفروق النطق والمدّ. قد يزيد عدد التنبيهات.","أعلى حساسية لفروق الحروف والحركات. قد تظهر تنبيهات على قراءة سليمة."],
      fastLevels: ["يمهلك ثانيتين ونصف للتصحيح قبل تأكيد التنبيه.","ينبّهك فور الاشتباه ويؤكد التنبيه مع الكلمة التالية. يحذف ما تصحّحه.","ينبّهك فور الاشتباه ويحتفظ في التقرير بما صحّحته بنفسك."],
      preloadBtn: '📥 تحميل وتجهيز المحرك أوفلاين',
      clearCacheBtn: '🗑 حذف ذاكرة {0}',
      cacheChecking: 'حالة التخزين: جاري الفحص…',
      cacheReady: 'محفوظ أوفلاين ({0})',
      cacheEmpty: 'غير محمل بعد (يُحمَّل عند أول استخدام ~25–68 MB)',
      settingsPreload: 'تحميل محرك التسميع للاستخدام بدون إنترنت',
      settingsClear: 'حذف ذاكرة التسميع',
      settingsLegend: '🎯 محرك التسميع الذكي أوفلاين ({0})',
      bannerOpen: '🎤 التسميع',
      bannerHint: '👁️ تلميح',
      bannerStop: '⏹ إيقاف',
      bannerMistakes: '{0} تنبيهات',
      bannerListening: 'جاري التسميع…',
      warshNotice: 'ملاحظة: المختار حالياً قارئ برواية ورش، بينما محرك التسميع {0} مخصص لرواية حفص عن عاصم.',
      insecureNotice: "لتشغيل التسميع افتح <code>Start-Quran.cmd</code> ثم افتح المصحف عبر <code>localhost</code>.",
      silentMic: "لم تصل إشارة صوتية. تحقق من زر كتم الميكروفون وإعدادات الإدخال.",
      micDenied: 'تم رفض إذن الميكروفون. يرجى السماح بالوصول للميكروفون من شريط العنوان ثم المحاولة مجدداً.',
      micUnavailable: 'لم يتم العثور على ميكروفون متاح أو أن جهاز آخر يستخدمه.',
      micInsecure: 'ميزة التسميع الذكي لا تعمل عبر file:// أو صفحة غير آمنة. افتح التطبيق عبر http://localhost أو HTTPS.',
      loadFailed: 'تعذر تشغيل {0} — {1}',
      footerNote: 'يعمل محرك التسميع محلياً على جهازك بالكامل عبر <a href="https://github.com/yazinsai/tilawa" target="_blank" rel="noopener noreferrer">Tilawa</a> دون إرسال أي صوت عبر الإنترنت (مخصص لقراءة حفص عن عاصم؛ ولا يقيّم أحكام التجويد).',
      err: {
        madd: ["مراجعة المدّ",""],
        qalqalah: ["مراجعة القلقلة","لم تتضح القلقلة في هذا الموضع."],
        gemination: ["مراجعة الشدة","لم تتضح الشدة في هذا الموضع."],
        vowel_sub: ["مراجعة الحركة"],
        vowel_del: ["حركة لم تتضح"],
        vowel_ins: ["حركة إضافية محتملة"],
        short_to_long: ["إطالة محتملة"],
        long_to_short: ["تقصير محتمل"],
        cons_sub: ["مراجعة الحرف"],
        cons_del: ["حرف لم يتضح"],
        wrong_word: ['كلمة مختلفة', 'بدا وكأن الكلمة نُطقت بلفظ مختلف هنا.'],
        omitted_word: ['كلمة محذوفة', 'يبدو أنه تم إسقاط هذه الكلمة أثناء التلاوة.'],
        added_word: ['كلمة زائدة', 'يبدو أنه أُضيفت كلمة غير موجودة في هذا الموضع.'],
        skipped_passage: ['تجاوز مقطع', 'يبدو أنه تم تجاوز جزء من المقطع بدءاً من هنا.']
      }
    },
    en: {
      engineName: "Recognition engine",
      keyRequired: "V4 requires a Web key for this site. Quick alert is available.",
      refused: "Quran Lab rejected this key or origin. Check the Web key and use localhost.",
      connect: "Connect to the internet and retry V4.",
      v4Cache: "Initial download is about 57 MB.",
      v4Privacy: "Recognition runs locally. Quran Lab collects anonymous usage totals. Recording sharing is optional.",
      checkDetails: "Expected {0}, possible alternative {1}.",
      v4Clean: "Followed {0}. No differences flagged by the automatic check.",
      heardOnly: "Audio received. Position uncertain, no feedback.",
      v4Tip: "Pause between Hafs ayahs. Feedback after stopping includes calibrated madd. Shadda is disabled in this model. Automatic feedback can be wrong and cannot replace a teacher.",
      trackingOnly: "Followed {0} without assessment. Pause between complete Hafs ayahs.",
      fast: "Quick alert",
      v4: "V4 analysis",
      suspect: "Check ayah {0}, word {1} · provisional",
      confirmed: "Review ayah {0}, word {1}",
      qalOpt: "Enable experimental qalqalah (unvalidated)",
      trial: "Experimental, unvalidated",
      reviewed: "Checked {0}",
      maddNote: "Estimated {0} beats. Expected {1}.",
      books: "Where the books state this rule",
      quoted: "The quoted words are on this page",
      bayt: "The cited bayt is on this page",
      on_cited_page: "This page holds the rule’s terms",
      located: "Found in this work by the rule’s terms",
      modeMemorize: '📖 Memorization Check (Tasmi\')',
      modeFree: '🎙️ Free Auto-Recognition',
      surahLabel: 'Surah:',
      fromAyah: 'From Ayah:',
      toAyah: 'To Ayah:',
      presetFull: '📄 Full Surah',
      presetFromActive: '📌 From Current Ayah',
      presetCurrent: '🎯 Current Ayah Only',
      hideText: '🙈 Shade & hide verses while reciting',
      continueNext: '🔁 Continue automatically to next Surah',
      syncMushaf: '🔄 Auto-follow in Mushaf viewer',
      autoShowMushaf: '📜 Show live word directly on the Madinah Mushaf',
      maskLabel: 'Shading:',
      mtbMask: 'Shade',
      islandModeMem: 'Live Tasmi\' • Memorization Shading',
      islandModeFree: 'Live Free Auto-Recognition • Shaded',
      mtbModeMem: '📖 Tasmi\'',
      mtbModeFree: '🎙️ Free',
      mtbHide: '🙈 Hide text',
      mtbCont: '⏭ Next Surah',
      mtbDetails: '⚙️ Details',
      mtbReport: '📊 Report',
      surahAdvance: 'Continuing to {0}',
      showMistakeInMushaf: '📜 In Mushaf',
      freeHint: 'Recite from anywhere in the Quran. {0} will automatically detect the Surah and Ayah and follow word-by-word offline.',
      freeSyncMushaf: '🔄 Open recognized Surah & Ayah in Mushaf viewer',
      startMemorize: '🎙️ Start Tasmi\'',
      startFree: '🎙️ Start Auto-Recognition',
      stopListening: '⏹ Stop Session',
      hintWord: '👁️ Reveal Next Word',
      jumpMushaf: '📜 Show in Mushaf',
      stateIdle: 'Ready',
      stateLoading: 'Preparing…',
      stateAcquiring: 'Listening…',
      stateLocked: 'Locked ✓',
      stateAmbiguous: 'Ambiguous…',
      stateLost: 'Lost place',
      stateEnded: 'Completed',
      loadingFromCache: 'Loading from device cache…',
      loadingModel: 'Downloading offline AI model once ({0})…',
      loadingRef: 'Downloading Quran reference index…',
      loadingWarmup: 'Warming up engine…',
      cancelLoad: '✕ Cancel',
      stageWaitTitle: 'Ready to begin',
      stageWaitHint: 'Press Start and recite clearly (Hafs recitation).',
      stageListeningMemorize: 'Begin reciting the selected passage…',
      stageListeningFree: 'Recite a few words from any surah to locate your place…',
      stageAmbiguousHint: 'A few verses match; keep reciting…',
      stageLostHint: 'Tracking paused. Repeat the expected word to continue.',
      retryPlace: 'Repeat word {1} of verse {0}',
      summaryTitle: '📊 Recitation Summary',
      restartBtn: '🔁 Recite Again',
      ayahsCountLbl: 'Ayahs Recited',
      mistakesCountLbl: 'Review Notes',
      durationLbl: 'Duration',
      summaryNone: '{0} could not lock onto enough words. Try speaking louder or closer to the mic.',
      summaryClean: 'Recited {0}. No memorization warnings detected!',
      summaryWithNotes: 'Recited {0}. {1} item(s) worth reviewing.',
      mistakesTitle: '⚠️ Memorization Review Notes',
      listenTeacher: '🔊 Listen to Teacher',
      audioCheckSummary: '🔍 Analyze Your Recording or Audio File',
      checkRecordedBtn: '🎧 Check Last Voice Recording',
      pickFileBtn: '📁 Choose Audio File (WAV / MP3 / WebM)',
      fileHint: 'Verify a pre-recorded recitation offline without using the microphone.',
      noRecordedClip: 'No recording found yet. Record with "Record Voice" first, or pick an audio file.',
      checkingAudio: 'Analyzing audio locally with {0}…',
      optionsSummary: '⚙️ {0} Engine & Offline Storage Settings',
      tierAuto: 'Auto (Recommended)',
      tierLite: 'Lite & Fast (~25 MB)',
      tierFull: 'Full & Highest Accuracy (~68 MB)',
      levelTitle: "Review level",
      levelNames: ["Normal","Medium","Strict"],
      v4Levels: ["Fewer alerts, limited to the strongest evidence.","More sensitive to pronunciation and lengthening. You may see more alerts.","Highest sensitivity to consonants and vowels. Correct reading may also be flagged."],
      fastLevels: ["Allows 2.5 seconds for self-correction before confirming.","Warns immediately, confirms on the next word and clears corrected notes.","Warns immediately and keeps self-corrections in the report."],
      preloadBtn: '📥 Download Engine for Offline Use',
      clearCacheBtn: '🗑 Clear {0} Cache',
      cacheChecking: 'Cache status: checking…',
      cacheReady: 'Cached offline ({0})',
      cacheEmpty: 'Not downloaded yet (~25–68 MB on first use)',
      settingsPreload: 'Download Smart Tasmi\' Engine Offline',
      settingsClear: 'Clear Tasmi\' Cache',
      settingsLegend: '🎯 Smart Tasmi\' Offline Engine ({0})',
      bannerOpen: '🎤 Tasmi\'',
      bannerHint: '👁️ Hint',
      bannerStop: '⏹ Stop',
      bannerMistakes: '{0} notes',
      bannerListening: 'Listening…',
      warshNotice: 'Note: Currently selected reciter is Warsh, while {0} validates Hafs recitation.',
      insecureNotice: "For voice practice run <code>Start-Quran.cmd</code> and open the app on <code>localhost</code>.",
      silentMic: "No audio signal. Check microphone mute and input settings.",
      micDenied: 'Microphone permission was denied. Allow access in browser settings and retry.',
      micUnavailable: 'No microphone was found or it is busy in another app.',
      micInsecure: 'Smart Tasmi\' cannot run on file:// or an insecure page. Open via http://localhost or HTTPS.',
      loadFailed: 'Could not load {0} — {1}',
      footerNote: 'Powered by <a href="https://github.com/yazinsai/tilawa" target="_blank" rel="noopener noreferrer">Tilawa</a> — runs 100% on-device with zero audio uploads (Hafs memorization check; tajweed not evaluated).',
      err: {
        madd: ["Check madd",""],
        qalqalah: ["Check qalqalah","The burst was unclear."],
        gemination: ["Check shadda","The held consonant was unclear."],
        vowel_sub: ["Check vowel"],
        vowel_del: ["Vowel unclear"],
        vowel_ins: ["Possible extra vowel"],
        short_to_long: ["Possible lengthening"],
        long_to_short: ["Possible shortening"],
        cons_sub: ["Check letter"],
        cons_del: ["Letter unclear"],
        wrong_word: ['Different word', 'Sounded like a different word here.'],
        omitted_word: ['Missed word', 'This word appears to have been omitted.'],
        added_word: ['Extra word', 'An extra word appears to have been added here.'],
        skipped_passage: ['Skipped passage', 'Part of the passage appears skipped from here.']
      }
    },
    fr: {
      engineName: "Moteur de récitation",
      keyRequired: "V4 requiert une clé Web pour ce site. L’alerte rapide est disponible.",
      refused: "Clé ou origine refusée. Vérifiez la clé Web et utilisez localhost.",
      connect: "Connectez-vous à Internet et réessayez V4.",
      v4Cache: "Environ 57 Mo au premier chargement.",
      v4Privacy: "Reconnaissance locale. Quran Lab collecte des statistiques anonymes. Le partage des enregistrements est facultatif.",
      checkDetails: "Attendu {0}, autre lecture possible {1}.",
      v4Clean: "Suivi de {0}. Aucun écart signalé par le contrôle automatique.",
      heardOnly: "Audio reçu. Position incertaine, sans évaluation.",
      v4Tip: "Marquez une pause entre les versets en Hafs. Contrôle du madd après arrêt. Chadda désactivée sur ce modèle. Le contrôle peut se tromper et ne remplace pas un enseignant.",
      trackingOnly: "Suivi de {0} sans évaluation. Faites une pause entre les versets complets en Hafs.",
      fast: "Alerte rapide",
      v4: "Analyse V4",
      suspect: "Vérifiez le verset {0}, mot {1} · provisoire",
      confirmed: "Revoir le verset {0}, mot {1}",
      qalOpt: "Activer la qalqala expérimentale non validée",
      trial: "Expérimental, non validé",
      reviewed: "Évaluation de {0}",
      maddNote: "Durée estimée de {0} temps. Durées prévues {1}.",
      books: "Sources de la règle",
      quoted: "Citation sur cette page",
      bayt: "Vers cité sur cette page",
      on_cited_page: "Termes de la règle sur cette page",
      located: "Repéré dans cet ouvrage par les termes de la règle",
      modeMemorize: '📖 Test de mémorisation',
      modeFree: '🎙️ Reconnaissance libre',
      surahLabel: 'Sourate :',
      fromAyah: 'Du verset :',
      toAyah: 'Au verset :',
      presetFull: '📄 Sourate entière',
      presetFromActive: '📌 Depuis le verset actuel',
      presetCurrent: '🎯 Verset actuel seul',
      hideText: '🙈 Masquer le texte pendant la récitation',
      continueNext: '🔁 Continuer vers la sourate suivante',
      syncMushaf: '🔄 Suivre dans le Mushaf',
      autoShowMushaf: '📜 Afficher le mot en direct sur le Mushaf de Médine',
      maskLabel: 'Opacité :',
      mtbMask: 'Voile',
      islandModeMem: 'Test en direct • Texte voilé',
      islandModeFree: 'Reconnaissance libre • Texte voilé',
      mtbModeMem: '📖 Test',
      mtbModeFree: '🎙️ Libre',
      mtbHide: '🙈 Masquer',
      mtbCont: '⏭ Sourate suiv.',
      mtbDetails: '⚙️ Détails',
      mtbReport: '📊 Rapport',
      surahAdvance: 'Passage à {0}',
      showMistakeInMushaf: '📜 Voir',
      freeHint: 'Récitez n\'importe où dans le Coran : {0} identifie automatiquement la sourate et le verset hors-ligne.',
      freeSyncMushaf: '🔄 Ouvrir la sourate reconnue dans le Mushaf',
      startMemorize: '🎙️ Démarrer le test',
      startFree: '🎙️ Démarrer la reconnaissance',
      stopListening: '⏹ Arrêter',
      hintWord: '👁️ Révéler le mot suivant',
      jumpMushaf: '📜 Voir dans le Mushaf',
      stateIdle: 'Prêt',
      stateLoading: 'Préparation…',
      stateAcquiring: 'Écoute…',
      stateLocked: 'Synchronisé ✓',
      stateAmbiguous: 'Plusieurs correspondances…',
      stateLost: 'Position perdue',
      stateEnded: 'Terminé',
      loadingFromCache: 'Chargement depuis le cache local…',
      loadingModel: 'Téléchargement unique du modèle IA ({0})…',
      loadingRef: 'Téléchargement de l\'index coranique…',
      loadingWarmup: 'Initialisation du moteur…',
      cancelLoad: '✕ Annuler',
      stageWaitTitle: 'Prêt à commencer',
      stageWaitHint: 'Appuyez sur Démarrer et récitez clairement (lecture Hafs).',
      stageListeningMemorize: 'Commencez la récitation du passage choisi…',
      stageListeningFree: 'Récitez quelques mots pour localiser le verset…',
      stageAmbiguousHint: 'Plusieurs versets correspondent ; continuez…',
      stageLostHint: 'Suivi en pause. Répétez le mot attendu pour continuer.',
      retryPlace: 'Répétez le mot {1} du verset {0}',
      summaryTitle: '📊 Résumé de récitation',
      restartBtn: '🔁 Recommencer',
      ayahsCountLbl: 'Versets récités',
      mistakesCountLbl: 'Remarques',
      durationLbl: 'Durée',
      summaryNone: 'Aucun verset suffisamment détecté. Essayez plus fort ou plus près du micro.',
      summaryClean: 'Récitation : {0}. Aucune erreur détectée !',
      summaryWithNotes: 'Récitation : {0}. {1} remarque(s) à revoir.',
      mistakesTitle: '⚠️ Points à réviser',
      listenTeacher: '🔊 Écouter le récitateur',
      audioCheckSummary: '🔍 Analyser un enregistrement ou fichier audio',
      checkRecordedBtn: '🎧 Vérifier le dernier enregistrement',
      pickFileBtn: '📁 Choisir un fichier audio (WAV / MP3 / WebM)',
      fileHint: 'Vérifiez une récitation enregistrée hors-ligne sans microphone.',
      noRecordedClip: 'Aucun enregistrement disponible. Utilisez d\'abord « Enregistrer » ou choisissez un fichier.',
      checkingAudio: 'Analyse audio locale via {0}…',
      optionsSummary: '⚙️ Paramètres {0} & cache hors-ligne',
      tierAuto: 'Automatique (Recommandé)',
      tierLite: 'Léger & rapide (~25 Mo)',
      tierFull: 'Complet & précis (~68 Mo)',
      levelTitle: "Niveau de contrôle",
      levelNames: ["Normal","Moyen","Strict"],
      v4Levels: ["Moins d’alertes, limitées aux indices les plus nets.","Plus sensible à la prononciation et aux allongements. Les alertes peuvent augmenter.","Sensibilité maximale aux consonnes et voyelles. Une lecture correcte peut aussi déclencher une alerte."],
      fastLevels: ["Accorde 2,5 secondes pour se corriger avant confirmation.","Alerte immédiate, confirmation au mot suivant et retrait des erreurs corrigées.","Alerte immédiate et conservation des autocorrections dans le bilan."],
      preloadBtn: '📥 Télécharger pour usage hors-ligne',
      clearCacheBtn: '🗑 Vider le cache {0}',
      cacheChecking: 'Cache : vérification…',
      cacheReady: 'En cache hors-ligne ({0})',
      cacheEmpty: 'Non téléchargé (~25–68 Mo au premier lancement)',
      settingsPreload: 'Télécharger le moteur {0} hors-ligne',
      settingsClear: 'Vider le cache {0}',
      settingsLegend: '🎯 Moteur de récitation IA hors-ligne ({0})',
      bannerOpen: '🎤 Récitation',
      bannerHint: '👁️ Indice',
      bannerStop: '⏹ Arrêter',
      bannerMistakes: '{0} remarques',
      bannerListening: 'Écoute en cours…',
      warshNotice: 'Note : le récitateur choisi est en lecture Warsh, alors que {0} vérifie la lecture Hafs.',
      insecureNotice: "Pour la récitation, lancez <code>Start-Quran.cmd</code> puis ouvrez le site sur <code>localhost</code>.",
      silentMic: "Aucun signal audio. Vérifiez le bouton muet et les paramètres du microphone.",
      micDenied: 'Accès au microphone refusé. Autorisez-le dans le navigateur puis réessayez.',
      micUnavailable: 'Aucun microphone détecté ou déjà utilisé.',
      micInsecure: 'La fonction Récitation IA ne fonctionne pas via file://. Ouvrez l\'application via http://localhost ou HTTPS.',
      loadFailed: 'Impossible de charger {0} — {1}',
      footerNote: 'Propulsé par <a href="https://github.com/yazinsai/tilawa" target="_blank" rel="noopener noreferrer">Tilawa</a> — 100 % local sans envoi audio (lecture Hafs uniquement ; tajwid non évalué).',
      err: {
        madd: ["Revoir le madd",""],
        qalqalah: ["Revoir la qalqala","Le rebond est peu clair."],
        gemination: ["Revoir la chadda","Le maintien est peu clair."],
        vowel_sub: ["Voyelle à revoir"],
        vowel_del: ["Voyelle incertaine"],
        vowel_ins: ["Voyelle supplémentaire possible"],
        short_to_long: ["Allongement possible"],
        long_to_short: ["Raccourcissement possible"],
        cons_sub: ["Lettre à revoir"],
        cons_del: ["Lettre incertaine"],
        wrong_word: ['Mot différent', 'Semble être un mot différent ici.'],
        omitted_word: ['Mot omis', 'Ce mot semble avoir été omis.'],
        added_word: ['Mot ajouté', 'Un mot supplémentaire semble avoir été ajouté ici.'],
        skipped_passage: ['Passage sauté', 'Une partie du passage semble avoir été sautée ici.']
      }
    }
  };

  const PAUSE_MARK_RE = /^[\u06D6-\u06DC\u06DE\u06E9]+$/;
  const STAGE_WEIGHT = { model: 0.75, reference: 0.2, warmup: 0.05 };

  const loadBool = (k, def) => {
    const v = localStorage.getItem(k);
    return v === null ? def : v === 'true';
  };

  const clampMaskLevel = (v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? Math.max(10, Math.min(100, Math.round(n / 5) * 5)) : 80;
  };

  const levels = ['normal', 'medium', 'strict'];
  const savedLevel = localStorage.getItem('quran_tasmi_level');
  const tasmiState = {
    mode: localStorage.getItem('quran_tasmi_mode') || 'memorization', // 'memorization' | 'free'
    surah: 1,
    fromAyah: 1,
    toAyah: 7,
    hideText: loadBool('quran_tasmi_hide_text', true),
    maskLevel: clampMaskLevel(localStorage.getItem('quran_tasmi_mask_level')),
    continueNextSurah: loadBool('quran_tasmi_continue_next', true),
    syncMushaf: loadBool('quran_tasmi_sync_mushaf', true),
    freeSyncMushaf: loadBool('quran_tasmi_free_sync', true),
    autoShowMushaf: loadBool('quran_tasmi_auto_show_mushaf', true),
    tier: new URLSearchParams(location.search).has('quranlab-sample') ? 'v4'
      : localStorage.getItem('quran_tasmi_engine') ||
        (location.protocol==='https:' && document.querySelector('meta[name="quranlab-web-key"]') ? 'v4' : 'lite'),
    checkedAyahs: [],
    checked: false,
    level: levels.includes(savedLevel) ? savedLevel : null,

    // runtime
    tilawa: null,
    tilawaTier: null,
    loadAbort: null,
    refWordsMap: null,

    // active session
    isStarting: false,
    isListening: false,
    autoSwitchedToMushaf: false,
    startedFromMushaf: false,
    sessionRange: null,    // { startSurah, fromAyah, toSurah, toAyah, continuous }
    freeOrigin: null,      // { surah, ayah } for free-mode progressive unmasking
    session: null,
    mic: null,
    events: [],
    mistakes: new Map(),
    activePos: null,       // { surah, ayah, word }
    maxReachedWord: new Map(), // "s:a" -> max 1-based word
    revealedManual: new Set(), // "s:a:w"
    timerInterval: null,
    elapsedSec: 0,
    lastDurationSec: 0,
    stageAyahKey: null,
    stageSpans: [],
    stageBadge: null
  };

  const el = {};

  function bridge() {
    return window.QuranTeacherBridge || null;
  }

  function currentLang() {
    const b = bridge();
    return (b && b.getState().lang) || document.documentElement.getAttribute('lang') || 'ar';
  }

  function tr(key, ...args) {
    const lang = currentLang();
    const dict = I18N_TASMI[lang] || I18N_TASMI.ar;
    if (['checkingAudio','optionsSummary','clearCacheBtn','settingsLegend','settingsPreload','settingsClear','warshNotice','loadFailed','freeHint','summaryNone'].includes(key)) args.unshift(engineName());
    let val = dict[key] !== undefined ? dict[key] : I18N_TASMI.ar[key];
    if (typeof val === 'string') {
      args.forEach((a, i) => {
        val = val.replace(new RegExp(`\\{${i}\\}`, 'g'), String(a));
      });
    }
    return val;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function toArabicDigits(n) {
    return String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  function getSurahTitle(surahNum) {
    const lang = currentLang();
    const pair = SURAH_NAMES_114[surahNum - 1];
    if (!pair) return lang === 'ar' ? `سورة ${surahNum}` : `Surah ${surahNum}`;
    if (lang === 'en') return `Surah ${pair[1]}`;
    if (lang === 'fr') return `Sourate ${pair[2]}`;
    return `سورة ${pair[0]}`;
  }

  function isAppSurah(surahNum) {
    const data = window.QURAN_DATA || {};
    return Boolean(data[String(surahNum)]);
  }

  function getSurahAyahCount(surahNum) {
    const qSurah = (window.QURAN_DATA || {})[String(surahNum)];
    if (qSurah && qSurah.ayahs) return qSurah.ayahs;
    return SURAH_AYAH_COUNTS[surahNum - 1] || 7;
  }

  function getRefAyahsForSurah(surahNum) {
    if (!tasmiState.refWordsMap) return [];
    const total = getSurahAyahCount(surahNum);
    const list = [];
    for (let a = 1; a <= total; a++) {
      const words = tasmiState.refWordsMap.get(`${surahNum}:${a}`);
      if (words && words.length) list.push({ num: a, words });
    }
    return list;
  }

  // استخراج كلمات الآية مطابقة لفهرس Tilawa (1-based) سواء من ref-v2 أو QURAN_DATA
  function getAyahWords(surahNum, ayahNum) {
    const key = `${surahNum}:${ayahNum}`;
    if (!isV4() && tasmiState.refWordsMap && tasmiState.refWordsMap.has(key)) {
      return tasmiState.refWordsMap.get(key);
    }
    const qSurah = (window.QURAN_DATA || {})[String(surahNum)];
    if (!qSurah || !qSurah.verses) return [];
    const verse = qSurah.verses.find(v => v.num === ayahNum);
    if (!verse || !verse.text) return [];
    const tokens = verse.text.replace(/\uFEFF/g, '').trim().split(/\s+/).filter(Boolean);
    const hasLeadingBasmala = (surahNum === 95 || surahNum === 97) && ayahNum === 1;
    const cleaned = [];
    tokens.forEach((tok, idx) => {
      if (hasLeadingBasmala && idx < 4) return;
      if (PAUSE_MARK_RE.test(tok)) return;
      cleaned.push(tok);
    });
    return cleaned;
  }

  async function hydrateRefWordsFromCache() {
    if (tasmiState.refWordsMap || !('caches' in window)) return;
    try {
      const cache = await caches.open(TILAWA_CACHE_NAME);
      const hit = await cache.match(REF_CACHE_URL);
      if (!hit) return;
      const asset = await hit.json();
      const map = new Map();
      for (const a of (asset.ayahs || [])) {
        map.set(`${a.s}:${a.a}`, a.w || []);
      }
      tasmiState.refWordsMap = map;
    } catch (e) {
      console.warn('[tasmi] ref cache read skipped:', e);
    }
  }

  function cacheDom() {
    const ids = [
      'tasmiPanel', 'btnSmartTasmi', 'tasmiLiveBanner', 'lblTasmiBannerPlace', 'lblTasmiBannerMistakes',
      'btnTasmiBannerHint', 'btnTasmiBannerOpen', 'btnTasmiBannerStop', 'tasmiInsecureNotice',
      'btnTasmiModeMemorize', 'btnTasmiModeFree', 'tasmiPassageCard', 'tasmiFreeCard',
      'selTasmiSurah', 'inpTasmiFrom', 'inpTasmiTo',
      'btnTasmiPresetFull', 'btnTasmiPresetFromActive', 'btnTasmiPresetCurrentAyah',
      'chkTasmiHideText', 'chkTasmiContinueNext', 'lblTasmiContinueNext', 'chkTasmiSyncMushaf', 'chkTasmiFreeSyncMushaf',
      'wrapTasmiMask', 'lblTasmiMask', 'rngTasmiMask', 'lblTasmiMaskPct',
      'chkTasmiAutoShowMushaf', 'lblTasmiAutoShowMushaf',
      'btnTasmiStartStop', 'lblTasmiStartStop', 'btnTasmiHint', 'lblTasmiHint',
      'btnTasmiJumpMushaf', 'lblTasmiJumpMushaf', 'lblTasmiTimer', 'lblTasmiState',
      'tasmiMeterFill', 'tasmiDownloadBox', 'lblTasmiDownloadMsg', 'lblTasmiDownloadPct',
      'btnTasmiCancelLoad', 'tasmiLoadProgressFill', 'tasmiErrorBox',
      'lblTasmiStagePlace', 'lblTasmiStageHint', 'tasmiVerseDisplay',
      'tasmiSummaryCard', 'lblTasmiSummaryTitle', 'btnTasmiRestart',
      'valTasmiAyahsCount', 'lblTasmiAyahsCount', 'valTasmiMistakesCount',
      'lblTasmiMistakesCount', 'valTasmiDuration', 'lblTasmiDuration', 'lblTasmiSummaryText',
      'tasmiMistakesCard', 'lblTasmiMistakesTitle', 'lblTasmiMistakesCounter', 'tasmiMistakesList',
      'lblTasmiAudioCheckSummary', 'btnTasmiCheckRecorded', 'lblTasmiPickFile',
      'inpTasmiAudioFile', 'lblTasmiFileHint', 'lblTasmiOptionsSummary',
      'btnFastEngine','btnV4Engine','tasmiEarlyAlert','chkQalqalah','wrapQalqalah','lblQalqalah',
      'lblTasmiEngine', 'tasmiHeard', 'lblTasmiTier', 'selTasmiTier', 'tasmiLevel', 'mushafLevel',
      'btnTasmiPreload', 'btnTasmiClearCache', 'lblTasmiCacheStatus',
      'lblTasmiFooterNote', 'lblTasmiSurah', 'lblTasmiFrom', 'lblTasmiTo',
      'lblTasmiHideText', 'lblTasmiSyncMushaf', 'lblTasmiFreeHint', 'lblTasmiFreeSyncMushaf',
      'legendTasmiDownloads', 'lblSettingsTasmiCacheStatus', 'btnSettingsTasmiPreload',
      'lblSettingsTasmiPreload', 'btnSettingsTasmiClear', 'lblSettingsTasmiClear',
      'mushafTasmiBar', 'btnMushafTasmiModeMem', 'btnMushafTasmiModeFree',
      'btnMushafTasmiStartStop', 'lblMushafTasmiStartStop', 'btnMushafTasmiHint',
      'lblMushafTasmiState', 'lblMushafTasmiTimer', 'wrapMushafTasmiHide',
      'chkMushafTasmiHide', 'lblMushafTasmiHide', 'wrapMushafTasmiMask',
      'lblMushafTasmiMask', 'rngMushafTasmiMask', 'lblMushafTasmiMaskPct',
      'wrapMushafTasmiCont', 'chkMushafTasmiCont', 'lblMushafTasmiCont',
      'lblMushafTasmiPlace', 'btnMushafTasmiMistakes', 'btnMushafTasmiDetails',
      'mushafTasmiMeterWrap', 'mushafTasmiMeterFill', 'mushafTasmiDownloadBox',
      'lblMushafTasmiDownloadMsg', 'lblMushafTasmiDownloadPct', 'btnMushafTasmiCancelLoad',
      'mushafTasmiLoadProgressFill', 'mushafTasmiErrorBox', 'mushafTasmiResultBox',
      'lblMushafTasmiResult', 'btnMushafTasmiOpenReport',
      'playerIslandWrapper', 'tasmiRecitationIsland', 'lblTasmiIslandTimer',
      'tasmiIslandMeterFill', 'lblTasmiIslandState', 'lblTasmiIslandPlace',
      'lblTasmiIslandMode', 'btnTasmiIslandHint', 'btnTasmiIslandMistakes',
      'wrapTasmiIslandMask', 'chkTasmiIslandHide', 'lblTasmiIslandMask',
      'rngTasmiIslandMask', 'lblTasmiIslandMaskPct', 'btnTasmiIslandOpen',
      'btnTasmiIslandStop', 'lblTasmiIslandStop'
    ];
    ids.forEach(id => { el[id] = document.getElementById(id); });
  }

  // Legacy Tilawa settings must never opt a V4 learner into a more sensitive preset.
  function currentLevel() {
    if (tasmiState.level) return tasmiState.level;
    if (isV4()) return 'normal';
    if (loadBool('quran_tasmi_self_corr', false)) return 'strict';
    return localStorage.getItem('quran_tasmi_confirm') === 'next-word' ? 'medium' : 'normal';
  }

  function renderLevels() {
    const level = currentLevel();
    const names = tr('levelNames');
    for (const box of [el.tasmiLevel, el.mushafLevel]) {
      box.querySelector('.tasmi-level-label').textContent = tr('levelTitle');
      box.querySelector('.tasmi-stage-hint').textContent = tr(isV4() ? 'v4Levels' : 'fastLevels')[levels.indexOf(level)];
      const group = box.querySelector('[role="group"]');
      for (const [i, value] of levels.entries()) {
        let button = group.children[i];
        if (!button) {
          button = document.createElement('button');
          button.type = 'button';
          button.className = 'tasmi-mode-btn';
          button.dataset.level = value;
          button.addEventListener('click', () => {
            if (tasmiState.isStarting || tasmiState.isListening) return;
            tasmiState.level = value;
            localStorage.setItem('quran_tasmi_level', value);
            renderLevels();
          });
          group.append(button);
        }
        button.textContent = names[i];
        button.classList.toggle('active', value === level);
        button.setAttribute('aria-pressed', String(value === level));
      }
    }
  }

  function applyLocalization() {
    if (!el.btnTasmiModeMemorize) return;
    el.btnTasmiModeMemorize.textContent = tr('modeMemorize');
    el.btnTasmiModeFree.textContent = tr('modeFree');
    el.lblTasmiSurah.textContent = tr('surahLabel');
    el.lblTasmiFrom.textContent = tr('fromAyah');
    el.lblTasmiTo.textContent = tr('toAyah');
    el.btnTasmiPresetFull.textContent = tr('presetFull');
    el.btnTasmiPresetFromActive.textContent = tr('presetFromActive');
    el.btnTasmiPresetCurrentAyah.textContent = tr('presetCurrent');
    el.lblTasmiHideText.textContent = tr('hideText');
    if (el.lblTasmiMask) el.lblTasmiMask.textContent = tr('maskLabel');
    if (el.lblTasmiContinueNext) el.lblTasmiContinueNext.textContent = tr('continueNext');
    el.lblTasmiSyncMushaf.textContent = tr('syncMushaf');
    if (el.lblTasmiAutoShowMushaf) el.lblTasmiAutoShowMushaf.textContent = tr('autoShowMushaf');
    el.lblTasmiFreeHint.textContent = tr('freeHint');
    el.lblTasmiFreeSyncMushaf.textContent = tr('freeSyncMushaf');
    el.lblTasmiHint.textContent = tr('hintWord');
    el.lblTasmiJumpMushaf.textContent = tr('jumpMushaf');
    el.btnTasmiCancelLoad.textContent = tr('cancelLoad');
    el.lblTasmiSummaryTitle.textContent = tr('summaryTitle');
    el.btnTasmiRestart.textContent = tr('restartBtn');
    el.lblTasmiAyahsCount.textContent = tr('ayahsCountLbl');
    el.lblTasmiMistakesCount.textContent = tr('mistakesCountLbl');
    el.lblTasmiDuration.textContent = tr('durationLbl');
    el.lblTasmiMistakesTitle.textContent = tr('mistakesTitle');
    el.lblTasmiAudioCheckSummary.textContent = tr('audioCheckSummary');
    el.btnTasmiCheckRecorded.textContent = tr('checkRecordedBtn');
    el.lblTasmiPickFile.textContent = tr('pickFileBtn');
    el.lblTasmiFileHint.textContent = tr('fileHint');
    el.lblTasmiOptionsSummary.textContent = tr('optionsSummary');
    el.lblTasmiTier.textContent = tr('engineName');
    ['tierAuto','tierLite','tierFull'].forEach((key,i)=>{
      el.selTasmiTier.options[i+1].textContent = 'Tilawa · ' + tr(key);
    });
    for(const [button,key,selected] of [[el.btnFastEngine,'fast',!isV4()],[el.btnV4Engine,'v4',isV4()]]) {
      button.textContent=tr(key);
      button.classList.toggle('active',selected);
      button.setAttribute('aria-pressed',String(selected));
    }
    el.lblTasmiEngine.textContent=isV4() ? engineName() + ' · ' + tr('v4Tip') : engineName();
    el.wrapQalqalah.style.display=isV4()?'':'none';
    el.lblQalqalah.textContent=tr('qalOpt');
    renderLevels();
    el.btnTasmiPreload.textContent = tr('preloadBtn');
    el.btnTasmiClearCache.textContent = tr('clearCacheBtn');
    if (isV4()) el.lblTasmiFooterNote.textContent=tr('v4Privacy');
    else el.lblTasmiFooterNote.innerHTML=tr('footerNote');
    if (el.btnTasmiBannerHint) el.btnTasmiBannerHint.textContent = tr('bannerHint');
    if (el.btnTasmiBannerOpen) el.btnTasmiBannerOpen.textContent = tr('bannerOpen');
    if (el.btnTasmiBannerStop) el.btnTasmiBannerStop.textContent = tr('bannerStop');
    if (el.btnMushafTasmiModeMem) el.btnMushafTasmiModeMem.textContent = tr('mtbModeMem');
    if (el.btnMushafTasmiModeFree) el.btnMushafTasmiModeFree.textContent = tr('mtbModeFree');
    if (el.lblMushafTasmiHide) el.lblMushafTasmiHide.textContent = tr('mtbHide');
    if (el.lblMushafTasmiMask) el.lblMushafTasmiMask.textContent = tr('mtbMask');
    if (el.lblMushafTasmiCont) el.lblMushafTasmiCont.textContent = tr('mtbCont');
    if (el.btnMushafTasmiHint) el.btnMushafTasmiHint.textContent = tr('bannerHint');
    if (el.btnMushafTasmiDetails) el.btnMushafTasmiDetails.textContent = tr('mtbDetails');
    if (el.btnMushafTasmiCancelLoad) el.btnMushafTasmiCancelLoad.textContent = tr('cancelLoad');
    if (el.btnMushafTasmiOpenReport) el.btnMushafTasmiOpenReport.textContent = tr('mtbReport');
    if (el.btnTasmiIslandHint) el.btnTasmiIslandHint.textContent = tr('bannerHint');
    if (el.lblTasmiIslandMask) el.lblTasmiIslandMask.textContent = tr('mtbMask');
    if (el.btnTasmiIslandOpen) el.btnTasmiIslandOpen.textContent = tr('mtbDetails');
    if (el.legendTasmiDownloads) el.legendTasmiDownloads.textContent = tr('settingsLegend');
    if (el.lblSettingsTasmiPreload) el.lblSettingsTasmiPreload.textContent = tr('settingsPreload');
    if (el.lblSettingsTasmiClear) el.lblSettingsTasmiClear.textContent = tr('settingsClear');

    populateSurahPicker();
    updateStartStopButton();
    if (!tasmiState.isListening && !tasmiState.events.length) {
      el.lblTasmiStagePlace.textContent = tr('stageWaitTitle');
      el.lblTasmiStageHint.textContent = tr('stageWaitHint');
      setTrackerPill('idle');
    }
    checkInsecureContextBanner();
    refreshCacheStatus();
    renderMistakesList();
  }

  function isUnsupportedContext() {
    return window.location.protocol === 'file:' || window.location.origin === 'null' || window.isSecureContext === false;
  }

  function checkInsecureContextBanner() {
    if (!el.tasmiInsecureNotice) return;
    if (isUnsupportedContext()) {
      el.tasmiInsecureNotice.innerHTML = tr('insecureNotice');
      el.tasmiInsecureNotice.style.display = '';
    } else {
      el.tasmiInsecureNotice.style.display = 'none';
    }
  }

  function populateSurahPicker() {
    if (!el.selTasmiSurah) return;
    const prev = tasmiState.surah || 1;
    el.selTasmiSurah.innerHTML = '';
    for (let num = 1; num <= 114; num++) {
      const ayahs = getSurahAyahCount(num);
      const tag = isAppSurah(num) ? (currentLang() === 'ar' ? ' • مصحف المدينة' : ' • Madinah Mushaf') : '';
      const label = `${num}. ${getSurahTitle(num)} (${ayahs})${tag}`;
      el.selTasmiSurah.appendChild(new Option(label, String(num)));
    }
    const valid = (prev >= 1 && prev <= 114) ? prev : 1;
    setPassageSurah(valid, false);
  }

  function setPassageSurah(surahNum, resetRange = true) {
    const num = Math.max(1, Math.min(114, parseInt(surahNum, 10) || 1));
    const maxAyahs = getSurahAyahCount(num);
    tasmiState.surah = num;
    if (el.selTasmiSurah) el.selTasmiSurah.value = String(num);
    if (el.inpTasmiFrom && el.inpTasmiTo) {
      el.inpTasmiFrom.max = String(maxAyahs);
      el.inpTasmiTo.max = String(maxAyahs);
      if (resetRange) {
        tasmiState.fromAyah = 1;
        tasmiState.toAyah = maxAyahs;
      } else {
        tasmiState.fromAyah = Math.max(1, Math.min(maxAyahs, tasmiState.fromAyah || 1));
        tasmiState.toAyah = Math.max(tasmiState.fromAyah, Math.min(maxAyahs, tasmiState.toAyah || maxAyahs));
      }
      el.inpTasmiFrom.value = String(tasmiState.fromAyah);
      el.inpTasmiTo.value = String(tasmiState.toAyah);
    }
  }

  function syncRangeInputs() {
    const max = getSurahAyahCount(tasmiState.surah);
    let from = parseInt(el.inpTasmiFrom.value, 10) || 1;
    let to = parseInt(el.inpTasmiTo.value, 10) || max;
    from = Math.max(1, Math.min(max, from));
    to = Math.max(from, Math.min(max, to));
    tasmiState.fromAyah = from;
    tasmiState.toAyah = to;
    el.inpTasmiFrom.value = String(from);
    el.inpTasmiTo.value = String(to);
  }

  function syncHideCheckboxes() {
    const h = tasmiState.hideText;
    [el.chkTasmiHideText, el.chkMushafTasmiHide, el.chkTasmiIslandHide].forEach(chk => {
      if (chk) chk.checked = h;
    });
    [el.rngTasmiMask, el.rngMushafTasmiMask, el.rngTasmiIslandMask].forEach(rng => {
      if (rng) rng.disabled = !h;
    });
    [el.wrapTasmiMask, el.wrapMushafTasmiMask, el.wrapTasmiIslandMask].forEach(wrap => {
      if (wrap) wrap.style.opacity = h ? '1' : '0.48';
    });
  }

  function applyMaskLevel(level, persist = true) {
    const clamped = clampMaskLevel(level);
    tasmiState.maskLevel = clamped;
    if (persist) localStorage.setItem('quran_tasmi_mask_level', String(clamped));
    const ratio = clamped / 100;
    const blurPx = `${(ratio * 10).toFixed(1)}px`;
    const opacityVal = Math.max(0.06, 1 - ratio * 0.94).toFixed(2);
    document.documentElement.style.setProperty('--tasmi-mask-blur', blurPx);
    document.documentElement.style.setProperty('--tasmi-mask-opacity', opacityVal);
    const pctText = `${clamped}%`;
    [el.rngTasmiMask, el.rngMushafTasmiMask, el.rngTasmiIslandMask].forEach(rng => {
      if (rng) rng.value = String(clamped);
    });
    [el.lblTasmiMaskPct, el.lblMushafTasmiMaskPct, el.lblTasmiIslandMaskPct].forEach(lbl => {
      if (lbl) lbl.textContent = pctText;
    });
  }

  function syncContinueCheckboxes() {
    if (el.chkTasmiContinueNext) el.chkTasmiContinueNext.checked = tasmiState.continueNextSurah;
    if (el.chkMushafTasmiCont) el.chkMushafTasmiCont.checked = tasmiState.continueNextSurah;
  }

  function setMode(mode) {
    tasmiState.mode = (mode === 'free') ? 'free' : 'memorization';
    localStorage.setItem('quran_tasmi_mode', tasmiState.mode);
    const isMem = tasmiState.mode === 'memorization';
    el.btnTasmiModeMemorize.classList.toggle('active', isMem);
    el.btnTasmiModeFree.classList.toggle('active', !isMem);
    if (el.btnMushafTasmiModeMem) el.btnMushafTasmiModeMem.classList.toggle('active', isMem);
    if (el.btnMushafTasmiModeFree) el.btnMushafTasmiModeFree.classList.toggle('active', !isMem);
    el.tasmiPassageCard.style.display = isMem ? '' : 'none';
    el.tasmiFreeCard.style.display = isMem ? 'none' : '';
    if (el.wrapMushafTasmiHide) el.wrapMushafTasmiHide.style.display = '';
    if (el.wrapMushafTasmiCont) el.wrapMushafTasmiCont.style.display = isMem ? '' : 'none';
    if (el.lblTasmiIslandMode) el.lblTasmiIslandMode.textContent = tr(isMem ? 'islandModeMem' : 'islandModeFree');
    updateStartStopButton();
    updateHintVisibility();
  }

  function setTimerText(str) {
    if (el.lblTasmiTimer) el.lblTasmiTimer.textContent = str;
    if (el.lblMushafTasmiTimer) el.lblMushafTasmiTimer.textContent = str;
    if (el.lblTasmiIslandTimer) el.lblTasmiIslandTimer.textContent = str;
  }

  function updateStartStopButton() {
    if (!el.btnTasmiStartStop) return;
    const active = tasmiState.isListening;
    const busy = active || tasmiState.isStarting;
    const startLbl = active
      ? tr('stopListening')
      : (tasmiState.mode === 'memorization' ? tr('startMemorize') : tr('startFree'));

    el.btnTasmiStartStop.disabled = tasmiState.isStarting;
    if (el.btnMushafTasmiStartStop) el.btnMushafTasmiStartStop.disabled = tasmiState.isStarting;
    el.btnTasmiPreload.disabled = busy;
    if (el.btnSettingsTasmiPreload) el.btnSettingsTasmiPreload.disabled = busy;
    el.btnTasmiStartStop.classList.toggle('is-listening', active);
    el.lblTasmiStartStop.textContent = startLbl;
    if (el.btnMushafTasmiStartStop && el.lblMushafTasmiStartStop) {
      el.btnMushafTasmiStartStop.classList.toggle('is-listening', active);
      el.lblMushafTasmiStartStop.textContent = startLbl;
    }
    if (el.mushafTasmiMeterWrap) {
      el.mushafTasmiMeterWrap.style.display = active ? '' : 'none';
    }
    if (el.playerIslandWrapper) {
      el.playerIslandWrapper.classList.toggle('is-tasmi-active', busy);
    }
    if (el.lblTasmiIslandStop) {
      el.lblTasmiIslandStop.textContent = active ? tr('stopListening') : tr('cancelLoad');
    }
    if (el.lblTasmiIslandMode) {
      el.lblTasmiIslandMode.textContent = tr(tasmiState.mode === 'memorization' ? 'islandModeMem' : 'islandModeFree');
    }
    if (el.btnSmartTasmi) {
      el.btnSmartTasmi.classList.toggle('listening', active);
      el.btnSmartTasmi.setAttribute('aria-pressed', String(active));
    }
    if (el.btnTasmiModeMemorize) el.btnTasmiModeMemorize.disabled = busy;
    if (el.btnTasmiModeFree) el.btnTasmiModeFree.disabled = busy;
    if (el.btnMushafTasmiModeMem) el.btnMushafTasmiModeMem.disabled = busy;
    if (el.btnMushafTasmiModeFree) el.btnMushafTasmiModeFree.disabled = busy;
    for (const control of [...document.querySelectorAll('.tasmi-level button'),el.btnFastEngine,el.btnV4Engine,el.chkQalqalah,el.selTasmiTier,el.btnTasmiClearCache,el.btnSettingsTasmiClear,
      el.btnTasmiCheckRecorded,el.inpTasmiAudioFile,el.btnTasmiPresetFull,el.btnTasmiPresetFromActive,
      el.btnTasmiPresetCurrentAyah,el.selTasmiSurah,el.inpTasmiFrom,el.inpTasmiTo]) {
      if(control) control.disabled=busy;
    }
    updateLiveBanner();
  }

  function updateLiveBanner() {
    const pending=tasmiState.isListening && tasmiState.pendingWord;
    const placeText = pending ? tr('retryPlace',pending.ayah,pending.word) : tasmiState.activePos
      ? `${getSurahTitle(tasmiState.activePos.surah)} • ${tasmiState.activePos.ayah}`
      : tr('bannerListening');
    const count = tasmiState.mistakes.size;
    const mistakesTxt = tr('bannerMistakes', count);

    if (el.lblMushafTasmiPlace) {
      el.lblMushafTasmiPlace.style.display = tasmiState.isListening ? '' : 'none';
      if (tasmiState.isListening) el.lblMushafTasmiPlace.textContent = placeText;
    }
    if (el.btnMushafTasmiMistakes) {
      el.btnMushafTasmiMistakes.style.display = (tasmiState.isListening && count > 0) ? '' : 'none';
      el.btnMushafTasmiMistakes.textContent = mistakesTxt;
    }
    if (el.lblTasmiIslandPlace) {
      el.lblTasmiIslandPlace.textContent = placeText;
    }
    if (el.btnTasmiIslandMistakes) {
      el.btnTasmiIslandMistakes.style.display = (tasmiState.isListening && count > 0) ? '' : 'none';
      el.btnTasmiIslandMistakes.textContent = mistakesTxt;
    }

    if (!el.tasmiLiveBanner) return;
    const b = bridge();
    const tab = b ? b.getState().currentMushafTab : 'tasmi';
    const show = tasmiState.isListening && tab !== 'tasmi' && tab !== 'text';
    el.tasmiLiveBanner.style.display = show ? 'flex' : 'none';
    if (!show) return;
    el.lblTasmiBannerPlace.textContent = placeText;
    if (el.btnTasmiBannerHint) {
      const showHint = tasmiState.hideText;
      el.btnTasmiBannerHint.style.display = showHint ? 'inline-flex' : 'none';
    }
    el.lblTasmiBannerMistakes.style.display = count > 0 ? '' : 'none';
    el.lblTasmiBannerMistakes.textContent = mistakesTxt;
  }

  function updateHintVisibility() {
    const showHint = tasmiState.isListening && tasmiState.hideText;
    if (el.btnTasmiHint) el.btnTasmiHint.style.display = showHint ? 'inline-flex' : 'none';
    if (el.btnTasmiBannerHint) el.btnTasmiBannerHint.style.display = showHint ? 'inline-flex' : 'none';
    if (el.btnMushafTasmiHint) el.btnMushafTasmiHint.style.display = showHint ? 'inline-flex' : 'none';
    if (el.btnTasmiIslandHint) el.btnTasmiIslandHint.style.display = showHint ? 'inline-flex' : 'none';
  }

  function setTrackerPill(stateKey) {
    const map = {
      idle: 'stateIdle',
      loading: 'stateLoading',
      acquiring: 'stateAcquiring',
      locked: 'stateLocked',
      ambiguous: 'stateAmbiguous',
      lost: 'stateLost',
      ended: 'stateEnded'
    };
    const label = tr(map[stateKey] || 'stateIdle');
    const isLiveState = ['locked', 'acquiring', 'ambiguous', 'lost'].includes(stateKey);
    [el.lblTasmiState, el.lblMushafTasmiState, el.lblTasmiIslandState].forEach(pill => {
      if (!pill) return;
      pill.className = pill === el.lblMushafTasmiState ? 'tasmi-state-pill mtb-pill' : 'tasmi-state-pill';
      pill.textContent = label;
      if (isLiveState) pill.classList.add(`state-${stateKey}`);
    });
  }

  function showError(msg) {
    [el.tasmiErrorBox, el.mushafTasmiErrorBox].forEach(box => {
      if (!box) return;
      if (!msg) {
        box.style.display = 'none';
        box.textContent = '';
      } else {
        box.textContent = msg;
        box.style.display = '';
      }
    });
  }

  function setMeter(db) {
    const norm = Math.max(0, Math.min(1, (db + 60) / 50));
    const widthPct = `${Math.round(norm * 100)}%`;
    if (el.tasmiMeterFill) el.tasmiMeterFill.style.width = widthPct;
    if (el.mushafTasmiMeterFill) el.mushafTasmiMeterFill.style.width = widthPct;
    if (el.tasmiIslandMeterFill) el.tasmiIslandMeterFill.style.width = widthPct;
  }

  // فتح الميكروفون متزامناً داخل حدث النقر للحفاظ على إذن iOS Safari
  function prepareMicSync() {
    if (typeof AudioContext === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return null;
    }
    const context = new AudioContext();
    void context.resume().catch(() => {});
    const stream = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    stream.catch(() => {});
    let released = false;
    return {
      context,
      stream,
      release() {
        if (released) return;
        released = true;
        void stream.then(s => s.getTracks().forEach(t => t.stop()), () => {});
        void context.close().catch(() => {});
      }
    };
  }

  const isV4=()=>tasmiState.tier==='v4';
  const engineName=()=>isV4()?'TajweedFormer V4':'Tilawa';
  const v4=()=>import('./js/tasmi-v4.js?v=3.7.4');
  function showHeard(decoded) {
    const box=el.tasmiHeard;
    const tokens=decoded.tokens;
    const n=decoded.isFinal?tokens.length:decoded.settled;
    box.hidden=!tokens.length;
    box.firstElementChild.textContent=tokens.slice(Math.max(0,n-64),n).map(t=>t.name).join(' ');
    box.lastElementChild.textContent=' '+tokens.slice(n).map(t=>t.name).join(' ');
  }

  async function ensureEngine(signal) {
    if (!isV4() && tasmiState.tilawa && tasmiState.tilawaTier===tasmiState.tier) return tasmiState.tilawa;
    if (tasmiState.tilawa) {
      await tasmiState.tilawa.dispose().catch(()=>{});
      tasmiState.tilawa=null;
    }
    const done={model:0,reference:0,warmup:0};
    const requestedTier=tasmiState.tier;
    const showDownloadBoxes = (show, pctText, msgText, pctWidth) => {
      [el.tasmiDownloadBox, el.mushafTasmiDownloadBox].forEach(box => {
        if (box) box.style.display = show ? 'flex' : 'none';
      });
      if (!show) return;
      [el.tasmiLoadProgressFill, el.mushafTasmiLoadProgressFill].forEach(bar => {
        if (bar) bar.style.width = pctWidth;
      });
      [el.lblTasmiDownloadPct, el.lblMushafTasmiDownloadPct].forEach(lbl => {
        if (lbl) lbl.textContent = pctText;
      });
      [el.lblTasmiDownloadMsg, el.lblMushafTasmiDownloadMsg].forEach(lbl => {
        if (lbl) lbl.textContent = msgText;
      });
    };
    showDownloadBoxes(true, '0%', tr('loadingFromCache'), '0%');
    setTrackerPill('loading');

    try {
      const onProgress=p=>{
          done[p.stage] = p.fraction;
          const overall = Object.entries(done).reduce((sum, [k, f]) => sum + f * (STAGE_WEIGHT[k] || 0), 0);
          const pct = Math.min(100, Math.floor(overall * 100));
          let msg = tr('loadingWarmup');
          if (p.fromCache) {
            msg = tr('loadingFromCache');
          } else if (p.stage === 'model') {
            const mb = p.total ? `${(p.total / (1024 * 1024)).toFixed(1)} MB` : '';
            msg = tr('loadingModel', mb);
          } else if (p.stage === 'reference') {
            msg = tr('loadingRef');
          }
          showDownloadBoxes(true, `${pct}%`, msg, `${pct}%`);
      };
      if(isV4()){
        const engine=await v4();
        await engine.prepare(SURAH_AYAH_COUNTS,signal,onProgress);
        return engine;
      }
      const [web,tracker]=await Promise.all([import(TILAWA_WEB_PATH),import('./js/tasmi-follow.js?v=3.6.6')]);
      tasmiState.followTilawa=tracker.followTilawa;
      const instance=await web.createTilawa({tier:requestedTier,providers:['wasm'],signal,onProgress});
      tasmiState.tilawa=instance;
      tasmiState.tilawaTier=requestedTier;
      await hydrateRefWordsFromCache();
      return instance;
    } finally {
      void refreshCacheStatus();
      showDownloadBoxes(false);
    }
  }

  function buildSessionPolicy() {
    return {
      confirm: currentLevel() !== 'normal'
        ? { after: 'next-word' }
        : { after: 'delay', ms: 2500 },
      countSelfCorrections: currentLevel() === 'strict'
    };
  }

  function createSession(engine,passage,onEnded) {
    if(isV4())return engine.take({passage,level:currentLevel(),emit:handleEngineEvent,heard:showHeard,
      warsh:bridge()?.getState().reciterId===9,onEnded,experimentalQalqalah:el.chkQalqalah.checked});
    const policy=buildSessionPolicy();
    const session=passage?engine.startMemorization(passage,policy):engine.startFreeRecitation(policy);
    const follow=tasmiState.follow=tasmiState.followTilawa(passage,
      (s,a)=>getAyahWords(s,a).length,getSurahAyahCount,handleEngineEvent);
    session.subscribe(follow.receive);
    return session;
  }

  function finalize(session) {
    tasmiState.completedAyahs=session.completedAyahs;
    tasmiState.checked=session.checked;
    tasmiState.checkedAyahs=session.checkedAyahs || [];
    tasmiState.mistakes.clear();
    const errors=tr('err');
    for(const m of session.mistakes()) {
      if(!isV4() && !tasmiState.follow.relevant(m.location))continue;
      if(m.errorClass in errors) tasmiState.mistakes.set(m.id,m);
    }
  }

  function clearSessionVisuals() {
    el.tasmiHeard.hidden=true;
    tasmiState.checked=false;
    tasmiState.checkedAyahs=[];
    tasmiState.completedAyahs=null;
    el.tasmiEarlyAlert.hidden=true;
    tasmiState.events = [];
    tasmiState.follow=null;
    tasmiState.pendingWord=null;
    tasmiState.mistakes.clear();
    tasmiState.activePos = null;
    tasmiState.maxReachedWord.clear();
    tasmiState.revealedManual.clear();
    tasmiState.stageAyahKey = null;
    tasmiState.stageSpans = [];
    tasmiState.stageBadge = null;
    if (el.tasmiVerseDisplay) el.tasmiVerseDisplay.replaceChildren();
    if (el.tasmiMistakesList) el.tasmiMistakesList.replaceChildren();
    if (el.tasmiMistakesCard) el.tasmiMistakesCard.style.display = 'none';
    if (el.tasmiSummaryCard) el.tasmiSummaryCard.style.display = 'none';
    if (el.mushafTasmiResultBox) el.mushafTasmiResultBox.style.display = 'none';
    if (el.btnTasmiJumpMushaf) el.btnTasmiJumpMushaf.style.display = 'none';
    clearMushafTasmiClasses();
  }

  function clearMushafTasmiClasses() {
    const container = document.getElementById('quranVersesContainer');
    if (!container) return;
    container.querySelectorAll('.tasmi-masked-word, .tasmi-mistake').forEach(node => {
      node.classList.remove('tasmi-masked-word', 'tasmi-mistake');
      node.removeAttribute('data-tasmi-error');
    });
  }

  function findMushafWordElements(surahNum, ayahNum, refWord) {
    const container = document.getElementById('quranVersesContainer');
    if (!container) return [];
    let nodes = container.querySelectorAll(
      `.quran-word[data-surah="${surahNum}"][data-verse="${ayahNum}"][data-ref-word="${refWord}"]`
    );
    if (!nodes.length) {
      nodes = container.querySelectorAll(
        `.quran-word[data-surah="${surahNum}"][data-verse="${ayahNum}"][data-word="${refWord}"]`
      );
    }
    return Array.from(nodes);
  }

  function isAfterOrEqualPos(s, a, targetS, targetA) {
    return s > targetS || (s === targetS && a >= targetA);
  }

  function isBeforeOrEqualPos(s, a, w, cur) {
    if (!cur) return false;
    if (s < cur.surah) return true;
    if (s > cur.surah) return false;
    if (a < cur.ayah) return true;
    if (a > cur.ayah) return false;
    return w <= cur.word;
  }

  function isAyahSignRevealed(wSurah, ayah, lastWordPos) {
    if (!tasmiState.hideText) return true;
    const key = `${wSurah}:${ayah}`;
    const maxW = tasmiState.maxReachedWord.get(key) || 0;
    if (lastWordPos > 0 && maxW >= lastWordPos) return true;
    if (tasmiState.revealedManual.has(`${key}:end`)) return true;
    const cur = tasmiState.activePos;
    if (!cur) return false;
    const isMem = tasmiState.mode === 'memorization';
    const fo = tasmiState.freeOrigin;
    if (!isMem && (!fo || !isAfterOrEqualPos(wSurah, ayah, fo.surah, fo.ayah))) return false;
    return lastWordPos > 0
      ? isBeforeOrEqualPos(wSurah, ayah, lastWordPos, cur)
      : (wSurah < cur.surah || (wSurah === cur.surah && ayah < cur.ayah));
  }

  function getAyahWordCountInContainer(wSurah, ayah, container) {
    const words = getAyahWords(wSurah, ayah);
    if (words.length) return words.length;
    if (!container) return 0;
    return container.querySelectorAll(`.quran-word[data-surah="${wSurah}"][data-verse="${ayah}"][data-ref-word]`).length;
  }

  function applyMushafOverlay() {
    const container = document.getElementById('quranVersesContainer');
    if (!container) return;
    clearMushafTasmiClasses();

    // إخفاء وتظليل الكلمات وأرقام الآيات في المصحف لجميع السور في التسميع المحدد والتعرّف التلقائي الحر
    if (tasmiState.isListening && tasmiState.hideText) {
      const cur = tasmiState.activePos;
      const isMem = tasmiState.mode === 'memorization';
      const sr = tasmiState.sessionRange;
      const fo = tasmiState.freeOrigin;

      if (!isMem || sr) {
        container.querySelectorAll('.quran-word[data-surah], .verse-sign[data-surah]').forEach(node => {
          const wSurah = parseInt(node.getAttribute('data-surah'), 10);
          const ayah = parseInt(node.getAttribute('data-verse'), 10);
          if (!wSurah || !ayah) return;

          if (isMem) {
            const inRange = isAfterOrEqualPos(wSurah, ayah, sr.startSurah, sr.fromAyah) &&
              (sr.continuous || wSurah < sr.toSurah || (wSurah === sr.toSurah && ayah <= sr.toAyah));
            if (!inRange) return;
          }

          if (node.classList.contains('verse-sign')) {
            const lastPos = getAyahWordCountInContainer(wSurah, ayah, container);
            if (!isAyahSignRevealed(wSurah, ayah, lastPos)) {
              node.classList.add('tasmi-masked-word');
            }
            return;
          }

          if (!node.hasAttribute('data-ref-word')) {
            const lastPos = getAyahWordCountInContainer(wSurah, ayah, container);
            if (!isAyahSignRevealed(wSurah, ayah, lastPos)) {
              node.classList.add('tasmi-masked-word');
            }
            return;
          }

          const refW = parseInt(node.getAttribute('data-ref-word') || node.getAttribute('data-word'), 10);
          const maxW = tasmiState.maxReachedWord.get(`${wSurah}:${ayah}`) || 0;
          const inWalk = cur && (isMem
            ? isBeforeOrEqualPos(wSurah, ayah, refW, cur)
            : (fo && isAfterOrEqualPos(wSurah, ayah, fo.surah, fo.ayah) && isBeforeOrEqualPos(wSurah, ayah, refW, cur)));
          const isRevealed = Boolean(inWalk) ||
            refW <= maxW ||
            tasmiState.revealedManual.has(`${wSurah}:${ayah}:${refW}`);
          if (!isRevealed) node.classList.add('tasmi-masked-word');
        });
      }
    }

    // تظليل الأخطاء المؤكدة لجميع السور المعروضة في المصحف
    for (const m of tasmiState.mistakes.values()) {
      const loc = m.location;
      if (!loc) continue;
      findMushafWordElements(loc.surah, loc.ayah, loc.word).forEach(node => {
        node.classList.add('tasmi-mistake');
        node.setAttribute('data-tasmi-error', m.errorClass);
      });
    }
  }

  function isWordRevealed(surah, ayah, wordIdx1Based) {
    if (!tasmiState.hideText) return true;
    const key = `${surah}:${ayah}`;
    const maxW = tasmiState.maxReachedWord.get(key) || 0;
    if (wordIdx1Based <= maxW) return true;
    return tasmiState.revealedManual.has(`${key}:${wordIdx1Based}`);
  }

  function renderStageWord(w) {
    const key = `${w.surah}:${w.ayah}`;
    const words = getAyahWords(w.surah, w.ayah);
    if (!words.length) return;

    const prevMax = tasmiState.maxReachedWord.get(key) || 0;
    if (w.word > prevMax) tasmiState.maxReachedWord.set(key, w.word);

    if (tasmiState.stageAyahKey !== key) {
      tasmiState.stageAyahKey = key;
      const b = bridge();
      const spans = words.map((text, idx) => {
        const wNum = idx + 1;
        const span = document.createElement('span');
        span.className = 'tasmi-w';
        span.textContent = text;
        span.dataset.word = String(wNum);
        span.addEventListener('click', () => {
          if (tasmiState.hideText && !isWordRevealed(w.surah, w.ayah, wNum)) {
            tasmiState.revealedManual.add(`${key}:${wNum}`);
            refreshStageClasses(tasmiState.activePos || w);
            applyMushafOverlay();
            return;
          }
          if (isAppSurah(w.surah)) playMistakeWithTeacher(w.surah, w.ayah, wNum);
        });
        return span;
      });
      tasmiState.stageSpans = spans;
      const badge = document.createElement('span');
      badge.className = 'tasmi-ayah-badge';
      badge.textContent = '﴿' + toArabicDigits(w.ayah) + '﴾';
      if (b?.loadQcfVerse && isAppSurah(w.surah) && (tasmiState.autoShowMushaf || b.getState().quranFont === 'qcf4')) {
        // يُعرض النص فوراً. لا نستبدل الكلمات إن تغيّرت الآية أو اختلف ترقيم المرجع.
        b.loadQcfVerse(w.surah, w.ayah).then(verse => {
          if (spans !== tasmiState.stageSpans || verse.words.length !== spans.length || !verse.end) return;
          const applyGlyph = (el, glyph, css) => {
            el.classList.add(css);
            el.textContent = glyph.char;
            el.style.fontFamily = "'" + glyph.font + "', 'QCF4_QBSML', 'Amiri Quran', serif";
          };
          spans.forEach((span, i) => applyGlyph(span, verse.words[i], 'tasmi-w-qcf4'));
          applyGlyph(badge, verse.end, 'tasmi-ayah-badge-qcf4');
        }).catch(error => console.warn('[tasmi] QCF4 unavailable', error));
      }
      badge.addEventListener('click', () => {
        if (tasmiState.hideText && !isAyahSignRevealed(w.surah, w.ayah, spans.length)) {
          tasmiState.revealedManual.add(`${key}:end`);
          refreshStageClasses(tasmiState.activePos || w);
          applyMushafOverlay();
          return;
        }
        if (isAppSurah(w.surah)) playMistakeWithTeacher(w.surah, w.ayah, 1);
      });
      tasmiState.stageBadge = badge;
      el.tasmiVerseDisplay.replaceChildren(...spans, badge);
      el.lblTasmiStagePlace.textContent = `${getSurahTitle(w.surah)} • ${w.ayah}`;
    }

    refreshStageClasses(w);
    if (el.btnTasmiJumpMushaf) {
      const canShow = isAppSurah(w.surah) || getRefAyahsForSurah(w.surah).length > 0;
      el.btnTasmiJumpMushaf.style.display = canShow ? 'inline-flex' : 'none';
    }
  }

  function refreshStageClasses(w) {
    if (!w || tasmiState.stageAyahKey !== `${w.surah}:${w.ayah}`) return;
    tasmiState.stageSpans.forEach((span, idx) => {
      const wNum = idx + 1;
      span.classList.toggle('tasmi-w-said', wNum < w.word);
      span.classList.toggle('tasmi-w-current', wNum === w.word);
      span.classList.toggle('tasmi-w-masked', !isWordRevealed(w.surah, w.ayah, wNum));
    });
    if (tasmiState.stageBadge) {
      const maskedEnd = !isAyahSignRevealed(w.surah, w.ayah, tasmiState.stageSpans.length);
      tasmiState.stageBadge.classList.toggle('tasmi-w-masked', maskedEnd);
    }
    for (const m of tasmiState.mistakes.values()) {
      applyStageMistakeMark(m);
    }
  }

  function applyStageMistakeMark(e) {
    if (!e || !e.location) return;
    const key = `${e.location.surah}:${e.location.ayah}`;
    if (tasmiState.stageAyahKey !== key) return;
    const span = tasmiState.stageSpans[e.location.word - 1];
    if (!span) return;
    span.classList.add('tasmi-w-mark');
    span.setAttribute('data-error-class', e.errorClass);
  }

  function ensureQcf4Edition() {
    const b = bridge();
    if (!b || !tasmiState.autoShowMushaf || !b.setQuranFontFamily) return;
    if (b.getState().quranFont !== 'qcf4') {
      b.setQuranFontFamily('qcf4');
    }
  }

  function ensureSurahInMushaf(surahNum) {
    const b = bridge();
    if (!b || !surahNum) return false;
    if (isAppSurah(surahNum)) {
      ensureQcf4Edition();
      if (b.getState().viewSurahNumber !== surahNum || (document.getElementById('quranVersesContainer')?.dataset.refSurah)) {
        b.loadSurahInMushaf(surahNum);
      }
      return true;
    }
    const ayahsList = getRefAyahsForSurah(surahNum);
    if (ayahsList.length && b.loadRefSurahInMushaf) {
      b.loadRefSurahInMushaf(surahNum, getSurahTitle(surahNum), ayahsList);
      return true;
    }
    return false;
  }

  function maybeAutoSwitchToMushaf(surahNum) {
    const b = bridge();
    if (!b || !tasmiState.autoShowMushaf || tasmiState.autoSwitchedToMushaf || !tasmiState.isListening) return false;
    const canShow = isAppSurah(surahNum) || getRefAyahsForSurah(surahNum).length > 0;
    if (!canShow) return false;
    tasmiState.autoSwitchedToMushaf = true;
    if (b.getState().currentMushafTab !== 'text') {
      b.switchMushafTab('text');
    }
    return true;
  }

  function syncMushafToRecognizedWord(w, scrollBlock = 'center') {
    const b = bridge();
    if (!b || !w) return;
    const shouldSync = tasmiState.mode === 'memorization'
      ? (tasmiState.syncMushaf || tasmiState.autoShowMushaf)
      : (tasmiState.freeSyncMushaf || tasmiState.autoShowMushaf);
    if (!shouldSync) return;
    b.setFollowPlayback(false);
    if (!ensureSurahInMushaf(w.surah)) return;
    maybeAutoSwitchToMushaf(w.surah);
    b.highlightActiveVerseAndWord(w.ayah, w.word, scrollBlock, w.surah, true);
    applyMushafOverlay();
  }

  let alertTimer;
  function quickAlert(e) {
    if (isV4() || !tasmiState.isListening || !e.location) return;
    const box=el.tasmiEarlyAlert;
    if(e.state==='resolved'){
      if(box.dataset.id===String(e.id)) box.hidden=true;
      return;
    }
    if(!['suspected','confirmed'].includes(e.state))return;
    if (e.state==='suspected' && currentLevel()==='normal') return;
    box.dataset.id=String(e.id);
    box.dataset.confirmed=String(e.state==='confirmed');
    box.textContent=tr(e.state==='confirmed'?'confirmed':'suspect',e.location.ayah,e.location.word);
    box.hidden=false;
    clearTimeout(alertTimer);
    alertTimer=setTimeout(()=>{box.hidden=true;},3500);
  }

  function handleEngineEvent(e) {
    tasmiState.events.push(e);
    if (e.type === 'position') {
      if (e.state === 'lost') {
        setTrackerPill('lost');
        tasmiState.pendingWord=e.expected;
        updateLiveBanner();
        el.lblTasmiStageHint.textContent = tr('stageLostHint');
      } else if (e.state === 'ambiguous') {
        setTrackerPill('ambiguous');
        el.lblTasmiStageHint.textContent = tr('stageAmbiguousHint');
      } else if (e.state === 'acquiring') {
        setTrackerPill('acquiring');
      } else if (e.state === 'locked') {
        setTrackerPill('locked');
        tasmiState.pendingWord=null;
        el.lblTasmiStageHint.textContent = '';
        const top = e.observed && e.observed[0];
        if (top && top.word) {
          const prevSurah = tasmiState.activePos ? tasmiState.activePos.surah : null;
          tasmiState.activePos = top.word;
          if (tasmiState.mode === 'free') {
            if (!tasmiState.freeOrigin ||
              top.word.surah < tasmiState.freeOrigin.surah ||
              top.word.surah > tasmiState.freeOrigin.surah + 1 ||
              (top.word.surah === tasmiState.freeOrigin.surah && top.word.ayah < tasmiState.freeOrigin.ayah)) {
              tasmiState.freeOrigin = { surah: top.word.surah, ayah: top.word.ayah };
            }
          }
          renderStageWord(top.word);
          syncMushafToRecognizedWord(top.word);
          updateLiveBanner();
          if (prevSurah && prevSurah !== top.word.surah) {
            const b = bridge();
            if (b) b.updateStatus(tr('surahAdvance', getSurahTitle(top.word.surah)));
          }
        }
      }
      return;
    }

    if (e.type === 'checker') {
      const errDict = tr('err');
      if (!(e.errorClass in errDict)) return;
      quickAlert(e);
      if (e.state === 'confirmed') {
        tasmiState.mistakes.set(e.id, e);
        applyStageMistakeMark(e);
        applyMushafOverlay();
        renderMistakesList();
        updateLiveBanner();
      } else if (e.state === 'resolved' && currentLevel() !== 'strict') {
        if (tasmiState.mistakes.delete(e.id)) {
          if (tasmiState.stageAyahKey === `${e.location.surah}:${e.location.ayah}`) {
            const span = tasmiState.stageSpans[e.location.word - 1];
            if (span) {
              span.classList.remove('tasmi-w-mark');
              span.removeAttribute('data-error-class');
            }
          }
          applyMushafOverlay();
          renderMistakesList();
          updateLiveBanner();
        }
      }
    }
  }

  function renderMistakesList() {
    if (!el.tasmiMistakesList || !el.tasmiMistakesCard) return;
    const list = Array.from(tasmiState.mistakes.values());
    el.lblTasmiMistakesCounter.textContent = String(list.length);
    el.tasmiMistakesCard.style.display = list.length ? '' : 'none';
    el.tasmiMistakesList.replaceChildren();

    const errDict = tr('err');
    list.forEach(m => {
      const info = errDict[m.errorClass] || [m.errorClass, ''];
      const li = document.createElement('li');
      li.className = 'tasmi-mistake-item';
      li.dataset.class = m.errorClass;

      const main = document.createElement('div');
      main.className = 'tasmi-mistake-main';

      const head = document.createElement('div');
      head.className = 'tasmi-mistake-head';

      const tag = document.createElement('span');
      tag.className = 'tasmi-error-tag';
      tag.textContent = info[0];

      const locSpan = document.createElement('strong');
      locSpan.textContent = `${getSurahTitle(m.location.surah)} ${m.location.surah}:${m.location.ayah}`;

      head.append(tag, locSpan);

      const words = getAyahWords(m.location.surah, m.location.ayah);
      const wordText = words[m.location.word - 1];
      if (wordText) {
        const wEl = document.createElement('span');
        wEl.className = 'tasmi-mistake-word';
        wEl.textContent = wordText;
        head.append(wEl);
      }

      const desc = document.createElement('div');
      desc.className = 'tasmi-mistake-desc';
      desc.textContent = m.expected ? tr('checkDetails',m.expected,m.alternative) : info[1];

      if(m.count) desc.textContent=tr('maddNote',m.count,m.scoring.join(' / '));
      if(m.experimental) desc.append(' · '+tr('trial'));
      if(m.rule){
        const details=document.createElement('details');
        const title=document.createElement('summary');
        title.textContent=tr('books')+' · '+(currentLang()==='ar'?m.rule.ar:m.rule.en);
        details.append(title);
        const src=m.rule.source;
        if(src){
          const link=document.createElement('a');
          link.textContent=[currentLang()==='ar'?(src.work_ar||src.work):src.work,src.edition,src.volume,src.page,src.bayt].filter(Boolean).join(' · ');
          if(src.url?.startsWith('https://')) link.href=src.url;
          link.target='_blank';link.rel='noopener noreferrer';
          details.append(link,' · '+tr(src.status));
        }
        desc.append(details);
      }
      main.append(head, desc);
      li.appendChild(main);

      const actions = document.createElement('div');
      actions.className = 'tasmi-mistake-actions';
      const btnShow = document.createElement('button');
      btnShow.type = 'button';
      btnShow.className = 'tasmi-chip-btn';
      btnShow.textContent = tr('showMistakeInMushaf');
      btnShow.addEventListener('click', () => {
        void showMistakeOnMushaf(m.location.surah, m.location.ayah, m.location.word);
      });
      actions.appendChild(btnShow);

      if (isAppSurah(m.location.surah)) {
        const btnListen = document.createElement('button');
        btnListen.type = 'button';
        btnListen.className = 'tasmi-chip-btn';
        btnListen.textContent = tr('listenTeacher');
        btnListen.addEventListener('click', () => {
          void playMistakeWithTeacher(m.location.surah, m.location.ayah, m.location.word);
        });
        actions.appendChild(btnListen);
      }
      li.appendChild(actions);

      el.tasmiMistakesList.appendChild(li);
    });
  }

  async function showMistakeOnMushaf(surahNum, ayahNum, refWord) {
    if (tasmiState.isListening) {
      await stopLiveSession();
    }
    const b = bridge();
    if (!b || !ensureSurahInMushaf(surahNum)) return;
    b.switchMushafTab('text');
    b.highlightActiveVerseAndWord(ayahNum, Math.max(1, refWord || 1), 'center', surahNum, true);
    applyMushafOverlay();
  }

  async function playMistakeWithTeacher(surahNum, ayahNum, refWord) {
    if (tasmiState.isListening) {
      await stopLiveSession();
    }
    const b = bridge();
    if (!b || !isAppSurah(surahNum)) return;
    b.switchMushafTab('text');
    b.seekToWord(ayahNum, refWord || 1, surahNum);
  }

  function renderSummary(durationSec) {
    if (!el.tasmiSummaryCard) return;
    const recited=[],seen=new Set();
    for (const event of tasmiState.events) {
      const word=event.observed?.[0]?.word;
      if (event.type!=='position'||event.state!=='locked'||!word) continue;
      const key=word.surah+':'+word.ayah;
      if(isV4() && !tasmiState.completedAyahs?.has(key))continue;
      if(!seen.has(key)){recited.push(word);seen.add(key);}
    }
    const mistakesCount = tasmiState.mistakes.size;

    el.valTasmiAyahsCount.textContent = String(recited.length);
    el.valTasmiMistakesCount.textContent = String(mistakesCount);
    el.valTasmiDuration.textContent = formatTime(durationSec);

    let summaryText = '';
    if (!recited.length) {
      summaryText = tr(isV4() && !el.tasmiHeard.hidden ? 'heardOnly':'summaryNone');
    } else {
      const runs = [];
      let i = 0;
      while (i < recited.length) {
        const first = recited[i];
        let last = first;
        while (i + 1 < recited.length && recited[i + 1].surah === first.surah && recited[i + 1].ayah === last.ayah + 1) {
          last = recited[++i];
        }
        i++;
        runs.push(`${getSurahTitle(first.surah)} (${first.ayah}${last.ayah !== first.ayah ? `–${last.ayah}` : ''})`);
      }
      const joined = runs.join('، ');
      summaryText = mistakesCount === 0
        ? tr(isV4() ? (tasmiState.checked?'v4Clean':'trackingOnly'):'summaryClean',joined)
        : tr('summaryWithNotes', joined, mistakesCount);
    }

    if(isV4() && tasmiState.checkedAyahs.length) {
      summaryText+=' · '+tr('reviewed',tasmiState.checkedAyahs.join('، '));
    }
    summaryText += ' · ' + tr('levelTitle') + ' ' + tr('levelNames')[levels.indexOf(currentLevel())];
    el.lblTasmiSummaryText.textContent = summaryText;
    el.tasmiSummaryCard.style.display = '';
    if (el.mushafTasmiResultBox && el.lblMushafTasmiResult) {
      el.lblMushafTasmiResult.textContent = summaryText;
      el.mushafTasmiResultBox.style.display = '';
    }
  }

  function formatLoadError(err) {
    if (!err) return '';
    if (err.code==='missing_key') return tr('keyRequired');
    if (['server_rejected','invalid_key'].includes(err.code)) return tr('refused');
    if (err.code==='needs_connection') return tr('connect');
    if (err.code==='microphone_unavailable') return tr('micUnavailable');
    if (err.code==='microphone_denied'||err.name === 'NotAllowedError') return tr('micDenied');
    if (['NotFoundError', 'NotReadableError'].includes(err.name)) return tr('micUnavailable');
    if (err.name === 'MicrophoneError') {
      if (err.reason === 'denied') return tr('micDenied');
      if (err.reason === 'insecure-context') return tr('micInsecure');
      return tr('micUnavailable');
    }
    return tr('loadFailed', String(err.code || err.message || err).replace(/ql[aks]_v1_[\w.-]+/g,'…'));
  }

  function buildMemorizationPassage() {
    syncRangeInputs();
    const maxAyah = getSurahAyahCount(tasmiState.surah);
    const continuous = tasmiState.continueNextSurah && tasmiState.toAyah >= maxAyah;
    const passage = continuous
      ? { surah: tasmiState.surah, fromAyah: tasmiState.fromAyah, toSurah: 114, toAyah: getSurahAyahCount(114) }
      : { surah: tasmiState.surah, fromAyah: tasmiState.fromAyah, toSurah: tasmiState.surah, toAyah: tasmiState.toAyah };
    tasmiState.sessionRange = {
      startSurah: tasmiState.surah,
      fromAyah: tasmiState.fromAyah,
      toSurah: passage.toSurah,
      toAyah: passage.toAyah,
      continuous
    };
    return passage;
  }

  async function startLiveSession(opts = {}) {
    if (tasmiState.isStarting || tasmiState.isListening) return;
    if (isUnsupportedContext()) {
      checkInsecureContextBanner();
      showError(tr('micInsecure'));
      return;
    }

    const b = bridge();
    if (b) b.pauseTeacherAudio();

    tasmiState.startedFromMushaf = Boolean(opts.fromMushaf || (b && b.getState().currentMushafTab === 'text'));
    tasmiState.autoSwitchedToMushaf = false;
    tasmiState.sessionRange = null;
    tasmiState.freeOrigin = null;
    tasmiState.isStarting = true;
    showError(null);
    clearSessionVisuals();

    // تحضير الميكروفون متزامناً داخل حدث النقر لدعم iOS Safari
    let prepared;
    updateStartStopButton();

    try {
      const {signal}=tasmiState.loadAbort=new AbortController();
      prepared=isV4()?null:prepareMicSync();
      signal.addEventListener('abort',()=>prepared?.release(),{once:true});
      if (prepared) await prepared.stream;
      const engine=await ensureEngine(signal);
      signal.throwIfAborted();
      const passage=tasmiState.mode==='memorization'?buildMemorizationPassage():null;
      const onEnded=error=>{
        if(tasmiState.isListening) void stopLiveSession();
        if(error) showError(formatLoadError(error));
      };
      const session=tasmiState.session=createSession(engine,passage,onEnded);

      if (passage) {
        tasmiState.activePos = { surah: passage.surah, ayah: passage.fromAyah, word: 0 };
        renderStageWord({ surah: passage.surah, ayah: passage.fromAyah, word: 0 });
        if ((tasmiState.syncMushaf || tasmiState.autoShowMushaf) && b) {
          ensureSurahInMushaf(passage.surah);
        }
        el.lblTasmiStageHint.textContent = tr('stageListeningMemorize');
      } else {
        el.lblTasmiStagePlace.textContent = tr('stateAcquiring');
        el.lblTasmiStageHint.textContent = tr('stageListeningFree');
      }

      let signalReceived=false, silentWarning=false;
      const micOpts = {
        onLevel(db) {
          setMeter(db);
          if(db > -60) {
            signalReceived=true;
            if(silentWarning) {
              silentWarning=false;
              if(el.tasmiErrorBox.textContent===tr('silentMic'))showError(null);
            }
          }
        },
        onError:onEnded
      };
      if (prepared) {
        micOpts.prepared = prepared;
      }

      tasmiState.mic = await engine.listen(session,micOpts,signal);
      prepared = null;
      tasmiState.isListening = true;
      tasmiState.elapsedSec = 0;
      setTimerText('00:00');
      clearInterval(tasmiState.timerInterval);
      tasmiState.timerInterval = setInterval(() => {
        tasmiState.elapsedSec++;
        if(tasmiState.elapsedSec===4 && !signalReceived && !el.tasmiErrorBox.textContent){
          silentWarning=true;
          showError(tr('silentMic'));
        }
        setTimerText(formatTime(tasmiState.elapsedSec));
      }, 1000);

      setTrackerPill('acquiring');
      updateHintVisibility();
      if (passage && (tasmiState.syncMushaf || tasmiState.autoShowMushaf)) {
        if (b) b.highlightActiveVerseAndWord(0, 0, 'nearest', passage.surah, true);
        syncMushafToRecognizedWord(tasmiState.activePos, 'center');
      } else {
        applyMushafOverlay();
      }
      updateStartStopButton();
      if (b) {
        const reciterId = b.getState().reciterId;
        if (reciterId === 9) b.updateStatus(tr('warshNotice'));
        else b.updateStatus(tr('bannerListening'));
      }
    } catch (err) {
      if (prepared) prepared.release();
      if(tasmiState.mic) await tasmiState.mic.stop().catch(()=>{});
      tasmiState.mic=null;
      tasmiState.isListening=false;
      clearInterval(tasmiState.timerInterval);
      tasmiState.sessionRange = null;
      tasmiState.freeOrigin = null;
      if (tasmiState.session) {
        tasmiState.session.dispose();
        tasmiState.session = null;
      }
      if (err && err.name === 'AbortError') {
        setTrackerPill('idle');
      } else {
        console.error('[tasmi]', formatLoadError(err));
        showError(formatLoadError(err));
        setTrackerPill('idle');
      }
    } finally {
      tasmiState.loadAbort=null;
      tasmiState.isStarting = false;
      updateStartStopButton();
    }
  }

  async function stopLiveSession() {
    if (!tasmiState.isListening) return;
    tasmiState.isListening = false;
    el.tasmiEarlyAlert.hidden=true;
    tasmiState.isStarting=true;
    clearInterval(tasmiState.timerInterval);
    tasmiState.timerInterval = null;
    const duration = tasmiState.elapsedSec;
    tasmiState.lastDurationSec = duration;

    const returnToTasmi = !tasmiState.startedFromMushaf && tasmiState.autoSwitchedToMushaf;
    tasmiState.autoSwitchedToMushaf = false;
    tasmiState.startedFromMushaf = false;
    tasmiState.sessionRange = null;
    tasmiState.freeOrigin = null;

    const mic = tasmiState.mic;
    const session = tasmiState.session;
    tasmiState.mic = null;
    tasmiState.session = null;

    if (el.btnTasmiStartStop) el.btnTasmiStartStop.disabled = true;
    if (el.btnMushafTasmiStartStop) el.btnMushafTasmiStartStop.disabled = true;
    if (el.btnTasmiIslandStop) el.btnTasmiIslandStop.disabled = true;
    try {
      if (mic) await mic.stop();
      if (session) finalize(session);
    } catch (e) {
      showError(formatLoadError(e));
    } finally {
      session?.dispose();
      tasmiState.isStarting=false;
      if (el.btnTasmiStartStop) el.btnTasmiStartStop.disabled = false;
      if (el.btnMushafTasmiStartStop) el.btnMushafTasmiStartStop.disabled = false;
      if (el.btnTasmiIslandStop) el.btnTasmiIslandStop.disabled = false;
    }

    const b = bridge();
    setMeter(-100);
    setTrackerPill('ended');
    updateHintVisibility();
    applyMushafOverlay();
    if (tasmiState.activePos) {
      // كشف الآية المعروضة بعد انتهاء الاختبار للمراجعة
      const p = tasmiState.activePos;
      const words = getAyahWords(p.surah, p.ayah);
      tasmiState.maxReachedWord.set(`${p.surah}:${p.ayah}`, words.length);
      refreshStageClasses(p);
    }
    renderMistakesList();
    renderSummary(duration);
    if (returnToTasmi && b && b.getState().currentMushafTab === 'text') {
      b.switchMushafTab('tasmi');
    }
    updateStartStopButton();
  }

  function revealNextWordHint() {
    if (!tasmiState.isListening || !tasmiState.hideText) return;
    if (!tasmiState.activePos) {
      const container = document.getElementById('quranVersesContainer');
      const masked = container ? container.querySelector('.quran-word.tasmi-masked-word, .verse-sign.tasmi-masked-word') : null;
      if (!masked) return;
      const wSurah = parseInt(masked.getAttribute('data-surah'), 10);
      const ayah = parseInt(masked.getAttribute('data-verse'), 10);
      if (masked.classList.contains('verse-sign')) {
        if (wSurah && ayah) {
          tasmiState.revealedManual.add(`${wSurah}:${ayah}:end`);
          applyMushafOverlay();
        }
        return;
      }
      const refW = parseInt(masked.getAttribute('data-ref-word') || masked.getAttribute('data-word'), 10);
      if (wSurah && ayah && refW) {
        tasmiState.revealedManual.add(`${wSurah}:${ayah}:${refW}`);
        const lastPos = getAyahWordCountInContainer(wSurah, ayah, container);
        if (lastPos > 0 && refW >= lastPos) {
          tasmiState.revealedManual.add(`${wSurah}:${ayah}:end`);
        }
        applyMushafOverlay();
      }
      return;
    }
    const p = tasmiState.activePos;
    const words = getAyahWords(p.surah, p.ayah);
    const key = `${p.surah}:${p.ayah}`;
    for (let i = 1; i <= words.length; i++) {
      if (!isWordRevealed(p.surah, p.ayah, i)) {
        tasmiState.revealedManual.add(`${key}:${i}`);
        if (i === words.length) tasmiState.revealedManual.add(`${key}:end`);
        refreshStageClasses(p);
        applyMushafOverlay();
        return;
      }
    }
    const sr = tasmiState.sessionRange;
    const canContinue = (tasmiState.mode === 'free') || Boolean(sr && sr.continuous);
    const effectiveToAyah = canContinue ? getSurahAyahCount(p.surah) : tasmiState.toAyah;
    const maxSurah = canContinue ? 114 : (sr ? sr.toSurah : p.surah);
    if (p.ayah < effectiveToAyah) {
      const nextAyah = p.ayah + 1;
      tasmiState.activePos = { surah: p.surah, ayah: nextAyah, word: 1 };
      renderStageWord(tasmiState.activePos);
      syncMushafToRecognizedWord(tasmiState.activePos, 'center');
      updateLiveBanner();
    } else if (canContinue && p.surah < maxSurah) {
      const nextSurah = p.surah + 1;
      tasmiState.activePos = { surah: nextSurah, ayah: 1, word: 1 };
      renderStageWord(tasmiState.activePos);
      syncMushafToRecognizedWord(tasmiState.activePos, 'center');
      updateLiveBanner();
      const b = bridge();
      if (b) b.updateStatus(tr('surahAdvance', getSurahTitle(nextSurah)));
    }
  }

  async function analyzeAudioBlob(blob) {
    if (tasmiState.isStarting || tasmiState.isListening) return;
    if (isUnsupportedContext()) {
      checkInsecureContextBanner();
      showError(tr('micInsecure'));
      return;
    }
    tasmiState.autoSwitchedToMushaf = false;
    tasmiState.sessionRange = null;
    tasmiState.freeOrigin = null;
    tasmiState.isStarting = true;
    showError(null);
    clearSessionVisuals();
    ensureQcf4Edition();
    setTrackerPill('loading');
    el.lblTasmiStagePlace.textContent = tr('checkingAudio');
    el.lblTasmiStageHint.textContent = '';

    updateStartStopButton();
    let session;
    const {signal}=tasmiState.loadAbort=new AbortController();
    try {
      const [engine,arrBuf]=await Promise.all([ensureEngine(signal),blob.arrayBuffer()]);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      let decoded;
      try {
        decoded = await ctx.decodeAudioData(arrBuf);
      } finally {
        await ctx.close().catch(() => {});
      }

      const len = decoded.length;
      const mono = new Float32Array(len);
      const chCount = decoded.numberOfChannels || 1;
      for (let c = 0; c < chCount; c++) {
        const ch = decoded.getChannelData(c);
        for (let i = 0; i < len; i++) mono[i] += ch[i] / chCount;
      }

      signal.throwIfAborted();
      const passage=tasmiState.mode==='memorization'?buildMemorizationPassage():null;
      session=createSession(engine,passage);
      const step=4800;
      for (let i = 0; i < mono.length; i += step) {
        signal.throwIfAborted();
        await session.pushAudio(mono.subarray(i, Math.min(mono.length, i + step)), decoded.sampleRate);
        if ((i / step) % 8 === 0) await new Promise(r => setTimeout(r, 0));
      }
      await session.end();
      finalize(session);

      setTrackerPill('ended');
      renderMistakesList();
      renderSummary(decoded.duration || 0);
    } catch (err) {
      if (!(err && err.name === 'AbortError')) {
        console.error('[tasmi]',formatLoadError(err));
        showError(formatLoadError(err));
      }
      setTrackerPill('idle');
    } finally {
      session?.dispose();
      tasmiState.loadAbort=null;
      tasmiState.isStarting = false;
      updateStartStopButton();
    }
  }

  async function preloadOfflineAssets() {
    showError(null);
    if (tasmiState.isStarting || tasmiState.isListening) return;
    if (isUnsupportedContext()) {
      checkInsecureContextBanner();
      showError(tr('micInsecure'));
      return;
    }
    tasmiState.isStarting = true;
    updateStartStopButton();
    try {
      const {signal}=tasmiState.loadAbort=new AbortController();
      await ensureEngine(signal);
      if (!isV4() && 'caches' in window) {
        const rtCache = await caches.open('tilawa-runtime-v1');
        await Promise.all(ORT_RUNTIME_FILES.map(async url => {
          if (!(await rtCache.match(url))) await rtCache.add(url);
        }));
      }
      await refreshCacheStatus();
      const b = bridge();
      if (b) b.updateStatus(tr('stateEnded'));
    } catch (err) {
      if (!(err && err.name === 'AbortError')) {
        showError(formatLoadError(err));
      }
    } finally {
      tasmiState.loadAbort=null;
      tasmiState.isStarting = false;
      setTrackerPill('idle');
      updateStartStopButton();
    }
  }

  async function clearEngineCache() {
    if (tasmiState.isListening || tasmiState.isStarting) return;
    if(isV4()){
      tasmiState.isStarting=true;
      updateStartStopButton();
      try {
        await (await v4()).clearModel();
        await refreshCacheStatus();
      } catch(error) {showError(formatLoadError(error));}
      finally {tasmiState.isStarting=false;updateStartStopButton();}
      return;
    }
    if (tasmiState.tilawa) {
      await tasmiState.tilawa.dispose().catch(() => {});
      tasmiState.tilawa = null;
      tasmiState.tilawaTier = null;
    }
    tasmiState.refWordsMap = null;
    if ('caches' in window) {
      await caches.delete(TILAWA_CACHE_NAME);
      await caches.delete('tilawa-runtime-v1');
    }
    await refreshCacheStatus();
  }

  async function refreshCacheStatus() {
    if (isV4()) {
      let text=tr('v4Cache');
      if (!document.querySelector('meta[name="quranlab-web-key"]')) text=tr('keyRequired');
      else try {
        const models=await (await v4()).stored();
        if (models?.length) text=tr('cacheReady','V4 · '+(models.reduce((n,m)=>n+m.bytes,0)/1048576).toFixed(1)+' MB');
      } catch(error) {text=formatLoadError(error);}
      if(isV4()) for(const label of [el.lblTasmiCacheStatus,el.lblSettingsTasmiCacheStatus]) if(label) label.textContent=text;
      return;
    }
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(TILAWA_CACHE_NAME);
      const keys = await cache.keys();
      let modelDesc = '';
      let hasRef = false;
      keys.forEach(req => {
        if (req.url.includes('spliced-clean-lite')) modelDesc = 'Lite ~25 MB';
        else if (req.url.includes('spliced-clean')) modelDesc = 'Full ~68 MB';
        if (req.url.includes('ref-v2.json')) hasRef = true;
      });
      const text = modelDesc
        ? tr('cacheReady', hasRef ? `${modelDesc} + ref-v2` : modelDesc)
        : tr('cacheEmpty');
      if(isV4())return;
      if (el.lblTasmiCacheStatus) el.lblTasmiCacheStatus.textContent = text;
      if (el.lblSettingsTasmiCacheStatus) el.lblSettingsTasmiCacheStatus.textContent = text;
    } catch (e) {
      // ignore
    }
  }

  function openTasmiTab() {
    const b = bridge();
    if (!b) return;
    if (b.isMobileView()) b.switchMobileView('mushaf');
    b.switchMushafTab('tasmi');
    if (!tasmiState.isListening) {
      const s = b.getState().viewSurahNumber;
      if (s && s !== tasmiState.surah) setPassageSurah(s, true);
    }
  }

  function openTasmiInMushaf() {
    const b = bridge();
    if (!b) return;
    if (b.isMobileView()) b.switchMobileView('mushaf');
    ensureQcf4Edition();
    if (b.getState().currentMushafTab !== 'text') b.switchMushafTab('text');
    if (el.mushafTasmiBar) {
      el.mushafTasmiBar.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      el.mushafTasmiBar.classList.add('mtb-pulse');
      setTimeout(() => {
        if (el.mushafTasmiBar) el.mushafTasmiBar.classList.remove('mtb-pulse');
      }, 1100);
    }
  }

  function handleHideTextToggle(checked) {
    tasmiState.hideText = Boolean(checked);
    localStorage.setItem('quran_tasmi_hide_text', String(tasmiState.hideText));
    syncHideCheckboxes();
    if (tasmiState.activePos) refreshStageClasses(tasmiState.activePos);
    applyMushafOverlay();
    updateHintVisibility();
  }

  function handleContinueNextToggle(checked) {
    tasmiState.continueNextSurah = Boolean(checked);
    localStorage.setItem('quran_tasmi_continue_next', String(tasmiState.continueNextSurah));
    syncContinueCheckboxes();
  }

  function bindEvents() {
    if (el.btnSmartTasmi) {
      el.btnSmartTasmi.addEventListener('click', openTasmiInMushaf);
    }
    if (el.btnMushafTasmiDetails) {
      el.btnMushafTasmiDetails.addEventListener('click', openTasmiTab);
    }
    if (el.btnMushafTasmiOpenReport) {
      el.btnMushafTasmiOpenReport.addEventListener('click', openTasmiTab);
    }
    if (el.btnMushafTasmiMistakes) {
      el.btnMushafTasmiMistakes.addEventListener('click', openTasmiTab);
    }
    if (el.btnTasmiIslandOpen) {
      el.btnTasmiIslandOpen.addEventListener('click', openTasmiTab);
    }
    if (el.btnTasmiIslandMistakes) {
      el.btnTasmiIslandMistakes.addEventListener('click', openTasmiTab);
    }
    if (el.btnTasmiBannerHint) {
      el.btnTasmiBannerHint.addEventListener('click', revealNextWordHint);
    }
    if (el.btnMushafTasmiHint) {
      el.btnMushafTasmiHint.addEventListener('click', revealNextWordHint);
    }
    if (el.btnTasmiIslandHint) {
      el.btnTasmiIslandHint.addEventListener('click', revealNextWordHint);
    }
    if (el.btnTasmiBannerOpen) {
      el.btnTasmiBannerOpen.addEventListener('click', openTasmiTab);
    }
    if (el.btnTasmiBannerStop) {
      el.btnTasmiBannerStop.addEventListener('click', () => { void stopLiveSession(); });
    }
    if (el.btnTasmiIslandStop) {
      el.btnTasmiIslandStop.addEventListener('click', () => {
        if (tasmiState.isListening) void stopLiveSession();
        else if (tasmiState.loadAbort) tasmiState.loadAbort.abort();
      });
    }

    el.btnTasmiModeMemorize.addEventListener('click', () => setMode('memorization'));
    el.btnTasmiModeFree.addEventListener('click', () => setMode('free'));
    if (el.btnMushafTasmiModeMem) {
      el.btnMushafTasmiModeMem.addEventListener('click', () => setMode('memorization'));
    }
    if (el.btnMushafTasmiModeFree) {
      el.btnMushafTasmiModeFree.addEventListener('click', () => setMode('free'));
    }

    el.selTasmiSurah.addEventListener('change', (e) => {
      setPassageSurah(parseInt(e.target.value, 10) || 1, true);
    });
    el.inpTasmiFrom.addEventListener('change', syncRangeInputs);
    el.inpTasmiTo.addEventListener('change', syncRangeInputs);

    el.btnTasmiPresetFull.addEventListener('click', () => {
      setPassageSurah(tasmiState.surah, true);
    });
    el.btnTasmiPresetFromActive.addEventListener('click', () => {
      const b = bridge();
      const st = b ? b.getState() : {};
      const sNum = st.viewSurahNumber || tasmiState.surah;
      setPassageSurah(sNum, true);
      const v = (st.viewSurahNumber === sNum && st.activeVerse > 0) ? st.activeVerse : 1;
      el.inpTasmiFrom.value = String(v);
      syncRangeInputs();
    });
    el.btnTasmiPresetCurrentAyah.addEventListener('click', () => {
      const b = bridge();
      const st = b ? b.getState() : {};
      const sNum = st.viewSurahNumber || tasmiState.surah;
      setPassageSurah(sNum, true);
      const v = (st.viewSurahNumber === sNum && st.activeVerse > 0) ? st.activeVerse : 1;
      el.inpTasmiFrom.value = String(v);
      el.inpTasmiTo.value = String(v);
      syncRangeInputs();
    });

    syncHideCheckboxes();
    el.chkTasmiHideText.addEventListener('change', (e) => handleHideTextToggle(e.target.checked));
    if (el.chkMushafTasmiHide) {
      el.chkMushafTasmiHide.addEventListener('change', (e) => handleHideTextToggle(e.target.checked));
    }
    if (el.chkTasmiIslandHide) {
      el.chkTasmiIslandHide.addEventListener('change', (e) => handleHideTextToggle(e.target.checked));
    }

    applyMaskLevel(tasmiState.maskLevel, false);
    [el.rngTasmiMask, el.rngMushafTasmiMask, el.rngTasmiIslandMask].forEach(rng => {
      if (rng) {
        rng.addEventListener('input', (e) => applyMaskLevel(e.target.value, true));
      }
    });

    syncContinueCheckboxes();
    if (el.chkTasmiContinueNext) {
      el.chkTasmiContinueNext.addEventListener('change', (e) => handleContinueNextToggle(e.target.checked));
    }
    if (el.chkMushafTasmiCont) {
      el.chkMushafTasmiCont.addEventListener('change', (e) => handleContinueNextToggle(e.target.checked));
    }

    el.chkTasmiSyncMushaf.checked = tasmiState.syncMushaf;
    el.chkTasmiSyncMushaf.addEventListener('change', (e) => {
      tasmiState.syncMushaf = e.target.checked;
      localStorage.setItem('quran_tasmi_sync_mushaf', String(tasmiState.syncMushaf));
    });

    el.chkTasmiFreeSyncMushaf.checked = tasmiState.freeSyncMushaf;
    el.chkTasmiFreeSyncMushaf.addEventListener('change', (e) => {
      tasmiState.freeSyncMushaf = e.target.checked;
      localStorage.setItem('quran_tasmi_free_sync', String(tasmiState.freeSyncMushaf));
    });

    if (el.chkTasmiAutoShowMushaf) {
      el.chkTasmiAutoShowMushaf.checked = tasmiState.autoShowMushaf;
      el.chkTasmiAutoShowMushaf.addEventListener('change', (e) => {
        tasmiState.autoShowMushaf = e.target.checked;
        localStorage.setItem('quran_tasmi_auto_show_mushaf', String(tasmiState.autoShowMushaf));
        if (tasmiState.activePos) {
          tasmiState.stageAyahKey = null;
          renderStageWord(tasmiState.activePos);
          if (tasmiState.isListening && tasmiState.autoShowMushaf) {
            tasmiState.autoSwitchedToMushaf = false;
            syncMushafToRecognizedWord(tasmiState.activePos, 'center');
          }
        }
      });
    }

    el.btnTasmiStartStop.addEventListener('click', () => {
      if (tasmiState.isListening) void stopLiveSession();
      else void startLiveSession({ fromMushaf: false });
    });

    if (el.btnMushafTasmiStartStop) {
      el.btnMushafTasmiStartStop.addEventListener('click', () => {
        if (tasmiState.isListening) {
          void stopLiveSession();
          return;
        }
        const b = bridge();
        const viewSurah = b ? b.getState().viewSurahNumber : null;
        if (viewSurah && viewSurah !== tasmiState.surah) {
          setPassageSurah(viewSurah, true);
        }
        void startLiveSession({ fromMushaf: true });
      });
    }

    if (el.btnMushafTasmiCancelLoad) {
      el.btnMushafTasmiCancelLoad.addEventListener('click', () => {
        if (tasmiState.loadAbort) tasmiState.loadAbort.abort();
      });
    }

    const versesContainer = document.getElementById('quranVersesContainer');
    if (versesContainer) {
      versesContainer.addEventListener('click', (ev) => {
        if (!tasmiState.isListening || !tasmiState.hideText) return;
        const targetEl = ev.target && ev.target.closest
          ? ev.target.closest('.quran-word.tasmi-masked-word, .verse-sign.tasmi-masked-word')
          : null;
        if (!targetEl) return;
        ev.preventDefault();
        ev.stopPropagation();
        const wSurah = parseInt(targetEl.getAttribute('data-surah'), 10);
        const ayah = parseInt(targetEl.getAttribute('data-verse'), 10);
        if (targetEl.classList.contains('verse-sign')) {
          if (wSurah && ayah) {
            tasmiState.revealedManual.add(`${wSurah}:${ayah}:end`);
            if (tasmiState.activePos) refreshStageClasses(tasmiState.activePos);
            applyMushafOverlay();
          }
          return;
        }
        const refW = parseInt(targetEl.getAttribute('data-ref-word') || targetEl.getAttribute('data-word'), 10);
        if (wSurah && ayah && refW) {
          tasmiState.revealedManual.add(`${wSurah}:${ayah}:${refW}`);
          if (tasmiState.activePos) refreshStageClasses(tasmiState.activePos);
          applyMushafOverlay();
        }
      }, true);
    }

    el.btnTasmiRestart.addEventListener('click', () => {
      if (!tasmiState.isListening) void startLiveSession();
    });

    el.btnTasmiHint.addEventListener('click', revealNextWordHint);
    el.btnTasmiJumpMushaf.addEventListener('click', () => {
      const b = bridge();
      const p = tasmiState.activePos;
      if (!b || !p || !ensureSurahInMushaf(p.surah)) return;
      b.switchMushafTab('text');
      b.highlightActiveVerseAndWord(p.ayah, Math.max(0, p.word), 'center', p.surah, true);
      applyMushafOverlay();
    });

    el.btnTasmiCancelLoad.addEventListener('click', () => {
      if (tasmiState.loadAbort) tasmiState.loadAbort.abort();
    });

    el.chkQalqalah.checked=loadBool('quran_qalqalah_experimental',false);
    el.chkQalqalah.addEventListener('change',()=>localStorage.setItem('quran_qalqalah_experimental',String(el.chkQalqalah.checked)));
    const selectEngine=tier=>{
      if(tasmiState.isStarting||tasmiState.isListening)return;
      el.selTasmiTier.value=tier;
      el.selTasmiTier.dispatchEvent(new Event('change'));
    };
    el.btnFastEngine.addEventListener('click',()=>selectEngine('lite'));
    el.btnV4Engine.addEventListener('click',()=>selectEngine('v4'));
    el.selTasmiTier.value = tasmiState.tier;
    el.selTasmiTier.addEventListener('change', (e) => {
      tasmiState.tier = e.target.value;
      localStorage.setItem('quran_tasmi_engine', tasmiState.tier);
      tasmiState.refWordsMap=null;
      clearSessionVisuals();
      showError(null);
      applyLocalization();
      if(isV4()) void warmV4();
    });

    el.btnTasmiCheckRecorded.addEventListener('click', () => {
      const b = bridge();
      const blob = b ? b.getState().recordedBlob : null;
      if (!blob) {
        showError(tr('noRecordedClip'));
        return;
      }
      void analyzeAudioBlob(blob);
    });

    el.inpTasmiAudioFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) void analyzeAudioBlob(file);
    });

    el.btnTasmiPreload.addEventListener('click', () => { void preloadOfflineAssets(); });
    el.btnTasmiClearCache.addEventListener('click', () => { void clearEngineCache(); });
    if (el.btnSettingsTasmiPreload) {
      el.btnSettingsTasmiPreload.addEventListener('click', () => { void preloadOfflineAssets(); });
    }
    if (el.btnSettingsTasmiClear) {
      el.btnSettingsTasmiClear.addEventListener('click', () => { void clearEngineCache(); });
    }

    document.addEventListener('quran:langchange', applyLocalization);
    document.addEventListener('quran:tabchange', updateLiveBanner);
    document.addEventListener('quran:surahchange', (ev) => {
      if (!tasmiState.isListening && ev.detail && ev.detail.surahNumber) {
        setPassageSurah(ev.detail.surahNumber, true);
      }
      applyMushafOverlay();
    });
    document.addEventListener('quran:textrendered', applyMushafOverlay);
    document.addEventListener('quran:appready', () => {
      applyLocalization();
      const b = bridge();
      if (b && b.getState().viewSurahNumber) {
        setPassageSurah(b.getState().viewSurahNumber, true);
      }
    });

    document.addEventListener('visibilitychange',()=>{
      if(document.hidden && isV4() && tasmiState.isListening) void stopLiveSession();
    });
    window.addEventListener('pagehide', () => {
      tasmiState.loadAbort?.abort();
      if (tasmiState.isListening) void stopLiveSession();
    });
  }

  async function warmV4() {
    if (isUnsupportedContext() || !document.querySelector('meta[name="quranlab-web-key"]')) return;
    try {
      const sdk=await v4();
      await sdk.prefetch();
      await refreshCacheStatus();
      if (location.hostname==='localhost' && new URLSearchParams(location.search).has('quranlab-sample')) {
        await sdk.sample();
      }
    } catch(error) {
      if (isV4()) {
        const status=formatLoadError(error);
        el.lblTasmiCacheStatus.textContent=el.lblSettingsTasmiCacheStatus.textContent=status;
        if(new URLSearchParams(location.search).has('quranlab-sample')) showError(status);
      }
    }
  }

  function init() {
    cacheDom();
    if (!el.tasmiPanel) return;
    if (!['v4','auto','lite','full'].includes(tasmiState.tier)) tasmiState.tier='v4';
    setMode(tasmiState.mode);
    bindEvents();
    applyLocalization();
    window.addEventListener('load',()=>{ if(isV4()) void warmV4(); },{once:true});
    const b = bridge();
    if (b && b.getState().viewSurahNumber) {
      setPassageSurah(b.getState().viewSurahNumber, true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
