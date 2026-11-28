/** Shared `createTilawa` plumbing (contract §2); each platform entry supplies its loaders. Runtime-neutral. */
import { loadReferenceIndex } from "./engine/index.js";
import phrasesV1 from "./engine/phrases-v1.js";
import { MODEL_REGISTRY, withBase } from "./runtime/registry.js";
import { DEFAULTS, REFERENCE } from "./defaults.js";
import { ModelBudgetError, ModelIntegrityError, TilawaLoadError, abortError, isAbortError } from "./errors.js";
import { createEngine, internals } from "./session.js";
import { sha256Hex } from "./util.js";
export const BUNDLED_PHRASES = phrasesV1;
const passThrough = (e) => isAbortError(e) || e instanceof ModelIntegrityError || e instanceof ModelBudgetError || e instanceof TilawaLoadError;
const asLoadError = (stage, e) => (passThrough(e) ? e : new TilawaLoadError(stage, e));
/** The registry entry a model came from, when it came from one. */
export function infoFor(model, registry, fallbacks = []) {
    const t = registry.tiers.find((x) => x.id === model.manifest.id && x.sha256 === model.manifest.sha256);
    return {
        id: model.manifest.id,
        version: t?.version ?? null,
        sha256: model.manifest.sha256 ?? null,
        tier: t?.tier ?? null,
        backend: model.backend.name,
        fallbacks,
    };
}
export async function createTilawaWith(platform, o) {
    const signal = o.signal;
    if (signal?.aborted)
        throw abortError(signal);
    const assetBase = (o.assetBase ?? DEFAULTS.assetBase).replace(/\/?$/, "/");
    const requested = o.tier ?? DEFAULTS.tier;
    const ctx = {
        assetBase,
        registry: withBase(MODEL_REGISTRY, assetBase),
        tier: requested === "auto" ? platform.autoTier() : requested,
        signal,
        fetch: (url) => fetch(url, signal ? { signal } : undefined),
        progress: (stage, loaded, total, fromCache) => o.onProgress?.({ stage, loaded, total, fraction: total > 0 ? Math.min(1, loaded / total) : 1, fromCache }),
    };
    const stage = async (name, f) => {
        try {
            return await f();
        }
        catch (e) {
            throw asLoadError(name, e);
        }
    };
    const [m, r] = await Promise.allSettled([
        o.model ? Promise.resolve({ model: o.model, info: infoFor(o.model, ctx.registry) }) : stage("model", () => platform.loadModel(o, ctx)),
        o.reference ? Promise.resolve(o.reference) : stage("reference", () => platform.loadReference(o, ctx)),
    ]);
    const owned = !o.model && m.status === "fulfilled" ? m.value.model : null;
    const fail = async (e) => {
        await owned?.backend.release().catch(() => { });
        throw e;
    };
    if (m.status === "rejected")
        return fail(m.reason);
    if (r.status === "rejected")
        return fail(r.reason);
    if (signal?.aborted)
        return fail(abortError(signal));
    const { model, info } = m.value;
    let engine;
    try {
        engine = createEngine({
            reference: loadReferenceIndex(r.value),
            phrases: o.phrases ?? BUNDLED_PHRASES,
            model,
            recordEvidence: o.recordEvidence,
            info: {
                backend: info.backend,
                ...(info.tier && { tier: info.tier }),
                ...(info.version && { modelRelease: info.version }),
                ...(info.sha256 && { modelSha256: info.sha256 }),
            },
        });
    }
    catch (e) {
        return fail(new TilawaLoadError("reference", e));
    }
    const sessions = new Set();
    let disposed = false;
    const track = (s) => {
        sessions.add(s);
        internals.get(s).onClose(() => sessions.delete(s));
        return s;
    };
    const live = () => {
        if (disposed)
            throw new Error("This Tilawa instance was disposed");
    };
    return {
        startFreeRecitation: (policy) => (live(), track(engine.startFreeRecitation(policy))),
        startMemorization: (passage, policy) => (live(), track(engine.startMemorization(passage, policy))),
        listen: (session, options) => platform.listen(session, options),
        get capabilities() {
            return engine.capabilities;
        },
        model: info,
        async dispose() {
            if (disposed)
                return;
            disposed = true;
            for (const s of [...sessions])
                s.dispose();
            if (owned)
                await owned.backend.release();
        },
    };
}
/** The reference from `<assetBase>reference/ref-v2.json`, kept in `storage` once verified. */
export async function fetchReference(ctx, storage) {
    const key = REFERENCE.path;
    let bytes = await storage.get(key);
    let fromCache = true;
    if (!bytes || bytes.length !== REFERENCE.bytes) {
        if (bytes)
            await storage.delete(key);
        fromCache = false;
        const url = ctx.assetBase + REFERENCE.path;
        const res = await ctx.fetch(url);
        if (!res.ok)
            throw new Error(`${res.status} fetching ${url}`);
        bytes = await readBody(res, REFERENCE.bytes, (n) => ctx.progress("reference", n, REFERENCE.bytes, false));
        if (bytes.length !== REFERENCE.bytes)
            throw new ModelIntegrityError(`Truncated ${key}: ${bytes.length} of ${REFERENCE.bytes} bytes`);
        const digest = await sha256Hex(bytes);
        if (digest !== null && digest !== REFERENCE.sha256)
            throw new ModelIntegrityError(`Checksum mismatch for ${key}`);
        await storage.put(key, bytes);
    }
    ctx.progress("reference", bytes.length, bytes.length, fromCache);
    return JSON.parse(new TextDecoder().decode(bytes));
}
async function readBody(res, total, onProgress) {
    if (!res.body)
        return new Uint8Array(await res.arrayBuffer());
    const parts = [];
    let n = 0;
    const reader = res.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        parts.push(value);
        n += value.length;
        if (n > total)
            throw new ModelIntegrityError(`Download larger than the expected ${total} bytes`);
        onProgress(n);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts)
        out.set(p, o), (o += p.length);
    return out;
}
/** A storage that already holds `bytes` at `key`, so a research loader takes the cached path. */
export function holding(key, bytes) {
    return {
        get: async (k) => (k === key ? bytes : null),
        put: async () => { },
        delete: async () => { },
        keys: async () => [key],
    };
}
export const tierKey = (t) => `${t.id}@${t.version}/${t.manifest.file}`;
