/**
 * `@tilawa/core`: the runtime-neutral engine. Platform entries (`/web`, `/node`, `/react-native`) add `createTilawa`.
 * Curated: everything public is named here; the vendored research modules stay internal.
 */
// Engine and sessions
export { createEngine } from "./session.js";
// Events (schema v1)
export { EVENT_SCHEMA_VERSION } from "./engine/index.js";
export { ALL_CLASSES, MEMORIZATION_CLASSES } from "./runtime/capabilities.js";
export { ayahsRecited } from "./recited.js";
// Reference
export { loadReferenceIndex } from "./engine/index.js";
// Models
export { withBase } from "./runtime/registry.js";
export { MODEL_REGISTRY, MODEL_REGISTRY_V2, MODEL_REGISTRY_V1 } from "./registry.js";
export { MODEL_BUDGET_BYTES, fetchModel, fetchWordVerifier, memoryStorage, verifierKey } from "./runtime/models.js";
export { createWordVerifier } from "./runtime/word-verifier.js";
export { ortBackend } from "./runtime/ort.js";
// Defaults, version, errors
export { DEFAULTS, REFERENCE, REFERENCES } from "./defaults.js";
export { SDK_VERSION } from "./version.js";
export { MicrophoneError, ModelBudgetError, ModelIntegrityError, SessionEndedError, TilawaLoadError } from "./errors.js";
