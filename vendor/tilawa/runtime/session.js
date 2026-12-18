import { EVENT_SCHEMA_VERSION, HeadsBuffer, TRACKER_ACQUIRE_MS, createChecker, createTracker, trackerInput } from "../engine/index.js";
import { Resampler } from "./audio.js";
import { capabilities } from "./capabilities.js";
import { addInsertionEvidence, insertionCells } from "./seam-insertion.js";
import { spliceContextFreeGaps } from "./gap-decode.js";
import { createListener } from "./listener.js";
export function createEngine(options) {
    const { reference: index, phrases, model } = options;
    if (model.manifest.inventory !== index.inventoryId)
        throw new Error(`Model inventory ${model.manifest.inventory} does not match reference ${index.inventoryId}`);
    const caps = {
        type: "capabilities",
        v: EVENT_SCHEMA_VERSION,
        modelVersion: model.manifest.id,
        referenceVersion: index.version,
        ...capabilities(model.supported),
    };
    function declare(p) {
        const toSurah = p.toSurah ?? p.surah;
        const words = (s, ayah) => index.words.filter((w) => w.surah === s && w.ayah === ayah && w.end > w.start);
        const first = words(p.surah, p.fromAyah)[0];
        const last = words(toSurah, p.toAyah).at(-1);
        if (!first || !last || toSurah < p.surah || (toSurah === p.surah && p.toAyah < p.fromAyah))
            throw new RangeError(`No passage ${p.surah}:${p.fromAyah}-${toSurah}:${p.toAyah}`);
        const ref = (w) => ({ surah: w.surah, ayah: w.ayah, word: w.word });
        return { from: ref(first), to: ref(last) };
    }
    function start(mode, passage, policy = {}) {
        const trackerOptions = { mode, phrases, acquireMs: passage ? 200 : TRACKER_ACQUIRE_MS, refinements: policy.refinements, ...(passage && { passage }) };
        const tracker = createTracker(index, trackerOptions);
        const recordLegacyGaps = options.recordEvidence && !index.boundary;
        const useWordVerifier = !!(policy.pronunciation && model.wordVerifier && model.wordVerifier.spec.inventory === index.inventoryId);
        const pronCfg = typeof policy.pronunciation === "object" ? policy.pronunciation : {};
        const checkerOptions = {
            phrases,
            policy: {
                countResolved: policy.countSelfCorrections ?? false, confirm: policy.confirm, minConfidence: policy.minConfidence, refinements: policy.refinements,
            },
            ...(passage && { passage }),
            ...(policy.pronunciation
                ? {
                    mode: "pronunciation",
                    ...(typeof policy.pronunciation === "object" && { pronunciation: policy.pronunciation }),
                    ...(useWordVerifier && { externalPronunciationVerifier: true }),
                }
                : {}),
        };
        const checker = createChecker(index, checkerOptions);
        const listener = createListener(model, { posteriors: true, ...(useWordVerifier && { keepFbank: true }), ...options.listener });
        const wordIndex = recordLegacyGaps ? new Map(index.words.map((w, i) => [`${w.surah}:${w.ayah}:${w.word}`, i])) : null;
        const locks = [];
        const noteLocks = (events) => {
            if (!wordIndex)
                return;
            for (const ev of events) {
                if (ev.type !== "position" || ev.state !== "locked" || !ev.expected)
                    continue;
                const wi = wordIndex.get(`${ev.expected.surah}:${ev.expected.ayah}:${ev.expected.word}`);
                if (wi !== undefined && locks.at(-1)?.wi !== wi)
                    locks.push({ wi, timeMs: ev.timeMs });
            }
        };
        const rate = model.manifest.sampleRate;
        const pcmParts = [];
        let pcmResampler = null;
        const keepAudio = (samples, sampleRate) => {
            if (!recordLegacyGaps && !model.insertionTeacher)
                return;
            let pcm = samples;
            if (sampleRate !== rate) {
                if (!pcmResampler || pcmResampler.from !== sampleRate)
                    pcmResampler = new Resampler(sampleRate, rate);
                pcm = pcmResampler.push(samples);
            }
            if (pcm.length)
                pcmParts.push(Float32Array.from(pcm));
        };
        const subscribers = new Set();
        let queue = Promise.resolve();
        const emit = (events) => {
            for (const e of events)
                for (const s of subscribers)
                    s(e);
            return events;
        };
        const recorded = [];
        const auxiliaryMistakes = [];
        const cells = evidenceGrid(policy.evidenceMs ?? model.manifest.frameMs);
        const feed = (ready) => ready.flatMap(step);
        const step = (e) => {
            if (options.recordEvidence || model.insertionTeacher)
                recorded.push(e);
            // Posteriors feed the checker's local-window check only; the tracker runs on the decode.
            const out = tracker.push(trackerInput(e));
            if (recordLegacyGaps)
                noteLocks(out);
            return emit([...out, ...checker.push(e, out)]);
        };
        const finish = () => {
            const out = tracker.end();
            if (recordLegacyGaps)
                noteLocks(out);
            return emit([...out, ...checker.end(out)]);
        };
        const verifyQueuedWords = async () => {
            if (!useWordVerifier || !model.wordVerifier)
                return [];
            const words = checker.drainPronunciationWords();
            if (!words.length)
                return [];
            const emittedVerified = [];
            for (const site of words) {
                const judgments = await model.wordVerifier.verifyWord(site, listener.fbankSlice, listener.frames, index, pronCfg);
                if (judgments.length) {
                    emittedVerified.push(...emit(checker.applyPronunciationJudgments(judgments)));
                }
            }
            return emittedVerified;
        };
        /** Audio calls run one at a time even when the caller doesn't await them (an AudioWorklet callback won't). */
        const serial = (f) => {
            const run = queue.then(f);
            queue = run.then(() => undefined, () => undefined);
            return run;
        };
        return {
            mode,
            passage,
            capabilities: caps,
            subscribe(fn) {
                subscribers.add(fn);
                fn(caps);
                return () => subscribers.delete(fn);
            },
            pushAudio: (samples, sampleRate) => serial(async () => {
                keepAudio(samples, sampleRate);
                const e = await listener.push(samples, sampleRate);
                if (e)
                    cells.add(e);
                const out = feed(cells.ready(listener.decoded));
                const verified = await verifyQueuedWords();
                return verified.length ? [...out, ...verified] : out;
            }),
            end: () => serial(async () => {
                if (pcmResampler) {
                    const tail = pcmResampler.flush();
                    if (tail.length)
                        pcmParts.push(Float32Array.from(tail));
                }
                const e = await listener.end();
                if (e)
                    cells.add(e);
                const events = [...feed(cells.rest()), ...finish()];
                const verified = await verifyQueuedWords();
                if (verified.length)
                    events.push(...verified);
                if (pcmParts.length) {
                    const n = pcmParts.reduce((s, p) => s + p.length, 0);
                    const audio = new Float32Array(n);
                    let o = 0;
                    for (const part of pcmParts) {
                        audio.set(part, o);
                        o += part.length;
                    }
                    const spliced = recordLegacyGaps && locks.length > 1
                        ? await spliceContextFreeGaps(model, audio, rate, recorded, locks, index) : recorded;
                    const enriched = await addInsertionEvidence(model, audio, spliced, index, phrases);
                    recorded.splice(0, recorded.length, ...enriched);
                    if (model.insertionTeacher) {
                        // Auxiliary replay cannot replace primary events or change the live tracker.
                        // Only newly certified seam additions are published at end().
                        const reviewTracker = createTracker(index, trackerOptions);
                        const review = createChecker(index, checkerOptions);
                        for (const e of insertionCells(enriched))
                            review.push(e, reviewTracker.push(trackerInput(e)));
                        review.end(reviewTracker.end());
                        const known = new Set(checker.mistakes().filter(e => e.errorClass === "added_word")
                            .map(e => JSON.stringify(e.location)));
                        const certificates = enriched.flatMap(e => e.phonemes.flatMap(p => p.seamInsertions ?? []));
                        for (const e of review.mistakes()) {
                            if (e.errorClass !== "added_word" || known.has(JSON.stringify(e.location)) ||
                                !certificates.some(c => c.marginal > 0.5 && c.observed === e.observed &&
                                    c.word.surah === e.location.surah && c.word.ayah === e.location.ayah && c.word.word === e.location.word))
                                continue;
                            auxiliaryMistakes.push(e);
                            known.add(JSON.stringify(e.location));
                        }
                        events.push(...emit(auxiliaryMistakes));
                    }
                }
                return events;
            }),
            pushEvidence: (e) => {
                cells.add(e);
                const decoded = e.posteriors && e.posteriors.startFrame + e.posteriors.nFrames;
                return feed(cells.ready(decoded));
            },
            endEvidence: () => [...feed(cells.rest()), ...finish()],
            mistakes: () => [...checker.mistakes(), ...auxiliaryMistakes],
            evidence: () => options.recordEvidence ? recorded : [],
        };
    }
    return {
        startMemorization: (p, policy) => start("memorization", declare(p), policy),
        startFreeRecitation: (policy) => start("free", null, policy),
    };
}
/**
 * Cuts an evidence stream into cells of `ms` audio by phoneme start, whatever chunks it arrives in. A cell is ready once
 * a phoneme from a later cell arrives or decoding has passed its end.
 */
function evidenceGrid(ms) {
    let held = [];
    let frameMs = 0;
    let inventory = "";
    let post = null;
    const heads = new HeadsBuffer();
    const cellOf = (frame) => Math.floor((frame * frameMs) / ms);
    const cut = (n, until, decodedTo) => {
        const e = { inventory, frameMs, phonemes: held.slice(0, n), ...(decodedTo !== undefined && { decodedTo }) };
        held = held.slice(n);
        if (post) {
            const take = Math.max(0, Math.min(until, post.startFrame + post.ids.length / post.k) - post.startFrame);
            e.posteriors = { k: post.k, startFrame: post.startFrame, nFrames: take, ids: post.ids.splice(0, take * post.k), probs: post.probs.splice(0, take * post.k) };
            post.startFrame += take;
            if (heads.length) {
                const h = heads.take(take);
                if (h)
                    e.heads = h;
            }
        }
        return e;
    };
    return {
        add(e) {
            frameMs = e.frameMs;
            inventory = e.inventory;
            held.push(...e.phonemes);
            if (e.posteriors) {
                post ??= { k: e.posteriors.k, startFrame: e.posteriors.startFrame, ids: [], probs: [] };
                post.ids.push(...Array.from(e.posteriors.ids));
                post.probs.push(...Array.from(e.posteriors.probs));
            }
            if (e.heads)
                heads.add(e.heads);
        },
        /** Complete cells; `decoded`: the first frame whose phonemes may still be coming, when the source knows it. */
        ready(decoded) {
            const out = [];
            while (held.length) {
                const c = cellOf(held[0].start);
                const n = held.findIndex((p) => cellOf(p.start) > c);
                if (n < 0 && !(decoded !== undefined && cellOf(decoded) > c))
                    break;
                const end = Math.ceil(((c + 1) * ms) / frameMs);
                out.push(cut(n < 0 ? held.length : n, n < 0 ? end : held[n].start, end));
            }
            return out;
        },
        rest() {
            const out = this.ready();
            if (held.length || post?.ids.length)
                out.push(cut(held.length, Infinity));
            return out;
        },
    };
}
