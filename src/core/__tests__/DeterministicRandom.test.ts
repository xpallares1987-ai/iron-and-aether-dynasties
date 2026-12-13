import { describe, expect, it } from 'vitest';
import { resetSimulationRandom, seedSimulationRandom, simulationRandom } from '../DeterministicRandom';

/** Reference implementation of the legacy Math.random overwrite (Park-Miller). */
function legacySequence(seed: number, count: number): number[] {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return Array.from({ length: count }, () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    });
}

describe('DeterministicRandom', () => {
    it('produces the identical sequence as the legacy seeded Math.random', () => {
        seedSimulationRandom(42);
        const actual = Array.from({ length: 100 }, () => simulationRandom());
        expect(actual).toEqual(legacySequence(42, 100));
    });

    it('is deterministic across reseeds with the same seed', () => {
        seedSimulationRandom(123456);
        const first = Array.from({ length: 10 }, () => simulationRandom());
        seedSimulationRandom(123456);
        const second = Array.from({ length: 10 }, () => simulationRandom());
        expect(second).toEqual(first);
    });

    it('different seeds produce different sequences', () => {
        seedSimulationRandom(1);
        const a = Array.from({ length: 10 }, () => simulationRandom());
        seedSimulationRandom(2);
        const b = Array.from({ length: 10 }, () => simulationRandom());
        expect(b).not.toEqual(a);
    });

    it('always returns values in [0, 1)', () => {
        seedSimulationRandom(987654321);
        for (let i = 0; i < 1000; i++) {
            const v = simulationRandom();
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });

    it('handles edge-case seeds like the legacy code (0, negative)', () => {
        for (const seed of [0, -5, 2147483647]) {
            seedSimulationRandom(seed);
            const actual = Array.from({ length: 5 }, () => simulationRandom());
            expect(actual).toEqual(legacySequence(seed, 5));
        }
    });

    it('reset reseeds and keeps returning in-range values', () => {
        resetSimulationRandom();
        for (let i = 0; i < 100; i++) {
            const v = simulationRandom();
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });

    it('does not touch the global Math.random', () => {
        const original = Math.random;
        seedSimulationRandom(42);
        simulationRandom();
        resetSimulationRandom();
        expect(Math.random).toBe(original);
    });
});

describe('simulation vs cosmetic randomness', () => {
    it('cosmeticRandom never advances the simulation stream', async () => {
        const { cosmeticRandom, getSimulationRandomState } = await import('../DeterministicRandom');
        seedSimulationRandom(777);
        const before = getSimulationRandomState();
        for (let i = 0; i < 50; i++) cosmeticRandom();
        expect(getSimulationRandomState()).toBe(before);
        expect(simulationRandom()).toBe(legacySequence(777, 1)[0]);
    });

    it('createSimulationSeed does not consume the simulation stream and is a valid seed', async () => {
        const { createSimulationSeed, getSimulationRandomState } = await import('../DeterministicRandom');
        seedSimulationRandom(99);
        const before = getSimulationRandomState();
        const seed = createSimulationSeed();
        expect(getSimulationRandomState()).toBe(before);
        expect(Number.isInteger(seed)).toBe(true);
        expect(seed).toBeGreaterThan(0);
        expect(seed).toBeLessThan(2147483647);
    });

    it('re-seeding with a recorded seed replays the same draws', () => {
        seedSimulationRandom(31337);
        const a = Array.from({ length: 20 }, () => simulationRandom());
        seedSimulationRandom(31337);
        const b = Array.from({ length: 20 }, () => simulationRandom());
        expect(b).toEqual(a);
    });
});
