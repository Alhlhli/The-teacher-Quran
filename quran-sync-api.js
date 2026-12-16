/**
 * Quran Auto-Sync & Open API Enrichment Engine
 * - IndexedDB persistent cache (timings, tafsirs, chapter info/maqasid)
 * - Word & Ayah timing auto-discovery:
 *   Local teaching recordings, Quran.com kids-repeat pairs and QUD alignment of the actual track.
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
    if (targets.includes('timings')) window.MaherQud?.clear();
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
  // Quran.com #12 is the teacher followed by silence. Only #168 includes audible responses.
  const QDC_RECITERS = { minshawi: {id:168, label:'المنشاوي مع الأطفال · Quran.com'} };

  function hasRepeats(timing, number) {
    if (!timing?.ts?.length || !Number.isFinite(timing.d) || timing.d <= 0) return false;
    const expected = window.QURAN_DATA[number]?.verses;
    if (!expected) return false;
    const seen = new Set(), repeated = new Set(), verses = new Set();
    let last = -1;
    for (const item of timing.ts) {
      if (!(item.f >= last && item.t > item.f && item.t <= timing.d + 1500)) return false;
      last = item.f;
      verses.add(item.vk);
      for (const [pos,start,end] of item.s) {
        if (!(Number.isInteger(pos) && pos>0 && start>=item.f && end>start && end<=item.t)) return false;
        const key = item.vk+':'+pos;
        if (seen.has(key)) repeated.add(item.vk);
        seen.add(key);
      }
    }
    return verses.size === expected.length && expected.every(v=>verses.has(number+':'+v.num))
      && repeated.size >= Math.ceil(expected.length / 2);
  }

  function getSyncKey(reciterFolder, surahNumber) {
    return `${reciterFolder}_${String(surahNumber).padStart(3, '0')}`;
  }

  function convertQdcAudioFileToTiming(audioFile, surahNumber, reciterFolder) {
    if (!audioFile || !Array.isArray(audioFile.verse_timings)) return null;
    const ts = [];
    let maxEnd = 0;

    audioFile.verse_timings.forEach((vt,i,rows) => {
      const next = Number(rows[i+1]?.timestamp_from) || Number(audioFile.duration);
      const to = Math.round(Number(vt.timestamp_to)>Number(vt.timestamp_from) && Number(vt.timestamp_to)<=next+500 ? Number(vt.timestamp_to) : next);
      const vk = vt.verse_key || `${surahNumber}:1`;
      const rawSegs = (vt.segments || []).filter(s => Array.isArray(s) && s.length >= 3);

      // تقسيم التكرار (في المعلم) عندما يعود مؤشر الكلمة للبداية لتطابق بنية app.js
      if (rawSegs.length === 0) {
        const f = Math.round(Number(vt.timestamp_from) || 0);
        const t = to;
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

      // A provider may put the end of the pass in its first word's start field.
      // Keep the known preceding boundary and never move the playhead backwards.
      let boundary = Math.max(0, Math.round(Number(vt.timestamp_from) || 0));
      for (const [pos,start,end] of rawSegs) {
        const wIdx = Number(pos);
        const eMs = Math.round(Number(end));
        if (!Number.isInteger(wIdx) || wIdx<1 || !Number.isFinite(eMs) || eMs<=boundary || eMs>to+500) continue;
        const sMs = Number(start)>=boundary && Number(start)<eMs ? Math.round(Number(start)) : boundary;
        if (wIdx <= prevIdx || sMs-boundary>1000) flushPass();
        if (sMs-boundary>1000) ts.push({vk,f:boundary,t:sMs,s:[]});
        currentPass.push([wIdx,sMs,eMs]);
        prevIdx = wIdx;
        boundary = eMs;
      }
      flushPass();
      if (to - boundary>1000) {
        ts.push({vk,f:boundary,t:to,s:[]});
        maxEnd = Math.max(maxEnd,to);
      }
    });

    ts.sort((a,b)=>a.f-b.f);
    const d = Math.round(Number(audioFile.duration) || maxEnd || 0);
    return {
      d,
      ts,
      source: 'qdc-word',
      sourceLabel: (QDC_RECITERS[reciterFolder] && QDC_RECITERS[reciterFolder].label) || 'QDC Word-Sync',
      alignedAudioUrl: audioFile.audio_url || ''
    };
  }

  function completeQdc(timing, number) {
    return timing?.alignedAudioUrl === 'https://download.quranicaudio.com/qdc/siddiq_minshawi/kids_repeat/'+number+'.mp3'
      && hasRepeats(timing, number);
  }

  async function fetchQdcWordTiming(reciterFolder, surahNumber, forceApi = false) {
    const spec = QDC_RECITERS[reciterFolder];
    if (!spec || Number(surahNumber)===33) return null;
    const cacheKey = `qdc_kids_v2_${spec.id}_${String(surahNumber).padStart(3, '0')}`;
    if (!forceApi) {
      const cached = await idbGet('timings', cacheKey);
      if (completeQdc(cached, surahNumber)) return cached;
    }

    const url = `https://api.qurancdn.com/api/qdc/audio/reciters/${spec.id}/audio_files?chapter=${surahNumber}&segments=true`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(`QDC API HTTP ${resp.status}`);
    const json = await resp.json();
    const audioFile = json && Array.isArray(json.audio_files) && json.audio_files[0];
    const timing = convertQdcAudioFileToTiming(audioFile, surahNumber, reciterFolder);
    if (!completeQdc(timing, surahNumber)) return null;

    await idbSet('timings', cacheKey, timing);
    return timing;
  }

  function convertQudSegmentsToTiming(qudResult, surahNumber, durationHintMs) {
    if (!qudResult || !Array.isArray(qudResult.segments)) return null;
    const ts = [];
    let maxEnd = 0;

    qudResult.segments.forEach(seg => {
      if (!seg || seg.kind === 'special' || !seg.ref_from) return;
      // QUD reports word times relative to the start of this segment.
      const offset = Number(seg.time_from) || 0;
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
        if (sNum !== Number(surahNumber) || !aNum || !wNumRaw) return;
        const vk = `${sNum}:${aNum}`;
        const st = Math.round((offset + (Number(w.start) || 0)) * 1000);
        const en = w.end == null ? st + 100 : Math.round((offset + Number(w.end)) * 1000);
        if (vk !== curVk || wNumRaw <= prevWordNum) {
          flush();
          curVk = vk;
        }
        curSegs.push([wNumRaw, st, Math.max(st + 1, en)]);
        prevWordNum = wNumRaw;
      });
      flush();
    });

    const duration = Number(qudResult.url_metadata?.duration || 0)*1000;
    const d = Math.round(durationHintMs || duration || maxEnd);
    if (duration && durationHintMs && Math.abs(duration-durationHintMs)>1500) return null;
    const timing = {d, ts, source:'qud-ai', sourceLabel:'QUD · محاذاة التسجيل المكرّر'};
    return hasRepeats(timing, surahNumber) ? timing : null;
  }

  const qudBase = 'https://hetchyy-quranic-universal-aligner.hf.space/gradio_api';
  const pending = new Map();
  let retryAt = 0;

  // Never forward expiring Midad credentials. Only an explicit alignment request can upload
  // an MP3 from the teaching collection. Microphone input and arbitrary blobs are excluded.
  async function qudInput(url, manual) {
    if (/^https:\/\/(cdn\.mp3quran\.net|download\.quranicaudio\.com)\/[^?#]+\.mp3$/.test(url)) {
      return ['process_url_session', url];
    }
    if (!manual || !/^(api\/midad\/(abbad|ghamdi|warsh)\/\d{3}\.mp3$|https:\/\/fra1\.digitaloceanspaces\.com\/media\.midad\.com\/resources\/ar\/recitations\/)/.test(url)) {
      throw new Error('Manual alignment requires a public teaching MP3');
    }
    const track = await fetch(url,{signal:AbortSignal.timeout(90000)});
    if (!track.ok) throw new Error('Recording unavailable');
    const file = await track.blob();
    const head = new Uint8Array(await file.slice(0,3).arrayBuffer());
    if (file.size>128*1024*1024 || !(head[0]===255 && (head[1]&224)===224 || head.join() === '73,68,51')) {
      throw new Error('Unsupported teaching MP3');
    }
    const form = new FormData();
    form.append('files',file,'teacher.mp3');
    const uploaded = await fetch(qudBase+'/upload',{method:'POST',body:form,signal:AbortSignal.timeout(120000)});
    if (!uploaded.ok) throw new Error('QUD upload HTTP '+uploaded.status);
    const [path] = await uploaded.json();
    if (!path) throw new Error('QUD upload failed');
    return ['process_audio_session',{path,orig_name:'teacher.mp3',meta:{_type:'gradio.FileData'}}];
  }

  async function alignTrack(number, url, duration, manual) {
    if (Date.now()<retryAt) throw new Error('QUD rate limit');
    const [method,input] = await qudInput(url,manual);
    const endpoint = qudBase+'/call/'+method;
    const response = await fetch(endpoint,{
      method:'POST',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data:[input,200,1000,100,'Base','GPU']})
    });
    if (!response.ok) throw new Error('QUD HTTP '+response.status);
    const {event_id} = await response.json();
    if (!event_id) throw new Error('Missing QUD event');
    const result = await fetch(endpoint+'/'+event_id,{signal:AbortSignal.timeout(180000)});
    if (!result.ok) throw new Error('QUD response '+result.status);
    for (const line of (await result.text()).split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const data = JSON.parse(line.slice(5).trim());
      const entry = Array.isArray(data)?data[0]:data;
      if (entry?.error_code || entry?.error) {
        if (entry.retry_after_s) retryAt = Date.now()+Number(entry.retry_after_s)*1000;
        throw new Error(entry.error_code || 'QUD failed');
      }
      if (!entry?.segments) continue;
      const timing = convertQudSegmentsToTiming(entry,number,duration);
      if (!timing) throw new Error('Incomplete repeat timing');
      return timing;
    }
    throw new Error('No alignment');
  }

  function alignmentKey(folder,number,url) {
    const media = url.includes('media.midad.com/') || url.startsWith('api/midad/') ? 'midad' : url;
    return 'repeat_v2_'+getSyncKey(folder,number)+'_'+media;
  }

  async function runQudAiAlignment(number,folder,url,duration,manual=true) {
    const key = alignmentKey(folder,number,url);
    if (!pending.has(key)) {
      const task = alignTrack(number,url,duration,manual).then(async timing=>{
        await idbSet('timings',key,timing);
        return timing;
      }).finally(()=>pending.delete(key));
      pending.set(key,task);
    }
    return pending.get(key);
  }

  const trackLoads = new Map();
  function teachingUrl(key) {
    const hash=window.QURAN_TEACHING_INDEX?.[key];
    return hash ? 'js/timings/'+key+'.js?v='+hash : '';
  }

  function loadTeachingTrack(key,number) {
    const url=teachingUrl(key);
    if (!url) return null;
    if (trackLoads.has(key)) return trackLoads.get(key);
    const task=new Promise(resolve=>{
      const script=document.createElement('script');
      const timer=setTimeout(finish,15000);
      function finish(){
        clearTimeout(timer);
        script.onload=script.onerror=null;
        script.remove();
        const timing=script.teachingTrack;
        resolve(timing?.source==='teaching-ctc' && hasRepeats(timing,number)?timing:null);
      }
      script.src=url;
      script.onload=script.onerror=finish;
      document.head.appendChild(script);
    }).then(data=>{
      if (!data) trackLoads.delete(key);
      while(trackLoads.size>6)trackLoads.delete(trackLoads.keys().next().value);
      return data;
    });
    trackLoads.set(key,task);
    return task;
  }

  function matchesTeachingSource(folder,number,url){
    const base=window.QURAN_TEACHING_EDITIONS?.[folder];
    const id=String(number).padStart(3,'0');
    const fixed=TEACHING_SOURCES[getSyncKey(folder,number)];
    if(fixed){
      return url===fixed.url || Boolean(fixed.proxy && (url===fixed.proxy ||
        (typeof document!=='undefined' && document.baseURI && new URL(fixed.proxy,document.baseURI).href===url)));
    }
    if(typeof base==='string')return url===base+id+'.mp3';
    if(!Number.isInteger(base))return false;
    const local='api/midad/'+folder+'/'+id+'.mp3';
    if(url===local)return true;
    try {
      const src=new URL(url);
      if(typeof document!=='undefined' && document.baseURI &&
          src.href===new URL(local,document.baseURI).href)return true;
      const parts=src.pathname.split('/');
      const file=parts.pop();
      if(parts.at(-1)==='32')parts.pop();
      return src.origin==='https://fra1.digitaloceanspaces.com' &&
        src.pathname.startsWith('/media.midad.com/resources/ar/recitations/') &&
        Number(parts.at(-1))===base && file.slice(0,3)===id && /^\d{3}(?:[-_][\w-]*)?\.mp3$/.test(file);
    }catch{return false;}
  }

  // Only for verified unpadded 417-byte frames. Keep the decoded timeline
  // for media engines that report the sample count instead.
  function onMediaClock(timing,duration){
    if(!duration || !timing.byteDuration || Math.abs(duration-timing.byteDuration)>50)return timing;
    const ms=t=>Math.round(t*417*44100/(16000*1152));
    const ts=timing.ts.map(({vk,f,t,s})=>({
      vk,f:ms(f),t:ms(t),s:s.map(([pos,a,b])=>[pos,ms(a),ms(b)])
    }));
    return {...timing,d:timing.byteDuration,ts};
  }

  function goldenUrl(folder,number) {
    if(folder!=='ghamdi' || !Number.isInteger(number) || !window.GHAMDI_GOLDEN?.[number])return '';
    return 'https://cdn.goldenquran.org/recitations/231-'+number+'.mp3';
  }

  async function goldenTiming(number,key,local,duration) {
    const [d,clock]=window.GHAMDI_GOLDEN[number];
    if(duration && Math.abs(d-duration)>350)return null;
    const timing=teachingUrl(key)?await loadTeachingTrack(key,number):local;
    if(!timing)return null;
    let ts=timing.ts;
    if(clock){
      ts=[];
      const spans=Array.isArray(clock)?clock:[[0,null,clock]];
      for(const [from,to,offset] of spans)for(const row of timing.ts){
        if(row.t<=from || (to!=null && row.f>=to))continue;
        const s=row.s.filter(([,a])=>a>=from && (to==null || a<to))
          .map(([w,a,b])=>[w,a+offset,b+offset]);
        if(s.length)ts.push({vk:row.vk,f:s[0][1],t:s.at(-1)[2],s});
      }
    }
    if(ts[0].f<0 || ts.at(-1).t>d+100)return null;
    return {...timing,d,ts,reviewed:timing.source==='teaching-ctc',source:'golden-231',sourceLabel:'المصحف الذهبي · '+timing.sourceLabel};
  }

  async function resolveTimingForSurah(number,folder,options={}) {
    const key = getSyncKey(folder,number);
    const local = window.QURAN_TIMINGS?.[key];
    const url = options.audioUrl || '';
    const duration = options.audioDurationMs || 0;
    if (url && url===goldenUrl(folder,number))return goldenTiming(number,key,local,duration);
    if (url && url.startsWith('https://cdn.goldenquran.org/'))return null;
    if (url && teachingUrl(key) && !matchesTeachingSource(folder,number,url)) {
      return null;
    }
    if (folder === 'maher' && !options.qdcOnly && !options.forceRebuild) {
      const qud = await window.MaherQud?.get(number, url, duration);
      if (qud) return qud;
    }
    if (url && !options.forceRebuild) {
      const cached = await idbGet('timings',alignmentKey(folder,number,url));
      if (cached && (!duration || Math.abs(cached.d-duration)<1500) && hasRepeats(cached,number)) return cached;
    }
    if (!options.qdcOnly && teachingUrl(key)) {
      const timing=await loadTeachingTrack(key,number);
      if(timing){
        const synced=onMediaClock(timing,duration);
        if(!duration || Math.abs(synced.d-duration)<=1500)return synced;
      }
    }
    if (local && (!duration || Math.abs(local.d-duration)<=1500)) return {...local,source:local.source || 'local'};
    if (options.sourceMode === 'local_only' && options.qdcOnly) return null;
    if (options.sourceMode !== 'local_only' && options.preferQdcReciter!==false && QDC_RECITERS[folder]) {
      try {
        const result = await fetchQdcWordTiming(folder,number,options.forceApi);
        if (result && (!url || result.alignedAudioUrl===url)) return result;
      } catch { /* Playback can continue on the original teaching track. */ }
    }
    if (options.qdcOnly) return null;
    const bounds = window.QURAN_TEACHER_AYAH_TIMES?.[key];
    const file = String(number).padStart(3,'0')+'.mp3';
    const edition = window.QURAN_TEACHING_EDITIONS?.[folder];
    if (bounds && url===edition+file && duration &&
        bounds.at(-1)<=duration+1500 && duration-bounds.at(-1)<10000) {
      const ts = window.QURAN_DATA[number].verses.map(({num},i)=>({
        vk:number+':'+num,f:bounds[i*2],t:Math.min(duration,bounds[i*2+1]),s:[]
      }));
      if (ts.every(v=>v.t>v.f)) return {d:duration,ts,source:'teacher-ayah',sourceLabel:'MP3Quran · توقيت المعلّم بالآية مع الترديد'};
    }
    if (options.sourceMode === 'local_only' || !options.autoAlign || !duration || !url || !navigator.onLine) return null;
    if (url.startsWith('api/midad/') || url.includes('media.midad.com/')) return null;
    return runQudAiAlignment(number,folder,url,duration,false);
  }

  window.QuranSyncApi = {
    TAFSIR_API_MAP, QDC_RECITERS, resolveTafsirSurah, fetchSurahEnrichment,
    resolveTimingForSurah, fetchQdcWordTiming, runQudAiAlignment, hasRepeats, teachingUrl,
    idbGet, idbSet, idbClearStores, cleanPuaText, goldenUrl
  };
})();
