import { describe, it, expect } from 'vitest';
import { ARMOR_DAMAGE_MATRIX, calculateDamage } from '../DamageCalculator';

describe('DamageCalculator Matrix & Modifiers', () => {
    it('applies Normal damage (1.0 vs Light, 1.0 vs Heavy, 0.5 vs Fortified)', () => {
        expect(ARMOR_DAMAGE_MATRIX[0][0]).toBe(1.0);
        expect(ARMOR_DAMAGE_MATRIX[0][1]).toBe(1.0);
        expect(ARMOR_DAMAGE_MATRIX[0][2]).toBe(0.5);

        const dmgLight = calculateDamage(100, 0, 0);
        expect(dmgLight).toBe(100);

        const dmgFort = calculateDamage(100, 0, 2);
        expect(dmgFort).toBe(50);
    });

    it('applies Piercing damage (1.5 vs Light, 0.5 vs Heavy, 0.5 vs Fortified)', () => {
        expect(ARMOR_DAMAGE_MATRIX[1][0]).toBe(1.5);
        expect(ARMOR_DAMAGE_MATRIX[1][1]).toBe(0.5);

        const dmgLight = calculateDamage(100, 1, 0);
        expect(dmgLight).toBe(150);

        const dmgHeavy = calculateDamage(100, 1, 1);
        expect(dmgHeavy).toBe(50);
    });

    it('applies Siege damage (0.5 vs Light, 0.5 vs Heavy, 3.0 vs Fortified)', () => {
        expect(ARMOR_DAMAGE_MATRIX[3][2]).toBe(3.0);

        const dmgFort = calculateDamage(100, 3, 2);
        expect(dmgFort).toBe(300);
    });

    it('applies Hero/Chaos damage (1.0 flat to all armor types)', () => {
        expect(ARMOR_DAMAGE_MATRIX[4][0]).toBe(1.0);
        expect(ARMOR_DAMAGE_MATRIX[4][1]).toBe(1.0);
        expect(ARMOR_DAMAGE_MATRIX[4][2]).toBe(1.0);

        const dmgHero = calculateDamage(100, 4, 1);
        expect(dmgHero).toBe(100);
    });
});
