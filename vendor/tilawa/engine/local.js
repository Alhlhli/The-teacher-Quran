import { CONSONANTS, UNIT, deletionCost, insertionCost, subCost } from "./fuzzy.js";
/**
 * Jumping to another word start: back for a repeat or self-correction, ahead for a skip. Both cost the same, so where
 * a landing word's opening also occurs earlier in the window the audio decides, not the direction.
 */
const JUMP_COST = 2 * UNIT;
/** Per phoneme of jump distance; small enough to only break ties, in favour of the nearer landing. */
const JUMP_DISTANCE = 1e-3;
/**
 * Entering the next surah: reciters say a basmala between surahs, which the tracker hands to sequential boundary
 * progression, so what reaches a surah's end here shouldn't slide into the next surah's opening unprompted.
 */
const SURAH_ENTRY = 3 * UNIT;
/** Recent cost is averaged over this many observed phonemes. */
const RECENT = 16;
/**
 * Streaming alignment confined sequentially to the active ayah (allowing word skips for unheard words and intra-ayah
 * repeats) and opening only the immediately following sequential ayah when near/at the end of the active ayah.
 */
export function createLocalSearch(index, start, options = {}) {
    const counting = options.countMatches !== false;
    const consonants = options.countConsonants === true && counting;
    const passage = options.passage;
    const maxOffset = passage?.to ?? index.phonemes.length;
    const ref = index.phonemes;
    const ayahOfWord = [];
    const ayahStart = [];
    const ayahEnd = [];
    const ayahSurah = [];
    const ayahFirstWordEnd = [];
    const ayahLastWordStart = [];
    const ayahWordCount = [];
    const ayahSpokenStarts = [];
    index.words.forEach((w, i) => {
        const prev = index.words[i - 1];
        if (!prev || prev.surah !== w.surah || prev.ayah !== w.ayah) {
            ayahStart.push(w.start);
            ayahSurah.push(w.surah);
            ayahFirstWordEnd.push(w.end);
            ayahLastWordStart.push(w.start);
            ayahWordCount.push(0);
            ayahSpokenStarts.push([]);
        }
        const a = ayahStart.length - 1;
        ayahOfWord.push(a);
        ayahEnd[a] = w.end;
        if (w.end > w.start) {
            if (ayahWordCount[a] === 0)
                ayahFirstWordEnd[a] = w.end;
            ayahLastWordStart[a] = w.start;
            ayahWordCount[a]++;
            ayahSpokenStarts[a].push(w.start);
        }
    });
    const wordStarts = new Set(index.words.map((w) => w.start));
    // At-Tawba is the one surah entered without a basmala.
    const surahFirst = new Set(index.words.filter((w, i) => i > 0 && w.surah !== index.words[i - 1].surah && w.surah !== 9).map((w) => w.start));
    const surahOf = (offset) => index.words[index.wordAt(Math.min(index.phonemes.length - 1, Math.max(0, offset)))].surah;
    const entry = (offset) => (surahFirst.has(offset) ? SURAH_ENTRY : 0);
    const crossing = (offset) => (surahOf(offset) === surahOf(Math.max(0, best - 1)) ? 0 : SURAH_ENTRY);

    const canOpenNext = (a, maxOff) => {
        if (a < 0 || a + 1 >= ayahStart.length || ayahStart[a + 1] >= maxOffset)
            return false;
        if (ayahSurah[a + 1] !== ayahSurah[a])
            return maxOff > ayahLastWordStart[a];
        if (ayahWordCount[a] <= 1)
            return maxOff >= ayahEnd[a] - 1;
        if (maxOff <= ayahStart[a])
            return false;
        let remaining = 0;
        for (const ws of ayahSpokenStarts[a])
            if (ws >= maxOff)
                remaining++;
        return remaining <= 2;
    };

    const initialWordIdx = start.offset > start.origin
        ? index.wordAt(Math.min(index.phonemes.length - 1, start.offset - 1))
        : index.wordAt(Math.min(index.phonemes.length - 1, Math.max(0, start.offset)));
    let ayah = ayahOfWord[initialWordIdx];
    let maxInAyah = Math.max(ayahStart[ayah], Math.min(ayahEnd[ayah], start.offset));
    let nextOpen = false;
    let lo = 0;
    let hi = 0;
    let cost = new Float64Array(0);
    let origin = new Int32Array(0);
    let edits = new Int32Array(0);
    /** Exact matches of each state's current word along its best path (`LocalPosition.wordMatches`). */
    let matches = new Int32Array(0);
    /** Exact consonant matches of each state's current word along its best path (`LocalPosition.consonantMatches`). */
    let consonantHits = new Int32Array(0);
    /** Exact matches of the word before each state's current word along its best path (`LocalPosition.previousMatches`). */
    let previous = new Int32Array(0);
    let best = Math.min(maxOffset, start.offset);
    const recent = [];

    const resize = (targetAyah, openNext) => {
        const newLo = ayahStart[targetAyah];
        const rawHi = openNext ? ayahFirstWordEnd[targetAyah + 1] : ayahEnd[targetAyah];
        const newHi = Math.max(newLo, Math.min(maxOffset, rawHi));
        if (cost.length && targetAyah === ayah && openNext === nextOpen && newLo === lo && newHi === hi)
            return;
        ayah = targetAyah;
        nextOpen = openNext;
        const c = new Float64Array(newHi - newLo + 1).fill(Infinity);
        const o = new Int32Array(c.length);
        const e = new Int32Array(c.length);
        const m = new Int32Array(counting ? c.length : 0);
        const q = new Int32Array(consonants ? c.length : 0);
        const r = new Int32Array(consonants ? c.length : 0);
        for (let i = 0; i < c.length; i++) {
            const old = newLo + i - lo;
            if (old >= 0 && old < cost.length) {
                c[i] = cost[old];
                o[i] = origin[old];
                e[i] = edits[old];
                if (counting)
                    m[i] = matches[old];
                if (consonants) {
                    q[i] = consonantHits[old];
                    r[i] = previous[old];
                }
            }
        }
        lo = newLo;
        hi = newHi;
        cost = c;
        origin = o;
        edits = e;
        matches = m;
        consonantHits = q;
        previous = r;
    };

    resize(ayah, canOpenNext(ayah, maxInAyah));
    const initIdx = Math.max(0, Math.min(cost.length - 1, best - lo));
    best = lo + initIdx;
    cost[initIdx] = 0;
    origin[initIdx] = Math.max(lo, Math.min(best, start.origin));
    edits[initIdx] = start.edits;

    if (counting) matches[initIdx] = start.wordMatches ?? 0;
    if (consonants) consonantHits[initIdx] = start.consonantMatches ?? 0;
    return {
        step(p) {
            const n = cost.length;
            const base = cost[best - lo];
            // refinements.passageWindow: from inside the declared passage, no jump lands past its end.
            const jumpsTo = passage && best >= passage.from && best <= passage.to ? passage.to : Infinity;
            const c = new Float64Array(n);
            const o = new Int32Array(n);
            const e = new Int32Array(n);
            const m = new Int32Array(counting ? n : 0);
            const q = new Int32Array(consonants ? n : 0);
            const r = new Int32Array(consonants ? n : 0);
            const curStart = ayahStart[ayah];
            const curEnd = ayahEnd[ayah];
            const nextStart = nextOpen ? ayahStart[ayah + 1] : -1;
            for (let i = 0; i < n; i++) {
                const at = lo + i;
                let bc = cost[i] + insertionCost(ref, at, p);
                let bo = origin[i];
                let be = edits[i] + 1;
                let bm = counting ? matches[i] : 0;
                let bq = consonants ? consonantHits[i] : 0;
                let br = consonants ? previous[i] : 0;
                if (i > 0) {
                    const atNextStart = nextOpen && at - 1 === nextStart;
                    const s = subCost(ref[at - 1], p) + entry(at - 1);
                    const edit = ref[at - 1] === p ? 0 : 1;
                    // Consuming a word's first phoneme starts counting that word's matches afresh.
                    const opens = wordStarts.has(at - 1);
                    // A consonant heard as written counts once however long it is held: a doubled one is one consonant.
                    const hit = consonants && edit === 0 && CONSONANTS.has(p) && (opens || ref[at - 2] !== p) ? 1 : 0;
                    const soundFits = !atNextStart || subCost(ref[at - 1], p) < UNIT;
                    // Consume reference on a tie only when the sound matches or is confusable; pure mismatches hold position.
                    const consumeWins = soundFits && ((edit === 0 || s < UNIT) ? cost[i - 1] + s <= bc : cost[i - 1] + s < bc);
                    if (consumeWins) {
                        bc = cost[i - 1] + s;
                        bo = origin[i - 1];
                        be = edits[i - 1] + edit;
                        if (counting)
                            bm = (opens ? 0 : matches[i - 1]) + 1 - edit;
                        if (consonants) {
                            bq = (opens ? 0 : consonantHits[i - 1]) + hit;
                            br = opens ? matches[i - 1] : previous[i - 1];
                        }
                    }
                    const from = at - 1;
                    if (soundFits && (from < curEnd || from === nextStart) && from !== best && from < jumpsTo && wordStarts.has(from)) {
                        // refinements.restartNoEntry: back to the first word of the surah the search is in is a restart, no entry.
                        const enter = entry(at - 1) && !(options.restartNoEntry && !crossing(from)) ? entry(at - 1) : 0;
                        const j = base + JUMP_COST + Math.abs(from - best) * JUMP_DISTANCE + s - entry(at - 1) + enter + (entry(at - 1) ? 0 : crossing(from));
                        if (j < bc) {
                            bc = j;
                            bo = from;
                            be = edit;
                            bm = 1 - edit;
                            bq = hit;
                            br = 0;
                        }
                    }
                    const d = c[i - 1] + deletionCost(ref, at - 1) + entry(at - 1);
                    if (!atNextStart && d < bc) {
                        bc = d;
                        bo = o[i - 1];
                        be = e[i - 1] + 1;
                        if (counting)
                            bm = opens ? 0 : m[i - 1];
                        if (consonants) {
                            bq = opens ? 0 : q[i - 1];
                            br = opens ? m[i - 1] : r[i - 1];
                        }
                    }
                }
                c[i] = bc;
                o[i] = bo;
                e[i] = be;
                if (counting)
                    m[i] = bm;
                if (consonants) {
                    q[i] = bq;
                    r[i] = br;
                }
            }
            // Lowest cost wins; ties go to the state nearest plain forward progress.
            let k = -1;
            for (let i = 0; i < n; i++) {
                if (k === -1 || c[i] < c[k] || (c[i] === c[k] && Math.abs(lo + i - best - 1) < Math.abs(lo + k - best - 1)))
                    k = i;
            }
            const min = c[k];
            for (let i = 0; i < n; i++)
                c[i] -= min;
            recent.push(min - base);
            if (recent.length > RECENT)
                recent.shift();
            cost = c;
            origin = o;
            edits = e;
            matches = m;
            consonantHits = q;
            previous = r;
            best = lo + k;

            if (best <= curEnd) {
                if (best > maxInAyah)
                    maxInAyah = best;
                const open = canOpenNext(ayah, maxInAyah);
                if (open !== nextOpen)
                    resize(ayah, open);
            }
            else if (nextOpen) {
                const minAdvance = Math.min(ayahFirstWordEnd[ayah + 1], ayahStart[ayah + 1] + 2);
                const last2 = recent.length >= 2
                    ? (recent.at(-1) + recent.at(-2)) / 2 / UNIT
                    : (recent.at(-1) ?? 0) / UNIT;
                if (best >= minAdvance && last2 <= 0.35) {
                    const nextAyah = ayah + 1;
                    maxInAyah = Math.min(ayahEnd[nextAyah], best);
                    resize(nextAyah, canOpenNext(nextAyah, maxInAyah));
                }
            }
        },
        position() {
            const i = best - lo;
            const recentCost = recent.length ? recent.reduce((a, b) => a + b, 0) / UNIT / recent.length : 0;
            return {
                offset: best, origin: origin[i], edits: edits[i], recentCost, stepCost: (recent.at(-1) ?? 0) / UNIT,
                wordMatches: counting ? matches[i] : 0, consonantMatches: consonants ? consonantHits[i] : 0, previousMatches: consonants ? previous[i] : 0,
            };
        },
        windowInfo() {
            return {
                ayah,
                curStart: ayahStart[ayah],
                curEnd: ayahEnd[ayah],
                nextStart: nextOpen ? ayahStart[ayah + 1] : -1,
                nextEnd: nextOpen ? Math.min(maxOffset, ayahEnd[ayah + 1]) : -1,
                nextSurah: ayah + 1 < ayahSurah.length ? ayahSurah[ayah + 1] : -1,
                atSurahEnd: ayah + 1 < ayahSurah.length && ayahSurah[ayah + 1] !== ayahSurah[ayah] && maxInAyah > ayahLastWordStart[ayah],
            };
        },
        // Steps replace the arrays rather than writing into them, so a saved state can share them.
        save: () => ({ lo, hi, cost, origin, edits, matches, consonantHits, previous, best, ayah, maxInAyah, nextOpen, recent: [...recent] }),
        restore(state) {
            const s = state;
            ({ lo, hi, cost, origin, edits, matches, consonantHits, previous, best, ayah, maxInAyah, nextOpen } = s);
            recent.splice(0, recent.length, ...s.recent);
        },
    };
}
