export { ModelBudgetError, ModelIntegrityError } from "./runtime/models.js";
/** `pushAudio`, `pushEvidence` or `end` on a session that has ended or been disposed. */
export class SessionEndedError extends Error {
    name = "SessionEndedError";
    constructor(message = "The session has ended") {
        super(message);
    }
}
/** `createTilawa` could not load its model or reference. `cause` is the underlying error. */
export class TilawaLoadError extends Error {
    stage;
    cause;
    name = "TilawaLoadError";
    constructor(stage, cause) {
        super(`Could not load the ${stage}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        this.stage = stage;
        this.cause = cause;
    }
}
/** `listen()` could not open the microphone. */
export class MicrophoneError extends Error {
    reason;
    name = "MicrophoneError";
    constructor(reason, message, options) {
        super(message, options);
        this.reason = reason;
    }
}
export function abortError(signal) {
    if (signal?.reason instanceof Error)
        return signal.reason;
    if (typeof DOMException === "function")
        return new DOMException("The operation was aborted", "AbortError");
    return Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
}
export const isAbortError = (e) => e instanceof Error && e.name === "AbortError";
