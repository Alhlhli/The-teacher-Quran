'use strict';

function createDownloads(app) {
  const {
    dom, CACHE_NAME, state, RECITERS, getAvailableSurahNumbers, SURAHS, isReciterSurahAvailable
  } = app.model;

  // ==========================================
  // OFFLINE DOWNLOAD MANAGER (CACHE API)
  // ==========================================
  async function checkOfflineCacheStatus() {
    if (!('caches' in window)) {
      dom.lblStorageStatus.textContent = 'الذاكرة غير مدعومة في هذا المتصفح (يلزم فتح الصفحة عبر خادم محلي أو موقع آمن)';
      return;
    }

    try {
      const cache = await caches.open(CACHE_NAME);
      const keys = await cache.keys();
      state.cachedUrls = new Set(keys.map(k => k.url));
      const totalAvailable = RECITERS.reduce((sum, r) => sum + getAvailableSurahNumbers(r).length, 0);
      dom.lblStorageStatus.textContent = app.ui.t('storageStatus', countCachedAudio(), totalAvailable);
    } catch (err) {
      console.warn('Cache error:', err);
    }
  }

  function absoluteUrl(url) {
    if (!url) return '';
    return new URL(url, window.location.href).href;
  }

  function isAudioCached(surahNumber, reciterId) {
    const urls = app.player.getAudioUrls(surahNumber, reciterId);
    if (!urls.available) return false;
    return state.cachedUrls.has(absoluteUrl(urls.local))
      || (state.preferQdcAudio && state.syncSourceMode === 'auto' && state.cachedUrls.has(absoluteUrl(urls.local+'?edition=qdc')))
      || (urls.remote ? state.cachedUrls.has(absoluteUrl(urls.remote)) : false);
  }

  function countCachedAudio() {
    let count = 0;
    RECITERS.forEach(r => getAvailableSurahNumbers(r).forEach(num => {
      if (isAudioCached(num, r.id)) count++;
    }));
    return count;
  }

  // أول نسخة محفوظة من الروابط المعطاة كرابط مؤقت، أو null
  async function getCachedObjectUrl(urls, expectedSource) {
    if (!state.enableBrowserCache || !('caches' in window)) return null;
    try {
      const cache = await caches.open(CACHE_NAME);
      for (const url of urls) {
        const response = await cache.match(url);
        if (!response || (expectedSource && response.headers.get('X-Audio-Source') !== expectedSource)) continue;
        const blob = await response.blob();
        if (blob.size > 0) return URL.createObjectURL(blob);
      }
    } catch (err) {
      console.warn('Cache lookup failed:', err);
    }
    return null;
  }

  async function cacheFile(url, signal, audioKey) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const cache = await caches.open(CACHE_NAME);
    if (audioKey) {
      const blob = await response.blob();
      const head = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
      const mp3 = (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
        || (head[0] === 73 && head[1] === 68 && head[2] === 51);
      if (response.status !== 200 || !mp3) throw new Error('Invalid MP3 response');
      const headers = { 'Content-Type': 'audio/mpeg' };
      if (audioKey.endsWith('?edition=qdc')) headers['X-Audio-Source'] = url;
      await cache.put(audioKey, new Response(blob, {headers}));
    } else {
      await cache.put(url, response);
    }
    state.cachedUrls.add(absoluteUrl(audioKey || url));
  }

  // حفظ تلاوة سورة: الملف المحلي أولاً ثم السحابي (مرة واحدة فقط لتوفير المساحة)
  async function cacheAudioFile(surahNumber, reciterId, signal) {
    if (isAudioCached(surahNumber, reciterId)) return;
    const urls = app.player.getAudioUrls(surahNumber, reciterId);
    const candidates = [urls.remote].filter(Boolean);
    if (urls.local === 'sound/minshawi/001.mp3') candidates.unshift(urls.local);
    let lastErr = null;
    for (const url of candidates) {
      try {
        await cacheFile(url, signal, urls.local);
        return;
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        lastErr = err;
      }
    }
    throw lastErr || new Error('No audio source');
  }

  function isAutoCacheEnabled() {
    return state.enableBrowserCache && state.autoCachePlayed && ('caches' in window);
  }

  async function cacheQdcTrack(surahNumber, reciterId, url, signal) {
    const key = app.player.getAudioUrls(surahNumber, reciterId).local+'?edition=qdc';
    const cache = await caches.open(CACHE_NAME);
    if ((await cache.match(key))?.headers.get('X-Audio-Source') === url) return;
    await cacheFile(url, signal, key);
  }

  async function autoCacheSurahAudio(surahNumber, reciterId, qdcUrl) {
    if (!isAutoCacheEnabled()) return;
    try {
      if (qdcUrl) {
        await cacheQdcTrack(surahNumber, reciterId, qdcUrl);
      } else {
        if (isAudioCached(surahNumber, reciterId)) return;
        await cacheAudioFile(surahNumber, reciterId);
      }
      await checkOfflineCacheStatus();
      app.library.renderSurahCards();
    } catch (err) {
      // تعذر الحفظ التلقائي (مثلاً خادم بلا CORS): لا يؤثر على التشغيل
    }
  }

  // حفظ صورة صفحة مصحف تم عرضها (يتجاهل بصمت المواقع التي لا تدعم CORS مثل islamicbook)
  function cacheRemoteFile(url) {
    if (!url || /islamicbook\.ws/i.test(url)) return;
    if (!isAutoCacheEnabled() || state.cachedUrls.has(absoluteUrl(url))) return;
    cacheFile(url).catch(() => {});
  }

  function isSurahCached(surahNumber) {
    return isAudioCached(surahNumber, state.reciterId);
  }

  function getDlTargetSurahNumbers() {
    const scope = state.dlScope || 'current_view';
    if (scope === 'all_quran') return SURAHS.map(s => s.number);
    if (scope === 'single_juz') return Array.from(app.library.getScopeSurahsSet('single_juz', state.dlSingleJuz)).sort((a, b) => a - b);
    if (scope === 'multi_juz') return Array.from(app.library.getScopeSurahsSet('multi_juz', null, state.dlMultiJuzs)).sort((a, b) => a - b);
    if (scope === 'selected_cards') {
      const sel = Array.from(state.selectedSurahNumbers).sort((a, b) => a - b);
      return sel.length > 0 ? sel : app.library.getScopedSurahsList().map(s => s.number);
    }
    return app.library.getScopedSurahsList().map(s => s.number);
  }

  function getDlTargetReciters() {
    if (state.dlRecitersMode === 'all') return RECITERS;
    if (state.dlRecitersMode === 'custom') {
      const picked = RECITERS.filter(r => state.dlRecitersCustom.has(r.id));
      return picked.length > 0 ? picked : [app.library.getCurrentReciter()];
    }
    return [app.library.getCurrentReciter()];
  }

  function getDlTafsirEditionsList() {
    if (state.dlTafsirScope === 'none') return [];
    if (state.dlTafsirScope === 'core4') return ['muyassar', 'mokhtasar', 'jalalayn', 'saadi'];
    if (state.dlTafsirScope === 'all9') return ['muyassar', 'saadi', 'ibnkathir', 'baghawi', 'qurtubi', 'tabari', 'jalalayn', 'mokhtasar', 'waseet'];
    return [state.tafsirEdition || 'muyassar'];
  }

  function canDownloadTiming(reciter, num) {
    return Boolean(window.QuranSyncApi?.QDC_RECITERS[reciter.folder]) && num >= 2 && num <= 77 && !chapterTimingUrl(reciter,num);
  }

  function chapterTimingUrl(reciter, num) {
    return window.QuranSyncApi?.teachingUrl(reciter.folder+'_'+String(num).padStart(3,'0'));
  }

  async function updateDownloadEstimateUI() {
    if (dom.dlSingleJuzWrap) dom.dlSingleJuzWrap.style.display = (state.dlScope === 'single_juz') ? 'block' : 'none';
    if (dom.dlMultiJuzWrap) dom.dlMultiJuzWrap.style.display = (state.dlScope === 'multi_juz') ? 'block' : 'none';
    if (dom.dlRecitersWrap) dom.dlRecitersWrap.style.display = (state.dlRecitersMode === 'custom') ? 'block' : 'none';

    const surahs = getDlTargetSurahNumbers();
    const reciters = getDlTargetReciters();
    let audioCount = 0;
    let alreadyCached = 0;
    if (state.dlAudio) {
      reciters.forEach(r => {
        surahs.forEach(n => {
          if (isReciterSurahAvailable(r, n)) {
            audioCount++;
            if (isAudioCached(n, r.id)) alreadyCached++;
          }
        });
      });
    }
    const timingsCount = state.dlTimings ? reciters.reduce((total,r)=>total+surahs.filter(n=>canDownloadTiming(r,n) || chapterTimingUrl(r,n)).length,0) : 0;
    const tafsirsCount = surahs.length * getDlTafsirEditionsList().length;
    const infoCount = state.dlInfoApi ? surahs.length : 0;

    if (dom.lblDownloadEstimate) {
      const isAr = (state.lang === 'ar');
      if (isAr) {
        dom.lblDownloadEstimate.textContent =
          `النطاق: ${surahs.length} سورة • ${reciters.length} قارئ | صوت: ${audioCount} (محفوظ: ${alreadyCached}) • توقيتات: ${timingsCount} • تفاسير: ${tafsirsCount} • معلومات: ${infoCount}`;
      } else {
        dom.lblDownloadEstimate.textContent =
          `Scope: ${surahs.length} surahs × ${reciters.length} reciter(s) | Audio: ${audioCount} (${alreadyCached} cached) • Timings: ${timingsCount} • Tafsirs: ${tafsirsCount} • Info: ${infoCount}`;
      }
    }

    if (dom.lblBrowserQuota && navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
        const quotaMb = est.quota ? ((est.quota / (1024 * 1024)).toFixed(0)) : '?';
        dom.lblBrowserQuota.textContent = (state.lang === 'ar')
          ? `المساحة المستخدمة حالياً في المتصفح: ${usedMb} MB من أصل ~${quotaMb} MB متاحة`
          : `Browser storage used: ${usedMb} MB of ~${quotaMb} MB`;
      } catch (e) {}
    }
  }

  function setDownloadBusyUI(isBusy) {
    state.isDownloading = isBusy;
    if (dom.btnCancelDownload) dom.btnCancelDownload.style.display = isBusy ? 'inline-block' : 'none';
    if (dom.btnDownloadCurrentReciter) dom.btnDownloadCurrentReciter.disabled = isBusy;
    if (dom.btnDownloadAllReciters) dom.btnDownloadAllReciters.disabled = isBusy;
    if (dom.btnStartCustomDownload) dom.btnStartCustomDownload.disabled = isBusy;
  }

  async function runDownloadQueue(tasks, concurrency, signal) {
    let completed = 0;
    let failed = 0;
    let nextIdx = 0;
    const total = tasks.length;

    const worker = async () => {
      while (!signal.aborted) {
        const idx = nextIdx++;
        if (idx >= total) break;
        const task = tasks[idx];
        dom.downloadCurrentFile.textContent = app.ui.t('downloading', task.label);
        try {
          await task.run(signal);
        } catch (err) {
          if (err && err.name === 'AbortError') break;
          failed++;
          console.warn('Download task failed:', task.label, err);
        }
        completed++;
        const pct = Math.round((completed / total) * 100);
        dom.downloadProgressBar.style.width = `${pct}%`;
        dom.downloadPercent.textContent = `${pct}%`;
      }
    };

    const workersCount = Math.min(Math.max(1, concurrency || 2), total);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));
    return { completed, failed };
  }

  function buildTasks(audioOnly, reciters) {
    const surahs = audioOnly ? SURAHS.map(s => s.number) : getDlTargetSurahNumbers();
    const tasks = [];
    const pairTiming = state.dlAudio && state.dlTimings && !audioOnly &&
      state.preferQdcAudio && state.syncSourceMode === 'auto';
    if (audioOnly || state.dlAudio || state.dlTimings) {
      for (const r of reciters) for (const n of surahs) {
        const url=chapterTimingUrl(r,n);
        if(!url)continue;
        tasks.push({
          label: `⏱ ${app.ui.getSurahName(SURAHS.find(s=>s.number===n))} (${app.ui.getReciterDisplayName(r)})`,
          run: async signal=>{
            if(await caches.match(url))return;
            const resp=await fetch(url,{signal,headers:{'X-Quran-Download':'essential'}});
            if(!resp.ok)throw new Error('Missing teaching timing');
            const cache=await caches.open(CORE_ASSETS_CACHE_NAME);
            await cache.put(url,resp);
          }
        });
      }
    }
    if (audioOnly || state.dlAudio) {
      reciters.forEach(reciter => {
        surahs.forEach(num => {
          if (!isReciterSurahAvailable(reciter, num)) return;
          if (pairTiming && canDownloadTiming(reciter,num)) return;
          if (state.dlSkipExisting && isAudioCached(num, reciter.id)) return;
          const sObj = SURAHS.find(x => x.number === num);
          tasks.push({
            label: `🎵 ${app.ui.getSurahName(sObj)} (${app.ui.getReciterDisplayName(reciter)})`,
            run: (sig) => cacheAudioFile(num, reciter.id, sig)
          });
        });
      });
    }
    if (audioOnly) return tasks;
    const tafsirEditions = getDlTafsirEditionsList();
    if (state.dlTimings && window.QuranSyncApi) {
      reciters.forEach(reciter => {
        surahs.forEach(num => {
          if (!canDownloadTiming(reciter, num)) return;
          const sObj = SURAHS.find(x => x.number === num);
          tasks.push({
            label: `⏱ ${app.ui.getSurahName(sObj)} (${app.ui.getReciterDisplayName(reciter)})`,
            run: async (signal) => {
              try {
                const timing = await window.QuranSyncApi.fetchQdcWordTiming(reciter.folder, num);
                if (!timing) throw new Error('No complete repeat timing');
                if (pairTiming) await cacheQdcTrack(num,reciter.id,timing.alignedAudioUrl,signal);
              } catch (err) {
                // Preserve teacher audio even if the word-aligned edition is unavailable.
                if (pairTiming && !signal.aborted) await cacheAudioFile(num,reciter.id,signal);
                throw err;
              }
            }
          });
        });
      });
    }

    if (state.dlInfoApi && window.QuranSyncApi) {
      surahs.forEach(num => {
        const sObj = SURAHS.find(x => x.number === num);
        tasks.push({
          label: `ℹ️ ${app.ui.getSurahName(sObj)}`,
          run: () => window.QuranSyncApi.fetchSurahEnrichment(num, state.lang, { forceApi: false })
        });
      });
    }

    if (tafsirEditions.length > 0 && window.QuranSyncApi) {
      tafsirEditions.forEach(edition => {
        surahs.forEach(num => {
          const sObj = SURAHS.find(x => x.number === num);
          tasks.push({
            label: `📚 ${edition} - ${app.ui.getSurahName(sObj)}`,
            run: async () => {
              await app.study.loadTafsirEdition(edition).catch(() => null);
              return window.QuranSyncApi.resolveTafsirSurah(edition, num, { allowApi: true });
            }
          });
        });
      });
    }

    return tasks;
  }

  async function startDownload(audioOnly = false, allReciters = false) {
    if (!('caches' in window)) {
      alert('الذاكرة غير مدعومة في هذا المتصفح');
      return;
    }
    if (state.isDownloading) return;
    state.downloadAbortController = new AbortController();
    const { signal } = state.downloadAbortController;
    setDownloadBusyUI(true);
    try {
      const reciters = audioOnly ? (allReciters ? RECITERS : [app.library.getCurrentReciter()]) : getDlTargetReciters();
      if (audioOnly || state.dlAudio) {
        await Promise.all(reciters.map(r => app.player.refreshMidadLinks(r.folder)));
      }
      const tasks = buildTasks(audioOnly, reciters);
      if (tasks.length === 0) {
        dom.downloadCurrentFile.textContent = state.lang === 'ar' ? 'جميع عناصر النطاق المختار محفوظة مسبقاً ✓' : 'All selected items are already cached ✓';
        dom.downloadProgressBar.style.width = '100%';
        dom.downloadPercent.textContent = '100%';
        return;
      }

      const { failed } = await runDownloadQueue(tasks, state.dlConcurrency, signal);

      if (signal.aborted) dom.downloadCurrentFile.textContent = app.ui.t('downloadCancelled');
      else if (failed > 0) dom.downloadCurrentFile.textContent = app.ui.t('downloadFinishedWithErrors', failed);
      else dom.downloadCurrentFile.textContent = app.ui.t('downloadFinished');

      await checkOfflineCacheStatus();
      await updateDownloadEstimateUI();
      app.library.renderSurahCards();
    } catch (error) {
      console.warn('Download failed', error);
      dom.downloadCurrentFile.textContent = app.ui.t('downloadFinishedWithErrors', 1);
    } finally {
      state.downloadAbortController = null;
      setDownloadBusyUI(false);
    }
  }

  function cancelDownload() {
    if (state.downloadAbortController) {
      state.downloadAbortController.abort();
    }
  }

  async function clearApiCaches() {
    if (!confirm('هل تريد مسح كاش التفاسير ومقاصد السور والتوقيتات المحملة عبر API؟ (لن تُحذف ملفات MP3 المحفوظة)')) return;
    app.sync.clearTimings();
    app.study.clearEnrichment();
    delete dom.tafsirVersesList.dataset.renderKey;
    if (window.QuranSyncApi && window.QuranSyncApi.idbClearStores) {
      await window.QuranSyncApi.idbClearStores();
    }
    app.sync.updateSyncStatusUI();
    app.study.updateTafsirSourceBadge('');
    if (state.viewSurahNumber) app.study.renderSurahInfo(SURAHS.find(s => s.number === state.viewSurahNumber) || SURAHS[0]);
    updateDownloadEstimateUI();
    app.ui.updateStatus(state.lang === 'ar' ? '🧹 تم مسح كاش واجهات API بنجاح.' : '🧹 API caches cleared.');
  }

  function exportSettingsBackup() {
    const payload = { version: '3.6.6', exportedAt: new Date().toISOString(), data: {} };
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('quran_')) payload.data[k] = localStorage.getItem(k);
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teacher-quran-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (dom.lblBackupStatus) dom.lblBackupStatus.textContent = '✅ تم تصدير النسخة الاحتياطية بنجاح.';
  }

  function importSettingsBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const data = parsed && parsed.data;
        if (!data || typeof data !== 'object') throw new Error('Invalid format');
        Object.entries(data).forEach(([k, v]) => {
          if (k.startsWith('quran_') && typeof v === 'string') localStorage.setItem(k, v);
        });
        if (dom.lblBackupStatus) dom.lblBackupStatus.textContent = '✅ تم استيراد النسخة بنجاح — جاري تحديث الواجهة...';
        setTimeout(() => window.location.reload(), 600);
      } catch (e) {
        if (dom.lblBackupStatus) dom.lblBackupStatus.textContent = '❌ ملف النسخة الاحتياطية غير صالح.';
      }
    };
    reader.readAsText(file);
  }

  const CORE_ASSETS_CACHE_NAME = 'quran-qcf4-core-v1';

  function applyWelcomeBannerVisibility() {
    if (dom.welcomeGuideBanner) {
      dom.welcomeGuideBanner.style.display = state.showWelcomeBanner ? 'block' : 'none';
    }
    if (dom.chkShowWelcomeBanner) dom.chkShowWelcomeBanner.checked = Boolean(state.showWelcomeBanner);
    if (dom.chkGuideShowOnStartup) dom.chkGuideShowOnStartup.checked = Boolean(state.showWelcomeBanner);
  }

  function setShowWelcomeBanner(visible) {
    state.showWelcomeBanner = Boolean(visible);
    localStorage.setItem('quran_welcome_dismissed', state.showWelcomeBanner ? 'false' : 'true');
    applyWelcomeBannerVisibility();
  }

  function getEssentialQcf4Urls() {
    const urls = new Set([
      ...app.qcf.urls,
      ...[1, ...Array.from({length:23}, (_, i) => 582 + i)].map(p => './Assets/Fonts/tajweed/p' + p + '.woff2'),
      ...Object.keys(window.QURAN_TEACHING_INDEX || {}).map(window.QuranSyncApi.teachingUrl),
      ...app.study.studyUrls,
      ...SURAHS.map(s => app.library.titleImage(s.number)).filter(Boolean),
      './index.html',
      './manifest.webmanifest?v=3.6.6',
      './icons/mushaf.svg',
      './Assets/Fonts/QCF4_QBSML.woff2',
      './Assets/Fonts/AmiriQuran.ttf',
      './Assets/Fonts/UthmanNaskh.woff2',
      './Assets/Fonts/MeQuran.ttf',
      './icons/icon-32.png?v=3.6.6',
      './icons/icon-192.png?v=3.6.6',
      './icons/icon-512.png?v=3.6.6',
      './icons/icon-maskable-512.png?v=3.6.6'
    ]);
    for (let i = 1; i <= 47; i++) {
      urls.add(`./Assets/Fonts/QCF4_Hafs_${String(i).padStart(2, '0')}_W.woff2`);
    }
    // نقتصر على سكربتات الإقلاع الثابتة دون ملفات التفسير التي أضيفت أثناء الجلسة.
    document.querySelectorAll('link[rel="stylesheet"][href], body > script[src], head > script[defer][src]').forEach(el => {
      const url = new URL(el.href || el.src);
      if (url.origin === location.origin) urls.add(url.href);
    });
    return [...new Set(Array.from(urls, absoluteUrl))];
  }

  // قراءة مفاتيح التخزين دفعة واحدة بدلاً من فتح استجابة لكل ملف عند الإقلاع.
  async function findMissing(urls) {
    const cached = new Set();
    const names = (await caches.keys()).filter(name =>
      name === CORE_ASSETS_CACHE_NAME || /^quran-(shell|runtime)-/.test(name));
    await Promise.all(names.map(async name => {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) cached.add(request.url);
    }));
    return urls.filter(url => !cached.has(url));
  }

  function updateQcf4DownloadUI(cachedCount, totalCount, isDownloadingNow = false, currentLabel = '', failedCount = 0) {
    const pct = totalCount > 0 ? Math.floor((cachedCount / totalCount) * 100) : 0;
    const isComplete = (cachedCount >= totalCount && totalCount > 0 && !isDownloadingNow);
    const isAr = (state.lang === 'ar');
    const isFr = (state.lang === 'fr');

    let statusText;
    if (isDownloadingNow) {
      statusText = isAr ? `جاري تحميل مصحف المدينة والنواة: ${cachedCount} / ${totalCount} (${pct}%)`
        : (isFr ? `Téléchargement Madinah Mushaf : ${cachedCount} / ${totalCount} (${pct}%)`
          : `Downloading Madinah Mushaf & Core: ${cachedCount} / ${totalCount} (${pct}%)`);
    } else if (isComplete) {
      statusText = isAr ? `✅ تم تجهيز جميع الملفات الأساسية ومصحف المدينة (${cachedCount}/${totalCount}) أوفلاين`
        : (isFr ? `✅ Fichiers essentiels & Madinah Mushaf prêts (${cachedCount}/${totalCount})`
          : `✅ All Madinah Mushaf & core assets cached (${cachedCount}/${totalCount})`);
    } else if (failedCount > 0) {
      statusText = isAr ? `تم تخزين ${cachedCount} من ${totalCount} ملفاً (تعذر ${failedCount})`
        : `Cached ${cachedCount}/${totalCount} (${failedCount} failed)`;
    } else {
      statusText = isAr ? `تم تخزين ${cachedCount} من ${totalCount} ملفاً أساسياً وخط مصحف المدينة (${pct}%)`
        : (isFr ? `${cachedCount} / ${totalCount} fichiers Madinah Mushaf en cache (${pct}%)`
          : `Cached ${cachedCount} of ${totalCount} Madinah Mushaf & core files (${pct}%)`);
    }

    const btnText = isDownloadingNow
      ? (isAr ? `⏳ جاري التحميل (${pct}%)...` : `⏳ Downloading (${pct}%)...`)
      : (isComplete
        ? (isAr ? '✅ ملفات مصحف المدينة جاهزة (تحديث)' : '✅ Madinah Mushaf Essentials Ready (Verify)')
        : (isAr ? '📥 تحميل ملفات مصحف المدينة كاملة' : '📥 Download Madinah Mushaf & Core Essentials'));

    if (dom.lblWelcomeQcf4Status) {
      dom.lblWelcomeQcf4Status.textContent = statusText;
      dom.lblWelcomeQcf4Status.classList.toggle('ready', isComplete);
    }
    if (dom.welcomeQcf4ProgressBar) dom.welcomeQcf4ProgressBar.style.width = `${pct}%`;

    if (dom.lblQcf4CacheStatus) dom.lblQcf4CacheStatus.textContent = statusText;
    if (dom.qcf4ProgressBar) dom.qcf4ProgressBar.style.width = `${pct}%`;
    if (dom.qcf4Percent) dom.qcf4Percent.textContent = `${pct}%`;
    if (dom.qcf4CurrentFile && currentLabel) dom.qcf4CurrentFile.textContent = currentLabel;

    if (dom.lblGuideQcf4Status) dom.lblGuideQcf4Status.textContent = statusText;
    if (dom.guideQcf4ProgressBar) dom.guideQcf4ProgressBar.style.width = `${pct}%`;
    if (dom.guideQcf4Percent) dom.guideQcf4Percent.textContent = `${pct}%`;
    if (dom.guideQcf4CurrentFile && currentLabel) dom.guideQcf4CurrentFile.textContent = currentLabel;

    [dom.btnWelcomeDownloadQcf4, dom.btnDownloadQcf4Essentials, dom.btnGuideDownloadQcf4].forEach(btn => {
      if (!btn) return;
      btn.disabled = isDownloadingNow;
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = btnText.replace(/^[^\w\u0600-\u06FF]+\s*/, '');
    });
  }

  async function checkEssentialQcf4Status() {
    if (!('caches' in window)) {
      const msg = state.lang === 'ar' ? 'التخزين المحلي غير مدعوم في هذا المتصفح' : 'Offline cache unsupported in this browser';
      if (dom.lblWelcomeQcf4Status) dom.lblWelcomeQcf4Status.textContent = msg;
      if (dom.lblQcf4CacheStatus) dom.lblQcf4CacheStatus.textContent = msg;
      if (dom.lblGuideQcf4Status) dom.lblGuideQcf4Status.textContent = msg;
      return;
    }
    const urls = getEssentialQcf4Urls();
    try {
      const missing = await findMissing(urls);
      if (!state.isDownloadingQcf4) updateQcf4DownloadUI(urls.length - missing.length, urls.length);
    } catch (error) {
      console.warn('Offline storage unavailable', error);
      updateQcf4DownloadUI(0, urls.length, false, 'تعذر الوصول إلى التخزين المحلي');
    }
  }

  async function downloadEssentialQcf4Files() {
    if (!('caches' in window)) {
      alert('الذاكرة غير مدعومة في هذا المتصفح (يلزم http://localhost أو HTTPS)');
      return;
    }
    if (state.isDownloadingQcf4) return;
    state.isDownloadingQcf4 = true;

    try {
      await cacheEssentials(getEssentialQcf4Urls());
    } catch (error) {
      console.warn('Offline installation failed', error);
      updateQcf4DownloadUI(0, getEssentialQcf4Urls().length, false, 'تعذر الوصول إلى التخزين المحلي');
    } finally {
      state.isDownloadingQcf4 = false;
    }
  }

  async function cacheEssentials(urls) {
    const coreCache = await caches.open(CORE_ASSETS_CACHE_NAME);
    const missing = await findMissing(urls);
    let cachedCount = urls.length - missing.length;
    updateQcf4DownloadUI(cachedCount, urls.length, missing.length > 0, missing.length ? 'جاري بدء التنزيل...' : 'مكتمل بالفعل ✓');
    if (missing.length === 0) {
      updateQcf4DownloadUI(cachedCount, urls.length, false, 'جميع الملفات الأساسية وخطوط مصحف المدينة محملة ✓');
      app.ui.updateStatus('✅ جميع خطوط مصحف المدينة (48 خطاً) والملفات الأساسية مخزنة مسبقاً للعمل بدون إنترنت.');
      return;
    }

    let idx = 0;
    let failed = 0;
    const worker = async () => {
      while (idx < missing.length) {
        const curIdx = idx++;
        const url = missing[curIdx];
        const shortName = url.split('/').pop().split('?')[0] || url;
        try {
          const resp = await fetch(url, { cache: 'reload', headers: { 'X-Quran-Download': 'essential' } });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          await coreCache.put(url, resp);
          cachedCount++;
        } catch (err) {
          failed++;
          console.warn('Essential asset cache failed:', url, err);
        }
        updateQcf4DownloadUI(cachedCount, urls.length, true, shortName, failed);
      }
    };

    await Promise.all(Array.from({ length: Math.min(4, missing.length) }, () => worker()));
    const endLabel = failed > 0 ? `انتهى مع تعذر ${failed} ملف` : 'اكتمل تثبيت ملفات مصحف المدينة بنجاح ✓';
    updateQcf4DownloadUI(cachedCount, urls.length, false, endLabel, failed);
    await checkOfflineCacheStatus();
    await updateDownloadEstimateUI();
    app.ui.updateStatus(failed === 0 ? '✅ تم تثبيت جميع خطوط مصحف المدينة والملفات الأساسية للعمل أوفلاين.' : `تم تخزين ${cachedCount}/${urls.length} مع تعذر ${failed} ملف.`);
  }

  async function clearOfflineCache() {
    if (!('caches' in window)) return;
    if (state.isDownloadingQcf4 || state.isDownloading) {
      app.ui.updateStatus(state.lang === 'ar' ? 'انتظر انتهاء التنزيل قبل مسح الملفات.' : 'Wait for the download to finish before clearing storage.');
      return;
    }
    if (confirm('هل أنت متأكد من رغبتك في حذف جميع التلاوات وملفات مصحف المدينة المحملة لتفريغ المساحة؟')) {
      await caches.delete(CACHE_NAME);
      await caches.delete(CORE_ASSETS_CACHE_NAME);
      state.cachedUrls.clear();
      dom.downloadProgressBar.style.width = '0%';
      dom.downloadPercent.textContent = '0%';
      dom.downloadCurrentFile.textContent = app.ui.t('downloadReady');
      await checkOfflineCacheStatus();
      await checkEssentialQcf4Status();
      await updateDownloadEstimateUI();
      app.library.renderSurahCards();
    }
  }

  return {
    updateDownloadEstimateUI, checkOfflineCacheStatus, checkEssentialQcf4Status,
    applyWelcomeBannerVisibility, isSurahCached, getCachedObjectUrl, cacheRemoteFile,
    autoCacheSurahAudio, setShowWelcomeBanner, downloadEssentialQcf4Files,
    startDownload, cancelDownload, clearApiCaches, clearOfflineCache,
    exportSettingsBackup, importSettingsBackup
  };
}
