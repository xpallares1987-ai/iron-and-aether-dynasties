import { describe, it, expect } from 'vitest';
import {
    AI_PERSONALITY_LIST,
    AI_PERSONALITY_PROFILES,
    AI_PERSONALITY_STORAGE_KEY,
    getAIPersonalityProfile,
    isAIPersonalityId,
    loadSavedAIPersonality,
    saveAIPersonality,
} from '../AIPersonality';
import { AIDirector } from '../AIDirector';
import { chooseAICounterFormation } from '../AITacticalFormations';

describe('AIPersonality', () => {
    it('defines all four distinct strategic profiles with balanced fallback', () => {
        expect(AI_PERSONALITY_LIST.map(p => p.id)).toEqual(['balanced', 'rusher', 'boomer', 'turtle']);
        expect(getAIPersonalityProfile(undefined).id).toBe('balanced');
        expect(getAIPersonalityProfile('unknown').id).toBe('balanced');
        expect(isAIPersonalityId('rusher')).toBe(true);
        expect(isAIPersonalityId('invalid')).toBe(false);

        const { balanced, rusher, boomer, turtle } = AI_PERSONALITY_PROFILES;
        expect(rusher.waveTimerScale).toBeLessThan(balanced.waveTimerScale);
        expect(rusher.waveSizeScale).toBeLessThan(balanced.waveSizeScale);
        expect(boomer.maxWorkersScale).toBeGreaterThan(balanced.maxWorkersScale);
        expect(boomer.waveSizeScale).toBeGreaterThan(balanced.waveSizeScale);
        expect(turtle.towerTargetBonus).toBeGreaterThan(balanced.towerTargetBonus);
        expect(turtle.retreatHpRatioScale).toBeGreaterThan(rusher.retreatHpRatioScale);
    });

    it('persists and loads AI personality safely via storage', () => {
        const backing = new Map<string, string>();
        const mockStorage = {
            getItem: (k: string) => backing.get(k) ?? null,
            setItem: (k: string, v: string) => { backing.set(k, v); },
        };

        expect(loadSavedAIPersonality(mockStorage)).toBe('balanced');
        saveAIPersonality('turtle', mockStorage);
        expect(backing.get(AI_PERSONALITY_STORAGE_KEY)).toBe('turtle');
        expect(loadSavedAIPersonality(mockStorage)).toBe('turtle');

        backing.set(AI_PERSONALITY_STORAGE_KEY, 'corrupt');
        expect(loadSavedAIPersonality(mockStorage)).toBe('balanced');
    });

    it('scales AIDirector effective wave timer, workers, towers, and army size by personality', () => {
        const makeDirector = (aiPersonality: 'balanced' | 'rusher' | 'boomer' | 'turtle') => {
            const gameStub = {
                aiDifficulty: 'Medium',
                aiPersonality,
                currentScenario: { aiDifficulty: 'Medium' },
            } as any;
            const director = new AIDirector(gameStub, false);
            director.resetForScenario();
            return director;
        };

        const balanced = makeDirector('balanced');
        const rusher = makeDirector('rusher');
        const boomer = makeDirector('boomer');
        const turtle = makeDirector('turtle');

        expect(rusher.waveTimer).toBeLessThan(balanced.waveTimer);
        expect(turtle.waveTimer).toBeGreaterThan(balanced.waveTimer);

        const bTargets = balanced.getEffectiveTargets();
        const rTargets = rusher.getEffectiveTargets();
        const mTargets = boomer.getEffectiveTargets();
        const tTargets = turtle.getEffectiveTargets();

        expect(rTargets.waveTargetSize).toBeLessThan(bTargets.waveTargetSize);
        expect(mTargets.maxWorkers).toBeGreaterThan(bTargets.maxWorkers);
        expect(tTargets.targetTowers).toBeGreaterThan(bTargets.targetTowers);
        expect(rTargets.targetTowers).toBeLessThan(tTargets.targetTowers);
    });

    it('applies personality preferred formation fallback when no hard enemy counter triggers', () => {
        const meleeEnemy = { total: 6, cavalry: 0, ranged: 0, siegeOrCaster: 0, melee: 6 };
        const rusherAssault = chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 8,
            enemy: meleeEnemy,
            personality: 'rusher',
        });
        const turtleAssault = chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 8,
            enemy: meleeEnemy,
            personality: 'turtle',
        });
        expect(rusherAssault).toBe(1); // Wedge
        expect(turtleAssault).toBe(2); // Shield Wall
    });
});
