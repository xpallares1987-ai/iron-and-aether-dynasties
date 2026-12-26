import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../zzfx', () => ({ zzfxX: null }));

import { DynamicMusicEngine } from '../DynamicMusicEngine';

function createMockAudioNode() {
    return {
        type: 'lowpass',
        frequency: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
        Q: { setValueAtTime: vi.fn() },
        gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn()
    };
}

describe('DynamicMusicEngine audio graph lifecycle', () => {
    const originalWindow = globalThis.window;

    beforeEach(() => {
        if (typeof globalThis.window === 'undefined') {
            (globalThis as any).window = {
                setInterval: vi.fn(() => 42),
                clearInterval: vi.fn()
            };
        }
    });

    afterEach(() => {
        if (originalWindow === undefined) {
            delete (globalThis as any).window;
        }
    });

    it('disconnects masterFilter, masterGain, and all 4 stem gains on stop() and cleans up across restart cycles', () => {
        const createdGains: ReturnType<typeof createMockAudioNode>[] = [];
        const createdFilters: ReturnType<typeof createMockAudioNode>[] = [];

        const mockCtx = {
            state: 'running',
            currentTime: 1.0,
            sampleRate: 44100,
            destination: {},
            resume: vi.fn(),
            createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(88200) })),
            createBiquadFilter: vi.fn(() => {
                const node = createMockAudioNode();
                createdFilters.push(node);
                return node;
            }),
            createGain: vi.fn(() => {
                const node = createMockAudioNode();
                createdGains.push(node);
                return node;
            })
        };

        const mockGame = {
            audio: { masterVolume: 1, musicVolume: 1 }
        } as any;

        const engine = new DynamicMusicEngine(mockGame);
        (engine as any).ctx = mockCtx;

        engine.start();
        expect(createdFilters.length).toBe(1);
        expect(createdGains.length).toBe(5); // masterGain + 4 stem gains

        engine.stop();
        expect(createdFilters[0].disconnect).toHaveBeenCalledTimes(1);
        for (const gain of createdGains) {
            expect(gain.disconnect).toHaveBeenCalledTimes(1);
        }

        // Restarting creates a fresh graph and stopping disconnects the new nodes cleanly
        engine.start();
        expect(createdFilters.length).toBe(2);
        expect(createdGains.length).toBe(10);

        engine.stop();
        expect(createdFilters[1].disconnect).toHaveBeenCalledTimes(1);
        for (let i = 5; i < 10; i++) {
            expect(createdGains[i].disconnect).toHaveBeenCalledTimes(1);
        }
    });
});
