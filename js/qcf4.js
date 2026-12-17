'use strict';

// ملفات رسم المصحف تعمل أيضًا عند فتح index.html مباشرة من القرص.
function createQcf4({ blocks, ranges, headers }) {
  const pending = new Map();
  const recent = new Map();
  const urls = blocks.map(([start, , hash]) => 'qcf4/' + start + '-' + hash + '.js');

  function pageForVerse(surah, verse) {
    const range = ranges[surah];
    if (!range) return 1;
    const offset = range.findIndex((end, i) => i > 0 && verse <= end);
    return range[0] + Math.max(0, offset - 1);
  }

  function decodePage(page) {
    const lines = page.lines.map((tokens, i) => ({
      line: i + 1,
      words: tokens.map(([type, code, text, key, value]) => {
        const special = typeof key === 'number';
        const font = special ? value : page.font;
        const word = { code, char: String.fromCodePoint(code), font, text, type };
        return special ? { ...word, sura: key } : { ...word, verse_key: key, position: value };
      })
    }));
    return { ...page, lines };
  }

  function loadBlock(index) {
    if (recent.has(index)) {
      const pages = recent.get(index);
      recent.delete(index);
      recent.set(index, pages);
      return Promise.resolve(pages);
    }
    if (pending.has(index)) return pending.get(index);
    const [start, end] = blocks[index];
    const task = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = setTimeout(() => finish(false), 15000);
      function finish(ok) {
        clearTimeout(timeout);
        script.remove();
        script.onload = script.onerror = null;
        const data = script.qcfPages;
        try {
          if (!ok || !Array.isArray(data) || data.length !== end - start + 1 ||
              data.some((p, i) => p.page !== start + i || !p.lines.length)) {
            throw new Error('Missing QCF4 pages ' + start + '–' + end);
          }
          const pages = data.map(decodePage);
          recent.set(index, pages);
          if (recent.size > 12) recent.delete(recent.keys().next().value);
          resolve(pages);
        } catch (error) {
          reject(error);
        }
      }
      script.src = urls[index];
      script.onload = () => finish(true);
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    }).finally(() => pending.delete(index));
    pending.set(index, task);
    return task;
  }

  // يحتاج التسميع آية واحدة أحياناً قبل فتح تبويب المصحف.
  async function loadVerse(surah, verse) {
    const page = pageForVerse(surah, verse);
    const index = blocks.findIndex(([start, end]) => page >= start && page <= end);
    const pages = await loadBlock(index);
    const key = surah + ':' + verse;
    const tokens = pages[page - blocks[index][0]].lines.flatMap(line => line.words)
      .filter(word => word.verse_key === key);
    return {
      words: tokens.filter(w => w.type === 'word' && w.text !== '#1969'),
      end: tokens.find(w => w.type === 'end')
    };
  }

  async function loadSurah(number, spread = false) {
    const range = ranges[number];
    const first = range[0];
    const last = first + range.length - 2;
    // Pair consecutive pages from right to left. A missing neighbouring
    // block offline must not prevent reading the requested surah.
    const lo = spread && first % 2 === 0 ? first - 1 : first;
    const hi = spread && last % 2 === 1 ? last + 1 : last;
    const tasks = [];
    blocks.forEach(([start, end], index) => {
      if (end < lo || start > hi) return;
      const fetchPages = loadBlock(index);
      tasks.push(end < first || start > last ? fetchPages.catch(() => []) : fetchPages);
    });
    const pages = (await Promise.all(tasks)).flat().filter(p => p.page >= lo && p.page <= hi);
    const verses = new Map();
    for (const page of pages) {
      for (const line of page.lines) {
        for (const word of line.words) {
          const key = word.verse_key;
          if (!key || word.type === 'quarter') continue;
          if (!verses.has(key)) verses.set(key, { words: [], end: null });
          const verse = verses.get(key);
          if (word.type === 'end') verse.end = word;
          else if (word.type === 'word') verse.words.push(word);
        }
      }
    }
    for (let v = 1; v <= range.at(-1); v++) {
      const verse = verses.get(number + ':' + v);
      if (!verse?.words.length || !verse.end) throw new Error('Incomplete verse ' + number + ':' + v);
    }
    return { pages, verses };
  }

  return { loadSurah, loadVerse, pageForVerse, headers, urls };
}
