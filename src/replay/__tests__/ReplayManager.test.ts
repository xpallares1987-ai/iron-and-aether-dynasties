import { beforeEach, describe, expect, it } from 'vitest';
import {
    MAX_COMBAT_EVENTS,
    MAX_MOVEMENT_SNAPSHOTS,
    ReplayManager,
    REPLAY_FORMAT_VERSION,
} from '../ReplayManager';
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
    title: 'Battle of Iron Ridge',
    mapName: 'Iron Ridge',
    mapSize: { cols: 40, rows: 40 },
    isCustomMap: false,
    scenarioId: 'human_ch1',
    aiDifficulty: 'Hard',
    randomSeed: 4242,
    players: [
        { name: 'Player 1', faction: 'Humans', heroType: 21, heroName: 'Commander', color: '#3b82f6', isHost: true },
        { name: 'AI Opponent', faction: 'Orcs', heroType: 34, heroName: 'Warchief', color: '#ef4444', isHost: false },
    ],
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

    it('records movement snapshots, commands, combat events, and stats into a single replay', () => {
        const rm = new ReplayManager();
        start(rm);

        rm.recordTurn(5, [
            { type: 'MOVE', playerIndex: 0, entityIds: [1, 2], targetX: 400, targetY: 320, timestamp: 1000 },
            { type: 'MORALE_ABILITY', playerIndex: 0, entityIds: [1, 2], abilityName: 'set_formation', value: 1, timestamp: 1000 },
        ], 1000);

        rm.recordMovementSnapshot(2000.4, 40, [
            { id: 1, f: 0, t: 0, x: 401.7, y: 319.2, a: 1.234, hp: 94.6, fm: 1 },
            { id: 2, f: 1, t: 8, x: 612.1, y: 310.9, a: -1.56, hp: 100, fm: 0 },
        ]);

        rm.recordCombatEvent({
            timestampMs: 4500.2,
            turn: 90,
            kind: 'formation',
            faction: 0,
            x: 402.4,
            y: 318.8,
            formation: 1,
            summary: 'Player 1 formed Wedge Formation (2 units)',
        });

        rm.recordStatsSample(60000, 420, 350, 900, 750);

        const finished = rm.stopRecording('Humans', 62.1);
        expect(finished).not.toBeNull();
        expect(finished!.turns).toHaveLength(1);
        expect(finished!.movementSnapshots).toHaveLength(1);
        expect(finished!.movementSnapshots![0].units[0]).toEqual({
            id: 1, f: 0, t: 0, x: 402, y: 319, a: 1.2, hp: 95, fm: 1,
        });
        expect(finished!.combatEvents).toHaveLength(1);
        expect(finished!.combatEvents![0].kind).toBe('formation');
        expect(finished!.stats).toHaveLength(1);
        expect(finished!.stats[0].p1APM).toBe(2);
    });

    it('createLiveSnapshot exports a deep copy mid-match without interrupting recording', () => {
        const rm = new ReplayManager();
        start(rm);
        rm.recordCombatEvent({
            timestampMs: 1000,
            turn: 20,
            kind: 'kill',
            faction: 1,
            x: 200,
            y: 250,
            summary: 'AI/P2 unit defeated',
        });

        const snap = rm.createLiveSnapshot(18.3);
        expect(snap).not.toBeNull();
        expect(snap!.durationSecs).toBe(19);
        expect(rm.isRecording).toBe(true);

        // Mutating snapshot does not affect live recording
        snap!.combatEvents!.push({
            timestampMs: 2000,
            turn: 40,
            kind: 'kill',
            faction: 0,
            x: 10,
            y: 10,
            summary: 'mutated',
        });
        const finalData = rm.stopRecording('Humans', 30);
        expect(finalData!.combatEvents).toHaveLength(1);
    });

    it('bounds movement snapshots and combat events cleanly during long matches', () => {
        const rm = new ReplayManager();
        start(rm);

        for (let i = 0; i < MAX_MOVEMENT_SNAPSHOTS + 25; i++) {
            rm.recordMovementSnapshot(i * 2000, i * 40, [{ id: 1, f: 0, t: 0, x: i, y: 0, a: 0, hp: 100, fm: 0 }]);
        }
        for (let i = 0; i < MAX_COMBAT_EVENTS + 10; i++) {
            rm.recordCombatEvent({
                timestampMs: i * 100,
                turn: i,
                kind: i === 0 ? 'hero_slain' : 'kill',
                faction: 1,
                x: 50,
                y: 50,
                summary: i === 0 ? 'Hero fallen' : `Kill ${i}`,
            });
        }

        const data = rm.stopRecording('Humans', 1800)!;
        expect(data.movementSnapshots!.length).toBeLessThanOrEqual(MAX_MOVEMENT_SNAPSHOTS);
        expect(data.combatEvents!.length).toBeLessThanOrEqual(MAX_COMBAT_EVENTS);
        // Preserves major hero_slain event when trimming routine kill entries
        expect(data.combatEvents!.some(e => e.kind === 'hero_slain')).toBe(true);
    });

    it('validates imported replay JSON and rejects malformed payloads', () => {
        const rm = new ReplayManager();
        start(rm);
        rm.recordMovementSnapshot(1000, 20, [{ id: 5, f: 0, t: 2, x: 100, y: 120, a: 0, hp: 100, fm: 5 }]);
        const saved = rm.stopRecording('Humans', 45)!;

        store.clear();
        const imported = ReplayManager.importReplayFromJSON(JSON.stringify(saved));
        expect(imported.id).toBe(saved.id);
        expect(imported.movementSnapshots).toHaveLength(1);
        expect(ReplayManager.getReplay(saved.id)).not.toBeNull();

        expect(() => ReplayManager.importReplayFromJSON('{bad json')).toThrow(/not valid JSON/i);
        expect(() => ReplayManager.importReplayFromJSON('{"id":"x"}')).toThrow(/missing required/i);
        expect(() => ReplayManager.importReplayFromJSON(JSON.stringify({
            id: 'bad_snaps', turns: [], players: [], movementSnapshots: 'not-array',
        }))).toThrow(/movementSnapshots/i);
    });
});
