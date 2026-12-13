/**
 * True when a key event comes from a text field (chat, lobby name, editor inputs),
 * so game hotkeys must not fire while the player is typing.
 */
export function isTypingTarget(e: Event): boolean {
    const t = e.target as HTMLElement | null;
    if (!t || typeof t.tagName !== 'string') return false;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable === true;
}
