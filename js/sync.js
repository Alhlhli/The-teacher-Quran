'use strict';

function createSync(app) {
  const {
    state, dom, SURAHS
  } = app.model;

  // ==========================================
  // WORD-BY-WORD & AYAH AUTOMATIC TIMING & SYNCHRONIZATION
  // ==========================================
  const resolvedTimings = new Map();
  let syncResolveToken = 0;
  let lastSeek = 0;

  const offsetKey = () => 'quran_highlight_ms_' + state.reciterId;
  let offset = 0;
  function bindTimingOffset() {
    const range = document.getElementById('timingOffset');
    const value = document.getElementById('timingValue');
    const label = document.getElementById('timingOffsetLabel');
    const reset = document.getElementById('resetTiming');
    function display() {
      offset = Number(range.value);
      value.textContent = (offset > 0 ? '+' : '') + offset + ' ms';
    }
    function refresh() {
      const reciter = app.library.getCurrentReciter();
      label.textContent = (state.lang === 'ar' ? 'تأخير التظليل • ' : 'Highlight delay • ') + app.ui.getReciterDisplayName(reciter);
      range.value = localStorage.getItem(offsetKey()) || '0';
      display();
    }
    function apply() {
      display();
      syncCurrentWordAndVerse(dom.audio.currentTime, dom.audio.duration);
    }
    range.addEventListener('input', apply);
    range.addEventListener('change', () => localStorage.setItem(offsetKey(), range.value));
    reset.addEventListener('click', () => {
      localStorage.removeItem(offsetKey());
      range.value = '0';
      apply();
    });
    document.addEventListener('quran:reciter', refresh);
    document.getElementById('tabSetAudio').addEventListener('click', refresh);
    refresh();
  }

  // Chromium jumps to the preceding Xing percent and then decodes forward.
  // Keep that anchor for the full run, even after crossing a percent boundary.
  const usesXing = /(?:Chrome|Chromium)\//.test(globalThis.navigator?.userAgent || '');
  function seekTable() {
    if (!usesXing || !state.currentSurahNumber) return null;
    const folder = app.library.getCurrentReciter().folder;
    const key = folder + '_' + String(state.currentSurahNumber).padStart(3, '0');
    const table = window.TEACHING_SEEKS?.[key];
    if (!table || Math.abs(dom.audio.duration * 1000 - table[0]) > 2) return null;
    const timing = getTimingForSurah(state.currentSurahNumber, folder);
    return timing?.source === 'teaching-ctc' && timing.d === table[0] ? table : null;
  }

  let seekShift = 0;
  function noteSeek(seconds) {
    lastSeek = Number.isFinite(seconds) ? seconds : 0;
    const table = lastSeek > 0 && seekTable();
    seekShift = table ? table[2][Math.min(99, Math.floor(lastSeek * 100000 / table[1]))] : 0;
  }

  function position() {
    const { currentTime, duration } = dom.audio;
    if (!seekShift) return currentTime;
    return Math.max(0, Math.min(duration, currentTime + seekShift / 1000));
  }

  function seekTo(seconds) {
    const audio = dom.audio;
    const target = Math.min(audio.duration, Math.max(0, seconds));
    const table = target > 0 && target < audio.duration && seekTable();
    if (!table) {
      audio.currentTime = target;
      return;
    }
    const [, length, shifts] = table;
    const ms = target * 1000;
    let best = 0, error = Infinity;
    // Adjacent entries may overlap or leave a gap. Prefer an exact hit, then
    // the closest reachable point. Avoid changing buckets at a frame boundary.
    for (let i = 0; i < shifts.length; i++) {
      const lo = i ? i * length / 100 + 100 : 0;
      const hi = (i + 1) * length / 100 - 100;
      const candidate = Math.max(lo, Math.min(hi, ms - shifts[i]));
      const delta = Math.abs(candidate + shifts[i] - ms);
      if (delta < error) {
        best = candidate;
        error = delta;
        if (delta < 0.001) break;
      }
    }
    audio.currentTime = best / 1000;
  }

  function playbackMs(timing,seconds) {
    // Chrome maps a seek using the byte rate, then advances at the sample rate.
    // Convert only the uninterrupted part since that seek to the table's clock.
    if (timing.byteDuration===timing.d && timing.byteDuration>0) {
      const frameRatio=417*44100/(16000*1152);
      seconds=lastSeek+(seconds-lastSeek)*frameRatio;
    }
    return Math.round(seconds*1000) + seekShift;
  }

  function setResolvedTiming(surahNumber, reciterFolder, timing) {
    if (!timing) return;
    const padded = String(surahNumber).padStart(3, '0');
    const key = reciterFolder+'_'+padded;
    resolvedTimings.delete(key);
    resolvedTimings.set(key, timing);
    while(resolvedTimings.size>6)resolvedTimings.delete(resolvedTimings.keys().next().value);
  }

  function getTimingForSurah(surahNumber, reciterFolder) {
    const padded = String(surahNumber).padStart(3, '0');
    const key = `${reciterFolder}_${padded}`;
    return resolvedTimings.has(key) ? resolvedTimings.get(key) : window.QURAN_TIMINGS?.[key] || null;
  }

  function updateSyncStatusUI(customTiming = null) {
    const surahNum = state.currentSurahNumber || state.viewSurahNumber || 1;
    const reciter = app.library.getCurrentReciter();
    const tData = customTiming || getTimingForSurah(surahNum, reciter.folder);
    const isAr = (state.lang === 'ar');

    if (dom.lblSyncSourceStatus) {
      let label = isAr ? 'لا يوجد توقيت مطابق محفوظ لهذه التلاوة' : 'No matching timing saved for this recording';
      let isLive = false;
      if (tData && tData.sourceLabel) {
        label = `${isAr ? 'المصدر النشط:' : 'Active:'} ${tData.sourceLabel}`;
        isLive = tData.source !== 'audio-matched';
      } else if (tData) {
        label = isAr ? 'توقيت محلي للتلاوة المكرّرة' : 'Local teaching track timing';
        isLive = true;
      }
      dom.lblSyncSourceStatus.textContent = label;
      dom.lblSyncSourceStatus.classList.toggle('api-live', Boolean(isLive));
    }
    updateQuickSyncButtonLabel();
  }

  function updateQuickSyncButtonLabel() {
    if (!dom.btnQuickSyncMode) return;
    const isAyah = (state.syncGranularity === 'ayah');
    dom.btnQuickSyncMode.classList.toggle('ayah-mode', isAyah);
    if (state.lang === 'en') {
      dom.btnQuickSyncMode.textContent = isAyah ? 'By Ayah' : 'By Word';
    } else if (state.lang === 'fr') {
      dom.btnQuickSyncMode.textContent = isAyah ? 'Par verset' : 'Par mot';
    } else {
      dom.btnQuickSyncMode.textContent = isAyah ? 'بالآية' : 'بالكلمة';
    }
  }

  async function resolveTimingForCurrentPlayback(surahNumber, reciter, durationSec, audioUrl, qdcOnly = false) {
    if (!window.QuranSyncApi) return null;
    const token = ++syncResolveToken;
    const key = `${reciter.folder}_${String(surahNumber).padStart(3, '0')}`;
    const local = window.QURAN_TIMINGS?.[key];
    const golden = audioUrl && audioUrl === window.QuranSyncApi.goldenUrl?.(reciter.folder,surahNumber);
    if (golden) resolvedTimings.set(key,null);
    if (!golden && local && !durationMatches(local,durationSec) && !window.QURAN_TEACHING_INDEX?.[key]) {
      resolvedTimings.set(key,null);
      updateSyncStatusUI();
      return null;
    }
    const autoAlign = !local && !qdcOnly && state.wordSyncActive && state.syncSourceMode==='auto';
    if (autoAlign && dom.lblSyncSourceStatus) {
      dom.lblSyncSourceStatus.textContent = state.lang==='ar' ? 'جارٍ فحص توقيت التسجيل المكرّر…' : 'Checking repeat timing…';
    }
    try {
      const timing = await window.QuranSyncApi.resolveTimingForSurah(surahNumber, reciter.folder, {
        sourceMode: state.syncSourceMode,
        preferQdcReciter: qdcOnly,
        qdcOnly,
        audioDurationMs: durationSec > 1 ? Math.round(durationSec * 1000) : 0,
        audioUrl: audioUrl || '',
        autoAlign
      });
      if (token !== syncResolveToken || reciter.id !== state.reciterId) return null;
      if (timing) {
        setResolvedTiming(surahNumber, reciter.folder, timing);
        updateSyncStatusUI(timing);
      } else updateSyncStatusUI();
      return timing;
    } catch (e) {
      if (token === syncResolveToken) updateSyncStatusUI();
      return null;
    }
  }

  // A different introduction or a different number of repeats cannot be fixed by stretching time.
  function durationMatches(timing, seconds) {
    if (!timing) return false;
    return !Number.isFinite(seconds) || seconds <= 0 || Math.abs(seconds*1000-timing.d) <= 1500;
  }

  // Resolve from the audio clock even when the user is reading a different page.
  function playbackTarget(seconds, duration) {
    const timing = getTimingForSurah(state.currentSurahNumber, app.library.getCurrentReciter().folder);
    if (!timing?.ts || !durationMatches(timing, duration)) return null;
    const ms = playbackMs(timing, seconds);
    const row = timing.ts.findLast(item => item.f <= ms);
    if (!row) return null;
    if (!row.s?.length) return { verseNum: Number(row.vk.split(':')[1]), wordPos: 1 };
    const wordPos = row.s.findLast(word => word[1] <= ms)?.[0] || row.s[0]?.[0] || 1;
    const occurrence = occurrences(timing, row.vk, wordPos).filter(word => word[1] <= ms).length;
    return { verseNum: Number(row.vk.split(':')[1]), wordPos, occurrence };
  }

  function occurrences(timing, key, pos) {
    return timing.ts.filter(row => row.vk === key).flatMap(row => row.s.filter(word => word[0] === pos));
  }

  // موضع بداية كلمة (بالثواني) عند قارئ معين؛ null إن لم تتوفر بيانات التوقيت
  function getWordStartSeconds(surahNum, verseNum, wordPos, reciter, audioDurationSec, occurrence = 1) {
    const timing = getTimingForSurah(surahNum, reciter.folder);
    if (!timing?.ts || !durationMatches(timing,audioDurationSec)) return null;

    const verseKey = `${surahNum}:${verseNum}`;
    if (timing.omissions?.some(([v,a,b])=>v===verseNum && wordPos>=a && wordPos<=b)) return null;
    if (wordPos > 1 && timing.source === 'teacher-ayah') wordPos = 1;
    if (occurrence > 1) {
      const matches = occurrences(timing, verseKey, wordPos);
      if (matches.length) return matches[Math.min(matches.length, occurrence) - 1][1] / 1000;
    }
    if (wordPos > 1) {
      for (const item of timing.ts) {
        if (item.vk !== verseKey) continue;
        const segment = item.s?.find(word => word[0] === wordPos);
        if (segment) return segment[1] / 1000;
      }
    }
    let startMs = -1;
    let previousEndMs = 0;
    for (const item of timing.ts) {
      if (item.vk === verseKey) {
        // تجاهل الشظايا الخاطئة القصيرة جداً في بداية التلاوة (مثل < 500ms قبل بدء الآية الأولى)
        if (verseNum > 1 && previousEndMs === 0 && (item.t - item.f) < 300) continue;
        const segs = item.s || [];
        const seg = segs.find(s => s[0] === wordPos);
        if (seg) {
          startMs = seg[1];
        } else if (wordPos === 1 || segs.length === 0 || segs[0][0] > wordPos) {
          startMs = item.f;
        } else {
          const prevSeg = [...segs].reverse().find(s => s[0] < wordPos);
          startMs = prevSeg ? prevSeg[2] : item.f;
        }
        break;
      } else if (parseInt(item.vk.split(':')[1], 10) < verseNum) {
        previousEndMs = Math.max(previousEndMs, item.t);
      }
    }
    if (startMs < 0) return null;

    return (startMs / 1000);
  }

  // التعامل الموحد مع النقر على الكلمة حسب اختيار المستخدم في الإعدادات
  function handleWordClick(surahNum, verseNum, wordPos) {
    const action = state.wordClickAction || 'seek';
    if (action === 'copy') {
      const sObj = SURAHS.find(x => x.number === surahNum);
      const vObj = sObj && sObj.verses && sObj.verses.find(v => v.num === verseNum);
      const txt = vObj ? vObj.text : '';
      app.mushaf.highlightActiveVerseAndWord(verseNum, wordPos, 'nearest', surahNum);
      if (txt && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(`${txt} ﴿${verseNum}﴾ [${sObj.nameAr}]`).catch(() => {});
      }
      app.ui.updateStatus(state.lang === 'ar' ? `📋 تم نسخ الآية ${verseNum} من سورة ${sObj ? sObj.nameAr : surahNum}` : `📋 Copied Ayah ${surahNum}:${verseNum}`);
      return;
    }
    if (action === 'tafsir') {
      if (state.viewSurahNumber !== surahNum) app.mushaf.loadSurahInMushaf(surahNum);
      app.mushaf.highlightActiveVerseAndWord(verseNum, 0, 'center', surahNum);
      app.mushaf.openVerseInTab('tafsir', verseNum);
      return;
    }
    seekToWord(verseNum, wordPos, surahNum);
  }

  // الانتقال الصوتي إلى كلمة (يدعم كلمات السور المجاورة المعروضة في الصفحة نفسها)
  function seekToWord(verseNum, wordPos, surahNumOverride) {
    const surahNum = surahNumOverride || state.viewSurahNumber;
    if (!surahNum) return;
    if (!SURAHS.some(s => s.number === surahNum)) {
      app.mushaf.highlightActiveVerseAndWord(verseNum, wordPos, 'nearest', surahNum, true);
      return;
    }

    app.mushaf.setFollowPlayback(true);

    const isSameAudio = (state.currentSurahNumber === surahNum) && (state.viewSurahNumber === surahNum);
    const reciter = app.library.getCurrentReciter();
    const wordStart = getWordStartSeconds(surahNum, verseNum, wordPos, reciter, isSameAudio ? dom.audio.duration : 0);
    const timing = getTimingForSurah(surahNum, reciter.folder);
    if (wordStart === null && (timing || (isSameAudio && dom.audio.duration > 0))) {
      app.ui.updateStatus(state.lang === 'ar' ? 'لا يتوفر توقيت لهذا الموضع في هذا التسجيل.'
        : state.lang === 'fr' ? 'Aucun repère pour ce passage dans cet enregistrement.'
        : 'This recording has no timing for this position.');
      return;
    }
    if (!isSameAudio || wordStart === null) {
      app.player.loadAudio(surahNum, 0, true, {verseNum,wordPos});
      return;
    }

    const highlightWord = timing?.source === 'teacher-ayah' || state.syncGranularity === 'ayah' ? 0 : wordPos;
    app.mushaf.highlightActiveVerseAndWord(verseNum, highlightWord, 'nearest', surahNum);
    seekTo(wordStart);
    if (dom.audio.paused) app.player.playAudio();
  }

  function seekToVerse(verseNum, surahNumOverride) {
    // A verse may begin partway through in a damaged source. Seek the first audible word.
    seekToWord(verseNum, 0, surahNumOverride);
  }

  function syncCurrentWordAndVerse(currentSec, totalSec) {
    if (!state.wordSyncActive || !state.followPlayback) return;
    if (!state.currentSurahNumber || state.viewSurahNumber !== state.currentSurahNumber) return;

    const folder = app.library.getCurrentReciter().folder;
    const timing = getTimingForSurah(state.currentSurahNumber, folder);
    if (!timing?.ts?.length || !durationMatches(timing,totalSec)) {
      if (state.activeVerse) app.mushaf.highlightActiveVerseAndWord(0,0,'nearest',state.currentSurahNumber);
      return;
    }

    // Abbad and Ghamdi's reviewed CTC tables lead isolated speech onsets by a median 40 ms.
    // Only change the display clock, never the seek point or stored timestamps.
    const reviewed = timing.source === 'teaching-ctc' || (timing.source === 'golden-231' && timing.reviewed);
    const correction = reviewed && (folder === 'abbad' || folder === 'ghamdi') ? 40 : 0;
    const clock = playbackMs(timing, currentSec);
    const delay = correction + offset;
    const seek = Math.round(lastSeek * 1000) + seekShift;
    const currentMs = clock >= seek ? Math.max(seek, clock - delay) : clock - delay;
    let left = 0, right = timing.ts.length;
    while (left<right) {
      const mid = (left+right) >>> 1;
      if (timing.ts[mid].f<=currentMs) left=mid+1;
      else right=mid;
    }
    const matchedItem = timing.ts[left-1];
    if (!matchedItem) {
      app.mushaf.highlightActiveVerseAndWord(0, 0, 'nearest', state.currentSurahNumber);
      return;
    }

    const verseNum = parseInt(matchedItem.vk.split(':')[1], 10);
    let wordPos = 0;
    if (state.syncGranularity !== 'ayah') {
      for (const seg of (matchedItem.s || [])) {
        if (seg[1] > currentMs) break;
        // A pause holds the last spoken word until the next onset.
        wordPos = seg[0];
      }
    }

    app.mushaf.highlightActiveVerseAndWord(verseNum, wordPos, 'nearest', state.currentSurahNumber);
  }

  async function runQudAlignmentForCurrentSurah() {
    if (!window.QuranSyncApi) return;
    const surahNum = state.currentSurahNumber || state.viewSurahNumber || 1;
    const reciter = app.library.getCurrentReciter();
    const urls = app.player.getAudioUrls(surahNum, reciter.id);
    const audioUrl = app.player.primaryRemote || urls.remote;
    if (!audioUrl || !urls.available) {
      app.ui.updateStatus('لا يوجد رابط صوتي مباشر لهذه السورة لتشغيل محاذاة QUD AI.');
      return;
    }

    if ((audioUrl.startsWith('api/midad/') || audioUrl.includes('media.midad.com/')) &&
        !confirm(state.lang==='ar' ? 'هل تريد إرسال ملف التلاوة التعليمي العام من مداد إلى QUD لتوقيت الترديد؟ لن يُرسل تسجيل الميكروفون.' : 'Send this public teaching MP3 from Midad to QUD for timing? Your microphone is excluded.')) return;
    const token = syncResolveToken;
    if (dom.btnRunQudAlign) dom.btnRunQudAlign.disabled = true;
    if (dom.lblSyncSourceStatus) dom.lblSyncSourceStatus.textContent = '⏳ جاري المحاذاة عبر QUD Universal Aligner AI...';
    try {
      const durationMs = dom.audio && dom.audio.duration > 1 ? Math.round(dom.audio.duration * 1000) : 0;
      const timing = await window.QuranSyncApi.runQudAiAlignment(surahNum, reciter.folder, audioUrl, durationMs);
      if (token !== syncResolveToken || reciter.id !== state.reciterId || surahNum !== (state.currentSurahNumber || state.viewSurahNumber || 1)) return;
      if (timing) {
        ++syncResolveToken;
        setResolvedTiming(surahNum, reciter.folder, timing);
        updateSyncStatusUI(timing);
        app.ui.updateStatus(`🤖 تمت محاذاة سورة ${SURAHS.find(s => s.number === surahNum)?.nameAr || surahNum} بنجاح عبر QUD AI (${timing.ts.length} مقطع)`);
      }
    } catch (err) {
      if (token !== syncResolveToken) return;
      console.warn('QUD AI Alignment error:', err);
      updateSyncStatusUI();
      app.ui.updateStatus(`تعذرت المحاذاة السحابية عبر QUD AI حالياً (${err.message}). سيبقى التوقيت السابق إن توفر.`);
    } finally {
      if (dom.btnRunQudAlign) dom.btnRunQudAlign.disabled = false;
    }
  }

  return {
    bindTimingOffset, updateSyncStatusUI, seekToWord, seekToVerse, updateQuickSyncButtonLabel, getWordStartSeconds,
    handleWordClick, syncCurrentWordAndVerse, resolveTimingForCurrentPlayback,
    getTimingForSurah, durationMatches, playbackMs, playbackTarget, position, seekTo, noteSeek, clearTimings: () => { noteSeek(0); ++syncResolveToken; resolvedTimings.clear(); }, runQudAlignmentForCurrentSurah
  };
}
