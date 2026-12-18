'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { track, indexReference, splitTake } = require('../js/tasmi-v4.js');
const { createTracker } = require('../vendor/tilawa/engine/tracker.js');
const { createEngine } = require('../vendor/tilawa/runtime/session.js');
const { loadReferenceIndex } = require('../vendor/tilawa/engine/reference.js');
const { cases } = require('./fixtures/quranlab-4.0.0.json');

async function run() {
  const verse = cases[0].input;
  const rows = [];
  verse.units.forEach((id, i) => {
    if (id !== 1) (rows[verse.words[i]] ??= { units: [] }).units.push(id);
  });
  const model = {
    tokens: { blank: 0, wordBar: 1 },
    reference: { fetch: async () => {}, words: async () => rows }
  };
  const build = (counts, signal = new AbortController().signal) => indexReference(model, counts, signal, () => {});
  const index = await build([1, 1]);
  const events = [];
  const passage = { surah: 2, fromAyah: 1, toAyah: 1 };
  const observe = track(index, passage, event => events.push(event));
  const tokens = verse.units.map(id => ({ id }));
  observe({ tokens, settled: 0 });
  assert.equal(events.length, 0);
  assert.equal(observe({ tokens: tokens.slice(0, -2), isFinal: true }), false);
  assert.equal(observe({ tokens, isFinal: true }), true);
  assert.ok(events.every(e => e.type === 'position' && e.observed.every(o => o.word.surah === 2)));
  assert.deepEqual(events.filter(e => e.state === 'locked').map(e => e.observed[0].word.word), [1, 2, 3, 4]);

  const free = idx => {
    const states = [];
    track(idx, null, e => states.push(e.state))({ tokens, isFinal: true });
    return states.at(-1);
  };
  assert.equal(free(index), 'ambiguous');
  assert.equal(free(await build([1])), 'locked');

  // V4: Skipping unheard words (1 word, 2 words, and start of ayah) advances smoothly without freezing.
  const single = await build([1]);
  for (const [order, expected] of [
    [[1, 3, 4], [1, 3, 4]],
    [[1, 4], [1, 4]],
    [[2, 3, 4], [2, 3, 4]]
  ]) {
    const seen = [], gaps = [];
    const follow = track(single, { surah: 1, fromAyah: 1, toAyah: 1 }, e => {
      gaps.push(...(e.untracked || []).map(w=>w.word));
      if (e.state === 'locked') seen.push(e.observed[0].word.word);
    });
    const spoken = order.flatMap(i => rows[i - 1].units.map(id => ({ id })));
    follow({ tokens: spoken, settled: spoken.length });
    follow({ tokens: spoken, isFinal: true });
    assert.deepEqual(seen, expected);
    assert.deepEqual(gaps, [1,2,3,4].filter(w=>!order.includes(w)));
  }
  // Incomplete ayah with skipped middle words is never treated as a full calibrated take.
  for (const order of [[1, 3, 4], [1, 4]]) {
    const audio = order.flatMap(i => rows[i - 1].units.map(id => ({ id })));
    assert.deepEqual(splitTake(single, { surah: 1, fromAyah: 1, toAyah: 1 }, { tokens: audio, isFinal: true }, []), []);
  }

  // V4: Competing identical phrase in another surah (84 vs 69) never jumps surahs,
  // and next surah (85) is only entered sequentially after finishing 84.
  const sequence = id => Array.from({ length: 16 }, (_, i) => id + (i % 6));
  const shared = sequence(50), start84 = sequence(20), end84 = sequence(30), start85 = sequence(40);
  const refs = new Map([[69, [shared, sequence(60)]], [84, [start84, shared, end84]], [85, [start85]]]);
  const cross = await indexReference({
    ...model,
    reference: { fetch: async () => {}, words: async s => (refs.get(s) || [sequence(70)]).map(units => ({ units })) }
  }, Array(85).fill(1), new AbortController().signal, () => {});
  for (const selected of [null, { surah: 84, fromAyah: 1, toSurah: 85, toAyah: 1 }]) {
    const seen = [], stream = [];
    const listen = track(cross, selected, e => {
      if (e.state === 'locked') seen.push(e.observed[0].word.surah);
    });
    const say = ids => {
      stream.push(...ids.map(id => ({ id })));
      listen({ tokens: stream, settled: stream.length });
    };
    say(start84);
    say(shared);
    say(sequence(60));
    say(start85);
    assert.deepEqual([...new Set(seen)], [84]);
    say(end84);
    say(start85);
    assert.deepEqual([...new Set(seen)], [84, 85]);
  }

  // V4: Refrain ayahs (like 101:1 "القارعة", 101:2 "ما القارعة", 101:3 "وما أدراك ما القارعة"):
  // repeating ayah 1 must not jump into ayah 2 or ayah 3.
  const qariah = [10, 11, 12, 13, 14, 15, 16, 17];
  const maa = [22, 34];
  const wamaAdraka = [25, 31, 22, 34, 4, 7, 18, 34, 19, 31];
  const surah101 = await indexReference({
    ...model,
    reference: {
      fetch: async () => {},
      words: async (_, a) => (a === 1 ? [qariah] : a === 2 ? [maa, qariah] : [wamaAdraka.slice(0, 4), wamaAdraka.slice(4), maa, qariah]).map(units => ({ units }))
    }
  }, [3], new AbortController().signal, () => {});
  const seen101 = [], stream101 = [];
  const follow101 = track(surah101, { surah: 1, fromAyah: 1, toAyah: 3 }, e => {
    if (e.state === 'locked') seen101.push(e.observed[0].word.ayah + ':' + e.observed[0].word.word);
  });
  const speak101 = ids => {
    stream101.push(...ids.map(id => ({ id })));
    follow101({ tokens: stream101, settled: stream101.length });
  };
  speak101(qariah);
  speak101(qariah); // repeated ayah 1 must NOT jump to ayah 2
  assert.deepEqual(seen101, ['1:1']);
  speak101(maa);
  speak101(qariah);
  assert.deepEqual(seen101, ['1:1', '2:1', '2:2']);

  // V4: Unheard final word of ayah 1 followed by ayah 2 advances sequentially to ayah 2 without skipping to ayah 3.
  const multiAyahWords = [
    [[2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13], [14, 15, 16, 17]],
    [[18, 19, 20, 21], [22, 23, 24, 25], [26, 27, 28, 29]],
    [[30, 31, 32, 33], [34, 35, 36, 37]]
  ];
  const threeAyahs = await indexReference({
    ...model,
    reference: { fetch: async () => {}, words: async (_, a) => multiAyahWords[a - 1].map(units => ({ units })) }
  }, [3], new AbortController().signal, () => {});
  const seenMulti = [], streamMulti = [];
  const followMulti = track(threeAyahs, { surah: 1, fromAyah: 1, toAyah: 3 }, e => {
    if (e.state === 'locked') seenMulti.push(e.observed[0].word.ayah + ':' + e.observed[0].word.word);
  });
  const speakMulti = ids => {
    streamMulti.push(...ids.map(id => ({ id })));
    followMulti({ tokens: streamMulti, settled: streamMulti.length });
  };
  // Speak words 1..3 of ayah 1 (word 4 unheard), try jumping to ayah 3 (ignored), then speak ayah 2 -> advances to ayah 2!
  speakMulti(multiAyahWords[0][0]);
  speakMulti(multiAyahWords[0][1]);
  speakMulti(multiAyahWords[0][2]);
  speakMulti(multiAyahWords[2][0]); // ayah 3 must be ignored!
  speakMulti(multiAyahWords[2][1]);
  assert.ok(seenMulti.every(x => x.startsWith('1:')));
  speakMulti(multiAyahWords[1][0]);
  speakMulti(multiAyahWords[1][1]);
  assert.ok(seenMulti.includes('2:1') && seenMulti.includes('2:2'));
  assert.ok(!seenMulti.some(x => x.startsWith('3:')));

  // V4: splitTake segmentation and wrongAyahStart guard.
  const model2 = { ...model, reference: { fetch: async () => {}, words: async (_, a) => (a === 1 ? rows : rows.slice(2)) } };
  const pair = await indexReference(model2, [2], new AbortController().signal, () => {});
  const timed = [...verse.units, ...verse.units.slice(11)].filter(x => x !== 1).map((id, i) => {
    const firstMs = i < 21 ? i * 200 : 5560 + (i - 21) * 150;
    return { id, firstMs, lastMs: firstMs + 80 };
  });
  const two = { surah: 1, fromAyah: 1, toAyah: 2 };
  const final = { tokens: timed, isFinal: true };
  assert.deepEqual(splitTake(pair, two, final, [[3680, 4420]]).map(x => x.ayah), [1, 2]);
  const afterFirst = [];
  const withTail = track(pair, two, e => { if (e.state === 'locked') afterFirst.push(e.observed[0].word); });
  const wrongAyahStart = [...tokens, ...rows[3].units.map(id => ({ id }))];
  withTail({ tokens: wrongAyahStart, isFinal: true });
  assert.deepEqual(afterFirst.map(w => w.ayah), [1, 1, 1, 1]);
  const gapThenComplete = { ...final, tokens: timed.filter((_, i) => i < 9 || i >= 16) };
  assert.deepEqual(splitTake(pair, two, gapThenComplete, [[3680, 4420]]).map(x => x.ayah), [2]);
  assert.equal(splitTake(pair, two, final, []).length, 0);
  assert.equal(splitTake(pair, two, final, [[3680, 4100]]).length, 0);
  assert.equal(splitTake(pair, two, { ...final, isFinal: false }, [[3680, 4420]]).length, 0);

  // Tilawa: Build a synthetic reference with multiple surahs & ayahs (including shared twins and short refrains)
  // and verify unheard-word skipping AND zero jumping across ayahs or surahs!
  const mkAyah = (s, a, ws) => {
    const o = [];
    let p = '';
    for (const w of ws) { o.push(p.length); p += w; }
    return { s, a, w: ws, o, p, iso: ws };
  };
  const tilawaAyahs = [
    mkAyah(1, 1, ['بِسمِ', 'اللَّهِ', 'الرَّحمَنِ', 'الرَّحِيمِ']),
    mkAyah(1, 2, ['الحَمدُ', 'لِلَّهِ', 'رَبِّ', 'العَالَمِينَ']),
    mkAyah(1, 3, ['الرَّحمَنِ', 'الرَّحِيمِ']),
    mkAyah(1, 4, ['مَالِكِ', 'يَومِ', 'الدِّينِ']),
    mkAyah(69, 1, ['فَسَوفَ', 'يُحَاسَبُ', 'حِسَابًا', 'شَدِيدًا', 'جِدًّا']),
    mkAyah(84, 1, ['إِذَا', 'السَّمَاءُ', 'انشَقَّت']),
    mkAyah(84, 2, ['فَسَوفَ', 'يُحَاسَبُ', 'حِسَابًا', 'يَسِيرًا']),
    mkAyah(85, 1, ['وَالسَّمَاءِ', 'ذَاتِ', 'البُرُوجِ'])
  ];
  const allTokens = [...new Set(tilawaAyahs.flatMap(a => [...a.p]))];
  const tIndex = loadReferenceIndex({ version: 'test-1', inventory: { id: 'test-inv', tokens: allTokens }, ayahs: tilawaAyahs });
  let frame = 0;
  const toEv = str => ({
    inventory: 'test-inv',
    frameMs: 40,
    phonemes: [...str].map(p => ({ p, start: frame, end: frame++, conf: 0.95 }))
  });

  // 1) Tilawa skips unheard middle words inside an ayah (words 2 & 3 of 1:2 unheard) and continues to 1:3!
  {
    frame = 0;
    const trk = createTracker(tIndex, {
      mode: 'memorization',
      passage: { from: { surah: 1, ayah: 1, word: 1 }, to: { surah: 1, ayah: 4, word: 3 } }
    });
    const locks = [];
    const pushStr = s => {
      for (const e of trk.push(toEv(s))) {
        if (e.state === 'locked' && e.observed[0]) {
          const w = e.observed[0].word;
          locks.push(`${w.surah}:${w.ayah}:${w.word}`);
        }
      }
    };
    pushStr('بِسمِاللَّهِالرَّحمَنِالرَّحِيمِ');
    pushStr('الحَمدُ'); // word 1 of 1:2
    // words 2 & 3 ('لِلَّهِ', 'رَبِّ') unheard!
    pushStr('العَالَمِينَ'); // word 4 of 1:2 -> skips unheard words and locks 1:2:4!
    assert.ok(locks.includes('1:2:4'), 'Expected Tilawa to skip unheard words to 1:2:4, got ' + locks.join(','));
    // Attempt to jump straight to 1:4 while skipping 1:3 -> must NOT jump to 1:4!
    pushStr('مَالِكِيَومِالدِّينِ');
    assert.ok(!locks.some(x => x.startsWith('1:4:')), 'Tilawa must not jump over 1:3 to 1:4, got ' + locks.join(','));
    // Now recite 1:3 -> tracks 1:3, then 1:4!
    pushStr('الرَّحمَنِالرَّحِيمِ');
    pushStr('مَالِكِيَومِالدِّينِ');
    assert.ok(locks.includes('1:3:2') && locks.includes('1:4:3'), 'Expected sequential 1:3 -> 1:4, got ' + locks.join(','));
  }

  // 2) Tilawa never relocates to Surah 69 when reciting shared phrase in Surah 84 (both memorization & free mode),
  // and never jumps to Surah 85 when passage ends at Surah 84!
  for (const mode of ['memorization', 'free']) {
    frame = 0;
    const trk = createTracker(tIndex, {
      mode,
      passage: mode === 'memorization'
        ? { from: { surah: 84, ayah: 1, word: 1 }, to: { surah: 84, ayah: 2, word: 4 } }
        : null
    });
    const surahs = new Set();
    const pushStr = s => {
      for (const e of trk.push(toEv(s))) {
        if (e.state === 'locked' && e.observed[0]) surahs.add(e.observed[0].word.surah);
      }
    };
    pushStr('إِذَاالسَّمَاءُانشَقَّت');
    pushStr('فَسَوفَيُحَاسَبُحِسَابًا');
    pushStr('شَدِيدًاجِدًّا'); // Surah 69 continuation -> must NOT jump to Surah 69!
    if (mode === 'memorization') {
      pushStr('وَالسَّمَاءِذَاتِالبُرُوجِ'); // Surah 85 outside passage -> must NOT enter Surah 85!
    }
    assert.deepEqual([...surahs], [84]);
  }

  // 3) Tilawa full session (createEngine: tracker + local + checker) with phrases, 1-word refrain ayahs (Surah 101),
  // unheard final word crossing into next ayah, and sequential surah boundary progression!
  {
    const s101Ayahs = [
      ...tilawaAyahs,
      mkAyah(101, 1, ['القَارِعَةُ']),
      mkAyah(101, 2, ['مَا', 'القَارِعَةُ']),
      mkAyah(101, 3, ['وَمَا', 'أَدرَاكَ', 'مَا', 'القَارِعَةُ'])
    ];
    const tok101 = [...new Set(s101Ayahs.flatMap(a => [...a.p]))];
    const ref101 = loadReferenceIndex({ version: 'test-2', inventory: { id: 'test-inv', tokens: tok101 }, ayahs: s101Ayahs });
    const engine = createEngine({
      reference: ref101,
      phrases: { phrases: [] },
      model: { manifest: { id: 'test-m', inventory: 'test-inv', sampleRate: 16000, frameMs: 40, tokens: tok101, states: [] }, supported: [] }
    });

    // 101:1 -> repeat 101:1 (must stay 101:1!) -> 101:2 -> 101:3 with word 2 unheard (skips to word 4!)
    frame = 0;
    const s101 = engine.startMemorization({ surah: 101, fromAyah: 1, toAyah: 3 }, { confirm: { after: 'next-word' } });
    const pos101 = [];
    s101.subscribe(e => {
      if (e.type === 'position' && e.state === 'locked' && e.observed[0]) {
        const w = e.observed[0].word;
        pos101.push(`${w.ayah}:${w.word}`);
      }
    });
    const feed = (sess, str) => {
      const phonemes = [...str].map(p => { const s = frame; frame += 3; return { p, start: s, end: frame - 1, conf: 0.95 }; });
      const silenceEnd = (frame += 8);
      return sess.pushEvidence({
        inventory: 'test-inv',
        frameMs: 40,
        posteriors: { k: 1, startFrame: phonemes[0].start, nFrames: silenceEnd - phonemes[0].start, ids: new Array(silenceEnd - phonemes[0].start).fill(1), probs: new Array(silenceEnd - phonemes[0].start).fill(0.95) },
        phonemes
      });
    };
    feed(s101, 'القَارِعَةُ');
    assert.deepEqual(pos101, ['1:1'], '1-word opening ayah 101:1 must lock immediately');
    feed(s101, 'القَارِعَةُ');
    assert.ok(pos101.every(p => p === '1:1'), 'Repeating 101:1 must not jump into 101:2: ' + pos101.join(','));
    feed(s101, 'مَاالقَارِعَةُ');
    assert.ok(pos101.includes('2:2'), 'Expected 101:2:2, got ' + pos101.join(','));
    // In 101:3, skip word 2 ('أَدرَاكَ') as unheard!
    feed(s101, 'وَمَا');
    feed(s101, 'مَاالقَارِعَةُ');
    s101.endEvidence();
    assert.equal(pos101.at(-1), '3:4', 'Expected skipping unheard word in 101:3 to reach 3:4, got ' + pos101.join(','));

    // Unheard final word of 84:1 ('انشَقَّت') -> reciter continues into 84:2 -> advances to 84:2, then 85:1 when continuous!
    frame = 0;
    const s84 = engine.startMemorization({ surah: 84, fromAyah: 1, toSurah: 85, toAyah: 1 }, { confirm: { after: 'next-word' } });
    const pos84 = [];
    s84.subscribe(e => {
      if (e.type === 'position' && e.state === 'locked' && e.observed[0]) {
        const w = e.observed[0].word;
        pos84.push(`${w.surah}:${w.ayah}:${w.word}`);
      }
    });
    feed(s84, 'إِذَاالسَّمَاءُ'); // word 3 of 84:1 unheard!
    feed(s84, 'فَسَوفَيُحَاسَبُحِسَابًايَسِيرًا'); // continues into 84:2
    assert.ok(pos84.includes('84:2:4'), 'Expected unheard final word of 84:1 to still transition into 84:2, got ' + pos84.join(','));
    assert.ok(!pos84.some(p => p.startsWith('69:')), 'Must never jump to Surah 69');
    feed(s84, 'وَالسَّمَاءِذَاتِالبُرُوجِ'); // after finishing 84:2, enters 85:1 sequentially
    s84.endEvidence();
    assert.equal(pos84.at(-1), '85:1:3', 'Expected sequential transition to 85:1:3, got ' + pos84.join(','));
  }

  // 4) Static integrity check: tasmi.js parses cleanly and every DOM ID cached in tasmi.js exists in index.html.
  {
    const root = path.resolve(__dirname, '..');
    const tasmiSrc = fs.readFileSync(path.join(root, 'tasmi.js'), 'utf8');
    new vm.Script(tasmiSrc, { filename: 'tasmi.js' });
    assert.ok(!/tasmi-follow|tasmiLevel|mushafLevel|currentLevel|renderLevels/.test(tasmiSrc));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.ok(!/tasmiLevel|mushafLevel/.test(html));
    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
    const cacheBlock = tasmiSrc.match(/function cacheDom\(\)\s*\{\s*const ids\s*=\s*\[([\s\S]*?)\];/)?.[1] || '';
    const expectedIds = [...cacheBlock.matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.ok(expectedIds.length > 50);
    const missing = expectedIds.filter(id => !htmlIds.has(id));
    assert.deepEqual(missing, [], 'Missing DOM IDs in index.html: ' + missing.join(', '));
  }

  await assert.rejects(build([1], AbortSignal.abort()), { name: 'AbortError' });
  console.log('V4 & Tilawa unheard-word skipping, sequential ayah/surah bounds, refrain protection, splitTake and cancellation passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
