/**
 * HTML-safety helpers for rendering peer-controlled strings (AUD-C02).
 * Every value that arrives over the PeerJS data channel must pass through
 * these before being interpolated into an innerHTML template.
 */

const HTML_ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
    return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch] ?? ch);
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const FALLBACK_COLOR = '#cccccc';

export function isSafeColor(value: unknown): value is string {
    return typeof value === 'string' && HEX_COLOR.test(value);
}

/** Returns the colour if it is a plain hex value, otherwise a neutral fallback (blocks CSS injection). */
export function safeColor(value: unknown): string {
    return isSafeColor(value) ? value : FALLBACK_COLOR;
}
