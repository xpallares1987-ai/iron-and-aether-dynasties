import { describe, expect, it } from 'vitest';
import {
    BUILD_TIME_SECONDS, builderEffort, progressGain, constructionStage, initialProgress,
    isSelfBuildingRace, HALF_BUILT_PROGRESS, FOUNDATION_PROGRESS, DEFAULT_BUILD_TIME_SECONDS,
    isAutoBuildType,
} from '../ConstructionRules';

describe('ConstructionRules', () => {
    it('more builders build faster, with diminishing returns', () => {
        expect(builderEffort(0)).toBe(0);
        expect(builderEffort(1)).toBeCloseTo(1, 6);
        expect(builderEffort(2)).toBeCloseTo(1.8, 6);
        let prevGain = Infinity;
        for (let n = 1; n <= 8; n++) {
            const gain = builderEffort(n) - builderEffort(n - 1);
            expect(gain).toBeGreaterThan(0);
            expect(gain).toBeLessThan(prevGain);
            prevGain = gain;
        }
        expect(builderEffort(50)).toBeLessThan(5);
    });

    it('one builder finishes a 0-100 % site in its build time', () => {
        const t = BUILD_TIME_SECONDS.Barracks;
        expect(progressGain(1, t, t)).toBeCloseTo(100, 6);
        expect(progressGain(1, 0, DEFAULT_BUILD_TIME_SECONDS)).toBeCloseTo(100, 6);
    });

    it('uses long build times, and short but non-zero ones for quick works', () => {
        expect(BUILD_TIME_SECONDS.Barracks).toBeGreaterThanOrEqual(60);
        expect(BUILD_TIME_SECONDS.Castle).toBeGreaterThan(BUILD_TIME_SECONDS.Barracks);
        for (const t of ['Wall', 'Gate', 'Moat', 'PitchTrap', 'SentryWard', 'ObserverWard', 'FireSpire', 'EarthSpire'] as const) {
            expect(BUILD_TIME_SECONDS[t]).toBeGreaterThan(0);
            expect(BUILD_TIME_SECONDS[t]).toBeLessThan(BUILD_TIME_SECONDS.Barracks);
        }
        expect(BUILD_TIME_SECONDS.Superweapon).toBeGreaterThanOrEqual(BUILD_TIME_SECONDS.Castle);
    });

    it('only the radar jammer, a vehicle, has no construction time', () => {
        const instant = Object.entries(BUILD_TIME_SECONDS).filter(([, t]) => t <= 0).map(([k]) => k);
        expect(instant).toEqual(['RadarJammer']);
    });

    it('quick works build themselves for every race; regular buildings do not', () => {
        expect(isAutoBuildType('Wall')).toBe(true);
        expect(isAutoBuildType('SentryWard')).toBe(true);
        expect(isAutoBuildType('Superweapon')).toBe(true);
        expect(isAutoBuildType('Barracks')).toBe(false);
        expect(isAutoBuildType('Castle')).toBe(false);
    });

    it('worker races start half-built, Undead and Night Elves from the foundation', () => {
        expect(initialProgress('Humans')).toBe(HALF_BUILT_PROGRESS);
        expect(initialProgress('Orcs')).toBe(HALF_BUILT_PROGRESS);
        expect(initialProgress('Undead')).toBe(FOUNDATION_PROGRESS);
        expect(isSelfBuildingRace('NightElves')).toBe(true);
        expect(isSelfBuildingRace('Humans')).toBe(false);
    });

    it('maps progress to four visual stages', () => {
        expect(constructionStage(1)).toBe(0);
        expect(constructionStage(30)).toBe(1);
        expect(constructionStage(60)).toBe(2);
        expect(constructionStage(99)).toBe(3);
    });
});
