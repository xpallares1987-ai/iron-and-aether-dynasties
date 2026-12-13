import { describe, it, expect, beforeEach } from 'vitest';
import {
    computeVictoryStars, recordScenarioVictory,
    COMPLETED_SCENARIOS_KEY, SCENARIO_STARS_KEY
} from '../matchResult';

const base = { scenarioId: 'human_ch1', gameTime: 1000, losses: 20, bonusObjectiveType: null, allCampsCleared: false };

describe('computeVictoryStars', () => {
    it('gives one star for a plain win', () => {
        expect(computeVictoryStars(base)).toBe(1);
    });
    it('rewards speed and few losses', () => {
        expect(computeVictoryStars({ ...base, gameTime: 300, losses: 2 })).toBe(3);
    });
    it('counts a cleared creep bonus instead of speed', () => {
        expect(computeVictoryStars({ ...base, bonusObjectiveType: 'ClearCreeps', allCampsCleared: true })).toBe(2);
    });
    it('uses its own thresholds for siege_citadel', () => {
        expect(computeVictoryStars({ ...base, scenarioId: 'siege_citadel', gameTime: 550, losses: 12 })).toBe(3);
    });
});

describe('recordScenarioVictory', () => {
    let store: Record<string, string>;
    beforeEach(() => {
        store = {};
        (globalThis as any).localStorage = {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => { store[k] = v; },
            removeItem: (k: string) => { delete store[k]; }
        };
    });

    it('marks the scenario completed once and keeps the best stars', () => {
        recordScenarioVictory('human_ch1', 2);
        recordScenarioVictory('human_ch1', 1);
        expect(JSON.parse(store[COMPLETED_SCENARIOS_KEY])).toEqual(['human_ch1']);
        expect(JSON.parse(store[SCENARIO_STARS_KEY])).toEqual({ human_ch1: 2 });
    });

    it('recovers from a corrupt save', () => {
        store[COMPLETED_SCENARIOS_KEY] = '{not json';
        recordScenarioVictory('human_ch2', 3);
        expect(JSON.parse(store[COMPLETED_SCENARIOS_KEY])).toEqual(['human_ch2']);
    });
});
