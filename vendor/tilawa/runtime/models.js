/** PLAN.md: every tier a device holds, together, within 200 MB. */
export const MODEL_BUDGET_BYTES = 200 * 1024 * 1024;
export class ModelBudgetError extends Error {
}
export class ModelIntegrityError extends Error {
}
const keyOf = (t) => `${t.id}@${t.version}/${t.manifest.file}`;
export async function fetchModel(o) {
    const tier = o.registry.tiers.find((t) => t.tier === o.tier);
    if (!tier)
        throw new Error(`No ${o.tier} tier in the model registry`);
    const key = keyOf(tier);
    const budget = o.budgetBytes ?? MODEL_BUDGET_BYTES;
    const others = o.registry.tiers.filter((t) => t.tier !== o.tier);
    const held = (await o.storage.keys()).filter((k) => k !== key);
    const heldOther = others.filter((t) => held.includes(keyOf(t))).reduce((n, t) => n + t.bytes, 0);
    if (!o.allowOverBudget && tier.bytes + heldOther > budget)
        throw new ModelBudgetError(`${tier.id}@${tier.version} (${mb(tier.bytes)}) plus cached tiers (${mb(heldOther)}) exceeds the ${mb(budget)} model budget`);
    const cached = await o.storage.get(key);
    if (cached && cached.length === tier.bytes)
        return { tier, bytes: cached, fromCache: true };
    if (cached)
        await o.storage.delete(key);
    const fetchFn = o.fetch ?? ((u) => fetch(u));
    const res = await fetchFn(tier.base + tier.manifest.file);
    if (!res.ok)
        throw new Error(`${res.status} fetching ${tier.base + tier.manifest.file}`);
    const bytes = await readAll(res, tier.bytes, o.onProgress);
    if (bytes.length !== tier.bytes)
        throw new ModelIntegrityError(`Truncated ${key}: ${bytes.length} of ${tier.bytes} bytes`);
    const digest = await sha256(bytes);
    if (digest !== null && digest !== tier.sha256)
        throw new ModelIntegrityError(`Checksum mismatch for ${key}`);
    // Other versions of this model are stale once the new one is in.
    for (const k of held)
        if (k.startsWith(`${tier.id}@`))
            await o.storage.delete(k);
    await o.storage.put(key, bytes);
    return { tier, bytes, fromCache: false };
}
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
async function readAll(res, total, onProgress) {
    if (!res.body || !onProgress)
        return new Uint8Array(await res.arrayBuffer());
    const out = new Uint8Array(total);
    let n = 0;
    const reader = res.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        if (n + value.length > total)
            throw new ModelIntegrityError(`Download larger than the expected ${total} bytes`);
        out.set(value, n);
        n += value.length;
        onProgress(n, total);
    }
    return out.subarray(0, n);
}
/** Null where WebCrypto is missing (plain-http LAN pages, React Native); the length check still applies. */
async function sha256(bytes) {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle)
        return null;
    const d = new Uint8Array(await subtle.digest("SHA-256", bytes));
    return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
export const verifierKey = (v) => `${v.id}@${v.version}/${v.file}`;
/** Fetches and SHA-256-verifies the Tilawa v5 word verifier ONNX into `storage` (cached on subsequent loads). */
export async function fetchWordVerifier(o) {
    const v = o.verifier;
    const key = verifierKey(v);
    const cached = await o.storage.get(key);
    if (cached && cached.length === v.bytes)
        return { verifier: v, bytes: cached, fromCache: true };
    if (cached)
        await o.storage.delete(key);
    const fetchFn = o.fetch ?? ((u) => fetch(u));
    const res = await fetchFn(v.base + v.file);
    if (!res.ok)
        throw new Error(`${res.status} fetching ${v.base + v.file}`);
    const bytes = await readAll(res, v.bytes, o.onProgress);
    if (bytes.length !== v.bytes)
        throw new ModelIntegrityError(`Truncated ${key}: ${bytes.length} of ${v.bytes} bytes`);
    const digest = await sha256(bytes);
    if (digest !== null && digest !== v.sha256)
        throw new ModelIntegrityError(`Checksum mismatch for ${key}`);
    const held = (await o.storage.keys()).filter((k) => k !== key && k.startsWith(`${v.id}@`));
    for (const k of held)
        await o.storage.delete(k);
    await o.storage.put(key, bytes);
    return { verifier: v, bytes, fromCache: false };
}
export function memoryStorage() {
    const m = new Map();
    return {
        get: async (k) => m.get(k) ?? null,
        put: async (k, b) => void m.set(k, b),
        delete: async (k) => void m.delete(k),
        keys: async () => [...m.keys()],
    };
}
