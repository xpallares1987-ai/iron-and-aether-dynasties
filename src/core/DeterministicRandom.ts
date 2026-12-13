/**
 * Seedable PRNG for the simulation.
 *
 * Replaces the old LockstepController.seedRandom, which overwrote the global
 * Math.random for the whole page (and never restored it): every consumer —
 * simulation, UI, audio, room-code generation — silently drew from the
 * seeded sequence, and any local-only Math.random call desynced lockstep.
 * Consumers now import simulationRandom() explicitly; the global is untouched.
 *
 * The generator is the same LCG the old code installed (Park-Miller,
 * 16807 mod 2^31-1), so a given seed produces the identical sequence as
 * before — only the delivery changed. Outside multiplayer the generator is
 * seeded from crypto, so single-player randomness still varies per session.
 */
const MODULUS = 2147483647;
const MULTIPLIER = 16807;

let state = normalizeSeed(freshSeed());

function freshSeed(): number {
    try {
        const bytes = new Uint32Array(1);
        crypto.getRandomValues(bytes);
        return bytes[0];
    } catch {
        return Date.now();
    }
}

function normalizeSeed(seed: number): number {
    let s = Math.trunc(seed) % MODULUS;
    if (s <= 0) s += MODULUS - 1;
    return s;
}

/** Seeds the simulation generator (multiplayer lockstep / replay). */
export function seedSimulationRandom(seed: number): void {
    state = normalizeSeed(seed);
}

/** Reseeds from crypto, leaving deterministic mode (match end / disconnect). */
export function resetSimulationRandom(): void {
    state = normalizeSeed(freshSeed());
}

/** Next pseudo-random number in [0, 1), drop-in replacement for Math.random. */
export function simulationRandom(): number {
    state = (state * MULTIPLIER) % MODULUS;
    return (state - 1) / (MODULUS - 1);
}

/**
 * A fresh random seed in [1, 2^31-2], suitable for seedSimulationRandom().
 * Drawn from crypto, never from the simulation stream, so choosing a seed
 * does not shift the sequence of a match already in progress.
 */
export function createSimulationSeed(): number {
    return normalizeSeed(freshSeed());
}

/** The generator's current internal state (tests and desync diagnostics). */
export function getSimulationRandomState(): number {
    return state;
}

/**
 * Local-only randomness for anything that must NOT touch the lockstep stream:
 * audio pitch jitter, voice-bark choice, particles, camera shake, ids. These
 * run a different number of times on each peer (camera culling, frame rate,
 * voice limiting), so drawing them from simulationRandom() desyncs a match.
 */
export function cosmeticRandom(): number {
    return Math.random();
}
