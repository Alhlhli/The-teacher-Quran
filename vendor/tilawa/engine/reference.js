export function pageRange(asset, page) {
    const p = asset.pages[page - 1];
    if (!Number.isInteger(page) || !p)
        throw new Error(`No Madani page ${page}`);
    return { from: { surah: p[0], ayah: p[1] }, to: { surah: p[2], ayah: p[3] } };
}
const GRAM_SIZE = 4;
/**
 * The connected form opened the way the word is said after a pause. The previous word's assimilated ending doubles
 * this word's first consonant in connected speech (وجوهٌ يومئذ: يييَومَءِذِن); a reader who stops between the two
 * starts it plainly, with the rest still joined to what follows (يَومَءِذِن). The isolated form keeps the plain onset.
 */
function plainOnset(connected, iso) {
    if (!connected || !iso || connected[0] !== iso[0])
        return undefined;
    const run = (s) => { let n = 1; while (s[n] === s[0])
        n++; return n; };
    const extra = run(connected) - run(iso);
    return extra > 0 ? connected.slice(extra) : undefined;
}
export function loadReferenceIndex(asset) {
    const words = [];
    const wordForms = [];
    const isolatedWordForms = [];
    const wordText = [];
    let phonemes = "";
    for (const ayah of asset.ayahs) {
        const base = phonemes.length;
        ayah.w.forEach((text, i) => {
            const end = i + 1 < ayah.o.length ? ayah.o[i + 1] : ayah.p.length;
            words.push({ surah: ayah.s, ayah: ayah.a, word: i + 1, start: base + ayah.o[i], end: base + end });
            const connected = ayah.p.slice(ayah.o[i], end);
            wordForms.push([...new Set([connected, ayah.iso[i], plainOnset(connected, ayah.iso[i])].filter((p) => !!p))]);
            isolatedWordForms.push(ayah.iso[i]);
            wordText.push(text);
        });
        phonemes += ayah.p;
    }
    const grams = new Map();
    for (let i = 0; i + GRAM_SIZE <= phonemes.length; i++) {
        const g = phonemes.slice(i, i + GRAM_SIZE);
        const list = grams.get(g);
        if (list)
            list.push(i);
        else
            grams.set(g, [i]);
    }
    const starts = words.map((w) => w.start);
    const wordAt = (offset) => {
        let lo = 0;
        let hi = starts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (starts[mid] <= offset)
                lo = mid;
            else
                hi = mid - 1;
        }
        return lo;
    };
    return {
        version: asset.version,
        inventoryId: asset.inventory.id,
        tokens: new Set(asset.inventory.tokens),
        phonemes,
        words,
        wordForms,
        isolatedWordForms,
        wordText,
        gramSize: GRAM_SIZE,
        grams,
        wordAt,
    };
}
