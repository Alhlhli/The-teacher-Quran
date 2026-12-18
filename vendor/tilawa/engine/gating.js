export const DEFAULT_ALPHA = {
    wrong_word: 0.5,
    omitted_word: 0.8,
    skipped_passage: 0.8,
    added_word: 0.8,
};
/** 0 at `good`, 1 at `bad`, smoothstep between; either direction. Undefined input adds nothing. */
function ramp(x, good, bad) {
    if (x === undefined || !Number.isFinite(x) || good === bad)
        return 0;
    const t = Math.min(1, Math.max(0, (x - good) / (bad - good)));
    return t * t * (3 - 2 * t);
}
export function uncertainty(stats, cfg = {}, cls) {
    const e = cfg.entropy ?? { clean: 0.5, noisy: 1.5 };
    const c = cfg.conf ?? { clean: 0.85, noisy: 0.45 };
    const s = cfg.snr ?? { clean: 25, noisy: 5 };
    const entropy = ramp(stats.entropy, e.clean, e.noisy);
    const mean = ramp(stats.confMean, c.clean, c.noisy);
    const snr = ramp(stats.snr, s.clean, s.noisy);
    if (cfg.absenceSpanQuality && (cls === "omitted_word" || cls === "skipped_passage")) {
        // A gap can include quiet frames by design. Mean confidence estimates channel quality over
        // the span, with SNR as a fallback when the model lacks that head.
        return Math.max(entropy, Number.isFinite(stats.confMean) ? mean : snr);
    }
    const cm = cfg.confMin ?? { clean: 0.6, noisy: 0.15 };
    const min = ramp(stats.confMin, cm.clean, cm.noisy);
    return 1 - (1 - entropy) * (1 - mean) * (1 - min) * (1 - snr);
}
export function gate(input, cfg = {}) {
    const alpha = cfg.alpha?.[input.cls] ?? DEFAULT_ALPHA[input.cls];
    const inter1 = input.llrInter1 !== null && Number.isFinite(input.llrInter1) ? input.llrInter1 : null;
    const fused = inter1 === null || !Number.isFinite(input.llrFinal) ? input.llrFinal : alpha * input.llrFinal + (1 - alpha) * inter1;
    const { speechMean, nonSpeechMean } = input.stats;
    const wideGap = input.gapMs === undefined || input.gapMs >= (cfg.shortOmissionMinGapMs ?? 160);
    const spokenGap = input.cls === "omitted_word" && input.shortWord && wideGap && speechMean !== undefined && speechMean >= (cfg.shortOmissionSpeechAbove ?? 0.55);
    const u = spokenGap ? Math.max(uncertainty(input.stats, cfg, input.cls), 0.5) : uncertainty(input.stats, cfg, input.cls);
    const nonSpeech = nonSpeechMean !== undefined && nonSpeechMean >= (cfg.nonSpeechSuppressAbove ?? 0.65);
    const required = input.need * (1 + (cfg.marginGain ?? 1) * u);
    // Cross-head agreement is asked for only once the audio is doubtful, and only of a model that has the head.
    const agree = u <= (cfg.agreeAbove ?? 0.35) || inter1 === null || inter1 >= (cfg.agreeShare ?? 0.5) * input.need;
    const pass = !nonSpeech && u < (cfg.suppressAbove ?? 0.95) && fused >= required && agree;
    return { pass, fused, required, uncertainty: u, agree };
}
