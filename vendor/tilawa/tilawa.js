/** Shared `createTilawa` plumbing (contract §2); each platform entry supplies its loaders. Runtime-neutral. */
import { loadReferenceIndex } from "./engine/index.js";
import phrasesV1 from "./engine/phrases-v1.js";
import { withBase } from "./runtime/registry.js";
import { verifierKey } from "./runtime/models.js";
import { MODEL_SETS } from "./registry.js";
import { DEFAULTS, REFERENCES } from "./defaults.js";
import { ModelBudgetError, ModelIntegrityError, SessionEndedError, TilawaLoadError, abortError, isAbortError } from "./errors.js";
import { createEngine, internals } from "./session.js";
import { sha256Hex } from "./util.js";
import { createTelemetry } from "./telemetry.js";
export const BUNDLED_PHRASES = phrasesV1;
const passThrough = (e) => isAbortError(e) || e instanceof ModelIntegrityError || e instanceof ModelBudgetError || e instanceof TilawaLoadError;
const asLoadError = (stage, e) => (passThrough(e) ? e : new TilawaLoadError(stage, e));
/** The registry entry a model came from (`registry`, or either shipped set), when it came from one. */
export function infoFor(model, registry, fallbacks = []) {
    const t = [registry, ...Object.values(MODEL_SETS).map((s) => s.registry)].flatMap((r) => r.tiers)
        .find((x) => x.id === model.manifest.id && x.sha256 === model.manifest.sha256);
    return {
        id: model.manifest.id,
        version: t?.version ?? null,
        sha256: model.manifest.sha256 ?? null,
        tier: t?.tier ?? null,
        backend: model.backend.name,
        fallbacks,
        ...(model.wordVerifier
            ? {
                wordVerifier: {
                    id: model.wordVerifier.spec.id,
                    version: model.wordVerifier.spec.version,
                    sha256: model.wordVerifier.spec.sha256,
                },
            }
            : {}),
    };
}
export async function createTilawaWith(platform, o) {
    const telemetry = createTelemetry(o.telemetry, () => platform.telemetry?.(o) ?? { platform: "unknown", app: "unknown" });
    try {
        return await load(platform, o, telemetry);
    }
    catch (e) {
        if (!isAbortError(e))
            telemetry.error(e);
        telemetry.close();
        throw e;
    }
}
async function load(platform, o, telemetry) {
    const signal = o.signal;
    if (signal?.aborted)
        throw abortError(signal);
    const set = MODEL_SETS[o.models ?? DEFAULTS.models];
    if (!set)
        throw new TypeError(`Unknown models "${o.models}": use "v3", "v2" or "v1"`);
    const assetBase = (o.assetBase ?? set.assetBase).replace(/\/?$/, "/");
    const requested = o.tier ?? DEFAULTS.tier;
    const ctx = {
        assetBase,
        registry: withBase(set.registry, assetBase),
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
    // The reference follows the model's inventory. It loads alongside the model from the inventory the model should have,
    // and again if the loaded model has another (a Node `modelDir`).
    const loadReference = (inventory) => o.reference ? Promise.resolve(o.reference) : stage("reference", async () => {
        const ref = inventory === undefined ? undefined : (set.references?.[inventory] ?? REFERENCES[inventory]);
        if (!ref)
            throw new Error(`No reference for model inventory ${inventory}`);
        return platform.loadReference(o, ctx, ref);
    });
    const expected = o.model?.manifest.inventory ?? ctx.registry.tiers.find((t) => t.tier === ctx.tier)?.manifest.inventory;
    // Fail before downloading a model the given reference can't serve (a 1.0 app passing ref-v2 without `models: "v1"`).
    if (o.reference && expected && o.reference.inventory.id !== expected)
        throw new TilawaLoadError("reference", new Error(`The reference is for ${o.reference.inventory.id}, the model for ${expected}: pass the matching reference, or models: "v1" for ref-v2`));
    const [m, first] = await Promise.allSettled([
        o.model ? Promise.resolve({ model: o.model, info: infoFor(o.model, ctx.registry) }) : stage("model", () => platform.loadModel(o, ctx)),
        loadReference(expected),
    ]);
    const owned = !o.model && m.status === "fulfilled" ? m.value.model : null;
    const ownsVerifier = Boolean(owned && owned.wordVerifier && owned.wordVerifier !== o.wordVerifier);
    const fail = async (e) => {
        if (ownsVerifier)
            await owned?.wordVerifier?.release().catch(() => { });
        await owned?.backend.release().catch(() => { });
        throw e;
    };
    if (m.status === "rejected")
        return fail(m.reason);
    const { model: loadedModel, info: rawInfo } = m.value;
    const model = o.wordVerifier && typeof o.wordVerifier === "object"
        ? { ...loadedModel, wordVerifier: o.wordVerifier }
        : loadedModel;
    const info = model.wordVerifier && !rawInfo.wordVerifier
        ? {
            ...rawInfo,
            wordVerifier: {
                id: model.wordVerifier.spec.id,
                version: model.wordVerifier.spec.version,
                sha256: model.wordVerifier.spec.sha256,
            },
        }
        : rawInfo;
    const r = model.manifest.inventory === expected ? first : (await Promise.allSettled([loadReference(model.manifest.inventory)]))[0];
    if (r.status === "rejected")
        return fail(r.reason);
    if (signal?.aborted)
        return fail(abortError(signal));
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
    telemetry.model = { id: info.id, version: info.version };
    const sessions = new Set();
    let disposed = false;
    const track = (s) => {
        sessions.add(s);
        telemetry.send({ type: "session_start", mode: s.mode });
        const hooks = internals.get(s);
        hooks.onFail((e) => telemetry.error(e));
        hooks.onClose(() => {
            sessions.delete(s);
            telemetry.send({ type: "session_end", mode: s.mode, durationMs: Math.round(s.now()) });
        });
        return s;
    };
    const live = () => {
        if (disposed)
            throw new Error("This Tilawa instance was disposed");
    };
    return {
        startFreeRecitation: (policy) => (live(), track(engine.startFreeRecitation(policy))),
        startMemorization: (passage, policy) => (live(), track(engine.startMemorization(passage, policy))),
        listen: (session, options) => platform.listen(session, options).catch((e) => {
            if (!(e instanceof SessionEndedError))
                telemetry.error(e);
            throw e;
        }),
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
            telemetry.close();
            if (ownsVerifier)
                await owned?.wordVerifier?.release().catch(() => { });
            if (owned)
                await owned.backend.release();
        },
    };
}
/** The reference from `<assetBase><ref.path>`, kept in `storage` once verified. */
export async function fetchReference(ctx, storage, ref) {
    const key = ref.path;
    let bytes = await storage.get(key);
    let fromCache = true;
    if (!bytes || bytes.length !== ref.bytes) {
        if (bytes)
            await storage.delete(key);
        fromCache = false;
        const url = ctx.assetBase + ref.path;
        const res = await ctx.fetch(url);
        if (!res.ok)
            throw new Error(`${res.status} fetching ${url}`);
        bytes = await readBody(res, ref.bytes, (n) => ctx.progress("reference", n, ref.bytes, false));
        if (bytes.length !== ref.bytes)
            throw new ModelIntegrityError(`Truncated ${key}: ${bytes.length} of ${ref.bytes} bytes`);
        const digest = await sha256Hex(bytes);
        if (digest !== null && digest !== ref.sha256)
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
export { verifierKey };
