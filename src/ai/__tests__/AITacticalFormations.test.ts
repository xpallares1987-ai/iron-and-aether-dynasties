import { describe, expect, it } from 'vitest';
import { analyzeEnemyComposition, chooseAICounterFormation } from '../AITacticalFormations';

describe('analyzeEnemyComposition', () => {
    it('classifies cavalry, ranged, siege/casters, and melee units', () => {
        // 8 = Cavalry, 2 = Archer, 13 = Catapult, 28 = Mage, 0 = Fighter, 12 = Pikeman
        const snap = analyzeEnemyComposition([8, 8, 2, 13, 28, 0, 12]);
        expect(snap.total).toBe(7);
        expect(snap.cavalry).toBe(2);
        expect(snap.ranged).toBe(1);
        expect(snap.siegeOrCaster).toBe(2);
        expect(snap.melee).toBe(2);
    });

    it('returns zeros for an empty force', () => {
        expect(analyzeEnemyComposition([])).toEqual({
            total: 0,
            cavalry: 0,
            ranged: 0,
            siegeOrCaster: 0,
            melee: 0,
        });
    });
});

describe('chooseAICounterFormation', () => {
    it('keeps Easy AI and tiny squads (<3) in Standard Line (0)', () => {
        const cavForce = analyzeEnemyComposition([8, 8, 8, 8]);
        expect(chooseAICounterFormation({
            difficulty: 'Easy',
            role: 'assault_main',
            squadSize: 8,
            enemy: cavForce,
        })).toBe(0);

        expect(chooseAICounterFormation({
            difficulty: 'Brutal',
            role: 'assault_main',
            squadSize: 2,
            enemy: cavForce,
        })).toBe(0);
    });

    it('uses Wedge on assault and Shield Wall / Square Box on defense for Medium AI', () => {
        const balanced = analyzeEnemyComposition([0, 0, 2, 2]);
        expect(chooseAICounterFormation({
            difficulty: 'Medium',
            role: 'assault_main',
            squadSize: 6,
            enemy: balanced,
        })).toBe(1); // Wedge

        expect(chooseAICounterFormation({
            difficulty: 'Medium',
            role: 'defense',
            squadSize: 6,
            enemy: balanced,
            underHeavyPressure: false,
        })).toBe(2); // Shield Wall

        expect(chooseAICounterFormation({
            difficulty: 'Medium',
            role: 'defense',
            squadSize: 6,
            enemy: balanced,
            underHeavyPressure: true,
        })).toBe(5); // Square Box
    });

    it('selects Phalanx (3) against cavalry-heavy enemies on Hard+', () => {
        const enemy = analyzeEnemyComposition([8, 8, 8, 0, 0]);
        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 8,
            enemy,
        })).toBe(3);

        expect(chooseAICounterFormation({
            difficulty: 'Brutal',
            role: 'defense',
            squadSize: 6,
            enemy,
        })).toBe(3);
    });

    it('selects Loose Skirmish (4) against siege/caster-heavy enemies on Hard+', () => {
        const enemy = analyzeEnemyComposition([13, 13, 28, 0, 0, 0]);
        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 8,
            enemy,
        })).toBe(4);

        expect(chooseAICounterFormation({
            difficulty: 'Endless',
            role: 'assault_flank',
            squadSize: 4,
            enemy,
        })).toBe(4);
    });

    it('selects Shield Wall (2) against archer-heavy forces', () => {
        const enemy = analyzeEnemyComposition([2, 2, 2, 2, 0, 0]);
        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 8,
            enemy,
        })).toBe(2);

        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'defense',
            squadSize: 8,
            enemy,
            underHeavyPressure: false,
        })).toBe(2);
    });

    it('selects Square Box (5) when defending under heavy pressure against infantry/archers', () => {
        const enemy = analyzeEnemyComposition([2, 2, 2, 0, 0, 0]);
        expect(chooseAICounterFormation({
            difficulty: 'Brutal',
            role: 'defense',
            squadSize: 6,
            enemy,
            underHeavyPressure: true,
        })).toBe(5);
    });

    it('defaults main assault and flank squads to Wedge (1) against generic melee', () => {
        const enemy = analyzeEnemyComposition([0, 0, 0, 0, 12]);
        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_main',
            squadSize: 7,
            enemy,
        })).toBe(1);

        expect(chooseAICounterFormation({
            difficulty: 'Hard',
            role: 'assault_flank',
            squadSize: 4,
            enemy,
        })).toBe(1);
    });
});
