import { describe, it, expect } from 'vitest';
import {
    DEFAULT_KEYBINDS,
    KeybindManager,
    formatKeyCode,
    normalizeEventCode,
} from '../KeybindConfig';

class MemoryStorage implements Storage {
    private store = new Map<string, string>();
    get length(): number { return this.store.size; }
    clear(): void { this.store.clear(); }
    getItem(key: string): string | null { return this.store.get(key) ?? null; }
    key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
    removeItem(key: string): void { this.store.delete(key); }
    setItem(key: string, value: string): void { this.store.set(key, value); }
}

describe('KeybindManager', () => {
    it('loads defaults and formats common key codes cleanly', () => {
        const storage = new MemoryStorage();
        const kb = new KeybindManager(storage);

        expect(kb.getCode('pause')).toBe(DEFAULT_KEYBINDS.pause);
        expect(formatKeyCode('KeyO')).toBe('O');
        expect(formatKeyCode('Digit4')).toBe('4');
        expect(formatKeyCode('Equal')).toBe('+');
        expect(formatKeyCode('Minus')).toBe('-');
        expect(formatKeyCode('Space')).toBe('Space');
        expect(normalizeEventCode({ code: '', key: 'p' })).toBe('KeyP');
        expect(normalizeEventCode({ code: '', key: ' ' })).toBe('Space');
    });

    it('persists custom keybinds and swaps conflicting bindings instead of dropping them', () => {
        const storage = new MemoryStorage();
        const kb = new KeybindManager(storage);

        // Rebind pause (Space) to KeyO (currently objectives) -> should swap objectives to Space
        const swapped = kb.setBinding('pause', 'KeyO', storage);
        expect(swapped).toBe('objectives');
        expect(kb.getCode('pause')).toBe('KeyO');
        expect(kb.getCode('objectives')).toBe('Space');

        // Reloading from storage restores the customized bindings
        const reloaded = new KeybindManager(storage);
        expect(reloaded.getCode('pause')).toBe('KeyO');
        expect(reloaded.getCode('objectives')).toBe('Space');

        expect(reloaded.matches('pause', { code: 'KeyO', key: 'o' })).toBe(true);
        expect(reloaded.matches('pause', { code: 'Space', key: ' ' })).toBe(false);
    });

    it('rejects reserved keys Escape and Tab and restores defaults on reset', () => {
        const storage = new MemoryStorage();
        const kb = new KeybindManager(storage);

        expect(kb.setBinding('pause', 'Escape', storage)).toBeNull();
        expect(kb.setBinding('pause', 'Tab', storage)).toBeNull();
        expect(kb.getCode('pause')).toBe('Space');

        kb.setBinding('rallyHorn', 'KeyK', storage);
        expect(kb.getCode('rallyHorn')).toBe('KeyK');

        kb.resetDefaults(storage);
        expect(kb.getCode('rallyHorn')).toBe(DEFAULT_KEYBINDS.rallyHorn);
    });

    it('supports numpad speed aliases when bound to default Equal/Minus', () => {
        const kb = new KeybindManager(new MemoryStorage());
        expect(kb.matches('speedUp', { code: 'NumpadAdd', key: '+' })).toBe(true);
        expect(kb.matches('speedDown', { code: 'NumpadSubtract', key: '-' })).toBe(true);
    });
});
