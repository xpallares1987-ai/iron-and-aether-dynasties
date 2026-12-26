import { isTypingTarget } from './keyboard';

export type HotkeyLayer = 'modal' | 'command-card' | 'gameplay' | 'global';

export type HotkeyHandler = (e: KeyboardEvent) => boolean | void;

export interface ModalClosable {
    isOpen: () => boolean;
    close: () => void;
}

export interface CommandCardSlotLike {
    label: string;
    icon: string;
    isActive?: boolean;
    hotkey?: string;
    disabled?: boolean;
    isAutoCast?: boolean;
    autoCastActive?: boolean;
    tooltip?: {
        title: string;
        desc: string;
        cost?: { gold?: number; wood?: number; stone?: number; food?: number };
    };
}

const LAYER_ORDER: readonly HotkeyLayer[] = ['modal', 'command-card', 'gameplay', 'global'];

interface RegisteredHandler {
    id: number;
    handler: HotkeyHandler;
}

/**
 * Unified keyboard dispatcher enforcing a strict priority order:
 *   1. Typing target guard (never intercepts input/textarea/select/contentEditable)
 *   2. modal (Escape / modal close)
 *   3. command-card (Tab subgroup cycle, command hotkeys, QWE/ASD/ZXC grid)
 *   4. gameplay (F1..F4 commander powers, Ctrl+0..9 control groups, officer abilities)
 *   5. global (pause, speed, objectives, layer toggle, diplomacy, hero sheet)
 *
 * A handler returns `true` to consume the event and stop lower-priority layers.
 */
export class HotkeyRouter {
    private layers: Record<HotkeyLayer, RegisteredHandler[]> = {
        'modal': [],
        'command-card': [],
        'gameplay': [],
        'global': []
    };
    private nextId = 1;
    private attachedTarget: Pick<Window, 'addEventListener' | 'removeEventListener'> | null = null;
    private boundKeyDown: ((e: KeyboardEvent) => void) | null = null;

    public register(layer: HotkeyLayer, handler: HotkeyHandler): () => void {
        const id = this.nextId++;
        this.layers[layer].push({ id, handler });
        return () => {
            const list = this.layers[layer];
            const idx = list.findIndex(entry => entry.id === id);
            if (idx !== -1) list.splice(idx, 1);
        };
    }

    public dispatch(e: KeyboardEvent): boolean {
        if (isTypingTarget(e)) return false;

        for (const layer of LAYER_ORDER) {
            const handlers = this.layers[layer];
            for (let i = 0; i < handlers.length; i++) {
                if (handlers[i].handler(e) === true) {
                    return true;
                }
            }
        }
        return false;
    }

    public attach(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
        this.detach();
        this.attachedTarget = target;
        this.boundKeyDown = (e: KeyboardEvent) => {
            this.dispatch(e);
        };
        target.addEventListener('keydown', this.boundKeyDown);
        return () => this.detach();
    }

    public detach(): void {
        if (this.attachedTarget && this.boundKeyDown) {
            this.attachedTarget.removeEventListener('keydown', this.boundKeyDown);
        }
        this.attachedTarget = null;
        this.boundKeyDown = null;
    }
}

/**
 * Closes the first open modal in priority order by invoking its `.close()` method,
 * keeping modal internal state and DOM visibility synchronized.
 */
export function closeTopOpenModal(modals: readonly ModalClosable[]): boolean {
    for (let i = 0; i < modals.length; i++) {
        if (modals[i].isOpen()) {
            modals[i].close();
            return true;
        }
    }
    return false;
}

/**
 * Computes a complete render signature for the command card so changes to
 * disabled state, tooltip contents/costs, auto-cast state, or labels always
 * invalidate the cached DOM.
 */
export function computeCommandCardSignature(commands: readonly (CommandCardSlotLike | null)[]): string {
    return JSON.stringify(
        commands.map(c =>
            c
                ? {
                    l: c.label,
                    i: c.icon,
                    a: !!c.isActive,
                    h: c.hotkey ?? '',
                    d: !!c.disabled,
                    ia: !!c.isAutoCast,
                    ac: !!c.autoCastActive,
                    t: c.tooltip ?? null
                }
                : null
        )
    );
}
