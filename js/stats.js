'use strict';

function createStats(app) {
  const {
    state, dom, loadJson, SURAHS, RECITERS, createEmptyStats
  } = app.model;

  let lastListenTick = null; // آخر موضع تشغيل محسوب في وقت الاستماع
  let lastPersistAt = 0;
  const number = new Intl.NumberFormat('ar');
  const percent = new Intl.NumberFormat('ar', { style: 'percent', maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat('ar', { calendar: 'gregory', dateStyle: 'medium' });

  function resetListenTick() {
    lastListenTick = null;
  }

  // تجميع وقت الاستماع الفعلي (يتجاهل القفزات الكبيرة عند التقديم والتأخير)
  function trackListening(currentSec) {
    if (!state.isPlaying || state.currentSurahNumber === null) {
      lastListenTick = null;
      return;
    }
    if (lastListenTick !== null) {
      const delta = currentSec - lastListenTick;
      if (delta > 0 && delta < 2) {
        const surahNum = state.currentSurahNumber;
        state.stats.totalSeconds += delta;
        state.stats.surahSeconds[surahNum] = (state.stats.surahSeconds[surahNum] || 0) + delta;
      }
    }
    lastListenTick = currentSec;

    const now = Date.now();
    if (now - lastPersistAt > 5000) {
      lastPersistAt = now;
      persistProgress();
    }
  }

  // ==========================================
  // SESSION RESUME & STATS
  // ==========================================
  function saveStats() {
    localStorage.setItem('quran_listening_stats', JSON.stringify(state.stats));
  }

  function saveSessionCheckpoint(surahNumber, reciterId, timeSec) {
    localStorage.setItem('quran_last_session', JSON.stringify({
      surahNumber,
      reciterId,
      timeSec: Math.floor(timeSec),
      timestamp: Date.now()
    }));
  }

  // حفظ الإحصائيات وموضع الاستماع الأخير
  function persistProgress() {
    saveStats();

    const current = dom.audio.currentTime || 0;
    if (state.autoResume && state.currentSurahNumber !== null && current > 2 && !dom.audio.ended) {
      saveSessionCheckpoint(state.currentSurahNumber, state.reciterId, current);
    }
  }

  function checkSessionResume() {
    if (!state.autoResume) return;

    const session = loadJson('quran_last_session', null);
    if (!session || !(session.timeSec > 5)) return;

    const surah = SURAHS.find(s => s.number === session.surahNumber);
    const reciter = RECITERS.find(r => r.id === session.reciterId);
    if (!surah || !reciter) return;

    dom.lblResumeText.textContent = `متابعة الاستماع لسورة ${surah.nameAr} بصوت ${reciter.nameArShort} من الدقيقة ${app.player.formatTime(session.timeSec)}؟`;
    dom.sessionResumeBanner.style.display = 'flex';

    // يظهر شريط المتابعة 5 ثوانٍ ثم يختفي تلقائياً
    const hideTimer = setTimeout(() => {
      dom.sessionResumeBanner.style.display = 'none';
    }, 5000);

    dom.btnResumePlay.onclick = () => {
      clearTimeout(hideTimer);
      dom.sessionResumeBanner.style.display = 'none';
      app.library.selectReciter(reciter.id);
      app.player.playSurah(surah.number, session.timeSec);
    };

    dom.btnResumeDismiss.onclick = () => {
      clearTimeout(hideTimer);
      dom.sessionResumeBanner.style.display = 'none';
      localStorage.removeItem('quran_last_session');
    };
  }

  function recordSurahPlayStats(surahNumber, reciterId) {
    state.stats.surahPlays[surahNumber] = (state.stats.surahPlays[surahNumber] || 0) + 1;
    state.stats.reciterPlays[reciterId] = (state.stats.reciterPlays[reciterId] || 0) + 1;
    state.stats.lastPlayed[surahNumber] = Date.now();
    saveStats();
  }

  function recordCompletionStats() {
    state.stats.completedSurahs = (state.stats.completedSurahs || 0) + 1;
    saveStats();
  }

  function getSurahRows() {
    return SURAHS.map(surah => ({
      number: surah.number,
      name: surah.nameAr,
      plays: state.stats.surahPlays[surah.number] || 0,
      seconds: state.stats.surahSeconds[surah.number] || 0,
      lastPlayed: state.stats.lastPlayed[surah.number] || 0
    }));
  }

  function formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const clock = app.player.formatTime(seconds % 3600);
    return hours ? `${hours}:${clock}` : clock;
  }

  function createTableRow(values) {
    const row = document.createElement('tr');
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.scope = 'row';
      cell.textContent = value;
      row.appendChild(cell);
    });
    return row;
  }

  function renderSurahTable() {
    const rows = getSurahRows();
    const sort = dom.statsSurahSort.value;
    if (sort !== 'number') rows.sort((a, b) => b[sort] - a[sort] || a.number - b.number);
    dom.statsTableBody.replaceChildren(...rows.map(row => createTableRow([
      `${number.format(row.number)}. ${row.name}`,
      number.format(row.plays),
      row.seconds ? formatDuration(row.seconds) : '—',
      row.lastPlayed && row.lastPlayed <= 8.64e15 ? date.format(row.lastPlayed) : '—'
    ])));
  }

  function renderChart(container, rows, metric, formatValue, emptyText) {
    if (!rows.length) {
      const item = document.createElement('li');
      item.className = 'stats-chart-empty';
      item.textContent = emptyText;
      container.replaceChildren(item);
      return;
    }

    const max = rows[0][metric];
    const items = rows.slice(0, 5).map(row => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = row.name;
      const value = document.createElement('bdi');
      value.className = 'stats-chart-value';
      value.textContent = formatValue(row[metric]);
      const track = document.createElement('span');
      track.className = 'stats-chart-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.style.inlineSize = `${100 * (row[metric] / max)}%`;
      track.appendChild(fill);
      item.append(label, value, track);
      return item;
    });
    container.replaceChildren(...items);
  }

  function openStatsModal() {
    const surahs = getSurahRows();
    const surahsByDuration = surahs.filter(row => row.seconds > 0).sort((a, b) => b.seconds - a.seconds);
    const topSurah = surahs.reduce((top, row) => row.plays > top.plays ? row : top, { plays: 0 });
    const reciters = RECITERS.map(reciter => ({
      name: reciter.nameArShort,
      plays: state.stats.reciterPlays[reciter.id] || 0
    })).filter(row => row.plays > 0).sort((a, b) => b.plays - a.plays);
    const topReciter = reciters[0];
    const totalReciterPlays = reciters.reduce((total, row) => total + row.plays, 0);

    dom.statTotalMinutes.textContent = `${number.format(Math.round(state.stats.totalSeconds / 60))} دقيقة`;
    dom.statCompletedCount.textContent = number.format(state.stats.completedSurahs);
    dom.statTopSurah.textContent = topSurah.plays ? `${topSurah.name} (${number.format(topSurah.plays)})` : '—';
    dom.statTopReciter.textContent = topReciter ? `${topReciter.name} (${number.format(topReciter.plays)})` : '—';

    renderChart(dom.statsSurahChart, surahsByDuration, 'seconds', formatDuration, 'لم تُسجَّل مدة استماع بعد.');
    renderChart(dom.statsReciterChart, reciters, 'plays', value => number.format(value), 'لم تُسجَّل عمليات تشغيل بعد.');
    renderSurahTable();
    dom.statsReciterTableBody.replaceChildren(...reciters.map(row => createTableRow([
      row.name, number.format(row.plays), percent.format(row.plays / totalReciterPlays)
    ])));
    if (!reciters.length) {
      const row = dom.statsReciterTableBody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 3;
      cell.className = 'stats-chart-empty';
      cell.textContent = 'يظهر القرّاء هنا بعد بدء التشغيل.';
    }

    app.ui.openModal('statsModal');
  }

  function resetStats() {
    if (confirm('هل أنت متأكد من تصفير سجل إحصائيات الاستماع بالكامل؟')) {
      state.stats = createEmptyStats();
      resetListenTick();
      saveStats();
      openStatsModal();
    }
  }

  return {
    checkSessionResume, recordSurahPlayStats, recordCompletionStats, persistProgress,
    resetListenTick, trackListening, openStatsModal, renderSurahTable, resetStats
  };
}
