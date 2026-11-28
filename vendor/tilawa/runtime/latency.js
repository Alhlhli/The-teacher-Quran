export async function measureLatency(session, samples, sampleRate, pushMs = 320, 
/** Wait for each push's arrival time on the wall clock, as a microphone would (battery and thermal runs). */
realtime = false) {
    const push = Math.round((pushMs * sampleRate) / 1000);
    const delivered = [];
    let done = 0;
    let computeMs = 0;
    const start = performance.now();
    const run = async (arrive, f) => {
        const wait = start + arrive - performance.now();
        if (realtime && wait > 0)
            await new Promise((r) => setTimeout(r, wait));
        const t0 = performance.now();
        const events = await f();
        const ms = performance.now() - t0;
        computeMs += ms;
        done = Math.max(arrive, done) + ms;
        for (const e of events)
            delivered.push({ e, at: done });
    };
    for (let a = 0; a < samples.length; a += push) {
        const chunk = samples.subarray(a, a + push);
        await run(((a + chunk.length) / sampleRate) * 1000, () => session.pushAudio(chunk, sampleRate));
    }
    const audioMs = (samples.length / sampleRate) * 1000;
    await run(audioMs, () => session.end());
    const order = (r) => r.surah * 1e6 + r.ayah * 1e3 + r.word;
    const positions = delivered.filter((d) => d.e.type === "position" && d.e.state === "locked");
    const highlight = [];
    let word = "";
    for (const { e, at } of positions) {
        const w = e.observed[0]?.word;
        if (!w || `${w.surah}:${w.ayah}:${w.word}` === word)
            continue;
        word = `${w.surah}:${w.ayah}:${w.word}`;
        if (e.timeMs < audioMs)
            highlight.push(at - e.timeMs);
    }
    const suspected = [];
    const seen = new Set();
    for (const { e, at } of delivered) {
        if (e.type !== "checker" || e.state !== "suspected" || seen.has(e.id))
            continue;
        const c = e;
        seen.add(c.id);
        const after = positions.find((p) => p.e.observed[0] && order(p.e.observed[0].word) > order(c.location));
        if (after)
            suspected.push(Math.max(0, at - after.e.timeMs));
    }
    return { audioMs, computeMs, highlight, suspected, events: delivered.map((d) => d.e) };
}
export function percentile(xs, p) {
    if (!xs.length)
        return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}
