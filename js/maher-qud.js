'use strict';

// Official QUA release, not the similarly named murattal recording.
// https://github.com/QUD-Technologies/quranic-universal-audio/blob/main/LICENSE
(() => {
  const slug = 'maher_al_muaiqly_muallim_mp3quran';
  const release = 'https://github.com/QUD-Technologies/quranic-universal-audio/releases/download/v5.2.0/' + slug + '.zip';
  const digest = 'c1df0b43445b06834fdf0c4bc5ffeb3a3e9b99e9483c50b9693cd75eca606d5d';
  if (typeof module !== 'undefined') {
    module.exports = release;
    return;
  }

  // Only read a stored (uncompressed) ZIP entry after verifying the entire pinned archive.
  async function unpack(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== digest) throw Error('Wrong QUA release');
    const view = new DataView(bytes);
    const decoder = new TextDecoder();
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034b50) {
      const length = view.getUint32(offset + 18, true);
      const nameSize = view.getUint16(offset + 26, true);
      const start = offset + 30 + nameSize + view.getUint16(offset + 28, true);
      const name = decoder.decode(new Uint8Array(bytes, offset + 30, nameSize));
      if (name === 'word_timestamps.json.gz' && view.getUint16(offset + 8, true) === 0) {
        const stream = new Blob([bytes.slice(start, start + length)]).stream();
        const data = await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).json();
        if (data._meta.slug !== slug || data._meta.units !== 'ms') break;
        return data.rows;
      }
      offset = start + length;
    }
    throw Error('Missing QUA word timings');
  }

  async function parse(bytes) {
    const timings = new Map();
    for (const [vk, f, t, , , s] of await unpack(bytes)) {
      const n = Number(vk.split(':')[0]);
      const key = 'maher_' + String(n).padStart(3, '0');
      if (!timings.has(n)) timings.set(n, {
        d: window.QURAN_TIMINGS[key].d, ts: [], source: 'qud-muallim',
        sourceLabel: 'QUD 5.2 · ماهر المعيقلي · MP3Quran'
      });
      // Keep every occurrence, including replies inside a single verse row.
      timings.get(n).ts.push({ vk, f, t, s });
    }
    if (timings.size !== 38 || [...timings].some(([n, timing]) => !window.QuranSyncApi.hasRepeats(timing, n))) {
      throw Error('Incomplete Muallim track');
    }
    return timings;
  }

  const key = 'qua:' + digest;
  let loaded;
  let pending;

  async function install(bytes) {
    const tracks = await parse(bytes);
    const saved = await window.QuranSyncApi.idbSet('timings', key, bytes);
    loaded = tracks;
    return saved;
  }

  async function restore() {
    const bytes = await window.QuranSyncApi.idbGet('timings', key);
    if (bytes) loaded = await parse(bytes);
  }

  async function get(n, url, duration) {
    const original = 'https://cdn.mp3quran.net/audio/maher-muaiqly/r2/' + String(n).padStart(3, '0') + '.mp3';
    if (url && url !== original) return null;
    if (!loaded) await (pending ??= restore().catch(() => {}));
    const track = loaded?.get(n);
    return track && (!duration || Math.abs(track.d - duration) <= 1500) ? track : null;
  }

  function bind(app, openAudioSettings) {
    const button = document.getElementById('btnMaherQud');
    const file = document.getElementById('maherFile');
    const result = document.getElementById('maherResult');
    const setup = document.getElementById('maherSetup');
    document.getElementById('maherRelease').href = release;
    button.addEventListener('click', () => {
      openAudioSettings();
      setup.open = true;
      setup.querySelector('summary').focus();
      setup.scrollIntoView({block: 'center'});
    });
    const ready = 'توقيت QUD جاهز للسور الـ٣٨.';
    const local = document.querySelector('meta[name="quran-audio"][content="local"]');
    async function apply(bytes) {
      const saved = await install(bytes);
      result.textContent = saved ? ready : 'التوقيت جاهز لهذه الجلسة فقط. تعذّر حفظه على الجهاز.';
      const {state, dom} = app.model;
      const reciter = app.library.getCurrentReciter();
      if (reciter.folder !== 'maher') return;
      const n = state.currentSurahNumber || state.viewSurahNumber;
      if (n) await app.sync.resolveTimingForCurrentPlayback(n, reciter, dom.audio.duration, app.player.primaryRemote);
    }
    file.addEventListener('change', async () => {
      const archive = file.files[0];
      if (!archive) return;
      file.disabled = true;
      try {
        if (archive.size !== 75797) throw Error('Unexpected archive size');
        await apply(await archive.arrayBuffer());
      } catch {
        result.textContent = 'تعذّر استيراد الحزمة. اختر ملف ZIP الأصلي من الرابط أعلاه بمتصفح حديث.';
      } finally {
        file.disabled = false;
        file.value = '';
      }
    });
    setup.addEventListener('toggle', async () => {
      if (!setup.open || result.textContent) return;
      if (await get(1)) result.textContent = ready;
    });
    let attempted = false;
    const prepare = async () => {
      button.hidden = app.library.getCurrentReciter().folder !== 'maher';
      if (local && !attempted && !button.hidden) {
        attempted = true;
        if (await get(1)) return;
        try {
          const response = await fetch('api/maher-qud', {signal: AbortSignal.timeout(15000)});
          if (response.ok) await apply(await response.arrayBuffer());
        } catch { /* Local word timing remains available offline. */ }
      }
    };
    document.addEventListener('quran:reciter', prepare);
    prepare();
  }
  function clear() {
    loaded = pending = null;
    document.getElementById('maherResult').textContent = '';
  }
  window.MaherQud = { bind, get, clear };
})();
