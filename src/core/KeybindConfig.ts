import { readStoredJson, safeParseJson, isPlainObject } from './storage';

export type KeybindAction =
    | 'pause'
    | 'speedUp'
    | 'speedDown'
    | 'objectives'
    | 'diplomacy'
    | 'heroSheet'
    | 'toggleLayer'
    | 'jumpToAlert'
    | 'ungarrison'
    | 'rallyHorn'
    | 'fearRoar'
    | 'holdLine'
    | 'commanderPower1'
    | 'commanderPower2'
    | 'commanderPower3'
    | 'commanderPower4';

export interface KeybindMetadata {
    action: KeybindAction;
    label: string;
    category: 'Match' | 'Tactics' | 'Commander';
    defaultCode: string;
}

export const KEYBIND_DEFINITIONS: readonly KeybindMetadata[] = [
    { action: 'pause', label: 'Pause / Resume', category: 'Match', defaultCode: 'Space' },
    { action: 'speedUp', label: 'Increase Game Speed', category: 'Match', defaultCode: 'Equal' },
    { action: 'speedDown', label: 'Decrease Game Speed', category: 'Match', defaultCode: 'Minus' },
    { action: 'objectives', label: 'Objectives Panel', category: 'Match', defaultCode: 'KeyO' },
    { action: 'diplomacy', label: 'Diplomacy & Treaties', category: 'Match', defaultCode: 'KeyD' },
    { action: 'heroSheet', label: 'Hero Character Sheet', category: 'Match', defaultCode: 'KeyN' },
    { action: 'toggleLayer', label: 'Surface / Underdark View', category: 'Match', defaultCode: 'KeyU' },
    { action: 'jumpToAlert', label: 'Jump to Last Alert', category: 'Match', defaultCode: 'Backspace' },
    { action: 'ungarrison', label: 'Ungarrison Selected', category: 'Tactics', defaultCode: 'KeyU' },
    { action: 'rallyHorn', label: 'Officer: Rally Horn', category: 'Tactics', defaultCode: 'KeyV' },
    { action: 'fearRoar', label: 'Officer: Fear Roar', category: 'Tactics', defaultCode: 'KeyB' },
    { action: 'holdLine', label: 'Officer: Hold the Line', category: 'Tactics', defaultCode: 'KeyH' },
    { action: 'commanderPower1', label: 'Commander Power 1', category: 'Commander', defaultCode: 'F1' },
    { action: 'commanderPower2', label: 'Commander Power 2', category: 'Commander', defaultCode: 'F2' },
    { action: 'commanderPower3', label: 'Commander Power 3', category: 'Commander', defaultCode: 'F3' },
    { action: 'commanderPower4', label: 'Commander Power 4', category: 'Commander', defaultCode: 'F4' },
];

export const DEFAULT_KEYBINDS: Record<KeybindAction, string> = KEYBIND_DEFINITIONS.reduce(
    (acc, def) => {
        acc[def.action] = def.defaultCode;
        return acc;
    },
    {} as Record<KeybindAction, string>
);

const STORAGE_KEY = 'rts_keybinds';

const VALID_ACTIONS = new Set<string>(KEYBIND_DEFINITIONS.map(d => d.action));

/** Converts a KeyboardEvent.code into a clean human-readable badge string. */
export function formatKeyCode(code: string): string {
    if (!code) return 'Unbound';
    if (code === 'Space') return 'Space';
    if (code === 'Backspace') return 'Backspace';
    if (code === 'Equal') return '+';
    if (code === 'Minus') return '-';
    if (code === 'BracketLeft') return '[';
    if (code === 'BracketRight') return ']';
    if (code === 'Backquote') return '`';
    if (code.startsWith('Key') && code.length === 4) return code.slice(3);
    if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
    return code;
}

/** Normalizes a KeyboardEvent into a canonical code even if synthetic tests only populate `e.key`. */
export function normalizeEventCode(e: Pick<KeyboardEvent, 'code' | 'key'>): string {
    if (e.code) return e.code;
    const k = e.key;
    if (!k) return '';
    if (k === ' ') return 'Space';
    if (k === 'Backspace') return 'Backspace';
    if (k === '+' || k === '=') return 'Equal';
    if (k === '-' || k === '_') return 'Minus';
    if (k.length === 1 && /^[a-zA-Z]$/.test(k)) return `Key${k.toUpperCase()}`;
    if (k.length === 1 && /^[0-9]$/.test(k)) return `Digit${k}`;
    return k;
}

/** Actions that share context-sensitive keys without conflicting (e.g. U when nothing vs unit selected). */
const ALLOWED_SHARED_PAIRS = new Set<string>(['toggleLayer|ungarrison', 'ungarrison|toggleLayer']);

export class KeybindManager {
    private bindings: Record<KeybindAction, string>;
    private listeners: Set<() => void> = new Set();
    public isCapturing: boolean = false;

    constructor(storage?: Storage | null) {
        this.bindings = { ...DEFAULT_KEYBINDS };
        this.load(storage);
    }

    public load(storage?: Storage | null): void {
        this.bindings = { ...DEFAULT_KEYBINDS };
        let saved: Record<string, unknown> = {};
        if (storage) {
            try {
                const raw = storage.getItem(STORAGE_KEY);
                if (raw !== null) {
                    const parsed: unknown = safeParseJson(raw);
                    if (isPlainObject(parsed)) saved = parsed;
                }
            } catch {
                saved = {};
            }
        } else {
            saved = readStoredJson<Record<string, unknown>>(STORAGE_KEY, {}, isPlainObject);
        }
        for (const [k, v] of Object.entries(saved)) {
            if (VALID_ACTIONS.has(k) && typeof v === 'string' && v.length > 0 && v.length <= 24) {
                this.bindings[k as KeybindAction] = v;
            }
        }
    }

    public save(storage?: Storage | null): void {
        try {
            const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
            if (store) {
                store.setItem(STORAGE_KEY, JSON.stringify(this.bindings));
            }
        } catch {
            // Storage may be unavailable in restricted contexts
        }
    }

    public getCode(action: KeybindAction): string {
        return this.bindings[action] ?? DEFAULT_KEYBINDS[action];
    }

    public getLabel(action: KeybindAction): string {
        return formatKeyCode(this.getCode(action));
    }

    public getAll(): Readonly<Record<KeybindAction, string>> {
        return { ...this.bindings };
    }

    /**
     * Rebinds an action to a new key code. If another action in a conflicting scope
     * already uses that key, swaps their bindings so no action is silently stranded.
     * Returns the swapped action name if a swap occurred.
     */
    public setBinding(action: KeybindAction, code: string, storage?: Storage | null): KeybindAction | null {
        if (!code || code === 'Escape' || code === 'Tab') return null;
        const prevCode = this.bindings[action];
        let swappedWith: KeybindAction | null = null;

        for (const def of KEYBIND_DEFINITIONS) {
            const other = def.action;
            if (other === action) continue;
            if (ALLOWED_SHARED_PAIRS.has(`${action}|${other}`)) continue;
            if (this.bindings[other] === code) {
                this.bindings[other] = prevCode;
                swappedWith = other;
                break;
            }
        }

        this.bindings[action] = code;
        this.save(storage);
        this.emitChange();
        return swappedWith;
    }

    public resetDefaults(storage?: Storage | null): void {
        this.bindings = { ...DEFAULT_KEYBINDS };
        this.save(storage);
        this.emitChange();
    }

    public matches(action: KeybindAction, e: Pick<KeyboardEvent, 'code' | 'key'>): boolean {
        const expected = this.bindings[action];
        const actual = normalizeEventCode(e);
        if (actual === expected) return true;
        // Support NumpadAdd / NumpadSubtract convenience aliases for speed controls
        if (action === 'speedUp' && expected === 'Equal' && (actual === 'NumpadAdd' || e.key === '+')) return true;
        if (action === 'speedDown' && expected === 'Minus' && (actual === 'NumpadSubtract' || e.key === '-')) return true;
        return false;
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private emitChange(): void {
        for (const fn of this.listeners) fn();
    }
}
