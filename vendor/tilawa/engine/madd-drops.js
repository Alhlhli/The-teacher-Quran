import { wordSkeletons } from "./parallel-phrases.js";
/** Madd letters in the reference inventory. A run of these at a word end is the long vowel. */
const MADD = new Set(["ا", "ۦ", "ۥ", "A", "I", "U"]);
const CONSONANTS = new Set("ءبتثجحخدذرزسشصضطظعغفقكلمنهوي");
export const isMaddLetter = (p) => MADD.has(p);
function isMaddCode(c) {
    return c === 0x0627 || c === 0x06e6 || c === 0x06e5 || c === 65 || c === 73 || c === 85;
}
/**
 * Last consonant of the word once its final madd run is set aside. The duration of a connected madd is measured
 * from this consonant's onset to the next word's hamza.
 */
export function stemConsonant(phonemes, start, end) {
    let i = end - 1;
    while (i >= start && MADD.has(phonemes[i]))
        i--;
    while (i >= start && !CONSONANTS.has(phonemes[i]))
        i--;
    return i;
}
const cache = new WeakMap();
export function maddSites(index) {
    const hit = cache.get(index);
    if (hit)
        return hit;
    const ws = wordSkeletons(index);
    const empty = { munfasil: new Map(), drops: new Map() };
    if (!ws) {
        cache.set(index, empty);
        return empty;
    }
    const { skels, ids, idBySkel } = ws;
    const words = index.words;
    const phonemes = index.phonemes;
    const nWords = words.length;
    const munfasil = new Map();
    const drops = new Map();
    const byShortId = new Map();
    let candidateCount = 0;
    for (let i = 0; i < nWords - 1; i++) {
        const w = words[i];
        if (w.end <= w.start || !isMaddCode(phonemes.charCodeAt(w.end - 1)))
            continue;
        const n = words[i + 1];
        if (n.surah !== w.surah || n.ayah !== w.ayah || n.end <= n.start || phonemes.charCodeAt(n.start) !== 0x0621)
            continue;
        munfasil.set(i, i + 1);
        const sk = skels[i] ?? "";
        if (sk.length < 2)
            continue;
        const last = sk.charCodeAt(sk.length - 1);
        if (last !== 0x0627 && last !== 0x0648 && last !== 0x064a)
            continue;
        const shortId = idBySkel.get(sk.slice(0, -1));
        if (shortId === undefined)
            continue;
        if (i + 3 >= nWords || words[i + 3].surah !== w.surah)
            continue;
        const cand = { i, surah: w.surah, ayah: w.ayah, s1: ids[i + 1], s2: ids[i + 2], s3: ids[i + 3] };
        const list = byShortId.get(shortId);
        if (list)
            list.push(cand);
        else
            byShortId.set(shortId, [cand]);
        candidateCount++;
    }
    if (candidateCount > 0) {
        for (let j = 0; j + 4 <= nWords; j++) {
            const cands = byShortId.get(ids[j]);
            if (!cands)
                continue;
            const there = words[j];
            if (there.surah !== words[j + 3].surah)
                continue;
            if (there.end <= there.start || isMaddCode(phonemes.charCodeAt(there.end - 1)))
                continue;
            const id1 = ids[j + 1], id2 = ids[j + 2], id3 = ids[j + 3];
            for (let c = 0; c < cands.length; c++) {
                const cand = cands[c];
                if (drops.has(cand.i))
                    continue;
                if (cand.s1 !== id1 || cand.s2 !== id2 || cand.s3 !== id3)
                    continue;
                if (there.surah === cand.surah && there.ayah === cand.ayah)
                    continue;
                drops.set(cand.i, { next: cand.i + 1, alt: phonemes.slice(there.start, there.end) });
            }
        }
    }
    const sites = { munfasil, drops };
    cache.set(index, sites);
    return sites;
}
