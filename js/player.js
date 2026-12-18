'use strict';

function createPlayer(app) {
  const {
    dom, state, RECITERS, isReciterSurahAvailable, loadJson, SURAHS,
    getAvailableRecitersForSurah, getAvailableSurahNumbers
  } = app.model;

  // ==========================================
  // AUDIO PLAYER ENGINE
  // ==========================================
  function initAudioPlayer() {
    dom.audio.volume = state.volume / 100;
    dom.volumeSlider.value = state.volume;
    dom.lblVolumePercent.textContent = `${state.volume}%`;
    dom.volumeSliderFill.style.width = `${state.volume}%`;
    setPlaybackSpeed(state.playbackSpeed);
    updateRepeatUI();

    dom.audio.addEventListener('timeupdate', onAudioTimeUpdate);
    dom.audio.addEventListener('loadedmetadata', onAudioLoadedMetadata);
    dom.audio.addEventListener('ended', onAudioEnded);
    dom.audio.addEventListener('play', () => setPlaybackState(true));
    dom.audio.addEventListener('playing', () => {
      clearTimeout(audioSession?.startupTimer);
      if (audioSession) audioSession.started = true;
      startSyncClock();
    });
    dom.audio.addEventListener('waiting', stopSyncClock);
    dom.audio.addEventListener('pause', stopSyncClock);
    dom.audio.addEventListener('ended', stopSyncClock);
    dom.audio.addEventListener('emptied', stopSyncClock);
    dom.audio.addEventListener('seeked', () => {
      app.sync.noteSeek(dom.audio.currentTime);
      onAudioTimeUpdate();
    });
    dom.audio.addEventListener('pause', onAudioPause);
    dom.audio.addEventListener('seeking', () => { app.stats.resetListenTick(); });
    dom.audio.addEventListener('error', onAudioError);

    dom.seekSlider.addEventListener('input', onSeekInput);
    dom.seekSlider.addEventListener('change', onSeekChange);
    dom.volumeSlider.addEventListener('input', onVolumeInput);
  }

  // مصادر مداد (مصحف معلم) لكل قارئ — مفتاح = مجلد القارئ
  const localAudio = Boolean(document.querySelector('meta[name="quran-audio"][content="local"]'));
  const MIDAD_CACHE_KEY = 'quran_midad_links';
  const MIDAD_CACHE_TTL = 24 * 3600 * 1000;

  function getAudioUrls(surahNumber, reciterId) {
    const reciter = RECITERS.find(r => r.id === (reciterId || state.reciterId)) || RECITERS[0];
    const padded = String(surahNumber).padStart(3, '0');
    const edition = TEACHING_SOURCES[reciter.folder+'_'+padded];
    const local = `sound/${edition?.cache || reciter.cacheFolder || reciter.folder}/${padded}.mp3`;
    const available = isReciterSurahAvailable(reciter, surahNumber);
    if (!available) return {local, remote:'', available:false};

    if (edition) return {local, remote: localAudio && edition.proxy ? edition.proxy : edition.url, available};

    // التسجيلات التعليمية التي تتطلب روابط مداد المتجددة
    if (MIDAD_COLLECTIONS[reciter.folder]) {
      if (localAudio) {
        return { local, remote: 'api/midad/' + reciter.folder + '/' + padded + '.mp3', available };
      }
      const map = window.MIDAD_AUDIO && window.MIDAD_AUDIO[reciter.folder];
      const url = map?.[surahNumber] || '';
      return { local, remote: url, available };
    }

    return {
      local,
      remote: `${reciter.baseUrl.replace(/\/+$/, '')}/${padded}.mp3`,
      available
    };
  }

  // ---------------------------------------------------------------
  // تجديد تلقائي مباشر لروابط مداد من الإنترنت عبر المتصفح فقط (بدون بايثون أو خادم محلي):
  //  1) فحص صلاحية التوقيع الفعلي (X-Amz-Date / X-Amz-Expires) وكاش localStorage
  //  2) جلب الروابط المحدثة مباشرة من الإنترنت بالتوازي عبر نقاط عبور CORS متعددة
  //  3) إعادة التحديث الفوري التلقائي عند تعذر تشغيل أي ملف بسبب انتهاء صلاحية الرابط
  // ---------------------------------------------------------------
  function parseJsonArray(text) {
    if (!text) return null;
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { return null; }
  }

  function extractSurahMapFromText(text) {
    const arr = parseJsonArray(text);
    const map = {};
    if (Array.isArray(arr)) {
      arr.forEach(entry => {
        const p = (entry && (entry.path || entry.url || entry.download_url)) || '';
        if (p.indexOf('.mp3') < 0) return;
        const m = p.match(/\/(\d{3})(?:[-_][^/.?]*)?\.mp3/);
        if (m) map[parseInt(m[1], 10)] = p.replace(/&amp;/g, '&');
      });
      if (Object.keys(map).length > 0) return map;
    }
    const regex = /https:\/\/[^"'\s<>]+?\/(\d{3})(?:[-_][^/.?]*)?\.mp3\?[^"\'\s<>]+/g;
    let m;
    while ((m = regex.exec(text || '')) !== null) {
      const num = parseInt(m[1], 10);
      if (!map[num]) map[num] = m[0].replace(/&amp;/g, '&');
    }
    return map;
  }

  function isSignedUrlFresh(url) {
    if (!url || typeof url !== 'string') return false;
    const mDate = url.match(/[?&]X-Amz-Date=(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/i);
    const mExp = url.match(/[?&]X-Amz-Expires=(\d+)/i);
    if (!mDate || !mExp) return true;
    const signedAtMs = Date.UTC(+mDate[1], +mDate[2] - 1, +mDate[3], +mDate[4], +mDate[5], +mDate[6]);
    const expiresMs = parseInt(mExp[1], 10) * 1000;
    // نعتبر الرابط صالحاً إذا تبقى على انتهاء توقيعه أكثر من 6 ساعات
    return (Date.now() + 6 * 3600 * 1000) < (signedAtMs + expiresMs);
  }

  function midadResourcesUrl(collectionId) {
    return `https://midad.com/collection-resources/${collectionId}`;
  }

  async function fetchMidadFolderFromWeb(folder) {
    const collectionId = MIDAD_COLLECTIONS[folder];
    if (!collectionId) return null;
    const target = midadResourcesUrl(collectionId);
    const endpoints = [
      target,
      'https://api.allorigins.win/raw?url=' + encodeURIComponent(target),
      'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(target),
      'https://r.jina.ai/' + target,
      'https://corsproxy.io/?' + encodeURIComponent(target)
    ];

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!res.ok) continue;
        const text = await res.text();
        const map = extractSurahMapFromText(text);
        const valid = Object.entries(map).filter(([number, src]) => {
          const u = new URL(src);
          return u.origin === 'https://fra1.digitaloceanspaces.com' &&
            u.pathname.includes('/' + collectionId + '/') && Number(number) <= 114 && isSignedUrlFresh(src);
        });
        if (valid.length) return Object.fromEntries(valid);
      } catch { /* ننتقل للوسيط التالي */ } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  const refreshing = new Map();

  function restoreMidadLinks() {
    if (localAudio) return;
    const cached = loadJson(MIDAD_CACHE_KEY, null);
    if (cached?.data && Date.now() - cached.at < MIDAD_CACHE_TTL) {
      window.MIDAD_AUDIO = { ...window.MIDAD_AUDIO, ...cached.data };
    }
  }

  // لا تتصل بخوادم مداد عند فتح المصحف أو عند اختيار قارئ من مصدر آخر.
  async function refreshMidadLinks(folder, force = false) {
    if (localAudio || !MIDAD_COLLECTIONS[folder] || !navigator.onLine) return;
    const current = window.MIDAD_AUDIO?.[folder];
    if (!force && isSignedUrlFresh(current?.[1] || current?.[78] || current?.[114])) return;
    if (refreshing.has(folder)) return refreshing.get(folder);
    const task = fetchMidadFolderFromWeb(folder).then(map => {
      if (!map) return;
      window.MIDAD_AUDIO = { ...window.MIDAD_AUDIO, [folder]: map };
      try {
        localStorage.setItem(MIDAD_CACHE_KEY, JSON.stringify({ at: Date.now(), data: window.MIDAD_AUDIO }));
      } catch (error) {
        console.warn('Could not persist Midad links', error);
      }
    }).finally(() => refreshing.delete(folder));
    refreshing.set(folder, task);
    return task;
  }

  let audioSession = null; // { fallback, startPos, autoplay } للملف الجاري تحميله
  let audioBlobUrl = null;
  let audioLoadToken = 0;
  const startupLimit = 3500;

  // Keep the current pass when a source changes. A removed passage resumes
  // at the following common cue instead of applying a global time ratio.
  function convertGhamdiTime(number, seconds, toGolden) {
    const clock = window.GHAMDI_GOLDEN?.[number]?.[1];
    if (!seconds || !clock) return seconds;
    const ms = seconds*1000;
    if (!Array.isArray(clock)) return Math.max(0, ms + (toGolden ? clock : -clock))/1000;
    for (const [start,end,offset] of clock) {
      const original = toGolden ? ms : ms-offset;
      if (original < start) return (toGolden ? start+offset : start)/1000;
      if (end === null || original < end) return (toGolden ? ms+offset : original)/1000;
    }
    return seconds;
  }

  function watchStartup(session) {
    if (!session || session.started || !session.golden || !session.fallback?.length) return;
    clearTimeout(session.startupTimer);
    session.startupTimer = setTimeout(() => {
      if (session === audioSession && session.autoplay && !session.started &&
          (!dom.audio.paused || session.startPos || session.target)) tryNextSource(session);
    }, session.startupWait);
  }

  function tryNextSource(session) {
    if (!session.fallback?.length) return false;
    const nextUrl = session.fallback.shift();
    clearTimeout(session.startupTimer);
    if (dom.audio.currentTime > 0) session.startPos = app.sync.position();
    if (session.golden) {
      session.startPos = convertGhamdiTime(state.currentSurahNumber, session.startPos, nextUrl===session.golden);
    }
    app.sync.clearTimings();
    session.qdcAlignedUrl = '';
    session.primaryRemote = nextUrl;
    session.started = false;
    if (session.golden) {
      app.ui.updateStatus(nextUrl === session.golden
        ? (state.lang === 'ar' ? 'جارٍ تشغيل الغامدي من المصحف الذهبي' : 'Saad Al-Ghamdi · Golden Quran')
        : (state.lang === 'ar' ? 'جارٍ تشغيل الغامدي من مداد' : 'Saad Al-Ghamdi · Midad'));
    }
    dom.audio.src = nextUrl;
    dom.audio.playbackRate = state.playbackSpeed;
    if (session.autoplay && !session.target && !session.startPos) playAudio();
    return true;
  }

  function playAudio() {
    if (audioSession) audioSession.autoplay = true;
    watchStartup(audioSession);
    dom.audio.play().catch(err => {
      if (err.name === 'NotAllowedError') {
        app.ui.updateStatus('منع المتصفح التشغيل التلقائي، اضغط زر التشغيل للبدء.');
      }
      // بقية الأخطاء (تبديل المصدر أو ملف غير صالح) يعالجها حدث error
    });
  }

  function playSurah(surahNumber, startPos = 0) {
    return loadAudio(surahNumber, startPos, true);
  }

  let sleepTimerIntervalId = null;

  function updateSleepTimerStatusUI() {
    if (!dom.lblSleepTimerStatus) return;
    const isAr = (state.lang === 'ar');
    if (dom.selSleepTimer && dom.selSleepTimer.value !== state.sleepTimerMode) {
      dom.selSleepTimer.value = state.sleepTimerMode;
    }
    if (state.sleepTimerMode === '0') {
      dom.lblSleepTimerStatus.textContent = isAr ? 'مؤقت النوم: متوقف' : 'Sleep timer: Off';
      dom.lblSleepTimerStatus.classList.remove('active');
    } else if (state.sleepTimerMode === 'surah_end') {
      dom.lblSleepTimerStatus.textContent = isAr ? '⏰ سيتوقف الصوت بنهاية السورة الحالية' : '⏰ Will stop after current Surah';
      dom.lblSleepTimerStatus.classList.add('active');
    } else {
      const remMs = Math.max(0, state.sleepTimerEndsAt - Date.now());
      const remSec = Math.ceil(remMs / 1000);
      const mins = Math.floor(remSec / 60);
      const secs = remSec % 60;
      const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      dom.lblSleepTimerStatus.textContent = isAr ? `⏰ مؤقت النوم نشط: متبقٍ ${clock}` : `⏰ Sleep timer: ${clock} left`;
      dom.lblSleepTimerStatus.classList.add('active');
    }
  }

  function setSleepTimer(mode) {
    if (sleepTimerIntervalId) {
      clearInterval(sleepTimerIntervalId);
      sleepTimerIntervalId = null;
    }
    state.sleepTimerMode = String(mode || '0');
    if (state.sleepTimerMode === '0' || state.sleepTimerMode === 'surah_end') {
      state.sleepTimerEndsAt = 0;
      updateSleepTimerStatusUI();
      return;
    }
    const mins = parseInt(state.sleepTimerMode, 10) || 0;
    if (mins <= 0) {
      state.sleepTimerMode = '0';
      state.sleepTimerEndsAt = 0;
      updateSleepTimerStatusUI();
      return;
    }
    state.sleepTimerEndsAt = Date.now() + mins * 60000;
    updateSleepTimerStatusUI();
    sleepTimerIntervalId = setInterval(() => {
      if (state.sleepTimerMode === '0' || state.sleepTimerMode === 'surah_end') {
        clearInterval(sleepTimerIntervalId);
        sleepTimerIntervalId = null;
        return;
      }
      if (Date.now() >= state.sleepTimerEndsAt) {
        setSleepTimer('0');
        if (dom.audio && !dom.audio.paused) dom.audio.pause();
        app.ui.updateStatus(state.lang === 'ar' ? '⏰ انتهى مؤقت النوم — تم إيقاف التلاوة تلقائياً.' : '⏰ Sleep timer finished — playback paused.');
      } else {
        updateSleepTimerStatusUI();
      }
    }, 1000);
  }

  // تحميل تلاوة السورة: النسخة المحفوظة أولاً، ثم QDC المتزامن (إن وجد)، ثم السحابي
  async function loadAudio(surahNumber, startPos = 0, autoplay = true, target = null, changingSource = false) {
    const surah = SURAHS.find(s => s.number === surahNumber);
    if (!surah) return;

    const token = ++audioLoadToken;
    const wasGolden = changingSource && audioSession?.golden && audioSession.primaryRemote === audioSession.golden;
    const startTime = performance.now();
    clearTimeout(audioSession?.startupTimer);
    app.sync.clearTimings();
    if (state.currentSurahNumber) app.mushaf.highlightActiveVerseAndWord(0, 0, 'nearest', state.currentSurahNumber);
    dom.audio.pause();
    audioSession = null;
    const requestedReciter = app.library.getCurrentReciter();
    let reciter = requestedReciter;
    let urls = getAudioUrls(surahNumber, reciter.id);

    // إذا لم تتوفر السورة للقارئ المختار وتم تفعيل التبديل التلقائي
    if (!urls.available && state.unavailableSurahBehavior === 'auto_switch') {
      const altReciter = getAvailableRecitersForSurah(surahNumber)[0];
      if (altReciter) {
        reciter = altReciter;
        state.reciterId = altReciter.id;
        localStorage.setItem('quran_reciter_id', altReciter.id);
        urls = getAudioUrls(surahNumber, reciter.id);
        app.library.syncRecitersAvailabilityBadges();
        app.ui.updateDownloadButtonsLabels();
        updateNowPlayingInfo();
      }
    }

    // للسور (2..77) لدى المنشاوي: نجلب توقيت QDC ورابطه المتزامن بالكلمة إن لم يوجد توقيت محلي جاهز
    let qdcAlignedUrl = '';
    const key = reciter.folder+'_'+String(surahNumber).padStart(3,'0');
    const hasLocalTiming = Boolean(window.QURAN_TIMINGS?.[key] || window.QURAN_TEACHING_INDEX?.[key]);
    if (urls.available && !hasLocalTiming && window.QuranSyncApi && state.preferQdcAudio && state.syncSourceMode === 'auto'
        && window.QuranSyncApi.QDC_RECITERS[reciter.folder]) {
      try {
        const qdcT = await app.sync.resolveTimingForCurrentPlayback(surahNumber, reciter, 0, '', true);
        if (token !== audioLoadToken) return;
        if (qdcT && qdcT.alignedAudioUrl) qdcAlignedUrl = qdcT.alignedAudioUrl;
      } catch (e) {}
    }

    const golden = state.ghamdiSource !== 'midad' && navigator.onLine &&
      window.QuranSyncApi?.goldenUrl?.(reciter.folder, surahNumber);
    const preferGolden = golden && state.ghamdiSource === 'golden';
    if (urls.available && !qdcAlignedUrl && MIDAD_COLLECTIONS[reciter.folder] && !app.downloads.isSurahCached(surahNumber) && !preferGolden) {
      const refresh = refreshMidadLinks(reciter.folder);
      if (golden && !localAudio) {
        let deadline;
        try {
          await Promise.race([refresh, new Promise(resolve => { deadline = setTimeout(resolve, startupLimit); })]);
        } finally { clearTimeout(deadline); }
      } else await refresh;
      if (token !== audioLoadToken) return;
      urls = getAudioUrls(surahNumber, reciter.id);
      if (golden && !localAudio && !isSignedUrlFresh(urls.remote)) urls.remote = '';
    }

    const searchUrls = [urls.local, urls.remote].filter(Boolean);
    const bundled = reciter.folder === 'minshawi' && surahNumber === 1;
    let cachedUrl = qdcAlignedUrl ? await app.downloads.getCachedObjectUrl([urls.local+'?edition=qdc'], qdcAlignedUrl) : null;
    if (token !== audioLoadToken) {
      if (cachedUrl) URL.revokeObjectURL(cachedUrl);
      return;
    }
    if (qdcAlignedUrl && !cachedUrl && !navigator.onLine) {
      qdcAlignedUrl = '';
      app.sync.clearTimings();
    }
    if (urls.available && !qdcAlignedUrl) cachedUrl = await app.downloads.getCachedObjectUrl(searchUrls);
    if (!cachedUrl && bundled && 'caches' in window) {
      const response = await caches.match(urls.local).catch(() => null);
      if (response) cachedUrl = URL.createObjectURL(await response.blob());
    }
    if (token !== audioLoadToken) {
      if (cachedUrl) URL.revokeObjectURL(cachedUrl);
      return;
    }
    if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
    audioBlobUrl = cachedUrl;

    // منع التشغيل الصامت لتلاوات منقولة بالخطأ عند عدم توفر السورة للقارئ المختار
    if (!urls.available) {
      audioSession = null;
      state.currentSurahNumber = null;
      dom.audio.pause();
      dom.audio.removeAttribute('src');
      dom.audio.load();
      setPlaybackState(false);
      updateNowPlayingInfo();
      app.library.renderSurahCards();
      app.mushaf.loadSurahInMushaf(surahNumber);
      const availNames = getAvailableRecitersForSurah(surahNumber).map(app.ui.getReciterDisplayName).join('، ');
      const surahLabel = app.ui.getSurahName(surah);
      const reciterLabel = app.ui.getReciterDisplayName(reciter);
      app.ui.updateStatus(
        state.lang === 'ar'
          ? `لا تتوفر تلاوة صوتية لـ ${surahLabel} بصوت ${reciterLabel} — القراء المتوفرون: ${availNames}`
          : (state.lang === 'fr'
            ? `${surahLabel} non disponible pour ${reciterLabel} — Récitateurs disponibles : ${availNames}`
            : `${surahLabel} audio unavailable for ${reciterLabel} — Available reciters: ${availNames}`)
      );
      return;
    }

    const remoteChain = [qdcAlignedUrl, urls.remote].filter(Boolean);
    if (golden && !cachedUrl) {
      if (preferGolden) remoteChain.unshift(golden);
      else remoteChain.push(golden);
    }
    if (bundled) remoteChain.unshift(urls.local);
    const primarySrc = cachedUrl || (remoteChain.length > 0 ? remoteChain.shift() : urls.local);
    const fallbackChain = cachedUrl ? null : remoteChain;
    if (changingSource && Boolean(wasGolden) !== (primarySrc===golden)) {
      startPos = convertGhamdiTime(surahNumber, startPos, primarySrc===golden);
    }

    state.currentSurahNumber = surahNumber;
    app.mushaf.setFollowPlayback(true);
    audioSession = { fallback: fallbackChain, startPos, autoplay, target, qdcAlignedUrl,
      golden, startupWait: Math.max(0, startupLimit-(performance.now()-startTime)),
      primaryRemote: primarySrc === golden ? golden : qdcAlignedUrl || urls.remote };
    app.stats.resetListenTick();

    dom.audio.preload = 'metadata';
    dom.audio.src = primarySrc;
    dom.audio.playbackRate = state.playbackSpeed;

    if (autoplay) {
      if (!target && !startPos) playAudio();
      else watchStartup(audioSession);
      app.stats.recordSurahPlayStats(surahNumber, reciter.id);
      const name = app.ui.getSurahName(surah);
      const reader = app.ui.getReciterDisplayName(reciter);
      if (reciter !== requestedReciter) {
        const original = app.ui.getReciterDisplayName(requestedReciter);
        app.ui.updateStatus(state.lang === 'ar'
          ? `لا تتوفر نسخة مكرّرة كاملة من ${name} بصوت ${original}. انتقل التشغيل إلى ${reader}.`
          : state.lang === 'fr' ? `${name} indisponible en répétition pour ${original}. Lecture par ${reader}.`
          : `No complete repeat track for ${name} by ${original}. Switched to ${reader}.`);
      } else {
        app.ui.updateStatus(`${state.lang === 'ar' ? 'جاري الاستماع إلى:' : 'Now Playing:'} ${name} — ${reader}`);
      }
    } else {
      setPlaybackState(false);
    }

    updateNowPlayingInfo();
    app.library.renderSurahCards();
    updateMediaSession();
    app.mushaf.loadSurahInMushaf(surahNumber);
    if (autoplay) {
      if (state.autoOpenTextOnPlay) app.mushaf.switchMushafTab('text');
      if (app.ui.isMobileView()) app.ui.switchMobileView('mushaf');
    }
    app.sync.updateSyncStatusUI();
  }

  function getScopedAvailableSurahsForReciter(reciter) {
    const avail = getAvailableSurahNumbers(reciter);
    if (!state.scopeSyncQuickNav || state.viewScopeMode === 'all') return avail;
    const scopeSet = app.library.getScopeSurahsSet();
    const scoped = avail.filter(n => scopeSet.has(n));
    return scoped.length > 0 ? scoped : avail;
  }

  function playPlaylist(surahNumbers, startIndex = 0) {
    if (!surahNumbers || surahNumbers.length === 0) return;
    state.playlist = [...surahNumbers];
    state.playlistIndex = (startIndex >= 0 && startIndex < state.playlist.length) ? startIndex : 0;
    playSurah(state.playlist[state.playlistIndex]);
  }

  function playAll() {
    const reciter = app.library.getCurrentReciter();
    if (state.selectedSurahNumbers.size > 0) {
      const sorted = Array.from(state.selectedSurahNumbers).sort((a, b) => a - b);
      const avail = sorted.filter(n => isReciterSurahAvailable(reciter, n));
      playPlaylist(avail.length > 0 ? avail : sorted, 0);
    } else {
      const allNumbers = getScopedAvailableSurahsForReciter(reciter);
      playPlaylist(allNumbers, 0);
    }
  }

  function togglePlayPause() {
    if (state.currentSurahNumber === null) {
      const first = (state.selectedSurahNumbers.size > 0)
        ? Array.from(state.selectedSurahNumbers)[0]
        : (state.viewSurahNumber || app.library.getScopedSurahsList()[0]?.number || SURAHS[0].number);
      playSurah(first);
      return;
    }

    if (dom.audio.paused) {
      playAudio();
      if (state.autoOpenTextOnPlay) app.mushaf.switchMushafTab('text');
      if (app.ui.isMobileView()) app.ui.switchMobileView('mushaf');
    } else {
      dom.audio.pause();
    }
  }

  function stopAudio() {
    ++audioLoadToken;
    clearTimeout(audioSession?.startupTimer);
    if (audioSession) {
      audioSession.target = null;
      audioSession.startPos = 0;
      audioSession.autoplay = false;
    }
    dom.audio.pause();
    dom.audio.currentTime = 0;
    setPlaybackState(false);
    dom.lblCurrentTime.textContent = '00:00';
    dom.seekSlider.value = 0;
    dom.seekSliderFill.style.width = '0%';
    app.library.renderSurahCards();
  }

  function nextTrack() {
    if (state.playlist.length > 0 && state.playlistIndex >= 0) {
      let nextIndex = state.playlistIndex + 1;
      if (nextIndex >= state.playlist.length) {
        if (state.repeatMode === 2) {
          nextIndex = 0;
        } else {
          stopAudio();
          return;
        }
      }
      state.playlistIndex = nextIndex;
      playSurah(state.playlist[nextIndex]);
    } else {
      const avail = getScopedAvailableSurahsForReciter(app.library.getCurrentReciter());
      if (avail.length === 0) { stopAudio(); return; }
      const current = state.currentSurahNumber || state.viewSurahNumber || 0;
      const idx = avail.indexOf(current);
      let nextIdx = (idx >= 0) ? idx + 1 : avail.findIndex(n => n > current);
      if (nextIdx < 0 || nextIdx >= avail.length) {
        if (state.repeatMode === 2) nextIdx = 0;
        else { stopAudio(); return; }
      }
      playSurah(avail[nextIdx]);
    }
  }

  function prevTrack() {
    if (state.playlist.length > 0 && state.playlistIndex >= 0) {
      let prevIndex = state.playlistIndex - 1;
      if (prevIndex < 0) {
        prevIndex = state.playlist.length - 1;
      }
      state.playlistIndex = prevIndex;
      playSurah(state.playlist[prevIndex]);
    } else {
      const avail = getScopedAvailableSurahsForReciter(app.library.getCurrentReciter());
      if (avail.length === 0) { stopAudio(); return; }
      const current = state.currentSurahNumber || state.viewSurahNumber || 115;
      const idx = avail.indexOf(current);
      let prevIdx = idx - 1;
      if (idx < 0) {
        for (let i = avail.length - 1; i >= 0; i--) {
          if (avail[i] < current) { prevIdx = i; break; }
        }
      }
      if (prevIdx < 0) prevIdx = avail.length - 1;
      playSurah(avail[prevIdx]);
    }
  }

  function onAudioEnded() {
    app.stats.recordCompletionStats();
    localStorage.removeItem('quran_last_session');

    if (state.sleepTimerMode === 'surah_end') {
      setSleepTimer('0');
      stopAudio();
      app.ui.updateStatus(state.lang === 'ar' ? '⏰ انتهى مؤقت النوم عند نهاية السورة.' : '⏰ Sleep timer stopped after Surah.');
      return;
    }

    if (state.repeatMode === 1) {
      dom.audio.currentTime = 0;
      playAudio();
    } else if (state.autoAdvance || state.repeatMode === 2) {
      nextTrack();
    } else {
      stopAudio();
    }
  }

  function onAudioPause() {
    if (dom.audio.paused && !audioSession?.target && !audioSession?.startPos) {
      clearTimeout(audioSession?.startupTimer);
    }
    setPlaybackState(false);
    app.stats.persistProgress();
  }

  function setPlaybackState(isPlaying) {
    state.isPlaying = isPlaying;
    dom.svgPlay.style.display = isPlaying ? 'none' : 'block';
    dom.svgPause.style.display = isPlaying ? 'block' : 'none';
    app.library.renderSurahCards();
  }

  function updateNowPlayingInfo() {
    const surah = SURAHS.find(s => s.number === state.currentSurahNumber);
    const reciter = app.library.getCurrentReciter();

    if (surah) {
      const name = app.ui.getSurahName(surah);
      dom.lblNowPlayingSurah.replaceChildren(
        state.lang === 'ar' ? app.ui.surahTitle(surah.number, name) : name,
        ` (${app.ui.formatAyahCount(surah.ayahs)})`
      );
    } else {
      dom.lblNowPlayingSurah.textContent = app.ui.t('surahDefaultTitle');
    }

    dom.selPlayerReciter.value = String(reciter.id);
  }

  // timeupdate وحده قد يتخطى الكلمات القصيرة، خصوصًا مع تسريع التلاوة.
  let syncFrame = 0;
  function syncAudioPosition() {
    if (!dom.audio.seeking && state.wordSyncActive && state.currentSurahNumber && audioSession) {
      app.sync.syncCurrentWordAndVerse(dom.audio.currentTime, dom.audio.duration);
    }
  }
  function stopSyncClock() {
    cancelAnimationFrame(syncFrame);
    syncFrame = 0;
  }
  function startSyncClock() {
    if (syncFrame) return;
    function tick() {
      syncFrame = 0;
      if (dom.audio.paused || dom.audio.ended) return;
      syncAudioPosition();
      syncFrame = requestAnimationFrame(tick);
    }
    tick();
  }

  function onAudioTimeUpdate() {
    const current = app.sync.position() || 0;
    const duration = dom.audio.duration || 0;

    app.stats.trackListening(current);

    if (dom.seekSlider.dataset.dragging !== 'true') {
      dom.lblCurrentTime.textContent = formatTime(current);
      if (duration > 0) {
        dom.seekSlider.value = (current / duration) * 1000;
        dom.seekSliderFill.style.width = `${(current / duration) * 100}%`;
        dom.lblTotalTime.textContent = formatTime(duration);
      }
    }

    syncAudioPosition();
  }

  async function onAudioLoadedMetadata() {
    const session = audioSession;
    if (!session) return;
    const duration = dom.audio.duration || 0;
    dom.lblTotalTime.textContent = formatTime(duration);

    if (state.currentSurahNumber !== null) {
      const reciter = app.library.getCurrentReciter();
      const number = state.currentSurahNumber;
      const remote = session.primaryRemote;
      if (!session.golden || remote !== session.golden) {
        app.downloads.autoCacheSurahAudio(number, reciter.id, session.qdcAlignedUrl);
      }
      if (session.qdcAlignedUrl && !app.sync.durationMatches(app.sync.getTimingForSurah(number,reciter.folder),duration)) {
        app.sync.clearTimings();
        app.sync.updateSyncStatusUI();
      }
      if (!session.qdcAlignedUrl) {
        await app.sync.resolveTimingForCurrentPlayback(number, reciter, duration, session.primaryRemote);
        if (audioSession !== session || remote !== session.primaryRemote) return;
      }
      if (!session.target && session.startPos > 0) {
        app.sync.seekTo(session.startPos);
        session.startPos = 0;
        if (session.autoplay) playAudio();
      }
      const omissions = app.sync.getTimingForSurah(number,reciter.folder)?.omissions;
      if (omissions && !session.target) {
        const verses=[...new Set(omissions.map(x=>x[0]))].join('، ');
        app.ui.updateStatus(state.lang==='ar' ? 'تنبيه، ينقص هذا التسجيل جزء من الآية '+verses :
          state.lang==='fr' ? 'Passage manquant dans cet enregistrement au verset '+verses :
          'Part of verse '+verses+' is missing from this recording.');
      }
      if (!session.target && session.autoplay && state.wordSyncActive &&
          !app.sync.getTimingForSurah(number,reciter.folder)) {
        app.ui.updateStatus(state.lang === 'ar'
          ? 'التلاوة مستمرة دون تظليل. يمكنك طلب محاذاة التسجيل من إعدادات المزامنة.'
          : state.lang === 'fr' ? 'Lecture sans surlignage. Alignement disponible dans les réglages de synchronisation.'
          : 'Playing without highlighting. Try aligning this recording in sync settings.');
      }
      if (session.target) {
        const {verseNum,wordPos,occurrence} = session.target;
        session.target = null;
        const start = app.sync.getWordStartSeconds(number, verseNum, wordPos, reciter, duration, occurrence);
        if (start === null && !session.startPos) {
          app.ui.updateStatus(state.lang === 'ar' ? 'لم يتوفر توقيت للموضع المطلوب.' : 'Timing unavailable for this position.');
          return;
        }
        app.sync.seekTo(start ?? session.startPos);
        session.startPos = 0;
        if (session.autoplay) playAudio();
        return;
      }
    }

  }

  function onSeekInput() {
    dom.seekSlider.dataset.dragging = 'true';
    const duration = dom.audio.duration || 0;
    if (duration > 0) {
      const targetSec = (dom.seekSlider.value / 1000) * duration;
      dom.lblCurrentTime.textContent = formatTime(targetSec);
      dom.seekSliderFill.style.width = `${(dom.seekSlider.value / 1000) * 100}%`;
    }
  }

  function onSeekChange() {
    dom.seekSlider.dataset.dragging = 'false';
    const duration = dom.audio.duration || 0;
    if (duration > 0) {
      app.sync.seekTo((dom.seekSlider.value / 1000) * duration);
    }
  }

  function onVolumeInput() {
    const vol = parseInt(dom.volumeSlider.value, 10);
    setVolume(vol);
  }

  function setVolume(vol) {
    state.volume = Math.max(0, Math.min(100, vol));
    localStorage.setItem('quran_volume', state.volume);
    dom.audio.volume = state.volume / 100;
    dom.volumeSlider.value = state.volume;
    dom.volumeSliderFill.style.width = `${state.volume}%`;
    dom.lblVolumePercent.textContent = `${state.volume}%`;

    if (state.volume > 0) {
      state.lastNonZeroVolume = state.volume;
      dom.muteIcon.textContent = (state.volume < 40) ? '🔉' : '🔊';
    } else {
      dom.muteIcon.textContent = '🔇';
    }
    dom.btnMute.title = (state.volume > 0) ? app.ui.t('mute') : app.ui.t('unmute');
  }

  function toggleMute() {
    if (state.volume > 0) {
      state.lastNonZeroVolume = state.volume;
      setVolume(0);
    } else {
      setVolume(state.lastNonZeroVolume || 85);
    }
  }

  function cycleRepeatMode() {
    state.repeatMode = (state.repeatMode + 1) % 3;
    localStorage.setItem('quran_repeat_mode', state.repeatMode);
    updateRepeatUI();
  }

  function updateRepeatUI() {
    dom.btnRepeat.classList.toggle('active', state.repeatMode > 0);

    if (state.repeatMode === 1) {
      dom.repeatBadge.style.display = 'flex';
      dom.repeatBadge.textContent = '1';
      dom.btnRepeat.title = app.ui.t('repeatSurah');
    } else if (state.repeatMode === 2) {
      dom.repeatBadge.style.display = 'flex';
      dom.repeatBadge.textContent = '∞';
      dom.btnRepeat.title = app.ui.t('repeatList');
    } else {
      dom.repeatBadge.style.display = 'none';
      dom.btnRepeat.title = app.ui.t('repeatNormal');
    }
  }

  const PLAYBACK_SPEEDS = [0.75, 1.0, 1.25, 1.5];

  function setPlaybackSpeed(speed) {
    state.playbackSpeed = PLAYBACK_SPEEDS.includes(speed) ? speed : 1.0;
    localStorage.setItem('quran_speed', String(state.playbackSpeed));

    dom.audio.playbackRate = state.playbackSpeed;
    const speedText = String(state.playbackSpeed);
    dom.lblSpeed.textContent = `${speedText}×`;
    dom.btnSpeed.title = app.ui.t('speed', speedText);
    dom.selDefaultSpeed.value = String(state.playbackSpeed);
  }

  function cyclePlaybackSpeed() {
    const nextIdx = (PLAYBACK_SPEEDS.indexOf(state.playbackSpeed) + 1) % PLAYBACK_SPEEDS.length;
    setPlaybackSpeed(PLAYBACK_SPEEDS[nextIdx]);
  }

  async function onAudioError() {
    if (!audioSession) return;

    // الملف المحلي غير موجود: نجرّب المصادر السحابية بالترتيب
    if (tryNextSource(audioSession)) return;

    // إذا كان القارئ من مصادر مداد وتعذر التشغيل (انتهاء صلاحية الرابط الموقع)، نجدد الرابط مباشرة من الإنترنت ونعيد المحاولة تلقائياً
    const reciter = app.library.getCurrentReciter();
    const surahNum = state.currentSurahNumber;
    if (!localAudio && reciter && surahNum && MIDAD_COLLECTIONS[reciter.folder] && !audioSession.retriedMidadRefresh) {
      audioSession.retriedMidadRefresh = true;
      app.ui.updateStatus(state.lang === 'ar'
        ? 'جاري تجديد رابط التلاوة تلقائياً من الإنترنت...'
        : (state.lang === 'fr' ? 'Actualisation automatique du lien audio...' : 'Refreshing audio link from the web...'));
      const token = audioLoadToken;
      await refreshMidadLinks(reciter.folder, true);
      if (token !== audioLoadToken) return;
      const freshUrls = getAudioUrls(surahNum, reciter.id);
      if (freshUrls.remote) {
        audioSession.fallback = [freshUrls.remote];
        tryNextSource(audioSession);
        return;
      }
    }

    setPlaybackState(false);
    app.ui.updateStatus(state.lang === 'ar'
      ? 'تعذر تشغيل الملف الصوتي. يرجى التحقق من اتصال الإنترنت.'
      : (state.lang === 'fr' ? 'Impossible de lire le fichier audio.' : 'Could not play audio track.'));
  }

  function formatTime(sec) {
    if (window.QuranUtils) return window.QuranUtils.formatTime(sec);
    if (isNaN(sec) || sec < 0) return '00:00';
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !state.currentSurahNumber) return;

    const surah = SURAHS.find(s => s.number === state.currentSurahNumber);

    navigator.mediaSession.metadata = new MediaMetadata({
      title: app.ui.getSurahName(surah),
      artist: app.ui.getReciterDisplayName(app.library.getCurrentReciter()),
      album: app.ui.t('appTitle'),
      artwork: [{ src: 'icons/icon-512.png?v=3.6.6', sizes: '512x512', type: 'image/png' }]
    });

    navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
    navigator.mediaSession.setActionHandler('stop', () => stopAudio());
  }

  // ==========================================
  // STUDENT VOICE RECORDING
  // ==========================================
  // تشغيل/إيقاف تسجيل الطالب مباشرة (بدون نافذة منبثقة)
  function toggleRecordingPlayback() {
    const el = dom.recordedAudioElement;
    if (!el || !el.src) return;
    if (el.paused) {
      if (!dom.audio.paused) dom.audio.pause();
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }

  async function toggleVoiceRecording() {
    if (!state.isRecording) {
      let stream;
      dom.btnRecordVoice.disabled = true;
      try {
        // إيقاف التلاوة مؤقتاً حتى لا يلتقط الميكروفون صوت الشيخ فيبدو التسجيل وكأنه للشيخ
        if (!dom.audio.paused) {
          dom.audio.pause();
          app.ui.updateStatus('تم إيقاف التلاوة مؤقتاً أثناء التسجيل.');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        const chunks = [];
        const recorder = new MediaRecorder(stream);
        state.mediaRecorder = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          if (state.mediaRecorder !== recorder) return;
          state.mediaRecorder = null;
          const blob = new Blob(chunks, { type: recorder.mimeType });
          state.recordedBlob = blob;
          if (state.recordedBlobUrl) URL.revokeObjectURL(state.recordedBlobUrl);
          state.recordedBlobUrl = URL.createObjectURL(blob);

          dom.recordedAudioElement.src = state.recordedBlobUrl;
          if (dom.btnDownloadRecording) {
            dom.btnDownloadRecording.href = state.recordedBlobUrl;
            dom.btnDownloadRecording.download = 'recitation.' + (blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm');
            dom.btnDownloadRecording.style.display = 'inline-flex';
          }
          dom.btnPlayRecording.style.display = 'inline-flex';
          if (dom.lblPlayRecording) dom.lblPlayRecording.textContent = app.ui.t('playRecord');
          document.dispatchEvent(new CustomEvent('quran:recordingready', { detail: { blob, url: state.recordedBlobUrl } }));
        };

        state.mediaRecorder.start();
        state.isRecording = true;
        state.recordSeconds = 0;
        dom.recordTimer.textContent = '00:00';
        dom.recordTimer.style.display = 'inline-block';
        dom.btnRecordVoice.classList.add('recording');
        dom.lblRecordVoice.textContent = app.ui.t('recordStop');

        state.recordTimerInterval = setInterval(() => {
          state.recordSeconds++;
          dom.recordTimer.textContent = formatTime(state.recordSeconds);
        }, 1000);

      } catch (err) {
        stream?.getTracks().forEach(track => track.stop());
        console.error('Microphone access denied:', err);
        alert('تعذر الوصول إلى الميكروفون. يرجى السماح بالإذن في إعدادات المتصفح.');
      } finally {
        dom.btnRecordVoice.disabled = false;
      }
    } else {
      // Stop recording
      if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
        state.mediaRecorder.stop();
        state.mediaRecorder.stream.getTracks().forEach(track => track.stop());
      }
      clearInterval(state.recordTimerInterval);
      state.isRecording = false;
      dom.recordTimer.style.display = 'none';
      dom.btnRecordVoice.classList.remove('recording');
      dom.lblRecordVoice.textContent = app.ui.t('recordStart');
      app.ui.updateStatus('اكتمل تسجيل التلاوة — يمكنك الاستماع إليه أو تحميله.');
    }
  }

  return {
    restoreMidadLinks, refreshMidadLinks, initAudioPlayer, updateSleepTimerStatusUI, updateNowPlayingInfo,
    loadAudio, playSurah, playAudio, formatTime, getAudioUrls,
    get primaryRemote() { return audioSession?.primaryRemote; }, playAll, setPlaybackSpeed,
    toggleVoiceRecording, toggleRecordingPlayback, togglePlayPause, stopAudio, nextTrack,
    prevTrack, cycleRepeatMode, cyclePlaybackSpeed, toggleMute, setSleepTimer, setVolume
  };
}
