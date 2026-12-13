import { beforeEach, describe, expect, it } from 'vitest';
import { ReplayManager, REPLAY_FORMAT_VERSION } from '../ReplayManager';
import { LOCKSTEP_TICKS_PER_TURN } from '../../network/LockstepController';

const store = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
} as Storage;

const start = (rm: ReplayManager) => rm.startRecording({
    title: 'T', mapName: 'Map', mapSize: { cols: 10, rows: 10 }, isCustomMap: false,
    scenarioId: 'human_ch1', aiDifficulty: 'Hard', randomSeed: 4242, players: [],
});

describe('ReplayManager', () => {
    beforeEach(() => store.clear());

    it('records the real seed, setup and format version', () => {
        const rm = new ReplayManager();
        start(rm);
        const data = rm.stopRecording('Humans', 125.2);
        expect(data?.version).toBe(REPLAY_FORMAT_VERSION);
        expect(data?.randomSeed).toBe(4242);
        expect(data?.scenarioId).toBe('human_ch1');
        expect(data?.aiDifficulty).toBe('Hard');
        // Simulated time, not wall-clock time.
        expect(data?.durationSecs).toBe(126);
    });

    it('cancelRecording drops the match without saving it', () => {
        const rm = new ReplayManager();
        start(rm);
        rm.cancelRecording();
        expect(rm.isRecording).toBe(false);
        expect(rm.stopRecording('Humans', 10)).toBeNull();
        expect(ReplayManager.getAllReplays()).toHaveLength(0);
    });

    it('lockstep turns are bound to a whole number of fixed ticks', () => {
        expect(Number.isInteger(LOCKSTEP_TICKS_PER_TURN)).toBe(true);
        expect(LOCKSTEP_TICKS_PER_TURN * (1000 / 60)).toBeCloseTo(50);
    });
});
