/**
 * Anonymous usage telemetry (docs/telemetry.md): session counts and lengths and errors, never audio, text or
 * positions. Runtime-neutral: each platform entry supplies its defaults. Nothing here throws or blocks a session.
 */
import { uuid } from "./util.js";
import { SDK_VERSION } from "./version.js";
export const TELEMETRY_ENDPOINT = "https://tilawa.dev/api/v1/telemetry";
const ID_KEY = "tilawa.telemetry.installId";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_EVENTS = 100;
const OFF = { model: null, send() { }, error() { }, close() { } };
/** Shared by every instance without a store, so one app run counts as one install. */
let memoryId = null;
const envOf = () => globalThis.process?.env ?? {};
/** `defaults` runs only when telemetry is on, inside the guard: a platform's lookups (cwd, home) may throw. */
export function createTelemetry(option, defaults) {
    try {
        if (option === false)
            return OFF;
        const env = envOf();
        if (/^(0|false|off|no)$/i.test(env.TILAWA_TELEMETRY ?? ""))
            return OFF;
        // Test runners and CI never reach the network: there only an injected fetch is used.
        const quiet = !!env.CI || !!env.VITEST || env.NODE_ENV === "test";
        const doFetch = option?.fetch ?? (quiet ? undefined : globalThis.fetch?.bind(globalThis));
        if (typeof doFetch !== "function")
            return OFF;
        const d = defaults();
        return live(doFetch, option?.endpoint ?? TELEMETRY_ENDPOINT, {
            platform: clip(option?.platform || d.platform, 32),
            app: clip(option?.app || d.app, 128) || "unknown",
            store: option?.store ?? d.store,
        });
    }
    catch {
        return OFF;
    }
}
function live(doFetch, endpoint, d) {
    let installId = null;
    let queue = [];
    let soon = false;
    const flush = () => {
        if (!queue.length)
            return;
        const events = queue;
        queue = [];
        const model = t.model;
        void (installId ??= readId(d.store))
            .then((id) => {
            const payload = { installId: id, app: d.app, platform: d.platform, sdkVersion: SDK_VERSION, model, events };
            // text/plain keeps it a CORS "simple" request (no preflight); keepalive lets it outlive a closing page.
            return doFetch(endpoint, {
                method: "POST",
                headers: { "content-type": "text/plain" },
                body: JSON.stringify(payload),
                keepalive: true,
                signal: globalThis.AbortSignal?.timeout?.(10_000),
            });
        })
            .catch(() => { }); // ponytail: a failed batch is dropped, not retried
    };
    const doc = globalThis.document;
    const onHide = () => doc?.visibilityState === "hidden" && flush();
    doc?.addEventListener?.("visibilitychange", onHide);
    const t = {
        model: null,
        send(event) {
            try {
                if (queue.length >= MAX_EVENTS)
                    queue.shift();
                queue.push(event);
                // Every event goes at the end of its tick, batched with its neighbours: no timers, which the JS engines inside
                // native SDKs lack, and a session cut off mid-way (an app killed) still counts its start.
                if (!soon) {
                    soon = true;
                    void Promise.resolve().then(() => {
                        soon = false;
                        flush();
                    });
                }
            }
            catch {
                /* never let telemetry break a session */
            }
        },
        error(e) {
            try {
                t.send({ type: "error", ...describeError(e) });
            }
            catch {
                /* as above */
            }
        },
        close() {
            try {
                doc?.removeEventListener?.("visibilitychange", onHide);
                flush();
            }
            catch {
                /* as above */
            }
        },
    };
    return t;
}
async function readId(store) {
    if (!store)
        return (memoryId ??= uuid());
    try {
        const kept = await store.get(ID_KEY);
        if (kept && UUID.test(kept))
            return kept;
        const id = uuid();
        await store.set(ID_KEY, id);
        return id;
    }
    catch {
        return (memoryId ??= uuid());
    }
}
const clip = (s, n) => (s.length > n ? s.slice(0, n) : s);
// One pass, so nothing scrubbed is matched again. Alternatives, in order: a URL (scheme, host, path, query, fragment);
// a quoted absolute path, spaces allowed; an unquoted absolute path, whose directories may hold spaces when a separator
// follows them.
const SCRUB = /([A-Za-z][A-Za-z0-9+.-]*):\/\/([^\s/?#'"`()<>]*)([^\s?#'"`()<>]*)(?:\?[^\s#'"`()<>]*)?(?:#[^\s'"`()<>]*)?|(['"`])((?:file:\/\/)?(?:[A-Za-z]:)?[\\/][^'"`\r\n]*)\4|(^|[\s(=,[@])((?:[A-Za-z]:)?(?:[\\/][^\s\\/()'"`<>]+(?: +[^\s\\/()'"`<>]+)*(?=[\\/]))*[\\/][^\s\\/()'"`<>]*)/g;
/** A local path keeps its last segment only below two directories: a shallower one may end in the home folder. */
function scrubPath(path) {
    const body = path.replace(/^file:\/\/[^/]*/, "").replace(/^[\\/]?[A-Za-z]:/, "");
    const dirs = body.split(/[\\/]+/).filter(Boolean);
    const last = /[\\/]$/.test(body) ? "" : dirs.pop();
    return dirs.length >= 2 || last === "" ? `…/${last}` : "…";
}
/**
 * Paths and URLs can name the user (`/Users/<name>/…`, `C:\Users\<name>\…`) or carry secrets (`?X-Amz-Signature=…`).
 * A URL keeps its scheme, host and last segment; a local path (POSIX, Windows, `file://`) its last segment.
 */
export const scrubPaths = (s) => s.replace(SCRUB, (m, scheme, host, urlPath, quote, quoted, lead, path) => {
    if (quote)
        return quote + scrubPath(quoted) + quote;
    if (path !== undefined)
        return /[^\\/:]/.test(path.replace(/^[A-Za-z]:/, "")) ? lead + scrubPath(path) : m; // "3 / 4" is no path
    if (scheme.toLowerCase() === "file")
        return scrubPath(m);
    const segs = urlPath.split("/").filter(Boolean);
    const last = segs.pop();
    return `${scheme}://${host.replace(/^.*@/, "")}${last === undefined ? "" : segs.length ? `/…/${last}` : `/${last}`}`;
});
/** `code` is the error's name plus its stage or reason (`TilawaLoadError:model`); message and stack are trimmed. */
export function describeError(e) {
    const err = e instanceof Error ? e : null;
    const detail = e?.stage ?? e?.reason;
    const name = err?.name || typeof e;
    const code = clip(typeof detail === "string" ? `${name}:${detail}` : name, 100);
    const message = clip(scrubPaths(err ? err.message : String(e)), 500);
    // A load error's own stack is the wrapper's; its cause's says where it failed.
    const source = err?.cause instanceof Error ? err.cause : err;
    const lines = source?.stack?.split("\n").filter((l) => /^\s*at |@/.test(l)).slice(0, 10).map((l) => l.trim());
    const stack = lines?.length ? clip(scrubPaths(lines.join("\n")), 2000) : undefined;
    return stack ? { code, message, stack } : { code, message };
}
