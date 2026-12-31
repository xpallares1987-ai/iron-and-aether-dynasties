import { describe, expect, it, vi } from 'vitest';
import { createLazyModalProxy, type LazyModalLike } from '../LazyModalProxy';
import { LazyReplayViewer } from '../../replay/LazyReplayViewer';
import type { Game } from '../../Game';

class FakeModal implements LazyModalLike<[string?]> {
    public openState = false;
    public lastArg: string | undefined;
    public updates = 0;
    public renders = 0;
    public destroyed = false;
    public overlayEl: HTMLElement | null = { id: 'fake-overlay' } as unknown as HTMLElement;

    public open(arg?: string): void {
        this.openState = true;
        this.lastArg = arg;
    }

    public close(): void {
        this.openState = false;
    }

    public isOpen(): boolean {
        return this.openState;
    }

    public update(): void {
        this.updates++;
    }

    public render(): void {
        this.renders++;
    }

    public destroy(): void {
        this.destroyed = true;
        this.openState = false;
    }
}

describe('createLazyModalProxy', () => {
    it('defers module loading until first open and keeps pre-load methods safe no-ops', async () => {
        const loader = vi.fn(async () => new FakeModal());
        const onMounted = vi.fn();

        const proxy = createLazyModalProxy<FakeModal, [string?]>(loader, onMounted);

        expect(loader).not.toHaveBeenCalled();
        expect(proxy.getLoadedInstance()).toBeNull();
        expect(proxy.overlayEl).toBeNull();
        expect(proxy.isOpen()).toBe(false);
        expect(await proxy.whenReady()).toBeNull();

        // Pre-load calls should not trigger loading
        proxy.update();
        proxy.render();
        proxy.close();
        expect(loader).not.toHaveBeenCalled();

        // First open triggers dynamic load and passes args through
        const modal = await proxy.open('heroes');
        expect(loader).toHaveBeenCalledTimes(1);
        expect(onMounted).toHaveBeenCalledWith(modal);
        expect(proxy.isOpen()).toBe(true);
        expect(modal.lastArg).toBe('heroes');
        expect(proxy.overlayEl).toBe(modal.overlayEl);

        proxy.update();
        proxy.render();
        expect(modal.updates).toBe(1);
        expect(modal.renders).toBe(1);

        // Toggle closes an open modal without reloading
        await proxy.toggle();
        expect(proxy.isOpen()).toBe(false);
        expect(loader).toHaveBeenCalledTimes(1);

        // Toggle re-opens closed modal
        await proxy.toggle('codex');
        expect(proxy.isOpen()).toBe(true);
        expect(modal.lastArg).toBe('codex');
    });

    it('deduplicates concurrent in-flight loads', async () => {
        let resolveLoad!: (m: FakeModal) => void;
        const loader = vi.fn(
            () =>
                new Promise<FakeModal>((resolve) => {
                    resolveLoad = resolve;
                }),
        );

        const proxy = createLazyModalProxy<FakeModal, [string?]>(loader);
        const p1 = proxy.open('first');
        const p2 = proxy.open('second');

        expect(loader).toHaveBeenCalledTimes(1);

        const created = new FakeModal();
        resolveLoad(created);

        const [m1, m2] = await Promise.all([p1, p2]);
        expect(m1).toBe(created);
        expect(m2).toBe(created);
        expect(created.lastArg).toBe('second');
    });

    it('clears failed load promise so subsequent open retries cleanly', async () => {
        let attempt = 0;
        const loader = vi.fn(async () => {
            attempt++;
            if (attempt === 1) throw new Error('Chunk fetch failed');
            return new FakeModal();
        });

        const proxy = createLazyModalProxy<FakeModal, [string?]>(loader);
        await expect(proxy.open()).rejects.toThrow('Chunk fetch failed');
        expect(proxy.getLoadedInstance()).toBeNull();

        const loaded = await proxy.open('retry');
        expect(loaded.isOpen()).toBe(true);
        expect(loaded.lastArg).toBe('retry');
        expect(loader).toHaveBeenCalledTimes(2);
    });

    it('destroys an in-flight modal if proxy is destroyed before load resolves', async () => {
        let resolveLoad!: (m: FakeModal) => void;
        const loader = vi.fn(
            () =>
                new Promise<FakeModal>((resolve) => {
                    resolveLoad = resolve;
                }),
        );
        const onMounted = vi.fn();

        const proxy = createLazyModalProxy<FakeModal, [string?]>(loader, onMounted);
        const pending = proxy.open('ghost');
        proxy.destroy();

        const created = new FakeModal();
        resolveLoad(created);
        await pending;

        expect(created.destroyed).toBe(true);
        expect(created.isOpen()).toBe(false);
        expect(onMounted).not.toHaveBeenCalled();
        expect(proxy.getLoadedInstance()).toBeNull();
    });
});

describe('LazyReplayViewer', () => {
    it('stays inactive and no-ops tick/stop methods until library or playback is opened', () => {
        const fakeGame = {} as unknown as Game;
        const viewer = new LazyReplayViewer(fakeGame, {
            onExitReplay: vi.fn(),
        });

        expect(viewer.isActive).toBe(false);
        expect(() => viewer.update(16)).not.toThrow();
        expect(() => viewer.applyTurn(1)).not.toThrow();
        expect(() => viewer.stopPlayback()).not.toThrow();
    });
});
