const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Parses untrusted JSON with an optional character-length cap and strips
 * prototype-polluting keys (`__proto__`, `constructor`, `prototype`).
 */
export function safeParseJson(raw: string, maxChars = 5 * 1024 * 1024): unknown {
    if (typeof raw !== 'string') {
        throw new Error('JSON input must be a string.');
    }
    if (raw.length > maxChars) {
        throw new Error(`JSON payload exceeds maximum allowed size (${maxChars} chars).`);
    }
    return JSON.parse(raw, (key, value) => (DANGEROUS_JSON_KEYS.has(key) ? undefined : value));
}

/**
 * Reads a JSON value from localStorage without ever throwing. A missing key, a corrupt
 * value or a value of the wrong shape (checked by `isValid`) returns `fallback`, so a
 * damaged save can never blank the app at startup or at the end of a match.
 */
export function readStoredJson<T>(key: string, fallback: T, isValid: (v: unknown) => v is T): T {
    let raw: string | null;
    try {
        raw = localStorage.getItem(key);
    } catch {
        return fallback;
    }
    if (raw === null) return fallback;
    try {
        const parsed: unknown = safeParseJson(raw);
        if (isValid(parsed)) return parsed;
    } catch {
        // fall through to the fallback
    }
    console.warn(`[storage] Ignoring invalid saved value for "${key}"`);
    return fallback;
}

export const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every(x => typeof x === 'string');

export const isNumberRecord = (v: unknown): v is Record<string, number> =>
    typeof v === 'object' && v !== null && !Array.isArray(v) &&
    Object.values(v as Record<string, unknown>).every(x => typeof x === 'number');

export const isPlainObject = (v: unknown): v is Record<string, any> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
