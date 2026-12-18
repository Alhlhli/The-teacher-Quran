import { ctcNll, logAdd } from "./ctc.js";
import { EvidenceError } from "./evidence.js";
/**
 * Merges the word-boundary token into blank in one log-probability row: `p'_blank = p_blank + p_|`, `p'_| = 0`,
 * in log space (no exp underflow), then renormalized so the row sums to 1 in float64.
 */
export function mergeBoundaryIntoBlank(row, boundaryId) {
    const out = Float64Array.from(row);
    if (boundaryId <= 0 || boundaryId >= out.length)
        return out;
    out[0] = logAdd(out[0], out[boundaryId]);
    out[boundaryId] = -Infinity;
    let lse = -Infinity;
    for (let i = 0; i < out.length; i++)
        lse = logAdd(lse, out[i]);
    if (Number.isFinite(lse) && lse !== 0)
        for (let i = 0; i < out.length; i++)
            out[i] -= lse;
    return out;
}
/** Shannon entropy, in nats, of one log-probability row. */
export function rowEntropy(row) {
    let h = 0;
    for (let i = 0; i < row.length; i++) {
        const lp = row[i];
        if (lp > -Infinity)
            h -= Math.exp(lp) * lp;
    }
    return h;
}
/**
 * Splits `ref-v3` word-boundary tokens out of the decoded phonemes. The tracker and checker align phonemes only;
 * the boundary is timing, returned as the frame where each `|` run started. No-op (same object) without one.
 */
export function splitBoundaries(evidence, boundary) {
    if (!boundary || !evidence.phonemes.some((p) => p.p === boundary))
        return { evidence, boundaries: [] };
    const phonemes = [];
    const boundaries = [];
    for (const p of evidence.phonemes)
        (p.p === boundary ? boundaries.push(p.start) : phonemes.push(p));
    return { evidence: { ...evidence, phonemes }, boundaries };
}
const THREE_CLASS = ["speechState", "tafkheem", "ghunna", "qalqalah"];
/**
 * Multi-head rows accumulated across a session, by absolute frame. Each head is optional: rows a chunk did not carry
 * read as absent (`null`), never as zeros.
 */
export class HeadFrames {
    boundaryId;
    inter1 = new Map();
    inter1Chains = new Map();
    snr = new Map();
    conf = new Map();
    gem = new Map();
    boundary = new Map();
    timing = new Map();
    three = { speechState: new Map(), tafkheem: new Map(), ghunna: new Map(), qalqalah: new Map() };
    vocab = 0;
    /** Which heads the session has carried; sticky, so dropping old rows never turns a feature off. */
    seen = { inter1: false, conf: false, snr: false, timing: false, gem: false, speechState: false, articulatory: false };
    /** Latest aux (20 ms) frame + 1 seen; the right edge delayed duration checks wait on. */
    auxEnd = 0;
    end = 0;
    constructor(boundaryId) {
        this.boundaryId = boundaryId;
    }
    get hasInter1() {
        return this.seen.inter1;
    }
    get hasConf() {
        return this.seen.conf;
    }
    get hasSnr() {
        return this.seen.snr;
    }
    get hasTiming() {
        return this.seen.timing;
    }
    get hasSpeechState() {
        return this.seen.speechState;
    }
    /** Any of the `tafkheem`, `ghunna`, `qalqalah` heads. */
    get hasArticulatory() {
        return this.seen.articulatory;
    }
    get hasAny() {
        return Object.values(this.seen).some(Boolean);
    }
    append(h) {
        if (this.vocab && h.vocab !== this.vocab)
            throw new EvidenceError(`Head vocab changed from ${this.vocab} to ${h.vocab} within a session`);
        this.vocab = h.vocab;
        const V = h.vocab;
        if (h.inter1?.length)
            this.seen.inter1 = true;
        if (h.snr?.length)
            this.seen.snr = true;
        if (h.aux?.conf?.length)
            this.seen.conf = true;
        if (h.aux?.timing?.length)
            this.seen.timing = true;
        if (h.aux?.gem?.length)
            this.seen.gem = true;
        if (h.aux?.speechState?.length)
            this.seen.speechState = true;
        if (h.aux?.tafkheem?.length || h.aux?.ghunna?.length || h.aux?.qalqalah?.length)
            this.seen.articulatory = true;
        if (h.inter1 && h.inter1.length !== h.nFrames * V)
            throw new EvidenceError(`inter1 holds ${h.inter1.length} values, expected nFrames x vocab = ${h.nFrames * V}`);
        for (let t = 0; t < h.nFrames; t++) {
            const f = h.startFrame + t;
            if (h.inter1) {
                if (this.inter1.has(f))
                    this.inter1Chains.clear();
                const row = new Float64Array(V);
                for (let i = 0; i < V; i++)
                    row[i] = h.inter1[t * V + i];
                this.inter1.set(f, this.boundaryId === undefined ? row : mergeBoundaryIntoBlank(row, this.boundaryId));
            }
            if (h.snr && t < h.snr.length)
                this.snr.set(f, h.snr[t]);
        }
        this.end = Math.max(this.end, h.startFrame + h.nFrames);
        const a = h.aux;
        if (!a)
            return;
        for (let t = 0; t < a.nFrames; t++) {
            const f = a.startFrame + t;
            if (a.conf && t < a.conf.length)
                this.conf.set(f, a.conf[t]);
            if (a.gem && t < a.gem.length)
                this.gem.set(f, a.gem[t]);
            if (a.boundary && t < a.boundary.length)
                this.boundary.set(f, a.boundary[t]);
            if (a.timing && a.timing.length >= (t + 1) * V) {
                const row = new Float64Array(V);
                for (let i = 0; i < V; i++)
                    row[i] = a.timing[t * V + i];
                this.timing.set(f, row);
            }
            for (const k of THREE_CLASS) {
                const v = a[k];
                if (v && v.length >= (t + 1) * 3)
                    this.three[k].set(f, Float32Array.of(v[3 * t], v[3 * t + 1], v[3 * t + 2]));
            }
        }
        this.auxEnd = Math.max(this.auxEnd, a.startFrame + a.nFrames);
    }
    /** Forget 40 ms rows before `frame` (and their 20 ms rows). */
    dropBefore(frame) {
        for (const m of [this.inter1, this.snr])
            for (const f of m.keys())
                if (f < frame)
                    m.delete(f);
        for (const [k, c] of this.inter1Chains)
            if (c.from < frame)
                this.inter1Chains.delete(k);
        for (const m of [this.conf, this.gem, this.boundary, this.timing, ...Object.values(this.three)])
            for (const f of m.keys())
                if (f < 2 * frame)
                    m.delete(f);
    }
    /** Early-layer row with `|` merged into blank; null when absent. */
    inter1Row(frame) {
        return this.inter1.get(frame) ?? null;
    }
    /** CTC NLL on the early-layer head over `[from, to)`; null when any row is missing. */
    inter1Nll(labels, from, to) {
        const key = `${from} ${to} ${Array.prototype.join.call(labels, ",")}`;
        const known = this.inter1Chains.get(key);
        if (known)
            return known.nll;
        for (let f = from; f < to; f++)
            if (!this.inter1.has(f))
                return null;
        const nll = ctcNll((f) => this.inter1.get(f), labels, from, to);
        if (this.inter1Chains.size >= 4096)
            this.inter1Chains.clear();
        this.inter1Chains.set(key, { from, nll });
        return nll;
    }
    timingRow(auxFrame) {
        return this.timing.get(auxFrame) ?? null;
    }
    gemAt(auxFrame) {
        return this.gem.get(auxFrame) ?? null;
    }
    /** P(word boundary / unit onset) at a 20 ms frame. */
    boundaryAt(auxFrame) {
        return this.boundary.get(auxFrame) ?? null;
    }
    /** `[pSilence, pSpeech, pNonSpeech]` at a 20 ms frame. */
    speechStateAt(auxFrame) {
        return this.three.speechState.get(auxFrame) ?? null;
    }
    /** `ref-v3` `aux_schema` class probabilities at a 20 ms frame: tafkheem `[moraqaq, low_mofakham, mofakham]`. */
    tafkheemAt(auxFrame) {
        return this.three.tafkheem.get(auxFrame) ?? null;
    }
    /** `[none, nasal, held]`. */
    ghunnaAt(auxFrame) {
        return this.three.ghunna.get(auxFrame) ?? null;
    }
    /** `[none, sughra, kubra]`. */
    qalqalahAt(auxFrame) {
        return this.three.qalqalah.get(auxFrame) ?? null;
    }
    /**
     * Longest run of contiguous 20 ms frames with `P(silence) >= silenceThreshold` inside the 40 ms frames
     * `[from, to)`, in ms. A frame without a row breaks the run. Null without the `speech_state` head.
     */
    maxSilenceSpanMs(from, to, silenceThreshold = 0.6) {
        if (!this.seen.speechState)
            return null;
        let best = 0, run = 0;
        for (let f = 2 * from; f < 2 * to; f++) {
            const r = this.three.speechState.get(f);
            run = r && r[0] >= silenceThreshold ? run + 1 : 0;
            best = Math.max(best, run);
        }
        return best * 20;
    }
    /** `conf`, SNR and `speech_state` over the 40 ms frames `[from, to)`; fields stay undefined where the head is absent. */
    stats(from, to) {
        const out = {};
        let n = 0, sum = 0, min = Infinity;
        for (let f = 2 * from; f < 2 * to; f++) {
            const c = this.conf.get(f);
            if (c === undefined)
                continue;
            n++;
            sum += c;
            min = Math.min(min, c);
        }
        if (n) {
            out.confMean = sum / n;
            out.confMin = min;
        }
        let m = 0, s = 0;
        for (let f = from; f < to; f++) {
            const v = this.snr.get(f);
            if (v === undefined)
                continue;
            m++;
            s += v;
        }
        if (m)
            out.snr = s / m;
        let k = 0;
        const ss = [0, 0, 0];
        for (let f = 2 * from; f < 2 * to; f++) {
            const r = this.three.speechState.get(f);
            if (!r)
                continue;
            k++;
            for (let i = 0; i < 3; i++)
                ss[i] += r[i];
        }
        if (k)
            [out.silenceMean, out.speechMean, out.nonSpeechMean] = ss.map((v) => v / k);
        return out;
    }
}
const AUX_WIDTH = { timing: "vocab", gem: 1, boundary: 1, conf: 1, speechState: 3, tafkheem: 3, ghunna: 3, qalqalah: 3 };
/**
 * Contiguous multi-head rows, appended per frame and cut into chunks of whole 40 ms frames (with their two 20 ms
 * frames each). The listener builds its chunks with it, and rechunking (the session's evidence grid) keeps the heads
 * aligned with `posteriors`.
 */
export class HeadsBuffer {
    startFrame = -1;
    vocab = 0;
    inter1 = null;
    snr = null;
    aux = {};
    frames = 0;
    get length() {
        return this.frames;
    }
    add(h) {
        if (this.startFrame < 0)
            this.startFrame = h.startFrame;
        this.vocab = h.vocab;
        if (h.inter1)
            (this.inter1 ??= []).push(...Array.from(h.inter1));
        if (h.snr)
            (this.snr ??= []).push(...Array.from(h.snr));
        if (h.aux)
            for (const k of Object.keys(AUX_WIDTH)) {
                const v = h.aux[k];
                if (v)
                    (this.aux[k] ??= []).push(...Array.from(v));
            }
        this.frames += h.nFrames;
    }
    /** The first `n` 40 ms frames (fewer if not held), removed from the buffer; null when nothing is held. */
    take(n) {
        if (this.startFrame < 0 || !this.frames)
            return null;
        n = Math.max(0, Math.min(n, this.frames));
        const V = this.vocab;
        const out = { startFrame: this.startFrame, nFrames: n, vocab: V };
        if (this.inter1)
            out.inter1 = this.inter1.splice(0, n * V);
        if (this.snr)
            out.snr = this.snr.splice(0, n);
        const keys = Object.keys(this.aux).filter((k) => this.aux[k]);
        if (keys.length) {
            out.aux = { startFrame: 2 * this.startFrame, nFrames: 2 * n };
            for (const k of keys) {
                const w = AUX_WIDTH[k] === "vocab" ? V : AUX_WIDTH[k];
                const rows = this.aux[k].splice(0, 2 * n * w);
                out.aux[k] = rows;
                out.aux.nFrames = Math.min(out.aux.nFrames, rows.length / w);
            }
        }
        this.startFrame += n;
        this.frames -= n;
        return out;
    }
}
