import { describe, it, expect } from 'vitest';
import { isStaticStructure } from '../structureTypes';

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
