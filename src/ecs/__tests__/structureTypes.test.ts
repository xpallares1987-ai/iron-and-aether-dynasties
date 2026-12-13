import { describe, it, expect } from 'vitest';
import { isStaticStructure, isTownHall, TOWN_HALL_TIER } from '../structureTypes';

describe('isStaticStructure', () => {
    it.each([
        [4, 'watch tower'], [45, 'guard tower'], [5, 'town hall'], [10, 'castle'],
        [11, 'wall'], [32, 'gate'], [31, 'gold mine'], [68, 'aviary'], [73, 'orc shipyard'],
        [77, 'fortress'], [107, 'marketplace'], [168, 'shore cannon'], [240, 'radar tower'],
    ])('treats type %i (%s) as a fixed structure', (type) => {
        expect(isStaticStructure(type)).toBe(true);
    });

    it.each([
        [1, 'worker'], [2, 'footman'], [8, 'cavalry'], [13, 'siege'], [24, 'flyer'],
        [49, 'transport ship'], [139, 'sky citadel'], [15, 'king'],
    ])('lets type %i (%s) move', (type) => {
        expect(isStaticStructure(type)).toBe(false);
    });
});

describe('isTownHall / TOWN_HALL_TIER', () => {
    it.each([5, 10, 75, 76, 77, 78, 79, 80, 81])('counts type %i as a town hall', (type) => {
        expect(isTownHall(type)).toBe(true);
        expect(TOWN_HALL_TIER.get(type)).toBeGreaterThan(0);
    });

    it.each([4, 45, 149, 150, 151, 1, 2])('does not count type %i as a town hall', (type) => {
        expect(isTownHall(type)).toBe(false);
    });
});
