import type { ModalClosable } from '../core/HotkeyRouter';

export interface LazyModalLike<TOpenArgs extends unknown[] = []> extends ModalClosable {
    open(...args: TOpenArgs): void;
    close(): void;
    isOpen(): boolean;
}

export interface LazyModalProxy<
    TModal extends LazyModalLike<TOpenArgs>,
    TOpenArgs extends unknown[] = [],
> extends ModalClosable {
    readonly overlayEl: HTMLElement | null;
    isOpen(): boolean;
    open(...args: TOpenArgs): Promise<TModal>;
    toggle(...args: TOpenArgs): Promise<TModal | null>;
    close(): void;
    update(): void;
    render(): void;
    destroy(): void;
    getLoadedInstance(): TModal | null;
    whenReady(): Promise<TModal | null>;
}

interface OptionalModalHooks<TOpenArgs extends unknown[]> {
    toggle?: (...args: TOpenArgs) => void;
    update?: () => void;
    render?: () => void;
    destroy?: () => void;
    overlayEl?: HTMLElement | null;
}

/**
 * Lightweight synchronous facade over a dynamically imported modal class.
 * Keeps initial bundle size lean by deferring modal code & catalogs until first open,
 * while remaining compatible with Escape-key stacks, focus-trap observers, and live HUD ticks.
 */
export function createLazyModalProxy<
    TModal extends LazyModalLike<TOpenArgs>,
    TOpenArgs extends unknown[] = [],
>(
    loader: () => Promise<TModal>,
    onMounted?: (instance: TModal) => void,
): LazyModalProxy<TModal, TOpenArgs> {
    let instance: TModal | null = null;
    let loading: Promise<TModal> | null = null;
    let destroyed = false;

    const hooks = (m: TModal | null): OptionalModalHooks<TOpenArgs> | null =>
        m as unknown as OptionalModalHooks<TOpenArgs> | null;

    const ensureLoaded = (): Promise<TModal> => {
        if (instance) return Promise.resolve(instance);
        if (!loading) {
            loading = loader()
                .then((created) => {
                    if (destroyed) {
                        hooks(created)?.destroy?.();
                        return created;
                    }
                    instance = created;
                    onMounted?.(created);
                    return created;
                })
                .catch((err) => {
                    loading = null;
                    throw err;
                });
        }
        return loading;
    };

    return {
        get overlayEl(): HTMLElement | null {
            return hooks(instance)?.overlayEl ?? null;
        },
        isOpen(): boolean {
            return instance ? instance.isOpen() : false;
        },
        open(...args: TOpenArgs): Promise<TModal> {
            if (instance) {
                instance.open(...args);
                return Promise.resolve(instance);
            }
            return ensureLoaded().then((modal) => {
                if (!destroyed) modal.open(...args);
                return modal;
            });
        },
        toggle(...args: TOpenArgs): Promise<TModal | null> {
            if (instance?.isOpen()) {
                instance.close();
                return Promise.resolve(instance);
            }
            const instHooks = hooks(instance);
            if (instance && typeof instHooks?.toggle === 'function') {
                instHooks.toggle(...args);
                return Promise.resolve(instance);
            }
            return ensureLoaded().then((modal) => {
                if (!destroyed) {
                    const loadedHooks = hooks(modal);
                    if (typeof loadedHooks?.toggle === 'function') loadedHooks.toggle(...args);
                    else modal.open(...args);
                }
                return modal;
            });
        },
        close(): void {
            instance?.close();
        },
        update(): void {
            const h = hooks(instance);
            if (typeof h?.update === 'function') h.update();
        },
        render(): void {
            const h = hooks(instance);
            if (typeof h?.render === 'function') h.render();
        },
        destroy(): void {
            destroyed = true;
            const h = hooks(instance);
            if (typeof h?.destroy === 'function') h.destroy();
            instance = null;
        },
        getLoadedInstance(): TModal | null {
            return instance;
        },
        whenReady(): Promise<TModal | null> {
            if (instance) return Promise.resolve(instance);
            if (loading) return loading;
            return Promise.resolve(null);
        },
    };
}
