import { describe, it, expect, vi } from 'vitest';
import {
    HotkeyRouter,
    closeTopOpenModal,
    computeCommandCardSignature,
    type CommandCardSlotLike
} from '../HotkeyRouter';

function makeKeyEvent(overrides: Omit<Partial<KeyboardEvent>, 'target'> & { target?: unknown } = {}): KeyboardEvent {
    return {
        key: '',
        code: '',
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        metaKey: false,
        repeat: false,
        target: null,
        preventDefault: vi.fn(),
        ...overrides
    } as unknown as KeyboardEvent;
}

describe('HotkeyRouter', () => {
    it('ignores key events originating from typing targets', () => {
        const router = new HotkeyRouter();
        const modalSpy = vi.fn(() => true);
        const globalSpy = vi.fn(() => true);
        router.register('modal', modalSpy);
        router.register('global', globalSpy);

        const inputEvent = makeKeyEvent({ key: 'Escape', target: { tagName: 'INPUT' } });
        const textareaEvent = makeKeyEvent({ key: 'a', target: { tagName: 'TEXTAREA' } });
        const editableEvent = makeKeyEvent({ key: ' ', target: { tagName: 'DIV', isContentEditable: true } });

        expect(router.dispatch(inputEvent)).toBe(false);
        expect(router.dispatch(textareaEvent)).toBe(false);
        expect(router.dispatch(editableEvent)).toBe(false);
        expect(modalSpy).not.toHaveBeenCalled();
        expect(globalSpy).not.toHaveBeenCalled();
    });

    it('dispatches layers strictly in priority order: modal -> command-card -> gameplay -> global', () => {
        const router = new HotkeyRouter();
        const order: string[] = [];

        // Register intentionally out of order
        router.register('global', () => { order.push('global'); return false; });
        router.register('gameplay', () => { order.push('gameplay'); return false; });
        router.register('command-card', () => { order.push('command-card'); return false; });
        router.register('modal', () => { order.push('modal'); return false; });

        expect(router.dispatch(makeKeyEvent({ key: 'r' }))).toBe(false);
        expect(order).toEqual(['modal', 'command-card', 'gameplay', 'global']);
    });

    it('stops dispatching lower layers once a higher layer consumes the event', () => {
        const router = new HotkeyRouter();
        const gameplaySpy = vi.fn(() => true);
        const globalSpy = vi.fn(() => true);

        router.register('command-card', (e) => e.key.toUpperCase() === 'R');
        router.register('gameplay', gameplaySpy);
        router.register('global', globalSpy);

        expect(router.dispatch(makeKeyEvent({ key: 'r' }))).toBe(true);
        expect(gameplaySpy).not.toHaveBeenCalled();
        expect(globalSpy).not.toHaveBeenCalled();
    });

    it('falls through to gameplay/global when command-card does not consume the key', () => {
        const router = new HotkeyRouter();
        const gameplaySpy = vi.fn((e: KeyboardEvent) => e.key === 'g');
        const globalSpy = vi.fn((e: KeyboardEvent) => e.key === 'o');

        router.register('command-card', () => false);
        router.register('gameplay', gameplaySpy);
        router.register('global', globalSpy);

        expect(router.dispatch(makeKeyEvent({ key: 'g' }))).toBe(true);
        expect(gameplaySpy).toHaveBeenCalledTimes(1);
        expect(globalSpy).not.toHaveBeenCalled();

        expect(router.dispatch(makeKeyEvent({ key: 'o' }))).toBe(true);
        expect(globalSpy).toHaveBeenCalledTimes(1);
    });

    it('supports unregistering handlers and attaching/detaching cleanly', () => {
        const router = new HotkeyRouter();
        const spy = vi.fn(() => true);
        const unregister = router.register('global', spy);

        const listeners: Record<string, ((e: KeyboardEvent) => void)[]> = {};
        const fakeWindow = {
            addEventListener: vi.fn((type: string, fn: any) => {
                (listeners[type] ||= []).push(fn);
            }),
            removeEventListener: vi.fn((type: string, fn: any) => {
                listeners[type] = (listeners[type] || []).filter(f => f !== fn);
            })
        };

        const detach = router.attach(fakeWindow as unknown as Window);
        expect(listeners['keydown']?.length).toBe(1);

        listeners['keydown'][0](makeKeyEvent({ key: 'o' }));
        expect(spy).toHaveBeenCalledTimes(1);

        unregister();
        listeners['keydown'][0](makeKeyEvent({ key: 'o' }));
        expect(spy).toHaveBeenCalledTimes(1);

        detach();
        expect(listeners['keydown']?.length).toBe(0);
    });
});

describe('closeTopOpenModal', () => {
    it('closes only the first open modal via its close() callback', () => {
        let m1Open = false;
        let m2Open = true;
        let m3Open = true;

        const m1 = { isOpen: () => m1Open, close: vi.fn(() => { m1Open = false; }) };
        const m2 = { isOpen: () => m2Open, close: vi.fn(() => { m2Open = false; }) };
        const m3 = { isOpen: () => m3Open, close: vi.fn(() => { m3Open = false; }) };

        expect(closeTopOpenModal([m1, m2, m3])).toBe(true);
        expect(m1.close).not.toHaveBeenCalled();
        expect(m2.close).toHaveBeenCalledTimes(1);
        expect(m3.close).not.toHaveBeenCalled();
        expect(m2Open).toBe(false);
        expect(m3Open).toBe(true);

        // Next call closes m3
        expect(closeTopOpenModal([m1, m2, m3])).toBe(true);
        expect(m3.close).toHaveBeenCalledTimes(1);
        expect(m3Open).toBe(false);

        // When none open, returns false
        expect(closeTopOpenModal([m1, m2, m3])).toBe(false);
    });
});

describe('computeCommandCardSignature', () => {
    it('invalidates when disabled, tooltip, cost, or autocast changes', () => {
        const base: CommandCardSlotLike = {
            label: 'Train Fighter',
            icon: 'sword',
            hotkey: 'Q',
            disabled: false,
            tooltip: { title: 'Fighter', desc: 'Melee infantry', cost: { gold: 50, food: 1 } }
        };

        const sigBase = computeCommandCardSignature([base, null]);
        const sigDisabled = computeCommandCardSignature([{ ...base, disabled: true }, null]);
        const sigTooltipDesc = computeCommandCardSignature([
            { ...base, tooltip: { ...base.tooltip!, desc: 'Requires Barracks' } },
            null
        ]);
        const sigTooltipCost = computeCommandCardSignature([
            { ...base, tooltip: { ...base.tooltip!, cost: { gold: 75, food: 1 } } },
            null
        ]);
        const sigAutoCast = computeCommandCardSignature([
            { ...base, isAutoCast: true, autoCastActive: false },
            null
        ]);

        expect(sigDisabled).not.toBe(sigBase);
        expect(sigTooltipDesc).not.toBe(sigBase);
        expect(sigTooltipCost).not.toBe(sigBase);
        expect(sigAutoCast).not.toBe(sigBase);
    });
});
