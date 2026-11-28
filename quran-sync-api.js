/**
 * Quran Auto-Sync & Open API Enrichment Engine
 * - IndexedDB persistent cache (timings, tafsirs, chapter info/maqasid)
 * - Word & Ayah timing auto-discovery:
 *   1) Local precomputed window.QURAN_TIMINGS (Surahs 1, 78..114 for all 9 reciters)
 *   2) Quran.com QDC Word-by-Word Segments API (Minshawi Kids-Repeat #168, Husary Muallim #12, 114 surahs)
 *   3) MP3Quran v3 ayat_timing API (#30 Ghamdi, #50 Abdulbari, #81 Abbad, #120 Warsh, #112/#118/#133/#243)
 *   4) QUD Universal Aligner AI API (https://github.com/QUD-Technologies/quranic-universal-audio)
 *   5) Client-side Phonetic + Web Audio Pause/VAD Aligner fallback (114 surahs, Ayah & Word sync)
 * - Auto API enrichment for Tafsir (spa5k/tafsir_api & Quran.com v4) & Maqasid/Info (Quran.com, Albitaqat, Quranpedia)
 */
(function () {
  'use strict';

  const DB_NAME = 'quran_auto_api_v1';
  const DB_VERSION = 1;
  const STORES = ['timings', 'tafsirs', 'enrichment', 'meta'];
  const memStore = new Map();
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          STORES.forEach(name => {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
          });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function idbGet(storeName, key) {
    const memKey = `${storeName}:${key}`;
    if (memStore.has(memKey)) return memStore.get(memKey);
    const db = await openDb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => {
          if (req.result !== undefined) memStore.set(memKey, req.result);
          resolve(req.result !== undefined ? req.result : null);
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function idbSet(storeName, key, val) {
    memStore.set(`${storeName}:${key}`, val);
    const db = await openDb();
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function idbClearStores(storeNames) {
    const targets = storeNames || STORES;
    for (const k of Array.from(memStore.keys())) {
      const store = k.split(':')[0];
      if (targets.includes(store)) memStore.delete(k);
    }
    const db = await openDb();
    if (!db) return;
    await Promise.all(targets.map(name => new Promise(resolve => {
      try {
        const tx = db.transaction(name, 'readwrite');
        tx.objectStore(name).clear();
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      } catch (e) { resolve(); }
    })));
  }

  // ==========================================
  // Text & Symbol Helpers
  // ==========================================
  function cleanPuaText(s) {
    if (!s) return '';
    return String(s)
      .replace(/\uF05D/g, ' ﴿')
      .replace(/\uF05B/g, '﴾ ')
      .replace(/\uF072/g, ' ﷺ ')
      .replace(/\uF074/g, ' رضي الله عنه ')
      .replace(/\uF075/g, ' عليه السلام ')
      .replace(/\uF049/g, ' سبحانه وتعالى ')
      .replace(/\uF079/g, ' رضي الله عنهم ')
      .replace(/\uF055/g, ' عز وجل ')
      .replace(/\uF059/g, '')
      .replace(/[\uE000-\uF8FF]/g, ' ')
      .replace(/\s+([،.:؛؟!﴾])/g, '$1')
      .replace(/([﴿])\s+/g, '$1')
      .replace(/[ \t\u00A0]+/g, ' ')
      .trim();
  }

  function stripHtml(html) {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html);
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
  }

  // ==========================================
  // 1. TAFSIR AUTO-API ENGINE
  // ==========================================
  const TAFSIR_API_MAP = {
    muyassar: {
      qcId: 16,
      spaSlug: 'ar-tafsir-muyassar',
      preferQc: true,
      labelAr: 'التفسير الميسر (مجمع الملك فهد)'
    },
    saadi: {
      qcId: 91,
      spaSlug: 'ar-tafsir-as-saadi',
      preferQc: false,
      labelAr: 'تفسير السعدي'
    },
    ibnkathir: {
      qcId: 14,
      spaSlug: 'ar-tafsir-ibn-kathir',
      preferQc: false,
      labelAr: 'تفسير ابن كثير'
    },
    baghawi: {
      qcId: 94,
      spaSlug: 'ar-tafsir-al-baghawi',
      preferQc: false,
      labelAr: 'تفسير البغوي'
    },
    qurtubi: {
      qcId: 90,
      spaSlug: 'ar-tafseer-al-qurtubi',
      preferQc: false,
      labelAr: 'تفسير القرطبي'
    },
    tabari: {
      qcId: 15,
      spaSlug: 'ar-tafsir-al-tabari',
      preferQc: false,
      labelAr: 'تفسير الطبري'
    },
    jalalayn: {
      qcId: null,
      spaSlug: 'ar-tafsir-al-jalalayn',
      preferQc: false,
      labelAr: 'تفسير الجلالين'
    },
    mokhtasar: {
      qcId: null,
      spaSlug: 'ar-tafsir-al-mukhtasar',
      preferQc: false,
      labelAr: 'المختصر في تفسير القرآن الكريم'
    },
    waseet: {
      qcId: 93,
      spaSlug: 'ar-tafsir-al-wasit',
      preferQc: false,
      labelAr: 'التفسير الوسيط (طنطاوي)'
    },
    tadabbur: {
      qcId: null,
      spaSlug: 'tadabbur-wa-amal',
      preferQc: false,
      apiOnly: true,
      labelAr: 'الوقفات التدبرية والعمل'
    },
    tahrir: {
      qcId: null,
      spaSlug: 'ar-tafseer-tahrir-al-tanwir',
      preferQc: false,
      apiOnly: true,
      labelAr: 'التحرير والتنوير (ابن عاشور)'
    },
    gharib: {
      qcId: null,
      spaSlug: 'asseraj-fi-bayan-gharib-alquran',
      preferQc: false,
      apiOnly: true,
      labelAr: 'السراج في بيان غريب القرآن'
    }
  };

  function compactConsecutiveTafsir(map) {
    const nums = Object.keys(map).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    const out = {};
    let groupStart = null;
    let prevText = null;
    nums.forEach(num => {
      const txt = map[num];
      if (typeof txt !== 'string' || !txt) return;
      if (prevText !== null && txt === prevText && groupStart !== null) {
        out[num] = groupStart;
      } else {
        out[num] = txt;
        groupStart = num;
        prevText = txt;
      }
    });
    return out;
  }

  async function fetchFromSpa5k(slug, surahNumber, signal) {
    const urls = [
      `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${surahNumber}.json`,
      `https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/${slug}/${surahNumber}.json`
    ];
    let data = null;
    for (const url of urls) {
      try {
        const resp = await fetch(url, { signal });
        if (!resp.ok) continue;
        data = await resp.json();
        break;
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
      }
    }
    if (!data) throw new Error(`spa5k unavailable for ${slug}/${surahNumber}`);
    const rows = Array.isArray(data) ? data : (data && data.ayahs) || [];
    const map = {};
    rows.forEach(item => {
      if (!item || !item.ayah) return;
      const txt = String(item.text || '').trim();
      if (txt) map[item.ayah] = txt;
    });
    if (Object.keys(map).length === 0) throw new Error('Empty spa5k tafsir');
    return compactConsecutiveTafsir(map);
  }

  async function fetchFromQuranComTafsir(qcId, surahNumber, signal) {
    const map = {};
    let page = 1;
    let nextPage = 1;
    while (nextPage && page <= 10) {
      const url = `https://api.quran.com/api/v4/tafsirs/${qcId}/by_chapter/${surahNumber}?per_page=350&page=${page}`;
      const resp = await fetch(url, { signal });
      if (!resp.ok) throw new Error(`quran.com tafsir HTTP ${resp.status}`);
      const json = await resp.json();
      const list = json.tafsirs || [];
      list.forEach(item => {
        if (!item || !item.verse_key) return;
        const aNum = parseInt(String(item.verse_key).split(':')[1], 10);
        const clean = stripHtml(item.text);
        if (aNum && clean) map[aNum] = clean;
      });
      nextPage = (json.pagination && json.pagination.next_page) || null;
      page = nextPage || (page + 1);
      if (!nextPage) break;
    }
    if (Object.keys(map).length === 0) throw new Error('Empty quran.com tafsir');
    return compactConsecutiveTafsir(map);
  }

  async function resolveTafsirSurah(edition, surahNumber, options = {}) {
    const spec = TAFSIR_API_MAP[edition];
    window.QURAN_TAFSIRS = window.QURAN_TAFSIRS || {};
    window.QURAN_TAFSIRS[edition] = window.QURAN_TAFSIRS[edition] || {};

    const existing = window.QURAN_TAFSIRS[edition][surahNumber];
    if (existing && Object.keys(existing).length > 0 && !options.forceApi) {
      return { map: existing, source: 'local' };
    }

    const cacheKey = `${edition}_${surahNumber}`;
    if (!options.forceApi) {
      const cached = await idbGet('tafsirs', cacheKey);
      if (cached && cached.map && Object.keys(cached.map).length > 0) {
        window.QURAN_TAFSIRS[edition][surahNumber] = cached.map;
        return { map: cached.map, source: cached.source || 'cache' };
      }
    }

    if (!spec || options.allowApi === false) {
      return { map: existing || {}, source: existing ? 'local' : 'none' };
    }

    let map = null;
    let source = 'api';
    const tryOrder = spec.preferQc && spec.qcId
      ? ['qc', 'spa']
      : (spec.qcId ? ['spa', 'qc'] : ['spa']);

    for (const src of tryOrder) {
      try {
        if (src === 'qc' && spec.qcId) {
          map = await fetchFromQuranComTafsir(spec.qcId, surahNumber, options.signal);
          source = 'api-qurancom';
          break;
        } else if (src === 'spa' && spec.spaSlug) {
          map = await fetchFromSpa5k(spec.spaSlug, surahNumber, options.signal);
          source = 'api-spa5k';
          break;
        }
      } catch (err) {
        // نحاول المصدر التالي تلقائياً
      }
    }

    if (map && Object.keys(map).length > 0) {
      window.QURAN_TAFSIRS[edition][surahNumber] = map;
      await idbSet('tafsirs', cacheKey, { map, source, cachedAt: Date.now() });
      return { map, source };
    }

    return { map: existing || {}, source: existing ? 'local' : 'none' };
  }

  // ==========================================
  // 2. SURAH INFO, MAQASID & CHAPTER STUDIES API
  // ==========================================
  let albitaqatAllPromise = null;

  async function loadAlbitaqatCards(forceApi = false) {
    if (!forceApi) {
      const cached = await idbGet('meta', 'albitaqat_cards');
      if (cached && cached.bySurah) return cached.bySurah;
    }
    if (!albitaqatAllPromise || forceApi) {
      albitaqatAllPromise = fetch('https://raw.githubusercontent.com/rn0x/albitaqat_quran/main/data/quran_cards.json')
        .then(r => {
          if (!r.ok) throw new Error(`Albitaqat HTTP ${r.status}`);
          return r.json();
        })
        .then(async json => {
          const bySurah = {};
          const list = json && Array.isArray(json.surahs) ? json.surahs : [];
          list.forEach(item => {
            if (!item || !item.number) return;
            const cd = item.card_data || {};
            bySurah[item.number] = {
              number: item.number,
              nameMeaning: cleanPuaText(cd.name_meaning && cd.name_meaning.content),
              nameReason: cleanPuaText(cd.name_reason && cd.name_reason.content),
              otherNames: cleanPuaText(cd.other_names && cd.other_names.content),
              generalPurpose: cleanPuaText(cd.general_purpose && cd.general_purpose.content),
              revelationReason: cleanPuaText(cd.revelation_reason && cd.revelation_reason.content),
              virtue: cleanPuaText(cd.virtue && cd.virtue.content),
              occasions: cleanPuaText(cd.occasions && cd.occasions.content)
            };
          });
          await idbSet('meta', 'albitaqat_cards', { bySurah, at: Date.now() });
          return bySurah;
        })
        .catch(err => {
          albitaqatAllPromise = null;
          throw err;
        });
    }
    return albitaqatAllPromise;
  }

  async function fetchSurahEnrichment(surahNumber, lang = 'ar', options = {}) {
    const key = `${surahNumber}_${lang}`;
    if (!options.forceApi) {
      const cached = await idbGet('enrichment', key);
      if (cached && (cached.chapterInfo || cached.albitaqat)) return cached;
    }

    const result = { surahNumber, lang, chapterInfo: null, albitaqat: null, quranpedia: null, fetchedAt: Date.now(), source: [] };
    const tasks = [];

    // Quran.com chapter info API
    const qcLang = (lang === 'fr') ? 'fr' : ((lang === 'en') ? 'en' : 'ar');
    tasks.push(
      fetch(`https://api.quran.com/api/v4/chapters/${surahNumber}/info?language=${qcLang}`)
        .then(r => r.ok ? r.json() : null)
        .then(j => {
          if (j && j.chapter_info) {
            result.chapterInfo = {
              source: j.chapter_info.source || 'Quran.com API v4',
              shortText: stripHtml(j.chapter_info.short_text || ''),
              fullText: stripHtml(j.chapter_info.text || '')
            };
            result.source.push('Quran.com API');
          }
        })
        .catch(() => {})
    );

    // Albitaqat Maqasid & Cards
    tasks.push(
      loadAlbitaqatCards(options.forceApi)
        .then(cards => {
          if (cards && cards[surahNumber]) {
            result.albitaqat = cards[surahNumber];
            result.source.push('بطاقات القرآن');
          }
        })
        .catch(() => {})
    );

    // Quranpedia surahs index (cached once)
    tasks.push(
      idbGet('meta', 'quranpedia_surahs').then(async cachedQp => {
        if (cachedQp && cachedQp[surahNumber] && !options.forceApi) {
          result.quranpedia = cachedQp[surahNumber];
          return;
        }
        try {
          const r = await fetch('https://api.quranpedia.net/v1/surahs');
          if (!r.ok) return;
          const arr = await r.json();
          if (!Array.isArray(arr)) return;
          const map = {};
          arr.forEach(row => { if (row && row.id) map[row.id] = row; });
          await idbSet('meta', 'quranpedia_surahs', map);
          if (map[surahNumber]) {
            result.quranpedia = map[surahNumber];
            result.source.push('Quranpedia');
          }
        } catch (e) {}
      })
    );

    await Promise.all(tasks);
    if (result.chapterInfo || result.albitaqat || result.quranpedia) {
      await idbSet('enrichment', key, result);
    }
    return result;
  }

  // ==========================================
  // 3. AUTOMATIC TIMING & ALIGNMENT ENGINE (AYAH & WORD)
  // ==========================================
  const QDC_RECITERS = {
    minshawi: { id: 168, label: 'المنشاوي (المعلم) — QDC Word-Sync', teacherExact: true },
    hussary: { id: 12, label: 'الحصري (المعلم) — QDC Word-Sync', teacherExact: true }
  };

  // معرفات القرّاء في واجهة MP3Quran ayat_timing API v3 (114 سورة بالآية)
  const MP3QURAN_READ_IDS = {
    ghamdi: 30,
    abdulbari: 50,
    abbad: 81,
    minshawi: 112,
    hussary: 118,
    warsh: 120,
    maher: 133,
    mousa: 243
  };

  function getSyncKey(reciterFolder, surahNumber) {
    return `${reciterFolder}_${String(surahNumber).padStart(3, '0')}`;
  }

  function convertQdcAudioFileToTiming(audioFile, surahNumber, reciterFolder) {
    if (!audioFile || !Array.isArray(audioFile.verse_timings)) return null;
    const ts = [];
    let maxEnd = 0;

    audioFile.verse_timings.forEach(vt => {
      const vk = vt.verse_key || `${surahNumber}:1`;
      const rawSegs = (vt.segments || []).filter(s => Array.isArray(s) && s.length >= 3);

      // تقسيم التكرار (في المعلم) عندما يعود مؤشر الكلمة للبداية لتطابق بنية app.js
      if (rawSegs.length === 0) {
        const f = Math.round(Number(vt.timestamp_from) || 0);
        const t = Math.round(Number(vt.timestamp_to) || f + 500);
        maxEnd = Math.max(maxEnd, t);
        ts.push({ vk, f, t, s: [] });
        return;
      }

      let currentPass = [];
      let prevIdx = 0;
      const flushPass = () => {
        if (currentPass.length === 0) return;
        const f = Math.round(currentPass[0][1]);
        const t = Math.round(currentPass[currentPass.length - 1][2]);
        maxEnd = Math.max(maxEnd, t);
        ts.push({ vk, f, t, s: currentPass });
        currentPass = [];
      };

      rawSegs.forEach(seg => {
        const wIdx = parseInt(seg[0], 10);
        const sMs = Math.round(Number(seg[1]) || 0);
        const eMs = Math.round(Number(seg[2]) || sMs + 100);
        if (wIdx < prevIdx && currentPass.length > 0) {
          flushPass();
        }
        currentPass.push([wIdx, sMs, Math.max(sMs + 20, eMs)]);
        prevIdx = wIdx;
      });
      flushPass();
    });

    const d = Math.round(Number(audioFile.duration) || maxEnd || 0);
    return {
      d,
      ts,
      source: 'qdc-word',
      sourceLabel: (QDC_RECITERS[reciterFolder] && QDC_RECITERS[reciterFolder].label) || 'QDC Word-Sync',
      alignedAudioUrl: audioFile.audio_url || ''
    };
  }

  async function fetchQdcWordTiming(reciterFolder, surahNumber, forceApi = false) {
    const spec = QDC_RECITERS[reciterFolder];
    if (!spec) return null;
    const cacheKey = `qdc_${spec.id}_${String(surahNumber).padStart(3, '0')}`;
    if (!forceApi) {
      const cached = await idbGet('timings', cacheKey);
      if (cached && Array.isArray(cached.ts) && cached.ts.length > 0) return cached;
    }

    const url = `https://api.qurancdn.com/api/qdc/audio/reciters/${spec.id}/audio_files?chapter=${surahNumber}&segments=true`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`QDC API HTTP ${resp.status}`);
    const json = await resp.json();
    const audioFile = json && Array.isArray(json.audio_files) && json.audio_files[0];
    const timing = convertQdcAudioFileToTiming(audioFile, surahNumber, reciterFolder);
    if (!timing || timing.ts.length === 0) return null;

    await idbSet('timings', cacheKey, timing);
    return timing;
  }

  async function fetchMp3QuranAyahProportions(reciterFolder, surahNumber) {
    const readId = MP3QURAN_READ_IDS[reciterFolder];
    if (!readId) return null;
    const cacheKey = `mp3q_props_${readId}_${String(surahNumber).padStart(3, '0')}`;
    const cached = await idbGet('timings', cacheKey);
    if (cached && Array.isArray(cached.weights) && cached.weights.length > 0) return cached;

    try {
      const url = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${surahNumber}&read=${readId}`;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const rows = await resp.json();
      if (!Array.isArray(rows) || rows.length === 0) return null;

      const ayahRows = rows.filter(r => r && Number(r.ayah) >= 1 && Number(r.end_time) > Number(r.start_time));
      if (ayahRows.length === 0) return null;

      const totalMs = Math.max(1, ayahRows.reduce((s, r) => s + (Number(r.end_time) - Number(r.start_time)), 0));
      const introMs = ayahRows[0] ? Math.max(0, Number(ayahRows[0].start_time) || 0) : 0;
      const weights = {};
      ayahRows.forEach(r => {
        weights[Number(r.ayah)] = Math.max(0.0005, (Number(r.end_time) - Number(r.start_time)) / totalMs);
      });

      const obj = { weights, count: ayahRows.length, introRatio: introMs / (Number(ayahRows[ayahRows.length - 1].end_time) || totalMs), readId };
      await idbSet('timings', cacheKey, obj);
      return obj;
    } catch (e) {
      return null;
    }
  }

  // حساب الوزن الصوتي العربي لكل كلمة (أحرف + شدّة + مدود) لتوزيع دقيق متناغم
  function computeWordPhoneticWeight(wordText) {
    if (!wordText) return 2;
    const clean = wordText.replace(/[\u064B-\u0650\u0652\u0670\u06D6-\u06ED\u06DF-\u06E8\s]/g, '');
    let weight = Math.max(1.5, clean.length * 1.0);
    // أحرف المد والشدة تضيف امتداداً زمنياً للتلاوة
    const maddMatches = wordText.match(/[اويىآ\u0670\u0651\u0653]/g);
    if (maddMatches) weight += maddMatches.length * 0.75;
    return weight;
  }

  // كشف بداية الكلام الفعلي وتقدير الفواصل الصمتية من ملف الصوت عبر Web Audio عند دعم CORS والحجم المعقول
  async function detectAudioSpeechOnsetMs(audioUrl) {
    if (!audioUrl || typeof AudioContext === 'undefined') return null;
    try {
      const head = await fetch(audioUrl, { method: 'HEAD' });
      const sizeBytes = parseInt(head.headers.get('Content-Length') || '0', 10);
      // نقتصر على الملفات <= 18MB حتى لا يستهلك فك التشفير ذاكرة زائدة
      if (!head.ok || (sizeBytes > 18 * 1024 * 1024)) return null;

      const resp = await fetch(audioUrl);
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const decoded = await ctx.decodeAudioData(buf);
      if (typeof ctx.close === 'function') ctx.close().catch(() => {});

      const chan = decoded.getChannelData(0);
      const sr = decoded.sampleRate || 44100;
      const step = Math.max(1, Math.floor(sr * 0.05)); // كل 50ms
      let onsetMs = 0;
      for (let i = 0; i < chan.length; i += step) {
        let sumSq = 0;
        const end = Math.min(chan.length, i + step);
        for (let j = i; j < end; j++) sumSq += chan[j] * chan[j];
        const rms = Math.sqrt(sumSq / Math.max(1, end - i));
        if (rms > 0.015) {
          onsetMs = Math.round((i / sr) * 1000);
          break;
        }
      }
      return { onsetMs, durationMs: Math.round(decoded.duration * 1000) };
    } catch (e) {
      return null;
    }
  }

  async function buildSmartTimingForSurah(surahNumber, reciterFolder, totalDurationMs, audioUrl, options = {}) {
    const surahObj = (window.QURAN_DATA || {})[String(surahNumber)];
    if (!surahObj || !Array.isArray(surahObj.verses) || surahObj.verses.length === 0) return null;

    const cacheKey = getSyncKey(reciterFolder, surahNumber);
    if (!options.forceRebuild) {
      const cached = await idbGet('timings', cacheKey);
      if (cached && cached.ts && cached.ts.length > 0 && cached.source !== 'smart-pending') {
        if (!totalDurationMs || Math.abs((cached.d || 0) - totalDurationMs) / Math.max(1, totalDurationMs) < 0.08) {
          return cached;
        }
      }
    }

    const durMs = Math.max(5000, Math.round(totalDurationMs || (surahObj.ayahs * 6500)));
    const mp3qProps = options.useMp3Quran !== false ? await fetchMp3QuranAyahProportions(reciterFolder, surahNumber) : null;

    // تقدير مقدمة الاستعاذة والبسملة (خاصة في المصحف المعلم والسور غير الفاتحة/التوبة)
    let leadMs = 0;
    if (audioUrl && options.detectOnset) {
      const onsetInfo = await detectAudioSpeechOnsetMs(audioUrl);
      if (onsetInfo && onsetInfo.onsetMs > 300) leadMs = Math.min(12000, onsetInfo.onsetMs);
    }
    if (leadMs === 0 && surahNumber !== 1 && surahNumber !== 9) {
      leadMs = mp3qProps && mp3qProps.introRatio > 0
        ? Math.min(9000, Math.round(durMs * mp3qProps.introRatio))
        : Math.min(6000, Math.round(durMs * 0.02));
    }

    const effectiveMs = Math.max(2000, durMs - leadMs);
    const versesMeta = surahObj.verses.map(v => {
      const words = String(v.text || '').trim().split(/\s+/).filter(Boolean);
      const wordWeights = words.map(computeWordPhoneticWeight);
      const totalWordW = wordWeights.reduce((a, b) => a + b, 0) || 1;
      const apiW = (mp3qProps && mp3qProps.weights && mp3qProps.weights[v.num]) || 0;
      return {
        num: v.num,
        wordWeights,
        totalWordW,
        ayahWeight: apiW > 0 ? apiW : totalWordW
      };
    });

    const sumAyahWeights = versesMeta.reduce((s, v) => s + v.ayahWeight, 0) || 1;
    const ts = [];
    let cursorMs = leadMs;

    versesMeta.forEach((vm, idx) => {
      const share = vm.ayahWeight / sumAyahWeights;
      const vDurMs = (idx === versesMeta.length - 1)
        ? Math.max(400, durMs - cursorMs)
        : Math.max(400, Math.round(effectiveMs * share));
      const f = Math.round(cursorMs);
      const t = Math.min(durMs, Math.round(cursorMs + vDurMs));
      const segs = [];
      let wCursor = f;
      const activeDur = Math.max(200, (t - f) * 0.94);

      vm.wordWeights.forEach((ww, wi) => {
        const wDur = (wi === vm.wordWeights.length - 1)
          ? Math.max(60, t - wCursor)
          : Math.max(60, Math.round(activeDur * (ww / vm.totalWordW)));
        const wStart = Math.round(wCursor);
        const wEnd = Math.min(t, Math.round(wCursor + wDur));
        segs.push([wi + 1, wStart, Math.max(wStart + 20, wEnd)]);
        wCursor = wEnd;
      });

      ts.push({ vk: `${surahNumber}:${vm.num}`, f, t, s: segs });
      cursorMs = t;
    });

    const source = mp3qProps ? 'mp3quran+phonetic' : 'phonetic-auto';
    const sourceLabel = mp3qProps
      ? `MP3Quran Ayah API (#${mp3qProps.readId}) + توزيع صوتي للكلمات`
      : 'مزامنة صوتية ذكية تلقائية';

    const timing = { d: durMs, ts, source, sourceLabel, alignedAudioUrl: '' };
    if (totalDurationMs > 5000) {
      await idbSet('timings', cacheKey, timing);
    }
    return timing;
  }

  // QUD Technologies Aligner AI API (https://github.com/QUD-Technologies/quranic-universal-audio)
  function convertQudSegmentsToTiming(qudResult, surahNumber, durationHintMs) {
    if (!qudResult || !Array.isArray(qudResult.segments)) return null;
    const ts = [];
    let maxEnd = 0;

    qudResult.segments.forEach(seg => {
      if (!seg || seg.kind === 'special' || !seg.ref_from) return;
      const words = Array.isArray(seg.words) ? seg.words : [];
      if (words.length === 0) {
        const parts = String(seg.ref_from).split(':');
        const vk = parts.length >= 2 ? `${parts[0]}:${parts[1]}` : `${surahNumber}:1`;
        const f = Math.round((Number(seg.time_from) || 0) * 1000);
        const t = Math.round((Number(seg.time_to) || 0) * 1000);
        maxEnd = Math.max(maxEnd, t);
        ts.push({ vk, f, t, s: [] });
        return;
      }

      // تجميع الكلمات حسب الآية والتسلسل الزمني (مع احترام التكرار في المصحف المعلم)
      let curVk = null;
      let curSegs = [];
      let prevWordNum = 0;

      const flush = () => {
        if (!curVk || curSegs.length === 0) return;
        const f = curSegs[0][1];
        const t = curSegs[curSegs.length - 1][2];
        maxEnd = Math.max(maxEnd, t);
        ts.push({ vk: curVk, f, t, s: curSegs });
        curSegs = [];
      };

      words.forEach(w => {
        if (!w || !w.location) return;
        const [sNum, aNum, wNumRaw] = String(w.location).split(':').map(n => parseInt(n, 10));
        if (!sNum || !aNum || !wNumRaw) return;
        const vk = `${sNum}:${aNum}`;
        const st = Math.round((Number(w.start) || 0) * 1000);
        const en = Math.round((Number(w.end) || (st / 1000) + 0.1) * 1000);
        if (vk !== curVk || wNumRaw < prevWordNum) {
          flush();
          curVk = vk;
        }
        curSegs.push([wNumRaw, st, Math.max(st + 20, en)]);
        prevWordNum = wNumRaw;
      });
      flush();
    });

    if (ts.length === 0) return null;
    const d = Math.round(Number(durationHintMs) || (qudResult.url_metadata && qudResult.url_metadata.duration ? qudResult.url_metadata.duration * 1000 : maxEnd) || maxEnd);
    return {
      d,
      ts,
      source: 'qud-ai',
      sourceLabel: 'QUD Universal Aligner AI (مزامنة دقيقة بالتكرار)',
      alignedAudioUrl: ''
    };
  }

  async function runQudAiAlignment(surahNumber, reciterFolder, audioUrl, durationHintMs) {
    if (!audioUrl) throw new Error('Audio URL required for QUD AI Alignment');
    const endpointsBase = 'https://hetchyy-quranic-universal-aligner.hf.space/gradio_api/call/process_url_session';

    const submit = async (device) => {
      const resp = await fetch(endpointsBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [audioUrl, 200, 1000, 100, 'Base', device] })
      });
      if (!resp.ok) throw new Error(`QUD submit HTTP ${resp.status}`);
      const json = await resp.json();
      if (!json || !json.event_id) throw new Error('Missing QUD event_id');
      const sseResp = await fetch(`${endpointsBase}/${json.event_id}`);
      if (!sseResp.ok) throw new Error(`QUD SSE HTTP ${sseResp.status}`);
      const sseText = await sseResp.text();
      const lines = sseText.split(/\r?\n/);
      let isError = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('event: error')) isError = true;
        if (lines[i].startsWith('data:')) {
          const payload = JSON.parse(lines[i].slice(5).trim());
          const first = Array.isArray(payload) ? payload[0] : payload;
          if (isError || (first && first.error)) {
            throw new Error((first && (first.error_code || first.error)) || 'QUD AI error');
          }
          if (first && first.segments) return first;
        }
      }
      throw new Error('QUD SSE completed without segments');
    };

    let qudRes;
    try {
      qudRes = await submit('GPU');
    } catch (err) {
      qudRes = await submit('CPU');
    }

    const timing = convertQudSegmentsToTiming(qudRes, surahNumber, durationHintMs);
    if (!timing) throw new Error('QUD returned empty Quran segments');
    await idbSet('timings', getSyncKey(reciterFolder, surahNumber), timing);
    return timing;
  }

  // الدالة الرئيسية لجلب أو توليد المزامنة للسورة 1..114
  async function resolveTimingForSurah(surahNumber, reciterFolder, options = {}) {
    const key = getSyncKey(reciterFolder, surahNumber);

    // 1. المزامنة المحلية الجاهزة (الفاتحة + جزء عم للـ 9 قراء)
    if (window.QURAN_TIMINGS && window.QURAN_TIMINGS[key]) {
      const t = window.QURAN_TIMINGS[key];
      return {
        d: t.d,
        ts: t.ts,
        source: 'local',
        sourceLabel: 'توقيت المعلم المحلي الدقيق (Word + Ayah)',
        alignedAudioUrl: ''
      };
    }

    // 2. ذاكرة المتصفح المؤقتة (IndexedDB: تشمل نتائج QUD AI أو QDC أو MP3Quran المولدة مسبقاً)
    if (!options.forceApi) {
      const cached = await idbGet('timings', key);
      if (cached && cached.ts && cached.ts.length > 0 && !options.preferQdcReciter) {
        return cached;
      }
      // لقراء QDC المعلم (المنشاوي 168 / الحصري 12) نفحص أيضاً كاش QDC مباشرة
      const qdcSpec = QDC_RECITERS[reciterFolder];
      if (qdcSpec && options.sourceMode !== 'local_only' && options.sourceMode !== 'mp3quran') {
        const qdcCached = await idbGet('timings', `qdc_${qdcSpec.id}_${String(surahNumber).padStart(3, '0')}`);
        if (qdcCached && qdcCached.ts && qdcCached.ts.length > 0) return qdcCached;
      }
      if (cached && cached.ts && cached.ts.length > 0) return cached;
    }

    const mode = options.sourceMode || 'auto';

    // 3. Quran.com QDC Word-by-Word API للمنشاوي (168) والحصري المعلم (12) عبر الـ 114 سورة
    if ((mode === 'auto' || mode === 'qdc') && QDC_RECITERS[reciterFolder]) {
      try {
        const qdcTiming = await fetchQdcWordTiming(reciterFolder, surahNumber, options.forceApi);
        if (qdcTiming) return qdcTiming;
      } catch (e) {}
    }

    // 4. MP3Quran Ayat API + التوزيع الصوتي / الصمتي الذكي الفوري لكل القراء
    return buildSmartTimingForSurah(
      surahNumber,
      reciterFolder,
      options.audioDurationMs || 0,
      options.audioUrl || '',
      {
        useMp3Quran: mode !== 'phonetic_only',
        detectOnset: Boolean(options.detectOnset),
        forceRebuild: Boolean(options.forceRebuild)
      }
    );
  }

  window.QuranSyncApi = {
    TAFSIR_API_MAP,
    QDC_RECITERS,
    MP3QURAN_READ_IDS,
    resolveTafsirSurah,
    fetchSurahEnrichment,
    resolveTimingForSurah,
    fetchQdcWordTiming,
    fetchMp3QuranAyahProportions,
    buildSmartTimingForSurah,
    runQudAiAlignment,
    idbGet,
    idbSet,
    idbClearStores,
    cleanPuaText
  };
})();
